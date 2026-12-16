package com.universal.obddashboard.ai

import com.universal.obddashboard.obd.VehicleProfile
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive
import java.util.Locale
import kotlin.math.abs

/**
 * Pedido "Explicar com IA" de um código de falha. Só sai do celular o que está em [Request] e no
 * perfil (veículo, motor, ECU): nunca GPS, VIN ou horário. Campos extras recebidos da tela são
 * ignorados de propósito ([Request.fromJson] lê uma lista fechada).
 */
object DtcPrompt {

    private val CODE = Regex("^[PCBU][0-9A-F]{4}$")
    private val OUTPUT_ID = Regex("^[a-z][a-z0-9_]{0,40}$")
    private const val MAX_FRAME_VALUES = 20
    private const val MAX_DESCRIPTION = 200
    private val HIDDEN_FROM_PROMPT = setOf("readiness_b", "readiness_c", "readiness_d")

    /** Congelamento de quadro opcional: as leituras gravadas quando a falha apareceu. */
    data class Request(
        val code: String,
        val pending: Boolean,
        val rpm: Double? = null,
        val speedKmh: Double? = null,
        val engineLoadPct: Double? = null,
        val coolantC: Double? = null,
        /** Congelamento de quadro gravado pela ECU (modo 02): saída do perfil → valor. */
        val ecuFrame: Map<String, Double> = emptyMap(),
        /** Descrição genérica que a tela mostrou (norma SAE), usada quando o perfil não tem a dele. */
        val description: String? = null,
    ) {
        companion object {
            /** @throws IllegalArgumentException com código fora do formato P/C/B/U + 4 dígitos */
            fun fromJson(o: JsonObject): Request {
                fun num(k: String) = o[k]?.jsonPrimitive?.doubleOrNull?.takeIf { it.isFinite() }
                val code = o["code"]?.jsonPrimitive?.contentOrNull?.trim()?.uppercase(Locale.ROOT).orEmpty()
                require(CODE.matches(code)) { "故障码无效：$code" }
                val kind = o["kind"]?.jsonPrimitive?.contentOrNull.orEmpty()
                val frame = (o["ecuFrame"] as? JsonObject).orEmpty().entries
                    .filter { OUTPUT_ID.matches(it.key) }
                    .mapNotNull { (k, v) -> (v as? JsonPrimitive)?.doubleOrNull?.takeIf { it.isFinite() }?.let { k to it } }
                    .take(MAX_FRAME_VALUES).toMap()
                val description = o["description"]?.jsonPrimitive?.contentOrNull
                    ?.filterNot { it.isISOControl() || it in "<>{}" }?.trim()?.take(MAX_DESCRIPTION)?.ifBlank { null }
                return Request(code, kind.equals("pending", true), num("rpm"), num("speedKmh"), num("engineLoadPct"), num("coolantC"), frame, description)
            }
        }
    }

    const val SYSTEM = "你是经验丰富的汽车维修技师，要用清晰易懂的简体中文向车主解释故障。" +
        "请用简体中文回答，不超过 250 字，使用纯文本（不要表格），包含以下部分：" +
        "1）该故障码的含义；2）该发动机最可能的原因，按可能性从高到低排列；" +
        "3）严重程度：是否可以继续行驶，或是否应停车；4）首先应检查什么。" +
        "如果对这款车型的具体情况不确定，请明确说明。" +
        "最后提醒：诊断结果需由维修技师确认。"

    fun userText(r: Request, profile: VehicleProfile): String = buildString {
        appendLine("车辆：${profile.vehicleName}${profile.yearLabel?.let { "（$it）" } ?: ""}")
        if (profile.engine.isNotBlank()) appendLine("发动机：${profile.engine}")
        if (profile.ecuModel.isNotBlank()) appendLine("喷射/ECU：${profile.ecuModel}")
        appendLine("故障码：${r.code}（${if (r.pending) "待处理" else "已确认"}）")
        val own = profile.describeDtc(r.code)
        if (own != null) appendLine("车辆手册中的描述：$own")
        else r.description?.let { appendLine("故障码通用描述（SAE 标准）：$it") }
        val frame = listOfNotNull(
            r.rpm?.let { "转速 ${fmt(it, 0)} rpm" },
            r.speedKmh?.let { "车速 ${fmt(it, 0)} km/h" },
            r.engineLoadPct?.let { "发动机负荷 ${fmt(it, 0)}%" },
            r.coolantC?.let { "发动机温度 ${fmt(it, 0)} °C" },
        )
        if (frame.isNotEmpty()) appendLine("故障出现时应用的读数：${frame.joinToString("，")}")
        val meta = outputMeta(profile)
        // Só saídas que existem no perfil (nunca um campo qualquer vindo da tela, como coordenadas)
        val ecu = r.ecuFrame.filterKeys { it in meta && it !in HIDDEN_FROM_PROMPT }
        if (ecu.isNotEmpty()) {
            appendLine("ECU 记录的定格数据：" + ecu.entries.joinToString("，") { (id, v) ->
                val (name, unit) = meta.getValue(id)
                "$name ${fmt(v, if (abs(v) < 10) 1 else 0)}${if (unit.isNotBlank()) " $unit" else ""}"
            })
        }
        append("请解释该故障。")
    }

    fun messages(r: Request, profile: VehicleProfile) = listOf(
        AiClient.Message("system", SYSTEM),
        AiClient.Message("user", userText(r, profile)),
    )

    /** Nome e unidade de cada saída do perfil. */
    private fun outputMeta(profile: VehicleProfile): Map<String, Pair<String, String>> =
        profile.pids.values.flatten().flatMap { p ->
            listOfNotNull(p.formula?.let { p.id to (p.name to p.unit) }) + p.outputs.map { it.id to (it.name to it.unit) }
        }.toMap()

    private fun fmt(v: Double, decimals: Int) = String.format(Locale("pt", "BR"), "%.${decimals}f", v)
}
