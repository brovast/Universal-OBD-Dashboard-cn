package com.universal.obddashboard.ai

import com.universal.obddashboard.db.DiagnosticTroubleCodeEntity
import com.universal.obddashboard.db.FuelUpEntity
import com.universal.obddashboard.db.TripEntity
import com.universal.obddashboard.fuel.FuelLog
import com.universal.obddashboard.obd.VehicleProfile
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * "Perguntar à IA": o histórico do carro em texto, montado no celular. Sai só o agregado por viagem
 * e por abastecimento, com a data (sem horário). Nunca saem GPS, VIN, nome do posto nem
 * observações (podem conter lugares).
 */
object HistoryContext {

    data class Turn(val role: String, val content: String)

    const val MAX_TRIPS = 40
    const val MAX_TURNS = 6
    const val MAX_TURN_CHARS = 2000
    const val MAX_QUESTION_CHARS = 1000

    const val SYSTEM = "你是回答车主车辆问题的助手。请仅使用下方历史记录中的数据" +
        "（行程与油耗由应用估算；加油记录由车主提供），用简体中文回答。" +
        "回答要直接；计算时请展示计算过程。如果数据不足以回答，请说明还缺什么。" +
        "涉及机械问题时，请提醒诊断结果需由维修技师确认。回答不超过 300 字。"

    private val pt = Locale("pt", "BR")
    private fun f(v: Double?, d: Int = 0) = v?.takeIf { it.isFinite() }?.let { String.format(pt, "%.${d}f", it) } ?: "--"

    fun text(
        profile: VehicleProfile,
        trips: List<TripEntity>,
        fuelUps: List<FuelUpEntity>,
        dtcs: List<DiagnosticTroubleCodeEntity>,
        ethanolPct: Double,
        fuelLevelL: Double?,
        odometerKm: Double?,
        zone: ZoneId = ZoneId.systemDefault(),
    ): String = buildString {
        val day = DateTimeFormatter.ofPattern("dd/MM/yyyy").withZone(zone)
        fun date(ms: Long) = day.format(Instant.ofEpochMilli(ms))

        appendLine("## 车辆")
        appendLine("${profile.vehicleName}${profile.yearLabel?.let { "（$it）" } ?: ""}${if (profile.engine.isNotBlank()) " · ${profile.engine}" else ""}")
        profile.fuel?.let { appendLine("油箱容量 ${f(it.tankCapacityL)} L；当前估算油位 ${f(fuelLevelL, 1)} L；油箱乙醇比例 ${f(ethanolPct)}%（0% = 汽油 C）") }
        odometerKm?.let { appendLine("估算里程：${f(it)} km") }

        appendLine()
        val recent = trips.sortedByDescending { it.startTime }.take(MAX_TRIPS)
        appendLine("## 已记录行程（最近 ${recent.size} 条，共 ${trips.size} 条；油耗由应用估算）")
        recent.forEach { t ->
            val min = t.endTime?.let { (it - t.startTime) / 60000.0 }
            val kml = if (t.fuelUsedL > 0.05) t.distanceKm / t.fuelUsedL else null
            appendLine(
                "- ${date(t.startTime)}：${f(t.distanceKm, 1)} km，${f(min)} 分钟，${f(t.fuelUsedL, 1)} L（${f(kml, 1)} km/l），" +
                    "最高车速 ${f(t.maxSpeedKmh)} km/h，最高转速 ${f(t.maxRpm)} rpm，最高温度 ${f(t.maxCoolantC)} °C，最低电压 ${f(t.minVoltage, 1)} V",
            )
        }
        if (trips.isNotEmpty()) appendLine("累计记录：${f(trips.sumOf { it.distanceKm })} km，估算 ${f(trips.sumOf { it.fuelUsedL }, 1)} L")

        appendLine()
        appendLine("## 加油记录（由车主提供）")
        if (fuelUps.isEmpty()) appendLine("暂无记录。")
        fuelUps.sortedBy { it.timestamp }.forEach { u ->
            appendLine(
                "- ${date(u.timestamp)}：${f(u.liters, 2)} L ${FUEL_NAMES[u.fuelType] ?: u.fuelType}${u.ethanolPct?.let { "（乙醇 ${f(it)}%）" } ?: ""}，" +
                    "R$ ${f(u.totalPrice, 2)}（R$ ${f(u.pricePerLiter, 3)}/L），里程 ${f(u.odometerKm, 1)} km，${if (u.fullTank) "加满" else "未加满"}",
            )
        }
        if (fuelUps.isNotEmpty()) {
            val s = FuelLog.summary(fuelUps, zone)
            appendLine("加满油箱之间的实测油耗：")
            s.intervals.forEach { iv ->
                appendLine("- ${date(iv.from.timestamp)} 至 ${date(iv.to.timestamp)}：${f(iv.distanceKm, 1)} km，${f(iv.liters, 2)} L，${f(iv.kmPerL, 2)} km/l，R$ ${f(iv.costPerKm, 2)}/km，${FUEL_NAMES[iv.fuelType] ?: iv.fuelType}")
            }
            appendLine("实测平均：${f(s.avgKmPerL, 2)} km/l；成本 R$ ${f(s.costPerKm, 2)}/km；总支出 R$ ${f(s.totalCost, 2)}")
            appendLine("每月支出：" + s.costByMonth.entries.joinToString("；") { "${it.key}：R$ ${f(it.value, 2)}" })
            s.ethanolBreakEven?.let { appendLine("当乙醇价格低于汽油价格的 ${f(it * 100)}% 时更划算（基于本车实测）") }
        }

        appendLine()
        appendLine("## 已记录故障码")
        if (dtcs.isEmpty()) appendLine("无。")
        dtcs.groupBy { it.code to it.kind }.forEach { (key, list) ->
            val desc = profile.describeDtc(key.first)?.let { "（$it）" } ?: ""
            appendLine("- ${key.first}$desc，${if (key.second == "PENDING") "待处理" else "已确认"}：${list.size} 次（最近一次 ${date(list.maxOf { it.detectedAt })}）")
        }
    }

    private val FUEL_NAMES = mapOf(
        FuelLog.GASOLINE to "汽油", FuelLog.GASOLINE_PREMIUM to "含添加剂汽油",
        FuelLog.ETHANOL to "乙醇燃料", FuelLog.MIX to "混合燃料",
    )

    /** Histórico da conversa vindo da tela: só papéis user/assistant, limitado em quantidade e tamanho. */
    fun sanitize(turns: List<Turn>): List<Turn> = turns
        .filter { it.role == "user" || it.role == "assistant" }
        .takeLast(MAX_TURNS)
        .map { it.copy(content = it.content.take(MAX_TURN_CHARS)) }

    fun messages(context: String, history: List<Turn>, question: String): List<AiClient.Message> {
        val q = question.trim().take(MAX_QUESTION_CHARS)
        require(q.isNotEmpty()) { "请输入问题" }
        return listOf(AiClient.Message("system", SYSTEM + "\n\n# 车辆历史记录\n" + context)) +
            sanitize(history).map { AiClient.Message(it.role, it.content) } +
            AiClient.Message("user", q)
    }
}
