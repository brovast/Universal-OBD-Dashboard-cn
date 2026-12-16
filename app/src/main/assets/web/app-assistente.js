'use strict';
/* Assistente IA: configuração, falhas, viagens e perguntas. Os arquivos app-*.js compartilham o escopo global e são carregados em ordem (index.html). */
/* ---------------------------------------------------------------- Assistente IA */
let ai = parse(bridge.getAiSettings(), {});
let lastDtcKey = null;
let aiPending = null; // {id, req}
const aiReady = () => !!ai.ready;

function loadAiSettings() {
  ai = parse(bridge.getAiSettings(), {});
  const sel = $('ai-provider');
  sel.innerHTML = html`${(ai.providers || []).map((p) => html`<option value="${p.id}">${p.label}</option>`)}`;
  sel.value = ai.provider;
  $('ai-enabled').checked = !!ai.enabled;
  $('ai-url').value = ai.baseUrl || '';
  $('ai-model').value = ai.model || '';
  $('ai-key').value = '';
  $('ai-key').placeholder = ai.keyMasked ? '已保存：' + ai.keyMasked : '粘贴服务商密钥';
  $('ai-model-list-wrap').hidden = true;
  aiHint();
  lastDtcKey = null;
}

function aiHint() {
  const p = (ai.providers || []).find((x) => x.id === $('ai-provider').value) || {};
  $('ai-model').placeholder = p.modelHint ? '例如：' + p.modelHint : '模型名称';
  $('ai-url').readOnly = p.id !== 'CUSTOM';
}

$('ai-provider').addEventListener('change', () => {
  const p = (ai.providers || []).find((x) => x.id === $('ai-provider').value) || {};
  if (p.id !== 'CUSTOM') $('ai-url').value = p.baseUrl;
  $('ai-model-list-wrap').hidden = true; // a lista era do provedor anterior
  aiHint();
});

/* Busca na conta do provedor os modelos que a chave pode usar; escolher na lista preenche o campo Modelo. */
$('ai-models-btn').addEventListener('click', async () => {
  const btn = $('ai-models-btn');
  const out = $('ai-result');
  btn.disabled = true;
  out.textContent = '正在获取模型列表…';
  out.style.color = '';
  const json = JSON.stringify({ baseUrl: $('ai-url').value.trim(), apiKey: $('ai-key').value.trim() });
  const r = parse(await nativeAsync((id) => bridge.aiListModels(id, json)).catch(() => null), { ok: false, error: '响应无效' });
  btn.disabled = false;
  if (!r.ok || !r.models.length) {
    out.textContent = r.ok ? '服务商未返回任何文本模型。请在“模型”字段中输入名称。' : '错误：' + r.error;
    out.style.color = 'var(--red)';
    return;
  }
  const cur = $('ai-model').value.trim();
  $('ai-model-list').innerHTML = html`<option value="">选择模型…</option>${r.models.map((m) => html`<option value="${m}">${m}</option>`)}`;
  $('ai-model-list').value = r.models.includes(cur) ? cur : '';
  $('ai-model-list-wrap').hidden = false;
  out.textContent = `找到 ${r.models.length} 个模型。请在列表中选择并点击“保存”。`;
});
$('ai-model-list').addEventListener('change', (e) => { if (e.target.value) $('ai-model').value = e.target.value; });

function aiSave(extra) {
  const res = bridge.saveAiSettings(JSON.stringify(Object.assign({
    enabled: $('ai-enabled').checked, provider: $('ai-provider').value, baseUrl: $('ai-url').value.trim(),
    model: $('ai-model').value.trim(), apiKey: $('ai-key').value.trim(),
  }, extra || {})));
  $('ai-result').textContent = res === 'ok' ? '已保存。' : res;
  okOrToast(res, 'AI 设置已保存。');
  $('ai-result').style.color = res === 'ok' ? 'var(--accent)' : 'var(--red)';
  if (res === 'ok') loadAiSettings();
  return res === 'ok';
}
$('ai-save').addEventListener('click', () => aiSave());
$('ai-clear').addEventListener('click', () => { if (confirm('移除此手机上的 API 密钥？')) aiSave({ clearKey: true, apiKey: '' }); });
$('ai-test').addEventListener('click', () => {
  if (!aiSave()) return;
  $('ai-result').textContent = '正在测试…';
  $('ai-result').style.color = '';
  aiPending = { id: 'test-' + Date.now() };
  bridge.aiTest(aiPending.id);
});

/** Texto simples da resposta, com **negrito** do Markdown. */
// Escapa tudo e só depois converte **negrito**: a resposta da IA nunca vira marcação própria.
const aiFormat = (t) => html`${String(t == null ? '' : t)}`.s.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s*/gm, '');
const aiHtml = (t) => { const h = html``; h.s = aiFormat(t); return h; };

/* Um painel para os três usos: explicar falha ("dtc"), analisar viagem ("trip") e conversa ("ask").
   Antes do primeiro envio de cada tipo, mostra o texto exato e espera o "Enviar". */
let aiFlow = null;            // {kind, title, preview(id), send(id), saved(id)}
const aiChat = { turns: [], question: '' };
const aiConsented = (k) => (ai.consents || []).includes(k);

async function aiOpen(flow) {
  aiFlow = flow;
  aiPending = null;
  $('ai-panel').hidden = false;
  $('ai-title').textContent = flow.title;
  $('ai-answer').textContent = '';
  $('ai-status').textContent = '';
  $('ai-consent').hidden = true;
  $('ai-sent').hidden = true;
  $('ai-chat').hidden = flow.kind !== 'ask';
  $('ai-saved').hidden = true;
  const p = (ai.providers || []).find((x) => x.id === ai.provider) || {};
  $('ai-provider-name').textContent = (p.label || '服务商') + (ai.model ? ' · ' + ai.model : '');
  if (flow.kind === 'ask') { aiRenderChat(); $('ai-question').focus(); return; }
  const saved = flow.saved ? parse(await nativeAsync(flow.saved).catch(() => null), null) : null;
  if (aiFlow !== flow) return; // painel fechado ou trocado enquanto consultava
  if (saved && saved.text) {
    // Resposta guardada: mostra sem consultar (e sem gastar créditos) até pedir de novo
    $('ai-answer').innerHTML = html`${aiHtml(saved.text)}`;
    $('ai-saved-info').textContent = `回答时间：${dt(saved.createdAt)}${saved.model ? ' · ' + saved.model : ''}。`;
    $('ai-saved').hidden = false;
    return;
  }
  aiStart();
}

$('ai-again').addEventListener('click', () => { $('ai-saved').hidden = true; $('ai-answer').textContent = ''; aiStart(); });

async function aiStart() {
  const flow = aiFlow;
  $('ai-status').textContent = '正在准备…';
  $('ai-ask').disabled = true; // a pergunta não sai duas vezes enquanto o texto é montado
  const preview = parse(await nativeAsync(flow.preview).catch(() => null), { ok: false, error: '响应无效' });
  $('ai-ask').disabled = false;
  if (aiFlow !== flow) return; // painel fechado ou trocado enquanto montava o texto
  $('ai-status').textContent = '';
  if (!preview.ok) { aiShowError(preview.error); return; }
  $('ai-sent-text').textContent = preview.text;
  $('ai-sent').hidden = false;
  if (!aiConsented(aiFlow.kind)) {
    $('ai-sent-label').textContent = '将要发送的内容';
    $('ai-consent').hidden = false;
    $('ai-sent').open = true;
    return;
  }
  aiDispatch();
}

function aiDispatch() {
  $('ai-consent').hidden = true;
  $('ai-sent').open = false;
  $('ai-sent-label').textContent = '已发送的内容';
  $('ai-status').textContent = '正在查询…';
  if (aiFlow.kind === 'ask') aiRenderChat(true); else $('ai-answer').textContent = '正在咨询 AI…';
  aiPending = { id: aiFlow.kind + '-' + Date.now() };
  aiFlow.send(aiPending.id);
}

function aiShowError(msg) {
  $('ai-status').textContent = '错误';
  if (aiFlow && aiFlow.kind === 'ask') { aiRenderChat(false, msg); return; }
  $('ai-answer').textContent = '无法查询：' + msg;
}

function aiRenderChat(waiting, error) {
  const box = $('ai-turns');
  box.innerHTML = aiChat.turns.length || waiting ? '' : '<p class="muted small">可以询问油耗、费用、行程或故障。AI 会收到车辆历史记录的摘要。</p>';
  // Texto comum entra escapado; só a resposta da IA passa por aiHtml (escapa e marca o negrito).
  const add = (cls, content) => { const d = document.createElement('div'); d.className = 'ai-turn ' + cls; d.innerHTML = html`${content}`; box.appendChild(d); };
  aiChat.turns.forEach((t) => add(t.role, t.role === 'user' ? t.content : aiHtml(t.content)));
  if (waiting) { add('user', aiChat.question); add('assistant muted', '正在咨询 AI…'); }
  if (error) add('error', '无法查询：' + error);
  $('ai-ask').disabled = !!waiting;
  $('ai-suggestions').hidden = aiChat.turns.length > 0 || !!waiting;
  box.lastElementChild && box.lastElementChild.scrollIntoView({ block: 'end' });
}

function explainDtc(req) {
  const json = JSON.stringify(req);
  aiOpen({ kind: 'dtc', title: '故障 ' + req.code, preview: (id) => bridge.aiPreviewDtc(id, json), send: (id) => bridge.aiExplainDtc(id, json),
    saved: (id) => bridge.aiSavedAnswer(id, 'dtc', String(req.code).toUpperCase()) });
}

function analyzeTrip(t) {
  aiOpen({ kind: 'trip', title: '行程 ' + dt(t.startTime), preview: (id) => bridge.aiPreviewTrip(id, t.id), send: (id) => bridge.aiAnalyzeTrip(id, t.id),
    saved: (id) => bridge.aiSavedAnswer(id, 'trip', String(t.id)) });
}

const AI_SUGGESTIONS = ['这个月我花了多少燃油费？', '为什么各次行程的油耗不一样？', '我的车用乙醇燃料划算吗？', '有没有哪次行程显示发动机可能有问题？'];

function openAsk() {
  aiOpen({
    kind: 'ask', title: '向 AI 提问',
    preview: (id) => bridge.aiPreviewAsk(id, aiChat.question, JSON.stringify(aiChat.turns)),
    send: (id) => bridge.aiAsk(id, aiChat.question, JSON.stringify(aiChat.turns)),
  });
}

$('ai-ask').addEventListener('click', () => {
  const q = $('ai-question').value.trim();
  if (!q || aiPending) return;
  aiChat.question = q;
  aiStart();
});
$('ai-question').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('ai-ask').click(); } });
$('ai-new').addEventListener('click', () => { aiChat.turns = []; aiChat.question = ''; $('ai-question').value = ''; $('ai-sent').hidden = true; aiRenderChat(); });
$('ai-suggestions').innerHTML = html`${AI_SUGGESTIONS.map((q) => html`<button class="btn btn-small" type="button">${q}</button>`)}`;
$('ai-suggestions').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('ai-question').value = b.textContent; $('ai-question').focus(); } });
$('ask-ai').addEventListener('click', openAsk);

$('ai-send').addEventListener('click', () => {
  if (!aiFlow) return;
  bridge.setAiConsent(aiFlow.kind);
  ai.consents = [...(ai.consents || []), aiFlow.kind];
  aiDispatch();
});
const aiClose = () => { $('ai-panel').hidden = true; aiPending = null; aiFlow = null; };
$('ai-cancel').addEventListener('click', () => { if (aiFlow && aiFlow.kind === 'ask') { $('ai-consent').hidden = true; $('ai-sent').hidden = true; } else aiClose(); });
$('ai-close').addEventListener('click', aiClose);

window.onAiResult = (r) => {
  if (!aiPending || r.id !== aiPending.id) return; // resposta de um pedido já fechado
  aiPending = null;
  if (r.id.startsWith('test-')) {
    $('ai-result').textContent = r.ok ? '连接正常：' + r.text : '失败：' + r.error;
    $('ai-result').style.color = r.ok ? 'var(--accent)' : 'var(--red)';
    return;
  }
  if (!r.ok) { aiShowError(r.error); return; }
  $('ai-status').textContent = '';
  if (aiFlow && aiFlow.kind === 'ask') {
    aiChat.turns.push({ role: 'user', content: aiChat.question }, { role: 'assistant', content: r.text });
    aiChat.question = '';
    $('ai-question').value = '';
    aiRenderChat();
  } else {
    $('ai-answer').innerHTML = html`${aiHtml(r.text)}`;
  }
};

function renderPermissions(p) {
  const items = Object.entries(p).map(([k, v]) => html`<div>${mark(v ? 'ok' : 'bad')} ${k}</div>`);
  $('permissions').innerHTML = html`${items.length ? items : html`<span class="muted">--</span>`}`;
}
window.onPermissions = renderPermissions;

$('profile-select').addEventListener('change', (e) => {
  const res = bridge.selectProfile(e.target.value);
  if (res !== 'ok') { alert(res); return; }
  toast('已为此车辆保存该车型的配置档案。');
  meta = parse(bridge.getProfileMeta(), meta);
  setupGauge();
  Dash.setMeta(meta);
  loadSettings();
  if (lastState && lastState.running) alert('新配置档案将在下次采集时生效。');
});
/* Lista em vez de controle deslizante: arrastar a página não muda o % sem querer. */
function setEthanolSelect(pct) {
  const sel = $('ethanol');
  const v = Math.round(pct);
  const values = [...new Set([...Array(21).keys()].map((i) => i * 5).concat(v))].sort((a, b) => a - b);
  sel.innerHTML = html`${values.map((x) => html`<option value="${x}">${x}%${x === 0 ? '（纯汽油）' : x === 100 ? '（纯乙醇燃料）' : ''}</option>`)}`;
  sel.value = String(v);
}
$('ethanol').addEventListener('change', (e) => { bridge.setEthanolPercent(Number(e.target.value)); toast('油箱乙醇比例已保存。'); });
$('gasoline-ethanol').addEventListener('change', (e) => {
  const raw = String(e.target.value).trim();
  const v = raw === '' ? NaN : Number(raw.replace(',', '.'));
  if (raw !== '' && !(v >= 0 && v <= 40)) { toast('请输入 0 到 40% 之间的数值。', true); return; }
  bridge.setGasolineEthanolPercent(v);
  // A referência do Inmetro da gasolina depende do teor: relê os metadados e redesenha
  meta = parse(bridge.getProfileMeta(), meta);
  if (typeof renderReference === 'function') renderReference();
  toast(raw === '' ? '普通汽油恢复为配置档案中的乙醇含量（下次采集时生效）。' : `普通汽油乙醇含量设为 ${fmt(v, 0)}%（下次采集时生效）。`);
});
$('save-fuel').addEventListener('click', () => {
  const v = parseFloat(String($('fuel-level').value).replace(',', '.'));
  if (Number.isNaN(v)) { toast('请输入油箱液位（升）。', true); return; }
  bridge.setFuelLevel(v);
  toast(`油箱液位已保存：${fmt(v, 1)} L。`);
});
$('tank-full').addEventListener('click', () => {
  const cap = bridge.markTankFull();
  if (cap > 0) { $('fuel-level').value = cap.toFixed(1); toast(`油箱已加满：${fmt(cap, 1)} L。`); } else toast('该配置档案未提供油箱容量。', true);
});
