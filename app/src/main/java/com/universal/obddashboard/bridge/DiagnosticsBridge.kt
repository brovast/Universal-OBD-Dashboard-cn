package com.universal.obddashboard.bridge

import android.webkit.JavascriptInterface
import com.universal.obddashboard.AppSettings
import com.universal.obddashboard.MainActivity
import com.universal.obddashboard.service.ObdForegroundService
import com.universal.obddashboard.can.CanDbc
import com.universal.obddashboard.can.CanListenLink
import com.universal.obddashboard.backup.BackupManager
import com.universal.obddashboard.diagnostics.CanListener
import com.universal.obddashboard.diagnostics.ConsoleSession
import com.universal.obddashboard.diagnostics.DiagnosticFiles
import com.universal.obddashboard.diagnostics.FaultScan
import com.universal.obddashboard.obd.BluetoothSerialManager
import com.universal.obddashboard.obd.DtcKind
import com.universal.obddashboard.export.TripExportFiles
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Ponte JavaScript "AndroidDiag": gravação de diagnóstico, console da rede e backup completo.
 * Registrada pela [MainActivity]; na tela, `bridge.x()` encontra o método no objeto certo.
 */
class DiagnosticsBridge(private val activity: MainActivity) {

    @JavascriptInterface
    fun getDiagnostics(): String = JSONObject()
        .put("enabled", AppSettings.diagnosticRecording(activity))
        .put("canSignals", runCatching { activity.currentProfile().canSignals.size }.getOrDefault(0))
        .put(
            "files",
            JSONArray().apply {
                DiagnosticFiles.list(activity).forEach {
                    put(
                        JSONObject().put("name", it.name).put("size", it.sizeBytes)
                            .put("modified", it.modifiedAt).put("active", it.active),
                    )
                }
            },
        )
        .toString()

    @JavascriptInterface
    fun setDiagnosticRecording(enabled: Boolean) = AppSettings.setDiagnosticRecording(activity, enabled)

    /**
     * Aba Falhas → "Ler falhas agora": {ok, viaCapture, milOn, storedCount, confirmed, pending, permanent,
     * freezeCode} ou {ok: false, error}. Uma lista null quer dizer que a injeção não respondeu àquele modo.
     */
    /**
     * Sem captura, a leitura conecta ao adaptador: só faz sentido com Bluetooth ligado e o adaptador
     * do veículo pareado. {ready, reason}. Com captura, quem decide é o estado da conexão (na tela).
     */
    @JavascriptInterface
    fun faultScanReadiness(): String {
        val serial = BluetoothSerialManager(activity)
        val names = runCatching { AppSettings.adapterNames(activity, activity.currentProfile().profile.adapter.deviceNames) }.getOrDefault(emptyList())
        val reason = when {
            ConsoleSession.isActive -> "读取故障前请先关闭总线控制台。"
            FaultScan.isActive -> "正在读取。"
            !serial.hasConnectPermission() -> "请授予应用蓝牙权限。"
            !serial.isBluetoothOn() -> "请打开手机的蓝牙。"
            serial.findBondedDevice(names) == null -> "请在蓝牙中配对此车辆的 OBD 适配器。"
            else -> null
        }
        return JSONObject().put("ready", reason == null).put("reason", reason ?: "打开点火开关后，应用会自动连接、读取并断开。").toString()
    }

    /**
     * Ajustes → Conexões → Escuta CAN → Testar: conecta ao ESP32 por [seconds] e devolve os últimos valores de cada
     * sinal do perfil. Só lê. Com captura em andamento o adaptador já está em uso por ela.
     */
    @JavascriptInterface
    fun testCanListen(requestId: String, seconds: Int) = activity.answerAsync(requestId) {
        val loaded = activity.currentProfile()
        val names = AppSettings.canAdapterNames(activity)
        when {
            ObdForegroundService.isRunning -> JSONObject().put("ok", false).put("error", "采集期间请在“传感器”中查看数值。").toString()
            com.universal.obddashboard.can.ota.FirmwareUpdate.isActive -> JSONObject().put("ok", false).put("error", "ESP32 固件更新正在进行中。").toString()
            loaded.canSignals.isEmpty() -> JSONObject().put("ok", false).put("error", "此车辆的配置档案未映射 CAN 信号。").toString()
            names.isEmpty() -> JSONObject().put("ok", false).put("error", "请选择监听适配器并保存。").toString()
            else -> {
                val latest = java.util.concurrent.ConcurrentHashMap<String, Double>()
                var status = ""
                val link = CanListenLink(activity, loaded.canSignals, { v, _ -> latest.putAll(v) }, { status = it }, vehicleId = com.universal.obddashboard.Vehicles.selectedId(activity))
                link.run(names, seconds.coerceIn(5, 60) * 1000L)
                val values = JSONArray()
                loaded.canSignals.forEach { s ->
                    values.put(
                        JSONObject().put("id", s.def.id).put("name", s.def.name).put("unit", s.def.unit)
                            .put("decimals", s.def.decimals).put("value", latest[s.def.id] ?: JSONObject.NULL),
                    )
                }
                JSONObject().put("ok", link.frames > 0).put("frames", link.frames).put("values", values)
                    .put("error", if (link.frames > 0) JSONObject.NULL else status.ifEmpty { "未收到任何帧。请检查点火开关是否已打开。" })
                    .toString()
            }
        }
    }

    @JavascriptInterface
    fun scanFaults(requestId: String) = activity.answerAsync(requestId) {
        try {
            val o = FaultScan.run(activity)
            fun list(kind: DtcKind): Any = o.scan.codes[kind]?.let { JSONArray(it) } ?: JSONObject.NULL
            JSONObject().put("ok", true).put("viaCapture", o.viaCapture)
                .put("milOn", o.scan.milOn ?: JSONObject.NULL).put("storedCount", o.scan.storedCount ?: JSONObject.NULL)
                .put("confirmed", list(DtcKind.CONFIRMED)).put("pending", list(DtcKind.PENDING)).put("permanent", list(DtcKind.PERMANENT))
                .put("freezeCode", o.scan.freezeFrame?.code ?: JSONObject.NULL)
                .toString()
        } catch (e: FaultScan.ScanException) {
            JSONObject().put("ok", false).put("error", e.message).toString()
        }
    }

    @JavascriptInterface
    fun exportDiagnostic(name: String): String = try {
        val file = DiagnosticFiles.exportGzip(activity, name)
        activity.runOnUiThread { activity.startActivity(TripExportFiles.shareIntent(activity, file, "application/gzip")) }
        "ok"
    } catch (e: DiagnosticFiles.DiagnosticFileException) {
        e.message ?: "错误"
    } catch (e: Exception) {
        "导出失败：${e.message}"
    }

    /** Ajustes → Gravação de diagnóstico → Exportar rede CAN (.log): os quadros CAN da gravação no formato do candump. */
    @JavascriptInterface
    fun exportCandump(requestId: String, name: String) = activity.answerAsync(requestId) {
        try {
            val file = DiagnosticFiles.exportCandump(activity, name)
            activity.runOnUiThread { activity.startActivity(TripExportFiles.shareIntent(activity, file, "text/plain")) }
            "ok"
        } catch (e: DiagnosticFiles.DiagnosticFileException) {
            e.message ?: "错误"
        } catch (e: Exception) {
            "导出失败：${e.message}"
        }
    }

    /**
     * Ajustes → Gravação de diagnóstico → Exportar sinais da rede CAN (.dbc): os sinais do perfil do veículo num arquivo
     * DBC (Windows-1252, a codificação que as ferramentas esperam).
     */
    @JavascriptInterface
    fun exportCanDbc(): String = try {
        val loaded = activity.currentProfile()
        if (loaded.canSignals.isEmpty()) {
            "此车辆的配置档案未映射 CAN 信号。"
        } else {
            val text = CanDbc.generate(loaded.id, loaded.profile.vehicleName, loaded.canSignals)
            val file = File(TripExportFiles.exportDir(activity), CanDbc.fileName(loaded.id))
            file.writeBytes(text.toByteArray(charset("windows-1252")))
            activity.runOnUiThread { activity.startActivity(TripExportFiles.shareIntent(activity, file, "text/plain")) }
            "ok"
        }
    } catch (e: Exception) {
        "导出失败：${e.message}"
    }

    /** Ajustes → Diagnóstico → Gravação de diagnóstico: todas as gravações num .zip, no menu de compartilhamento. */
    @JavascriptInterface
    fun exportAllDiagnostics(requestId: String) = activity.answerAsync(requestId) {
        try {
            val file = DiagnosticFiles.exportAllZip(activity)
            activity.runOnUiThread { activity.startActivity(TripExportFiles.shareIntent(activity, file, "application/zip")) }
            "ok"
        } catch (e: DiagnosticFiles.DiagnosticFileException) {
            e.message ?: "错误"
        } catch (e: Exception) {
            "导出失败：${e.message}"
        }
    }

    /** Ajustes → Diagnóstico → Gravação de diagnóstico: apaga todas de uma vez, menos a que estiver gravando. */
    @JavascriptInterface
    fun deleteAllDiagnostics(): String = try {
        val r = DiagnosticFiles.deleteAll(activity)
        JSONObject().put("deleted", r.deleted).put("bytes", r.bytes).put("kept", r.kept).toString()
    } catch (e: Exception) {
        JSONObject().put("error", e.message ?: "错误").toString()
    }

    @JavascriptInterface
    fun deleteDiagnostic(name: String): String = try {
        DiagnosticFiles.delete(activity, name)
        "ok"
    } catch (e: Exception) {
        e.message ?: "错误"
    }

    /** Últimas linhas (JSON Lines) de um arquivo de diagnóstico, para rever no console. */
    @JavascriptInterface
    fun readDiagnostic(name: String): String = try {
        JSONObject().put("lines", JSONArray(DiagnosticFiles.tail(activity, name, MainActivity.CONSOLE_REVIEW_LINES))).toString()
    } catch (e: Exception) {
        JSONObject().put("error", e.message ?: "错误").toString()
    }

    /** [baud]: nome de [CanListener.Baud] ou "auto". Retorna "ok" ou o motivo de não começar. */
    @JavascriptInterface
    fun consoleStart(baud: String): String =
        ConsoleSession.start(activity, CanListener.Baud.entries.firstOrNull { it.name == baud }) ?: "ok"

    /** Identificar adaptador: só comandos AT internos (ATI, AT@1, ATPPS...), nada para o carro. */
    @JavascriptInterface
    fun consoleIdentify(): String = ConsoleSession.start(activity, null, ConsoleSession.Mode.IDENTIFY) ?: "ok"

    @JavascriptInterface
    fun consoleStop() = ConsoleSession.stop()

    @JavascriptInterface
    fun consolePoll(since: Long): String = ConsoleSession.poll(since).let { s ->
        JSONObject().put("running", s.running).put("seq", s.seq).put("file", s.file ?: JSONObject.NULL)
            .put("lines", JSONArray(s.lines)).toString()
    }

    @JavascriptInterface
    fun exportBackup(webSettings: String?): String = try {
        val file = BackupManager.export(activity, webSettings)
        activity.runOnUiThread { activity.startActivity(TripExportFiles.shareIntent(activity, file, "application/zip")) }
        "ok"
    } catch (e: Exception) {
        "生成备份失败：${e.message}"
    }

    @JavascriptInterface
    fun pickBackup() = activity.runOnUiThread { activity.backupPicker.launch(arrayOf("application/zip", "application/x-zip-compressed", "application/octet-stream")) }
}
