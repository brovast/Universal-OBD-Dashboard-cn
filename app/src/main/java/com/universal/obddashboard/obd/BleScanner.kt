package com.universal.obddashboard.obd

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothManager
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.delay
import java.io.IOException

/**
 * Ajustes → Conexões → Procurar adaptador BLE: escuta por alguns segundos os anúncios BLE por perto e devolve os
 * aparelhos com nome (os adaptadores OBD BLE anunciam um, como "OBDII", "IOS-Vlink" ou "VEEPEAK"). Só escuta anúncios:
 * não conecta a nada.
 */
class BleScanner(private val context: Context) {
    data class Found(val name: String, val address: String, val rssi: Int)

    /** Permissão que falta para buscar (Android 12+: aparelhos por perto; antes: localização); null se nenhuma. */
    fun missingPermission(): String? {
        val p = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) Manifest.permission.BLUETOOTH_SCAN else Manifest.permission.ACCESS_FINE_LOCATION
        return p.takeIf { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }
    }

    /** @throws IOException com a mensagem para a tela (sem permissão, Bluetooth desligado, busca recusada) */
    @SuppressLint("MissingPermission")
    suspend fun scan(durationMs: Long = SCAN_MS): List<Found> {
        if (missingPermission() != null) throw IOException("请允许“附近的设备”权限（Android 11 及更早版本为位置权限）以搜索 BLE 适配器。")
        val bt = context.getSystemService(BluetoothManager::class.java)?.adapter ?: throw IOException("此手机不支持蓝牙。")
        if (!bt.isEnabled) throw IOException("请打开手机的蓝牙。")
        val scanner = bt.bluetoothLeScanner ?: throw IOException("此手机不支持搜索 BLE 设备。")
        val found = LinkedHashMap<String, Found>()
        var failed: Int? = null
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) = add(result)
            override fun onBatchScanResults(results: MutableList<ScanResult>) = results.forEach(::add)
            override fun onScanFailed(errorCode: Int) {
                failed = errorCode
            }

            private fun add(r: ScanResult) {
                val name = r.scanRecord?.deviceName?.trim()?.takeIf { it.isNotEmpty() }
                    ?: try { r.device.name?.trim()?.takeIf { it.isNotEmpty() } } catch (_: SecurityException) { null }
                    ?: return
                synchronized(found) { found[r.device.address] = Found(name, r.device.address, r.rssi) }
            }
        }
        val settings = ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build()
        try {
            scanner.startScan(null, settings, cb)
            delay(durationMs)
        } catch (e: SecurityException) {
            throw IOException("请允许“附近的设备”权限以搜索 BLE 适配器。")
        } finally {
            try {
                scanner.stopScan(cb)
            } catch (_: Exception) {
            }
        }
        failed?.let { throw IOException("Android 拒绝了 BLE 搜索（代码 $it）。请关闭并重新打开蓝牙后重试。") }
        return synchronized(found) { found.values.sortedByDescending { it.rssi } }
    }

    companion object {
        const val SCAN_MS = 8_000L
    }
}
