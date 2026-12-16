package com.universal.obddashboard.bridge

import android.webkit.JavascriptInterface
import com.universal.obddashboard.AppSettings
import com.universal.obddashboard.BuildConfig
import com.universal.obddashboard.MainActivity
import com.universal.obddashboard.Vehicles
import com.universal.obddashboard.db.AppDatabase
import com.universal.obddashboard.privacy.PrivacyZone
import com.universal.obddashboard.privacy.PrivacyZones
import com.universal.obddashboard.remote.RemoteClient
import com.universal.obddashboard.remote.RemoteSettings
import com.universal.obddashboard.remote.RemoteSync
import com.universal.obddashboard.remote.RemoteUploader
import com.universal.obddashboard.telemetry.TelemetryHub
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

/** Ponte JavaScript "AndroidRemote": pareamento e envio da telemetria ao servidor da pessoa. */
class RemoteBridge(private val activity: MainActivity) {

    @JavascriptInterface
    fun getRemoteStatus(requestId: String) = activity.answerAsync(requestId) {
        val paired = RemoteSettings.token(activity) != null
        val dao = AppDatabase.get(activity).tripDao()
        JSONObject()
            .put("paired", paired)
            .put("enabled", RemoteSettings.enabled(activity))
            .put("sendGps", RemoteSettings.sendGps(activity))
            .put("baseUrl", RemoteSettings.baseUrl(activity))
            .put("deviceName", RemoteSettings.deviceName(activity))
            .put("installationId", RemoteSettings.installationId(activity))
            .put("pending", if (paired) dao.countTelemetryAfter(RemoteSettings.cursor(activity), Vehicles.selectedId(activity)) else 0)
            .put("vehicleName", Vehicles.selected(activity).name)
            .put("lastSentAt", RemoteSettings.lastSentAt(activity))
            .put("lastError", RemoteSettings.lastError(activity))
            .toString()
    }

    /** {baseUrl, code} → {ok} ou {ok: false, error}. */
    @JavascriptInterface
    fun remotePair(requestId: String, json: String) = activity.answerAsync(requestId) {
        try {
            val o = JSONObject(json)
            val url = RemoteClient.normalizeUrl(o.optString("baseUrl"))
            if (!activity.isOnline()) throw IllegalStateException("无网络：请联网后配对。")
            val pairing = RemoteClient(url).pair(o.optString("code"), RemoteSettings.installationId(activity), BuildConfig.VERSION_NAME)
            val cursor = AppDatabase.get(activity).tripDao().maxTelemetryId() ?: 0L
            RemoteSettings.savePairing(activity, url, pairing.deviceName, pairing.token, cursor)
            JSONObject().put("ok", true).toString()
        } catch (_: IOException) {
            JSONObject().put("ok", false).put("error", "无法连接服务器。请检查地址和网络。").toString()
        } catch (e: Exception) {
            JSONObject().put("ok", false).put("error", e.message ?: "错误").toString()
        }
    }

    /** {enabled, sendGps} */
    @JavascriptInterface
    fun remoteSave(json: String): String = try {
        val o = JSONObject(json)
        RemoteSettings.setEnabled(activity, o.optBoolean("enabled") && RemoteSettings.token(activity) != null)
        RemoteSettings.setSendGps(activity, o.optBoolean("sendGps"))
        "ok"
    } catch (e: Exception) {
        e.message ?: "错误"
    }

    @JavascriptInterface
    fun remoteSendNow(requestId: String) = activity.answerAsync(requestId) {
        val r = RemoteSync.drain(activity)
        val text = when (r?.outcome) {
            null -> "发送已关闭。"
            RemoteUploader.Outcome.IDLE -> "没有待处理数据。"
            RemoteUploader.Outcome.SENT -> "已发送 ${r.sent} 条读数。"
            RemoteUploader.Outcome.RETRY -> "无法连接服务器。故障前已发送 ${r.sent} 条读数。"
            RemoteUploader.Outcome.REVOKED -> "此车辆已在面板中被吊销。"
        }
        JSONObject().put("ok", true).put("message", text).toString()
    }

    @JavascriptInterface
    fun remoteUnpair(): String {
        RemoteSettings.clearPairing(activity)
        return "ok"
    }

    // ---------- Zona de privacidade (mesmo ajuste do painel, em Meus Dados) ----------

    /** {zones: [{name, lat, lon, radiusM}], max, minRadiusM, maxRadiusM, here: {lat, lon} | null} */
    @JavascriptInterface
    fun getPrivacyZones(): String {
        val fix = TelemetryHub.state.value.gps?.takeIf { System.currentTimeMillis() - it.timestamp < HERE_MAX_AGE_MS }
        return JSONObject()
            .put("zones", JSONArray(PrivacyZones.encode(AppSettings.privacyZones(activity))))
            .put("max", PrivacyZones.MAX_ZONES)
            .put("minRadiusM", PrivacyZones.MIN_RADIUS_M)
            .put("maxRadiusM", PrivacyZones.MAX_RADIUS_M)
            .put("here", fix?.let { JSONObject().put("lat", it.latitude).put("lon", it.longitude) } ?: JSONObject.NULL)
            .toString()
    }

    /** Lista inteira de zonas (JSON) → "ok" ou o problema em texto. */
    @JavascriptInterface
    fun setPrivacyZones(json: String): String = try {
        val zones = JSONArray(json).let { a ->
            (0 until a.length()).map { i ->
                val o = a.getJSONObject(i)
                PrivacyZone(o.optString("name"), o.getDouble("lat"), o.getDouble("lon"), o.getInt("radiusM"))
            }
        }
        val clean = PrivacyZones.normalize(zones)
        PrivacyZones.problem(clean) ?: run {
            AppSettings.setPrivacyZones(activity, clean)
            "ok"
        }
    } catch (_: Exception) {
        "请检查区域中心和半径。"
    }

    private companion object {
        /** "Usar minha posição atual" só com um fix recente do GPS. */
        const val HERE_MAX_AGE_MS = 2 * 60 * 1000L
    }
}
