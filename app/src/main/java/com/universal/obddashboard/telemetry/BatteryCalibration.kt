package com.universal.obddashboard.telemetry

import com.universal.obddashboard.can.Slcan
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/**
 * Calibração da tensão da bateria lida pelo ESP32 (divisor no D34), feita no app em vez de gravar firmware:
 * a pessoa mede a bateria com o multímetro e o app guarda o fator multímetro ÷ leitura do ESP32. Vale para as
 * leituras de bateria do ESP32 (agora, mínima, em repouso, a menor da partida e as tensões da linha da partida), por veículo.
 */
@Serializable
data class BatteryCalibration(val factor: Double, val multimeterV: Double, val espV: Double, val at: Long) {

    /** Aplica o fator às leituras de bateria do ESP32; o resto passa igual. */
    fun apply(values: Map<String, Double>): Map<String, Double> =
        if (values.keys.none { it in KEYS }) values else values.mapValues { (k, v) -> if (k in KEYS) v * factor else v }

    fun encode(): String = JSON.encodeToString(serializer(), this)

    companion object {
        /** Fora disso o problema é de fiação ou de terra, não de calibração. */
        const val MIN_FACTOR = 0.8
        const val MAX_FACTOR = 1.5
        val KEYS = setOf(
            Slcan.ESP_BATT_V, Slcan.ESP_BATT_MIN, Slcan.ESP_BATT_REST, Slcan.ESP_BATT_LOWEST,
            Slcan.ESP_CRANK_MIN, Slcan.ESP_CRANK_PEAK, Slcan.ESP_CRANK_BEFORE,
        )
        private val JSON = Json { ignoreUnknownKeys = true }

        /** Por que não dá para calibrar com esses valores; null quando dá. */
        fun problem(multimeterV: Double, espV: Double): String? = when {
            !multimeterV.isFinite() || multimeterV !in 8.0..16.0 ->
                "请输入 8 至 16 V 的万用表电压（蓄电池静止时约为 12.6 V，发动机运转时约为 14 V）。"
            !espV.isFinite() || espV !in 3.0..20.0 -> "ESP32 当前未发送有效的蓄电池读数。"
            multimeterV / espV !in MIN_FACTOR..MAX_FACTOR ->
                "差异过大，无法校准（系数 ${"%.2f".format(multimeterV / espV)}）。请检查分压器接线、保险丝和电路板接地。"
            else -> null
        }

        /** Calibração a partir da leitura crua do ESP32 (sem fator) e do multímetro; null se [problem] recusar. */
        fun of(multimeterV: Double, rawEspV: Double, at: Long): BatteryCalibration? =
            if (problem(multimeterV, rawEspV) != null) null
            else BatteryCalibration(Math.round(multimeterV / rawEspV * 1000) / 1000.0, multimeterV, rawEspV, at)

        fun decode(json: String?): BatteryCalibration? =
            json?.let { runCatching { JSON.decodeFromString(serializer(), it) }.getOrNull() }
                ?.takeIf { it.factor.isFinite() && it.factor in MIN_FACTOR..MAX_FACTOR }
    }
}
