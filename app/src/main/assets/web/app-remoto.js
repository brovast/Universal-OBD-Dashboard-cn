'use strict';
/* Telemetria remota: pareamento com o servidor e envio. Textos vindos de fora só via textContent. */
async function remoteRefresh() {
  const s = parse(await nativeAsync((id) => bridge.getRemoteStatus(id)), { paired: false });
  $('remote-paired').hidden = !s.paired;
  $('remote-pair').hidden = s.paired;
  $('remote-url').value = s.baseUrl || $('remote-url').value;
  $('remote-install').textContent = s.installationId || '';
  $('remote-enabled').checked = !!s.enabled;
  $('remote-gps').checked = !!s.sendGps;
  $('remote-name').textContent = s.deviceName || '本手机';
  $('remote-server').textContent = s.baseUrl || '';
  $('remote-pending').textContent = fmt(s.pending || 0);
  $('remote-last').textContent = s.lastSentAt ? new Date(s.lastSentAt).toLocaleString('pt-BR') : '尚未';
  remoteMessage(s.lastError || '', !!s.lastError);
}

function remoteMessage(text, isError) {
  $('remote-result').textContent = text;
  $('remote-result').style.color = isError ? 'var(--danger, #e5484d)' : '';
}

$('remote-pair-btn').addEventListener('click', async () => {
  remoteMessage('正在配对…', false);
  const payload = JSON.stringify({ baseUrl: $('remote-url').value, code: $('remote-code').value });
  const r = parse(await nativeAsync((id) => bridge.remotePair(id, payload)), { ok: false, error: '响应无效' });
  if (!r.ok) { remoteMessage(r.error, true); return; }
  $('remote-code').value = '';
  await remoteRefresh();
  remoteMessage('已配对。将在下次采集时开始发送。', false);
  toast('已配对。将在下次采集时开始发送。');
});

function remoteSaveOptions() {
  okOrToast(bridge.remoteSave(JSON.stringify({ enabled: $('remote-enabled').checked, sendGps: $('remote-gps').checked })), '远程遥测已保存。');
}
$('remote-enabled').addEventListener('change', remoteSaveOptions);
$('remote-gps').addEventListener('change', remoteSaveOptions);

$('remote-send').addEventListener('click', async () => {
  remoteMessage('正在发送…', false);
  const r = parse(await nativeAsync((id) => bridge.remoteSendNow(id)), {});
  await remoteRefresh();
  remoteMessage(r.message || '', false);
  toast(r.message || '');
});

$('remote-unpair').addEventListener('click', () => {
  if (!confirm('停止发送并解除此车辆的配对？')) return;
  okOrToast(bridge.remoteUnpair(), '配对已解除。');
  remoteRefresh();
});

remoteRefresh();
