package com.universal.obddashboard.service

import com.universal.obddashboard.obd.AlertLevel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AlertSpeechTest {

    @Test fun modes() {
        assertEquals(AlertSpeech.ALL, AlertSpeech.normalizeMode(null))
        assertEquals(AlertSpeech.ALL, AlertSpeech.normalizeMode("qualquer"))
        assertEquals(AlertSpeech.OFF, AlertSpeech.normalizeMode("off"))
        assertFalse(AlertSpeech.shouldSpeak("off", AlertLevel.CRITICAL))
        assertTrue(AlertSpeech.shouldSpeak("critical", AlertLevel.CRITICAL))
        assertFalse(AlertSpeech.shouldSpeak("critical", AlertLevel.WARNING))
        assertTrue(AlertSpeech.shouldSpeak("all", AlertLevel.WARNING))
        assertFalse(AlertSpeech.shouldSpeak("all", AlertLevel.INFO))
    }

    @Test fun criticalSaysEverythingWithUnitsInWords() {
        assertEquals(
            "严重警报。发动机过热：112摄氏度。请安全停车并关闭发动机。",
            AlertSpeech.text(AlertLevel.CRITICAL, "发动机过热：112 °C。请安全停车并关闭发动机。"),
        )
    }

    @Test fun warningSaysOnlyTheFirstSentence() {
        assertEquals(
            "注意。发动机运转时电压过低，12.1 伏：检查发电机或皮带。",
            AlertSpeech.text(AlertLevel.WARNING, "发动机运转时电压过低（12.1 V）：检查发电机/皮带。"),
        )
        assertEquals(
            "注意。怠速异常：每分钟1100转，规定值 815 正负 50。",
            AlertSpeech.text(AlertLevel.WARNING, "怠速异常：1100 RPM（规定值 815 ± 50）。请检查节气门体、漏气及火花塞。"),
        )
    }

    @Test fun symbolsCodesAndPlurals() {
        assertEquals("发动机故障灯点亮：已存储 2 个故障。", AlertSpeech.spoken("发动机故障灯（MIL）点亮：已存储 2 个故障(s)。"))
        assertEquals("发现新故障：P 0 3 0 1，第 1 缸失火。", AlertSpeech.spoken("⚠ 发现新故障：P0301（第 1 缸失火）。"))
        assertEquals("估算备用油量：剩余 6点1 升。", AlertSpeech.spoken("估算备用油量：剩余 6,1 L。"))
        assertEquals("车辆仪表显示备用油量，FUEL 闪烁。", AlertSpeech.spoken("车辆仪表显示备用油量（FUEL 闪烁）。"))
    }
}
