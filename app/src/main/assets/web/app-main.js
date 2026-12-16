'use strict';
/* Ligações restantes e inicialização (carregado por último). Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
$('import-profile').addEventListener('click', () => {
  const res = parse(bridge.importProfile($('profile-json').value), { ok: false, error: '响应无效' });
  const out = $('import-result');
  out.textContent = res.ok ? `配置档案“${res.id}”已导入。` : `错误：${res.error}`;
  out.style.color = res.ok ? 'var(--accent)' : 'var(--red)';
  if (res.ok) loadSettings();
});
$('trips').addEventListener('click', async (e) => {
  const sum = e.target.closest('[data-summary]');
  if (sum) { showTripSummary(sum); return; }
  const del = e.target.closest('[data-delete-trip]');
  if (del) {
    if (!confirm('删除此行程及其记录的遥测数据和故障？')) return;
    const res = await nativeAsync((id) => bridge.deleteTrip(id, Number(del.dataset.deleteTrip))).catch((err) => err.message);
    if (res !== 'ok') alert(res);
    loadHistory();
    return;
  }
  const btn = e.target.closest('[data-export]');
  if (!btn) return;
  btn.disabled = true;
  const res = await nativeAsync((id) => bridge.exportTrip(id, Number(btn.dataset.trip), btn.dataset.export)).catch((err) => err.message);
  btn.disabled = false;
  if (res !== 'ok') alert(res);
});
// Um .zip com o CSV de cada viagem do veículo e o GPX das que têm GPS, no menu de compartilhamento.
$('export-history').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  btn.textContent = '正在生成…';
  const res = await nativeAsync((id) => bridge.exportAllTrips(id)).catch((err) => err.message);
  btn.disabled = false;
  btn.textContent = '导出全部（.zip）';
  if (res !== 'ok') alert(res);
});
$('clear-history').addEventListener('click', async () => {
  if (!confirm('删除此车辆的行程、遥测数据和故障？此操作无法撤销。总计数据（km、油耗和校准）将保留。')) return;
  const res = await nativeAsync((id) => bridge.deleteAllHistory(id)).catch((err) => err.message);
  $('history-result').textContent = res === 'ok' ? '历史记录已删除。'
    : res === 'ok:keep' ? '历史记录已删除。进行中的行程已保留。' : res;
  loadHistory();
});
// Recomeço do zero: os totais guardados das viagens apagadas deixam de contar
$('clear-kept').addEventListener('click', async () => {
  if (!confirm('将所有已删除行程的保存总计清零？应用里程表、行车电脑分段、区间估算油耗和车速建议将只计入已录制的行程。如只需清零某一部分，请使用该部分的“清零”。此操作无法撤销。')) return;
  const res = await nativeAsync((id) => bridge.clearKeptHistory(id)).catch((err) => err.message);
  $('history-result').textContent = res === 'ok' ? '保存的总计已清零。' : res;
  loadKept();
});
$('notif-fix').addEventListener('click', () => bridge.openNotificationSettings());
$('bgloc-fix').addEventListener('click', () => bridge.requestBackgroundLocation());
$('ask-bgloc').addEventListener('click', () => bridge.requestBackgroundLocation());
$('open-app-settings').addEventListener('click', () => bridge.openAppSettings());
$('ask-permissions').addEventListener('click', () => bridge.requestPermissions());
$('toggle').addEventListener('click', () => {
  if (lastState && lastState.running) bridge.stopCapture(); else bridge.startCapture();
});
$('can-dialog-go').addEventListener('click', () => $('can-dialog').close());
// Sem resposta, o aviso fecha sozinho e a captura segue só com o OBD (o app continua tentando o ESP32)
let canDialogTimer = null;
function canDialogTick(left) {
  $('can-dialog-count').textContent = `将在 ${left} 秒后仅继续使用 OBD`;
  if (left <= 0) { $('can-dialog').close(); return; }
  canDialogTimer = setTimeout(() => canDialogTick(left - 1), 1000);
}
new MutationObserver(() => {
  clearTimeout(canDialogTimer);
  if (!$('can-dialog').open) return;
  $('can-dialog').style.setProperty('--dialog-ms', CAN_DIALOG_AUTO_S * 1000 + 'ms');
  canDialogTick(CAN_DIALOG_AUTO_S);
}).observe($('can-dialog'), { attributes: true, attributeFilter: ['open'] });
$('can-dialog-stop').addEventListener('click', () => {
  $('can-dialog').close();
  if (lastState && lastState.running) bridge.stopCapture();
});

setupGauge();
Dash.mount($('dash-host'));
Dash.setMeta(meta);
// Dinâmica: Zerar nível e Calibrar frente mexem só na orientação guardada no app (nada vai ao ESP32 nem ao carro)
Dash.setImuAction((kind) => bridge.imuCalibrate(kind) !== false);
// Tema, dia/noite e cor vão ao app, que os manda com a leitura ao vivo para o painel web seguir.
const sendDashPrefs = (p) => bridge.setDashPrefs(JSON.stringify(p));
Dash.onUserPrefs(sendDashPrefs);
// Dia e noite dos mostradores mudam o brilho da tela (Ajustes → Painel e alertas → Aparência)
Dash.onScheme(() => updateDashMode());
$('dash-night-dim').value = String(Dash.nightDim);
$('dash-night-dim').addEventListener('change', (e) => Dash.setNightDim(e.target.value));
$('dash-night-screen').value = String(nightScreen());
$('dash-night-screen').addEventListener('change', (e) => {
  try { localStorage.setItem(NIGHT_SCREEN_KEY, e.target.value); } catch (err) { /* vale até fechar o app */ }
  updateDashMode();
});
sendDashPrefs(Dash.prefs);
updateDashMode();
maybeWelcome();
// Manutenção vencida ou perto de vencer: faixa no alto ao abrir o app (no máximo a cada 12 h)
mtConferirAvisos('abrir').catch(() => {});
window.onTelemetry = onTelemetry;
// O app só envia o estado quando ele muda; com a captura parada, pede o atual ao abrir.
try { onTelemetry(JSON.parse(bridge.getState())); } catch (e) { /* pré-visualização sem estado */ }
// Firmware novo para a escuta CAN: pergunta uma vez ao abrir o app parado (espera outro aviso aberto fechar)
fwMaybeAsk();
