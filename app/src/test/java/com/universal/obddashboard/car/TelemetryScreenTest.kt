package com.universal.obddashboard.car

import androidx.car.app.model.CarColor
import androidx.car.app.model.GridItem
import androidx.car.app.model.GridTemplate
import androidx.car.app.testing.TestCarContext
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.universal.obddashboard.obd.ProfileParser
import com.universal.obddashboard.telemetry.ConnectionStatus
import com.universal.obddashboard.telemetry.TelemetryHub
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.annotation.Config
import java.io.File

/**
 * Tela do Android Auto com a biblioteca de testes oficial: o GridTemplate é montado (os builders
 * validam as regras do host) e os títulos ficam fixos entre atualizações, para que cada refresh
 * não conte como um novo passo na pilha de templates.
 */
@RunWith(AndroidJUnit4::class)
@Config(sdk = [34])
class TelemetryScreenTest {

    private val carContext = TestCarContext.createCarContext(ApplicationProvider.getApplicationContext())

    @Before fun profile() {
        TelemetryHub.reset(ProfileParser.parse(File("src/main/assets/profiles/fiat_uno_vivace_7gf.json").readText()))
    }

    private fun grid(): GridTemplate = TelemetryScreen(carContext).onGetTemplate() as GridTemplate
    private fun items(t: GridTemplate) = t.singleList!!.items.map { it as GridItem }

    @Test fun idleScreenHasSixFixedTiles() {
        TelemetryHub.update { it.copy(connection = ConnectionStatus.IDLE, statusMessage = "") }
        val t = grid()
        assertEquals(listOf("RPM", "车速", "发动机", "油耗", "蓄电池", "警报"), items(t).map { it.title.toString() })
        assertEquals("--", items(t)[0].text.toString())
        // Dinâmica só com ícone (a barra aceita um botão com texto) e Iniciar
        val actions = t.actionStrip!!.actions
        assertEquals(2, actions.size)
        assertEquals(null, actions[0].title)
        assertEquals("启动", actions[1].title.toString())
    }

    @Test fun dynamicsScreenHasSixFixedTiles() {
        val now = System.currentTimeMillis()
        TelemetryHub.update {
            it.copy(
                connection = ConnectionStatus.STREAMING,
                derived = it.derived.copy(
                    driveState = 2, imuStage = 2, pitchDeg = 4.5, rollDeg = -3.0, headingDeg = 47.0, headingSource = "mag",
                    lateralG = 0.25, accelG = -0.1, yawDps = -8.0, altitudeM = 712.0, altitudeTrend = -1, altitudeGps = true,
                ),
            )
        }
        TelemetryHub.mergeValues(mapOf("speed" to 6.0, "cabin_pressure" to 932.0), now)
        val t = DynamicsScreen(carContext).onGetTemplate() as GridTemplate
        val byTitle = items(t).associate { it.title.toString() to it.text.toString() }
        assertEquals(listOf("挡位", "倾斜角", "航向", "G 值", "转弯", "海拔"), byTitle.keys.toList())
        assertTrue(byTitle["挡位"]!!.startsWith("R • 6 km/h"))
        assertEquals("+4,5° • 侧倾 3,0° E", byTitle["倾斜角"])
        assertEquals("东北 47° • 指南针", byTitle["航向"])
        assertTrue(byTitle["转弯"]!!.startsWith("右转"))
        assertEquals("712 m ↓ • 932 hPa", byTitle["海拔"])
    }

    @Test fun streamingValuesAndColors() {
        val now = System.currentTimeMillis()
        TelemetryHub.update { it.copy(connection = ConnectionStatus.STREAMING) }
        TelemetryHub.mergeValues(mapOf("rpm" to 6400.0, "speed" to 100.0, "coolant_temp" to 106.0, "battery_volts" to 14.1), now)
        val t = grid()
        val byTitle = items(t).associateBy { it.title.toString() }
        assertTrue(byTitle["RPM"]!!.text.toString().startsWith("6.400") || byTitle["RPM"]!!.text.toString().startsWith("6400"))
        assertTrue(byTitle["车速"]!!.text.toString().startsWith("100 km/h"))
        assertTrue(byTitle["发动机"]!!.text.toString().contains("严重"))
        assertEquals(CarColor.RED, byTitle["发动机"]!!.image!!.tint)
        assertEquals(CarColor.RED, byTitle["RPM"]!!.image!!.tint)          // acima da faixa vermelha (6250)
        assertEquals(CarColor.GREEN, byTitle["蓄电池"]!!.image!!.tint)
        // Títulos iguais aos da tela parada: o host trata como atualização, não como nova tela
        assertEquals(listOf("RPM", "车速", "发动机", "油耗", "蓄电池", "警报"), byTitle.keys.toList())
    }
}
