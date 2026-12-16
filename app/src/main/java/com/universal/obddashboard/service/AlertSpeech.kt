package com.universal.obddashboard.service

import com.universal.obddashboard.obd.AlertLevel

/**
 * Avisos falados ao dirigir (Ajustes → Painel e alertas → Ao dirigir): quais avisos falam e o texto dito.
 * O texto sai sem símbolos e com as unidades por extenso, para a voz em português ler direito.
 */
object AlertSpeech {
    const val OFF = "off"
    const val CRITICAL = "critical"
    const val ALL = "all"

    /** Valor guardado → modo válido; sem valor ou desconhecido, críticos e de atenção. */
    fun normalizeMode(value: String?): String = when (value) {
        OFF, CRITICAL, ALL -> value
        else -> ALL
    }

    fun shouldSpeak(mode: String, level: AlertLevel): Boolean = when (normalizeMode(mode)) {
        OFF -> false
        CRITICAL -> level == AlertLevel.CRITICAL
        else -> level != AlertLevel.INFO
    }

    /**
     * "Alerta crítico." ou "Atenção." e a mensagem. O crítico fala tudo (traz o que fazer);
     * o de atenção, só a primeira frase, para não ocupar a atenção de quem dirige.
     */
    fun text(level: AlertLevel, message: String): String {
        val clean = spoken(message)
        val body = if (level == AlertLevel.CRITICAL) clean else firstSentence(clean)
        val prefix = if (level == AlertLevel.CRITICAL) "严重警报。" else "注意。"
        return "$prefix$body".trim().take(MAX_CHARS)
    }

    internal fun spoken(message: String): String {
        var s = message.filterNot { it.isISOControl() }
        s = s.replace(Regex("\\s*\\(s\\)"), "")
        s = s.replace(Regex("\\s*[（(]\\s*MIL\\s*[）)]"), "")
        // Código de falha soletrado: P0301 → "P 0 3 0 1"
        s = s.replace(Regex("\\b([PBCU])([0-9A-F]{4})\\b")) { m -> m.groupValues[1] + " " + m.groupValues[2].toList().joinToString(" ") }
        s = s.replace(Regex("(\\d),(\\d)"), "$1点$2")
        s = s.replace(Regex("\\s*°\\s*C\\b", RegexOption.IGNORE_CASE), "摄氏度")
        s = s.replace("℃", "摄氏度")
        s = s.replace("°", "度")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*km/h\\b", RegexOption.IGNORE_CASE), "$1 公里每小时")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*km/l\\b", RegexOption.IGNORE_CASE), "$1 公里每升")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*L/h\\b", RegexOption.IGNORE_CASE), "$1 升每小时")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*L\\b", RegexOption.IGNORE_CASE), "$1 升")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*V\\b", RegexOption.IGNORE_CASE), "$1 伏")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*%"), "百分之$1")
        s = s.replace(Regex("([0-9]+(?:\\.[0-9]+)?)\\s*RPM\\b", RegexOption.IGNORE_CASE), "每分钟$1转")
        s = s.replace(Regex("\\bRPM\\b", RegexOption.IGNORE_CASE), "每分钟转数")
        s = s.replace("km/h", "公里每小时")
        s = s.replace("km/l", "公里每升")
        s = s.replace("L/h", "升每小时")
        s = s.replace("±", "正负")
        s = s.replace(Regex("(\\p{L})/(\\p{L})"), "$1或$2")
        s = s.replace(Regex("\\s*[（(]([^()（）]*)[）)]"), "，$1，")
        // Ícones e emojis (⚠, ▲…) não são lidos: saem depois de o "°" virar "graus"
        s = s.filter { Character.getType(it) != Character.OTHER_SYMBOL.toInt() && !it.isSurrogate() }
        s = s.replace(Regex("[，,]\\s*([，,。.：:；;！？!?])"), "$1")
        s = s.replace(Regex("\\s+([，。：；！？])"), "$1")
        s = s.replace(Regex("\\s+"), " ").trim()
        return s
    }

    private fun firstSentence(s: String): String {
        val end = Regex("[。！？]|[.!?](?=\\s|$|[^\\x00-\\x7F])").find(s) ?: return s
        return s.substring(0, end.range.first + 1)
    }

    private const val MAX_CHARS = 400
}
