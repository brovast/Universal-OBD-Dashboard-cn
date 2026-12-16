'use strict';
/* Senha do Bluetooth da escuta CAN (firmware 2.7 ou mais novo), no cartão Ajustes → Conexões → Escuta CAN: a situação
   (de fábrica, própria, recusada), a troca pela conexão da escuta em andamento (só com a senha aceita) e a senha que o
   app usa. A tela nunca recebe a senha guardada; a ponte (AndroidFirmware) confere o formato de novo. */
const SENHA_MIN = 4;
const SENHA_MAX = 16;

let senhaStatus = null;
let senhaChave = '';
let senhaBusy = false;

/** Problema da senha digitada (as mesmas mensagens do app nativo); null se serve. */
function senhaProblema(v) {
  if (!v) return '请输入密码。';
  if (v.length < SENHA_MIN) return `密码至少需要 ${SENHA_MIN} 个字符。`;
  if (v.length > SENHA_MAX) return `密码最多 ${SENHA_MAX} 个字符。`;
  if (!/^[A-Za-z0-9]+$/.test(v)) return '只能使用不带重音的字母和数字（不含空格和符号）。';
  return null;
}

/** Situação: [tipo da marca (ok, warn, bad, wait), texto]. */
function senhaSituacao(s) {
  if (s.estado === 'recusada') return ['bad', 'ESP32 拒绝了密码。请输入监听的蓝牙密码。'];
  if (s.estado === 'espera') {
    return ['bad', s.esperaS > 0
      ? `密码错误次数过多：ESP32 将在 ${s.esperaS} s 内拒绝新的尝试。请核对监听的蓝牙密码。`
      : '密码错误次数过多：请核对监听的蓝牙密码后再重新连接。'];
  }
  if (s.padrao === true) return ['warn', '请修改蓝牙密码：当前仍为出厂密码（1234）。'];
  if (s.padrao === false) return ['ok', '自定义密码。'];
  if (s.estado === 'aceita') return ['ok', '密码已接受。'];
  return ['wait', '应用尚未确认 ESP32 是否需要密码：完成一次采集后显示（固件 2.7 或更高版本）。'];
}

/** Texto com a marca de estado na frente, sem HTML. */
function senhaTextoComMarca(el, kind, text) {
  const m = document.createElement('span');
  m.className = `st st-${kind}`;
  m.setAttribute('aria-hidden', 'true');
  el.replaceChildren(m, ' ' + text);
}

function renderSenhaCard() {
  const s = typeof bridge.getEscutaSenha === 'function' ? parse(bridge.getEscutaSenha(), null) : null;
  senhaStatus = s;
  const box = $('senha-box');
  box.hidden = !s;
  if (!s) return;
  const [kind, text] = senhaSituacao(s);
  senhaTextoComMarca($('senha-situacao'), kind, text);
  const recusada = s.estado === 'recusada' || s.estado === 'espera';
  $('senha-app').classList.toggle('fw-attention', recusada);
  $('senha-trocar').disabled = senhaBusy || !s.podeTrocar;
  $('senha-trocar-dica').hidden = !!s.podeTrocar;
}

/** Chamado a cada estado do app (app-painel.js): a escuta conectou, a senha foi aceita ou recusada. */
function senhaOnState(s) {
  const i = s.canInfo || {};
  const chave = [s.running, s.canLink, i.senhaEstado, i.senhaPadrao].join('|');
  if (chave === senhaChave) return;
  senhaChave = chave;
  if (!$('can-card').hidden) renderSenhaCard();
}

$('senha-app-salvar').addEventListener('click', () => {
  const input = $('senha-app');
  const v = input.value;
  const problema = senhaProblema(v);
  if (problema) { $('senha-msg').textContent = problema; toast(problema, true); return; }
  const r = parse(bridge.setEscutaSenhaApp(v), { ok: false, mensagem: '应用响应无效。' });
  $('senha-msg').textContent = r.mensagem || '';
  toast(r.mensagem, !r.ok);
  if (r.ok) input.value = '';
  renderSenhaCard();
});

$('senha-trocar').addEventListener('click', () => {
  const s = parse(bridge.getEscutaSenha(), null);
  if (!s || !s.podeTrocar) { toast('要修改密码，监听必须已连接且密码已被接受。', true); renderSenhaCard(); return; }
  $('senha-nova').value = '';
  $('senha-repetir').value = '';
  $('senha-dialog-msg').textContent = '';
  $('senha-dialog-ok').disabled = false;
  if (typeof $('senha-dialog').showModal === 'function') $('senha-dialog').showModal();
  $('senha-nova').focus();
});

$('senha-dialog-cancelar').addEventListener('click', () => $('senha-dialog').close());

$('senha-dialog-ok').addEventListener('click', async () => {
  const nova = $('senha-nova').value;
  const repetida = $('senha-repetir').value;
  const problema = senhaProblema(nova) || (nova !== repetida ? '两次输入的密码不一致。' : null);
  const msg = $('senha-dialog-msg');
  if (problema) { msg.textContent = problema; return; }
  senhaBusy = true;
  $('senha-dialog-ok').disabled = true;
  msg.textContent = '正在将新密码发送到 ESP32…';
  const raw = await nativeAsync((id) => bridge.trocarEscutaSenha(id, nova, repetida))
    .catch((e) => JSON.stringify({ ok: false, mensagem: e.message }));
  const r = parse(raw, { ok: false, mensagem: '应用响应无效。' });
  senhaBusy = false;
  $('senha-dialog-ok').disabled = false;
  if (r.ok) {
    $('senha-dialog').close();
    $('senha-msg').textContent = r.mensagem || '';
  } else {
    msg.textContent = r.mensagem || '密码未修改。';
  }
  toast(r.mensagem, !r.ok);
  renderSenhaCard();
});

// Fechar o diálogo apaga o que foi digitado
$('senha-dialog').addEventListener('close', () => {
  $('senha-nova').value = '';
  $('senha-repetir').value = '';
});
