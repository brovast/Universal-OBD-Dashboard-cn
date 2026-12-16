package com.universal.obddashboard.can.ota

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.delay
import java.io.IOException

/**
 * Canal com o ESP32 durante a atualização: mandar bytes e receber as linhas que ele escreve. No app é o Bluetooth
 * ([BluetoothOtaLink]); nos testes, um ESP32 de mentira.
 */
interface OtaLink {
    /** @throws IOException se a conexão caiu */
    suspend fun send(data: ByteArray)

    /** Próxima linha recebida, sem o fim de linha; null se nada chegou em [timeoutMs]. @throws IOException se a conexão caiu */
    suspend fun nextLine(timeoutMs: Long): String?
}

/** Falha da atualização, com a mensagem para a tela. [espReason] é o motivo dado pelo ESP32 (`# ota erro motivo=...`). */
class OtaException(message: String, val espReason: String? = null) : Exception(message)

/**
 * Protocolo de atualização do firmware 2.6 pela conexão da escuta CAN:
 *
 * 1. o app manda `OTA <tamanho> <sha256> <assinatura>\n`;
 * 2. o ESP32 responde `# ota pronto bloco=4096`;
 * 3. o app manda blocos crus de min(bloco, restante) bytes e, depois de cada um, espera `# ota recebido=<total>`. Cada
 *    bloco sai em pedaços de [chunkBytes] com [chunkPauseMs] entre eles: a BluetoothSerial do pacote esp32 3.0.7 guarda
 *    o que chega numa fila de 512 bytes e descarta o que não cabe, sem avisar. Com o bloco de 4 KB de uma vez, alguns
 *    bytes se perdiam e o ESP32 ficava esperando o resto (a primeira atualização real, 2.7 → 2.8, parou no terceiro bloco);

 * 4. no fim, o ESP32 confere o SHA-256 e a assinatura: `# ota verificado` e `# ota reiniciando` (a conexão cai);
 * 5. qualquer falha vem como `# ota erro motivo=<...>`: a versão antiga continua intacta.
 *
 * Cada resposta tem [responseTimeoutMs]; sem ela, desiste (o ESP32 também desiste sozinho depois de 15 s sem bytes).
 * Linhas que não começam por "# ota " (restos da escuta) são ignoradas.
 */
class OtaProtocol(
    private val link: OtaLink,
    private val responseTimeoutMs: Long = RESPONSE_TIMEOUT_MS,
    private val clock: () -> Long = System::currentTimeMillis,
    private val chunkBytes: Int = CHUNK_BYTES,
    private val chunkPauseMs: Long = CHUNK_PAUSE_MS,
    private val pause: suspend (Long) -> Unit = { delay(it) },
) {
    /** Etapas do envio, para a tela. */
    enum class Step { HEADER, SENDING, VERIFYING, RESTARTING }

    /**
     * Envia [pkg] e volta quando o ESP32 avisou que vai reiniciar com a versão nova (ou a conexão caiu logo depois do
     * "verificado", que é o reinício).
     * @param onProgress etapa, bytes confirmados pelo ESP32 e o total
     * @throws OtaException com a mensagem para a tela
     */
    suspend fun send(pkg: FirmwarePackage, onProgress: (Step, Int, Int) -> Unit = { _, _, _ -> }) {
        val total = pkg.size
        onProgress(Step.HEADER, 0, total)
        io { link.send(pkg.header().toByteArray(Charsets.US_ASCII)) }
        val ready = expect("pronto")
        val block = READY.find(ready)?.groupValues?.get(1)?.toIntOrNull()?.takeIf { it in MIN_BLOCK..MAX_BLOCK } ?: MAX_BLOCK

        var sent = 0
        while (sent < total) {
            val n = minOf(block, total - sent)
            val end = sent + n
            var off = sent
            while (off < end) {
                val m = minOf(chunkBytes, end - off)
                io { link.send(pkg.bytes.copyOfRange(off, off + m)) }
                off += m
                if (off < end) pause(chunkPauseMs)
            }
            sent = end
            val ack = expect("recebido")
            val got = RECEIVED.find(ack)?.groupValues?.get(1)?.toLongOrNull()
            if (got != sent.toLong()) throw OtaException("ESP32 收到了顺序错误的数据片段。请重试；当前版本仍保持不变。")
            onProgress(Step.SENDING, sent, total)
        }

        onProgress(Step.VERIFYING, total, total)
        expect("verificado")
        onProgress(Step.RESTARTING, total, total)
        // O "reiniciando" pode não chegar: o ESP32 reinicia logo e a conexão cai. Com o "verificado", já está gravado.
        try {
            expect("reiniciando")
        } catch (e: OtaException) {
            if (e.espReason != null) throw e
        }
    }

    /** Espera a próxima resposta "# ota <word>...", tratando o erro do ESP32, o tempo-limite e a queda da conexão. */
    private suspend fun expect(word: String): String {
        val deadline = clock() + responseTimeoutMs
        while (true) {
            val left = deadline - clock()
            if (left <= 0) throw timeout(word)
            val line = io { link.nextLine(left) }?.trim() ?: throw timeout(word)
            if (!line.startsWith(PREFIX)) continue
            ERROR.find(line)?.let { m -> val r = m.groupValues[1]; throw OtaException(reasonMessage(r), r) }
            if (line.removePrefix(PREFIX).startsWith(word)) return line
        }
    }

    private fun timeout(word: String) = OtaException(
        if (word == "pronto") "ESP32 未响应更新请求。当前版本仍保持不变。"
        else "ESP32 在写入过程中停止响应。当前版本仍保持不变。",
    )

    private suspend fun <T> io(block: suspend () -> T): T = try {
        block()
    } catch (e: CancellationException) {
        throw e
    } catch (e: IOException) {
        throw OtaException("写入过程中与 ESP32 的连接已断开。当前版本仍保持不变；请靠近车辆后重试。")
    }

    companion object {
        const val RESPONSE_TIMEOUT_MS = 15_000L
        const val MAX_BLOCK = 4096

        /** Pedaço de cada envio e a pausa entre eles: no máximo ~256 bytes na fila de 512 do ESP32 (~25 KB/s, ~1 min). */
        const val CHUNK_BYTES = 256
        const val CHUNK_PAUSE_MS = 10L
        private const val MIN_BLOCK = 256
        private const val PREFIX = "# ota "
        private val READY = Regex("\\bbloco=(\\d+)")
        private val RECEIVED = Regex("\\brecebido=(\\d+)")
        private val ERROR = Regex("^# ota erro motivo=(\\w+)")

        /** Mensagem da tela para o motivo dado pelo ESP32. */
        fun reasonMessage(reason: String): String = when (reason) {
            "cabecalho" -> "ESP32 无法理解更新请求。"
            "tamanho" -> "固件对于 ESP32 过大。"
            "particao" -> "ESP32 找不到写入新版本的位置。"
            "gravacao" -> "写入 ESP32 内存失败。"
            "tempo" -> "ESP32 等待数据超时。"
            "sha" -> "收到的固件已损坏（SHA-256 不匹配）。"
            "assinatura" -> "固件签名不匹配：ESP32 拒绝了写入。"
            "imagem" -> "ESP32 拒绝了镜像：不是有效的固件。"
            "ocupado" -> "ESP32 已在接收更新。"
            else -> "ESP32 拒绝了更新（$reason）。"
        } + " 当前版本仍保持不变。"
    }
}
