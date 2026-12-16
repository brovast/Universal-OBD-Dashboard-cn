import { ApiError, message } from '../../shared/errors.js';
import { pageParam, pagerFor } from '../../shared/pagination.js';
import { requireUuid } from '../devices/routes.js';

/** Ações da auditoria em português claro, com ícone e cor (tom do Bootstrap). Código desconhecido aparece como veio. */
const AUDIT = {
  login: ['登录', 'fa-right-to-bracket', 'success'],
  login_passkey: ['通行密钥（Passkey）登录', 'fa-fingerprint', 'success'],
  login_recusado: ['登录被拒绝', 'fa-ban', 'danger'],
  codigo_2fa_recusado: ['2FA 验证码被拒绝', 'fa-ban', 'danger'],
  codigo_recuperacao_usado: ['使用了恢复代码', 'fa-key', 'warning'],
  '2fa_ativado': ['2FA 已开启', 'fa-shield-halved', 'success'],
  '2fa_trocado': ['已更换身份验证器应用', 'fa-mobile-screen-button', 'info'],
  reautenticacao: ['敏感操作已确认密码', 'fa-user-shield', 'info'],
  reautenticacao_recusada: ['密码确认被拒绝', 'fa-user-shield', 'danger'],
  passkey_adicionada: ['通行密钥（Passkey）已添加', 'fa-fingerprint', 'success'],
  passkey_removida: ['通行密钥（Passkey）已移除', 'fa-fingerprint', 'warning'],
  '2fa_desativado': ['2FA 已关闭', 'fa-shield', 'warning'],
  '2fa_admins_obrigatorio': ['账户所有者必须启用 2FA', 'fa-shield-halved', 'success'],
  '2fa_admins_opcional': ['账户所有者可选启用 2FA', 'fa-shield', 'warning'],
  senha_alterada: ['密码已更改', 'fa-key', 'primary'],
  senha_redefinida: ['密码已重置', 'fa-key', 'primary'],
  redefinicao_pedida: ['已请求重置密码', 'fa-envelope', 'secondary'],
  troca_email_pedida: ['已请求更换邮箱', 'fa-envelope', 'secondary'],
  email_confirmado: ['邮箱已确认', 'fa-envelope-circle-check', 'success'],
  sessao_encerrada: ['会话已结束', 'fa-right-from-bracket', 'secondary'],
  sessoes_encerradas: ['其他会话已结束', 'fa-right-from-bracket', 'secondary'],
  cadastro: ['通过网站注册', 'fa-user-plus', 'primary'],
  cadastro_aberto: ['公开注册已开启', 'fa-lock-open', 'warning'],
  cadastro_fechado: ['公开注册已关闭', 'fa-lock', 'secondary'],
  admin_inicial_criado: ['初始 Super Admin 已创建', 'fa-user-shield', 'primary'],
  usuario_criado: ['用户已创建', 'fa-user-plus', 'primary'],
  usuario_ativado: ['用户已激活', 'fa-user-check', 'success'],
  usuario_desativado: ['用户已停用', 'fa-user-slash', 'warning'],
  usuario_excluido: ['用户已删除', 'fa-user-xmark', 'danger'],
  conta_excluida: ['账户已删除', 'fa-user-xmark', 'danger'],
  personificacao_iniciada: ['支持模式已开启', 'fa-user-secret', 'warning'],
  personificacao_encerrada: ['支持模式已结束', 'fa-user-secret', 'secondary'],
  dispositivo_criado: ['设备已创建', 'fa-mobile-screen', 'primary'],
  dispositivo_pareado: ['设备已配对', 'fa-link', 'success'],
  codigo_pareamento_gerado: ['新配对码', 'fa-qrcode', 'primary'],
  pareamento_recusado: ['配对被拒绝', 'fa-ban', 'danger'],
  dispositivo_revogado: ['设备已吊销', 'fa-link-slash', 'warning'],
  dispositivo_excluido: ['设备已删除', 'fa-trash', 'danger'],
  mapa_pedido: ['已请求地图', 'fa-map', 'primary'],
  mecanico_alterado: ['维修工已修改', 'fa-screwdriver-wrench', 'primary'],
  link_oficina_criado: ['维修厂链接已创建', 'fa-link', 'warning'],
  link_oficina_cancelado: ['维修厂链接已取消', 'fa-link-slash', 'secondary'],
  link_oficina_aberto: ['维修厂链接已打开', 'fa-screwdriver-wrench', 'info'],
  mapa_excluido: ['地图已删除', 'fa-map', 'warning'],
};
const auditView = (row) => {
  const [label, icon, tone] = AUDIT[row.action] ?? [row.action, 'fa-circle-info', 'secondary'];
  return { ...row, label, icon, tone };
};

/** Tamanho legível (1,2 GB; 840 MB). */
export function tamanho(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return null;
  const un = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < un.length - 1) { v /= 1024; i += 1; }
  return `${v.toLocaleString('pt-BR', { maximumFractionDigits: v < 10 && i > 0 ? 1 : 0 })} ${un[i]}`;
}

const MAPAS = ['base', 'encaixe'];

/**
 * Campos do mecânico vindos do formulário: veículos marcados (um ou vários) e prazo em dias.
 * Na edição, "manter" não muda o prazo e vazio tira o prazo; na criação, vazio é sem prazo.
 */
export function mechanicFields(body, editing) {
  const raw = body.deviceIds;
  const deviceIds = (Array.isArray(raw) ? raw : raw ? [raw] : []).map(String);
  const out = { deviceIds };
  const days = String(body.accessDays ?? '');
  if (/^\d{1,3}$/.test(days)) out.accessDays = Number(days);
  else if (editing && days === '') out.accessDays = null;
  return out;
}

export default function adminRoutes(app, {
  api, cookieName, cookieOptions, requireAdmin, context,
}) {
  const adminView = async (request, reply, status = 200, extra = {}) => {
    const query = new URLSearchParams({ usersPage: pageParam(request, 'usuarios'), auditPage: pageParam(request, 'auditoria') });
    const data = await api(request, 'GET', `/internal/admin/overview?${query}`);
    const isSuper = request.user.role === 'superadmin';
    // Dono da conta: os veículos pareados e ativos, para marcar no mecânico.
    const ownDevices = isSuper ? [] : (await api(request, 'GET', '/internal/devices?pageSize=100')).devices
      .filter((d) => d.pairedAt && !d.revokedAt).map((d) => ({ id: d.id, name: d.name }));
    const mechanics = isSuper ? [] : (data.users ?? []).filter((u) => u.role === 'mechanic').map((u) => {
      const marked = new Set((u.mechanic_devices ?? []).map((d) => d.id));
      return {
        id: u.id, username: u.username, access_until: u.access_until,
        expired: Boolean(u.access_until) && new Date(u.access_until).getTime() <= Date.now(),
        devices: ownDevices.map((d) => ({ ...d, checked: marked.has(d.id) })),
      };
    });
    return reply.code(status).view('modules/admin/views/admin.hbs', context(request, {
      title: isSuper ? '配置' : '用户', isSuper, ownDevices, mechanics,
      pageScripts: ['/modules/admin/admin.js'],
      pageCss: ['/modules/admin/admin.css'],
      usersPager: pagerFor(data.usersPagination, request, { path: '/admin', param: 'usuarios' }),
      auditPager: pagerFor(data.auditPagination, request, { path: '/admin', param: 'auditoria' }),
      ...data,
      audit: (data.audit ?? []).map(auditView),
      ...extra,
    }));
  };

  app.get('/admin', { preHandler: requireAdmin }, async (request, reply) => adminView(request, reply));

  app.post('/admin/cadastro', { preHandler: requireAdmin }, async (request, reply) => {
    await api(request, 'POST', '/internal/admin/signup', { body: { open: request.body?.open === 'true' } });
    return reply.redirect('/admin?ok=signup_updated', 303);
  });

  app.post('/admin/2fa-donos', { preHandler: requireAdmin }, async (request, reply) => {
    await api(request, 'POST', '/internal/admin/mfa-admins', { body: { required: request.body?.required === 'true' } });
    return reply.redirect('/admin?ok=mfa_admins_updated', 303);
  });

  app.post('/admin/usuarios', { preHandler: requireAdmin }, async (request, reply) => {
    try {
      const created = await api(request, 'POST', '/internal/admin/users', {
        body: {
          username: String(request.body?.username ?? ''),
          role: ['superadmin', 'admin', 'mechanic'].includes(request.body?.role) ? request.body.role : 'user',
          ...(request.body?.accountId ? { accountId: String(request.body.accountId) } : {}),
          ...(request.body?.role === 'mechanic' ? mechanicFields(request.body, false) : {}),
        },
      });
      return adminView(request, reply, 200, { created });
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401 || error.code === 'reauth_required') throw error;
      return adminView(request, reply, error.status, { error: message(error.code) });
    }
  });

  app.post('/admin/usuarios/:id/mecanico', { preHandler: requireAdmin }, async (request, reply) => {
    try {
      await api(request, 'POST', `/internal/admin/users/${requireUuid(request)}/mechanic`, { body: mechanicFields(request.body ?? {}, true) });
      return reply.redirect('/admin?ok=mechanic_updated', 303);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status >= 500 || error.status === 401 || error.code === 'reauth_required') throw error;
      return adminView(request, reply, error.status, { error: message(error.code) });
    }
  });

  app.post('/admin/usuarios/:id/status', { preHandler: requireAdmin }, async (request, reply) => {
    await api(request, 'POST', `/internal/admin/users/${requireUuid(request)}/disabled`, { body: { disabled: request.body?.disabled === 'true' } });
    return reply.redirect('/admin?ok=user_updated', 303);
  });

  app.post('/admin/usuarios/:id/personificar', { preHandler: requireAdmin }, async (request, reply) => {
    const { token } = await api(request, 'POST', `/internal/admin/users/${requireUuid(request)}/impersonate`);
    reply.setCookie(cookieName, token, cookieOptions);
    return reply.redirect('/painel', 303);
  });

  // ---------- Mapas (só Super Admin: a API recusa os demais) ----------
  const mapasView = async (request, reply, status = 200, extra = {}) => {
    let estado = null;
    let indisponivel = null;
    try {
      estado = await api(request, 'GET', '/internal/admin/maps');
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401 || error.status === 403 || error.code === 'reauth_required') throw error;
      indisponivel = message(error.code);
    }
    const mapa = (m) => (m?.instalado ? { ...m, tamanho: tamanho(m.bytes), memoriaTxt: tamanho(m.memoria) } : m);
    return reply.code(status).view('modules/admin/views/mapas.hbs', context(request, {
      title: '地图',
      pageScripts: ['/modules/admin/mapas.js'],
      pageCss: ['/modules/admin/admin.css'],
      estado: estado ? {
        ...estado,
        base: mapa(estado.base),
        encaixe: mapa(estado.encaixe),
        discoMapas: tamanho(estado.disco?.mapas),
        discoEncaixe: tamanho(estado.disco?.encaixe),
      } : null,
      indisponivel,
      ...extra,
    }));
  };

  app.get('/admin/mapas', { preHandler: requireAdmin }, async (request, reply) => mapasView(request, reply));
  app.get('/admin/mapas/estado.json', { preHandler: requireAdmin }, async (request) => api(request, 'GET', '/internal/admin/maps'));
  app.get('/admin/mapas/catalogo.json', { preHandler: requireAdmin }, async (request) => api(request, 'GET', '/internal/admin/maps/catalog'));
  app.get('/admin/mapas/tamanho.json', { preHandler: requireAdmin }, async (request) => {
    const area = String(request.query?.area ?? '');
    const dados = await api(request, 'GET', `/internal/admin/maps/size?${new URLSearchParams({ area })}`);
    return {
      ...dados, pbfTxt: tamanho(dados.bytesPbf), memoriaTxt: tamanho(dados.memoriaEncaixe), discoTxt: tamanho(dados.discoEncaixe),
      baseTxt: tamanho(dados.bytesBase), estadoTxt: tamanho(dados.bytesEstado),
    };
  });

  app.post('/admin/mapas/baixar', { preHandler: requireAdmin }, async (request, reply) => {
    const map = MAPAS.includes(request.body?.map) ? request.body.map : 'base';
    try {
      await api(request, 'POST', '/internal/admin/maps', { body: { map, area: String(request.body?.area ?? '') } });
      return reply.redirect('/admin/mapas?ok=map_started', 303);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401 || error.code === 'reauth_required') throw error;
      return mapasView(request, reply, error.status >= 500 ? 503 : error.status, { error: message(error.code) });
    }
  });

  app.post('/admin/mapas/excluir', { preHandler: requireAdmin }, async (request, reply) => {
    const map = MAPAS.includes(request.body?.map) ? request.body.map : null;
    if (!map) return mapasView(request, reply, 400, { error: message('invalid_request') });
    try {
      await api(request, 'DELETE', `/internal/admin/maps/${map}`);
      return reply.redirect('/admin/mapas?ok=map_deleted', 303);
    } catch (error) {
      if (!(error instanceof ApiError) || error.status === 401 || error.code === 'reauth_required') throw error;
      return mapasView(request, reply, error.status >= 500 ? 503 : error.status, { error: message(error.code) });
    }
  });

  app.post('/admin/usuarios/:id/excluir', { preHandler: requireAdmin }, async (request, reply) => {
    await api(request, 'POST', `/internal/admin/users/${requireUuid(request)}/delete`);
    return reply.redirect('/admin?ok=user_deleted', 303);
  });
}
