package com.universal.obddashboard.privacy

import com.universal.obddashboard.db.DiagnosticTroubleCodeEntity
import com.universal.obddashboard.db.TelemetryLogEntity
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlin.math.asin
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

/** Uma zona de privacidade: círculo com nome, centro e raio (os mesmos campos do painel, em Meus Dados). */
@Serializable
data class PrivacyZone(val name: String, val lat: Double, val lon: Double, val radiusM: Int)

/**
 * Zona de privacidade: até 3 círculos (casa, trabalho...) em que o percurso não sai do celular. O que o app manda ao
 * painel e o que ele exporta ou compartilha perde a latitude e a longitude dentro da zona; o histórico do aparelho fica
 * completo. Km e litros não mudam: vêm da velocidade. Kotlin puro, sem Android.
 */
object PrivacyZones {
    const val MAX_ZONES = 3
    const val MIN_RADIUS_M = 100
    const val MAX_RADIUS_M = 2000
    private const val MAX_NAME = 40
    private const val EARTH_M = 6371008.8
    private val json = Json { ignoreUnknownKeys = true }

    /** Distância em metros entre dois pontos (haversine). */
    fun distanceM(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
        val dLat = Math.toRadians(lat2 - lat1)
        val dLon = Math.toRadians(lon2 - lon1)
        val h = sin(dLat / 2).let { it * it } +
            cos(Math.toRadians(lat1)) * cos(Math.toRadians(lat2)) * sin(dLon / 2).let { it * it }
        return 2 * EARTH_M * asin(min(1.0, sqrt(h)))
    }

    /** A posição está dentro de alguma zona? Sem posição, não está. */
    fun inside(lat: Double?, lon: Double?, zones: List<PrivacyZone>): Boolean {
        if (zones.isEmpty() || lat == null || lon == null || !lat.isFinite() || !lon.isFinite()) return false
        return zones.any { distanceM(lat, lon, it.lat, it.lon) <= it.radiusM }
    }

    /**
     * O trecho reto entre dois pontos de fora passa por dentro de alguma zona? Usado para cortar o traço das
     * exportações em vez de ligar os dois lados da zona. Projeção plana local (trechos curtos).
     */
    fun crosses(lat1: Double, lon1: Double, lat2: Double, lon2: Double, zones: List<PrivacyZone>): Boolean = zones.any { z ->
        val k = cos(Math.toRadians(z.lat)) * Math.toRadians(1.0) * EARTH_M
        val m = Math.toRadians(1.0) * EARTH_M
        val ax = (lon1 - z.lon) * k
        val ay = (lat1 - z.lat) * m
        val dx = (lon2 - z.lon) * k - ax
        val dy = (lat2 - z.lat) * m - ay
        val len2 = dx * dx + dy * dy
        val t = if (len2 > 0) (-(ax * dx + ay * dy) / len2).coerceIn(0.0, 1.0) else 0.0
        hypot(ax + t * dx, ay + t * dy) <= z.radiusM
    }

    /** Problema da lista, em texto para a tela, ou null se estiver tudo certo. */
    fun problem(zones: List<PrivacyZone>): String? = when {
        zones.size > MAX_ZONES -> "隐私区域上限为 $MAX_ZONES 个。添加前请先移除一个。"
        zones.any { it.name.isBlank() } -> "请为区域命名。"
        zones.any { it.lat !in -90.0..90.0 || it.lon !in -180.0..180.0 || !it.lat.isFinite() || !it.lon.isFinite() } ->
            "中心无效：纬度范围为 -90 至 90，经度范围为 -180 至 180。"
        zones.any { it.radiusM !in MIN_RADIUS_M..MAX_RADIUS_M } -> "半径范围为 $MIN_RADIUS_M 至 $MAX_RADIUS_M m。"
        else -> null
    }

    /** Lista limpa: nome curto sem controles nem < >, números arredondados como no painel. */
    fun normalize(zones: List<PrivacyZone>): List<PrivacyZone> = zones.take(MAX_ZONES).map {
        PrivacyZone(
            name = it.name.filterNot { c -> c.isISOControl() || c == '<' || c == '>' }.trim().take(MAX_NAME),
            lat = Math.round(it.lat * 1e6) / 1e6,
            lon = Math.round(it.lon * 1e6) / 1e6,
            radiusM = it.radiusM,
        )
    }

    fun encode(zones: List<PrivacyZone>): String = json.encodeToString(zones)

    /** Tolerante: texto ruim ou zona fora dos limites ficam de fora (nunca derruba o envio nem a exportação). */
    fun decode(text: String?): List<PrivacyZone> {
        if (text.isNullOrBlank()) return emptyList()
        val list = runCatching { json.decodeFromString<List<PrivacyZone>>(text) }.getOrDefault(emptyList())
        return list.filter { problem(listOf(it)) == null }.take(MAX_ZONES)
    }

    /** Leituras para exportar: as de dentro de uma zona ficam sem posição (e sem a precisão dela); o resto igual. */
    fun hideSamples(samples: List<TelemetryLogEntity>, zones: List<PrivacyZone>): List<TelemetryLogEntity> =
        if (zones.isEmpty()) samples
        else samples.map { if (inside(it.latitude, it.longitude, zones)) it.copy(latitude = null, longitude = null, gpsAccuracyM = null) else it }

    /**
     * Ids das leituras que começam outro trecho do traço: a primeira com posição depois de leituras escondidas, ou cuja
     * reta desde a anterior passaria por dentro de uma zona. [samples] é a lista original, em ordem.
     */
    fun breaks(samples: List<TelemetryLogEntity>, zones: List<PrivacyZone>): Set<Long> {
        if (zones.isEmpty()) return emptySet()
        val out = HashSet<Long>()
        var prev: TelemetryLogEntity? = null
        var cut = false
        for (s in samples) {
            val lat = s.latitude ?: continue
            val lon = s.longitude ?: continue
            if (inside(lat, lon, zones)) {
                cut = true
                continue
            }
            val p = prev
            if (p != null && (cut || crosses(p.latitude!!, p.longitude!!, lat, lon, zones))) out += s.id
            prev = s
            cut = false
        }
        return out
    }

    /** Falhas para exportar: o lugar onde apareceram some se for dentro de uma zona. */
    fun hideDtcs(dtcs: List<DiagnosticTroubleCodeEntity>, zones: List<PrivacyZone>): List<DiagnosticTroubleCodeEntity> =
        if (zones.isEmpty()) dtcs
        else dtcs.map { if (inside(it.latitude, it.longitude, zones)) it.copy(latitude = null, longitude = null, gpsAccuracyM = null) else it }
}
