// Alertas de segurança por e-mail: entram na mesma fila do mailer (mail_outbox), na mesma transação do
// evento quando houver. Vão para o e-mail da própria conta; o Usuário (atendimento) sem e-mail avisa o dono
// da conta. Sem e-mail cadastrado, nada é enviado. O texto nunca leva senha, código ou token.
import { isIPv4, isIPv6 } from 'node:net';
import { knownNetworks, plainIp } from './networks.js';

const TZ = 'America/Sao_Paulo';
const quando = () => new Date().toLocaleString('pt-BR', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' });
const deOnde = (ip) => (ip ? `来源地址：${ip}` : '来源地址：未提供');
const RODAPE = '\n\n本邮件为 Telemetria OBD 自动发送的安全提醒。如果确实是您本人操作，无需进行任何处理。';

/** Assunto e corpo de cada alerta. */
export const ALERTS = {
  conta_bloqueada: ({ username, ip, at, minutes }) => [
    `账户“${username}”因密码尝试次数过多已被锁定`,
    `在 ${at}，账户“${username}”从同一网络连续收到多次错误密码，该网络已被封锁 `
      + `${minutes} 分钟。从其他网络仍可正常登录。\n`
      + `${deOnde(ip)}\n\n如果这不是您本人操作，可能有人正在尝试猜出您的密码。请使用长而唯一的密码，`
      + '并在“我的数据”中开启两步验证。',
  ],
  conta_fechada_redes_novas: ({ username, ip, at, minutes }) => [
    `账户“${username}”已对陌生网络关闭登录`,
    `在 ${at}，账户“${username}”累计收到来自多个地址的大量错误密码，因此对从未使用过的网络关闭登录 `
      + `${minutes} 分钟。从您曾经登录过的网络仍可正常登录。\n`
      + `上次尝试：${ip || '未提供地址'}\n\n这看起来像分散式攻击：请使用长而唯一的密码，`
      + '并保持两步验证开启。',
  ],
  codigo_2fa_esgotado: ({ username, ip, at }) => [
    `账户“${username}”的密码被使用，但验证码错误`,
    `在 ${at}，有人使用账户“${username}”的正确密码登录，但多次输错身份验证器应用的验证码，`
      + `登录已被拒绝。\n${deOnde(ip)}\n\n如果这不是您本人操作，请立即在“我的数据”中修改密码：`
      + '密码可能已经泄露。两步验证已阻止此次登录。',
  ],
  codigo_recuperacao_usado: ({ username, ip, at, onde, left }) => [
    `账户“${username}”使用了恢复代码`,
    `在 ${at}，账户“${username}”的一个恢复代码被用于${onde}，代替了身份验证器应用中的验证码。`
      + `该代码已失效：${left === 1 ? '还剩 1 个恢复代码' : `还剩 ${left} 个恢复代码`}。\n`
      + `${deOnde(ip)}\n\n如果这不是您本人操作，说明有人掌握了您的密码和恢复代码：请立即在“我的数据”中修改密码，`
      + '并使用“更换身份验证器应用”生成新的恢复代码（旧代码将全部失效）。',
  ],
  login_ip_novo: ({ username, ip, at }) => [
    `账户“${username}”从新地址登录`,
    `在 ${at}，账户“${username}”（管理员角色）从一个此前从未使用过的地址登录了管理面板。\n${deOnde(ip)}\n\n`
      + '如果这不是您本人操作，请在“我的数据”中修改密码，并在“我的数据” → “活跃会话”中结束其他会话。',
  ],
  dispositivo_pareado: ({ username, ip, at, device }) => [
    `账户“${username}”新增了配对设备`,
    `在 ${at}，账户“${username}”的设备“${device}”已与一台手机完成配对，该手机将开始向管理面板发送 `
      + `遥测数据。\n${deOnde(ip)}\n\n如果这不是您本人操作，请在“设备”中吊销该设备。`,
  ],
  passkey_adicionada: ({ username, ip, at, name }) => [
    `账户“${username}”添加了通行密钥（Passkey）`,
    `在 ${at}，通行密钥（Passkey）“${name}”已添加到账户“${username}”。使用它，可以通过设备上的指纹、面容或 PIN 登录管理面板，无需密码。\n${deOnde(ip)}\n\n`
      + '如果这不是您本人操作，请在“我的数据” → “通行密钥（Passkey）”中移除该通行密钥，修改密码并结束其他会话。',
  ],
  passkey_removida: ({ username, ip, at, name }) => [
    `账户“${username}”移除了通行密钥（Passkey）`,
    `在 ${at}，通行密钥（Passkey）“${name}”已从账户“${username}”中移除，不能再用于登录管理面板。\n${deOnde(ip)}\n\n`
      + '如果这不是您本人操作，请立即在“我的数据”中修改密码，并联系管理员。',
  ],
  mfa_trocado: ({ username, ip, at }) => [
    `账户“${username}”更换了身份验证器应用`,
    `在 ${at}，账户“${username}”已改用另一个身份验证器应用。原来的应用已失效，`
      + `恢复代码已更换，其他会话已全部结束。\n${deOnde(ip)}\n\n`
      + '如果这不是您本人操作，请立即在“我的数据”中修改密码，并联系管理员。',
  ],
  mfa_desativado: ({ username, ip, at, byServer }) => [
    `账户“${username}”的两步验证已关闭`,
    `在 ${at}，账户“${username}”的两步验证已被关闭`
      + `${byServer ? '（由服务器管理员通过命令行重置）' : ''}。`
      + `此账户现在仅受密码保护。\n${byServer ? '' : `${deOnde(ip)}\n`}\n`
      + '如果这不是您本人操作，请修改密码，并在“我的数据”中重新开启两步验证。',
  ],
};

/** Põe o alerta [kind] na fila para a conta [userId]. Devolve false quando não há e-mail para avisar. */
export async function alertUser(db, userId, kind, info = {}) {
  const { rows } = await db.query(
    `SELECT u.username, COALESCE(u.email, owner.email) AS email
       FROM users u LEFT JOIN users owner ON owner.id = u.account_id
      WHERE u.id = $1`,
    [userId],
  );
  const row = rows[0];
  if (!row?.email) return false;
  const [subject, body] = ALERTS[kind]({ ...info, username: row.username, at: quando() });
  await db.query('INSERT INTO mail_outbox (recipient, subject, body) VALUES ($1, $2, $3)', [row.email, subject, body + RODAPE]);
  return true;
}

/**
 * Login de Super Admin ou Admin de uma rede que a conta nunca usou (pelos logins do último ano na auditoria).
 * Chame antes de gravar o login atual. O primeiro login da conta não avisa: não há com o que comparar.
 */
export async function alertIfNewNetwork(db, user, rawIp) {
  const ip = plainIp(rawIp);
  if (!['superadmin', 'admin'].includes(user.role) || !(isIPv4(ip) || isIPv6(ip))) return false;
  const known = await knownNetworks(db, user.username);
  if (!known.count || known.has(ip)) return false;
  return alertUser(db, user.id, 'login_ip_novo', { ip });
}
