# 简体中文界面术语表（GLOSSARY）

> 适用仓库：`Universal-OBD-Dashboard` fork（基线 `master` / `dccc741`）  
> 源语言：巴西葡萄牙语（pt-BR）　目标语言：简体中文（zh-CN）  
> 配套文档：[LOCALIZATION_SCOPE.md](./LOCALIZATION_SCOPE.md)（界面分区、文件边界与测试影响）

## 1. 使用规则

- **先查表，再翻译**：核心术语必须使用第 2 节的规定译法；同一概念在 Android WebView、Android 原生/Android Auto、`server/web`、`server/api` 中保持一致。
- **界面文案优先简短**：按钮、标签、状态胶囊尽量 2–6 个汉字；说明文字用自然、克制的简体中文，不逐字硬译。
- **代码标识符一律不译**：路由、DOM id、`data-*`、class 名、JS 函数/全局名、bridge 方法名、存储键、profile/SQL/API 字段名、日志与诊断事件名、命令码、枚举键、文件名等原样保留（详见第 7 节）。
- **占位符原样保留**：`{coolant_temp}`、`${...}`、`{{...}}`、`%s`、`%1$d` 等变量名、数量、顺序语义不得改动；可调整中文语序，但不得改名、删除或新增占位符。
- **技术缩写按第 7 节保留原文**：OBD、DTC、ECU、PID、RPM、MIL、CAN、GPS、BLE、CSV、GPX、JSON 等不翻译；需要解释时写成“中文（缩写）”。
- **品牌名不译**：Universal OBD、Universal OBD Dashboard、Eletro Info Tecnologia、Alan Martines、GitHub、Android、Android Auto 等保持原文（详见 7.2）。
- **单位符号不改**：`km/h`、`km/l`、`L/h`、`L`、`V`、`°C`、`kPa`、`RPM`、`%`、`g`、`hPa`、`°` 等保留原符号。数字小数分隔符、日期时间格式、货币符号（`R$`）属于格式化逻辑，不在纯文案翻译中改动；如需改为 zh-CN 习惯，应单独立项并补测试。
- **不改变逻辑依赖的文案**：若某段葡语被代码/正则/语音朗读/测试当作匹配依据（如 `AlertSpeech.kt` 的朗读归一化、`server/api/src/mail-template.js` 的页脚与标签正则），翻译时必须同步修改对应逻辑与测试，不得只改文案。
- **标点与空格**：中文句子使用全角标点（，。：；！？（））；中文与英文/数字/单位之间可保留半角空格以便阅读；技术字符串内部标点不得改动。
- **歧义处理**：一词多义时按语境选择并在本表补充条目；首次出现可采用“中文（原文/缩写）”，同一页面后续保持一致。
- **不要翻译的内容**：历史 CHANGELOG / `linha-do-tempo.json` 长文、SVG/GLB/图片正文、字体文件、长篇 Markdown 文档与数据内容（详见 7.4）。

## 2. 核心术语（强制统一）

| 英文概念 | 葡语源词（界面常见原词） | 简体中文（规定译法） | 说明 |
| --- | --- | --- | --- |
| Dashboard | Painel / Painel de instrumentos | **仪表盘** | App 主仪表屏（`tab-dash`）与网页仪表盘。例外：`server/web` 中作为登录后管理主页的 `Painel` 译为“管理面板/面板”，不要译为“仪表盘”。 |
| Details | Detalhes | **详情** | 实时数据页（`tab-panel`）。 |
| Summary | Resumo | **总览** | 汇总页（`tab-summary`）。 |
| Trips | Viagens / Viagem | **行程** | 单次行程实体；列表页 `Histórico` 译“历史记录”。 |
| Fuel | Abastecer / Abastecimento(s) / Combustível | **加油** / **加油记录** / **燃油** | `Abastecer`（标签/动作）= 加油；`Abastecimentos` = 加油记录；`Combustível`（物质）= 燃油。 |
| Maintenance | Manutenção | **保养** | 页面、计划与项目；`manutenção do veículo` = 车辆保养。 |
| Faults | Falhas | **故障** | 故障页与故障列表；`falha(s)` = 故障。DTC 保留原文。 |
| Readiness | Prontidão / Pronto para viajar | **就绪状态** / **出行就绪** | `Prontidão` = 就绪状态；`Pronto para viajar` = 出行就绪（设置页卡片）。 |
| Settings | Ajustes | **设置** | 设置页、子页标题与返回按钮。 |
| Backup | Backup | **备份** | `Backup completo` = 完整备份；`Restaurar backup` = 恢复备份。 |
| Remote | Remoto | **远程** | `Telemetria remota` = 远程遥测；`Enviar agora` = 立即发送。 |
| Firmware | Firmware | **固件** | `Firmware do ESP32` = ESP32 固件；`Firmware novo` = 新固件/发现新固件。 |
| Adapter | Adaptador | **适配器** | `Identificar adaptador` = 识别适配器；ELM327 保留。 |
| Profile | Perfil | **配置档案** | 车辆/协议配置档案；`Perfil` 在用户账户语境指“用户角色/配置”，不要与车辆配置档案混淆。 |

## 3. 界面分区与功能术语

### 3.1 App 导航、页面与对话框

| 葡语原文 | 简体中文 | 备注 |
| --- | --- | --- |
| Painel de instrumentos | 仪表盘 | `tab-dash`，六套仪表主题 |
| Painel e alertas | 仪表盘与警报 | 设置子页 `data-sub="painel"` |
| Detalhes | 详情 | `tab-panel` |
| Resumo | 总览 | `tab-summary` |
| Sensores | 传感器 | `tab-sensors` |
| Abastecer / Abastecimentos | 加油 / 加油记录 | `tab-fuel` |
| Manutenção | 保养 | `tab-maint`；`Itens` = 保养项目；`Documentos` = 文档 |
| Histórico / Viagens | 历史记录 / 行程 | `tab-history` |
| Falhas / Falhas registradas (freeze frame) | 故障 / 已记录故障（定格数据） | `tab-faults`；freeze frame 可译“定格数据” |
| Ajustes | 设置 | `tab-settings` |
| Veículo | 车辆 | 设置子页 |
| Conexões | 连接 | 设置子页 |
| Calibração | 校准 | 设置子页 |
| Diagnóstico | 诊断 | 设置子页 |
| Dados e backup | 数据与备份 | 设置子页 |
| Sobre / Sobre o app | 关于 / 关于本应用 | 关于面板 |
| Privacidade | 隐私 | 关于页小节 |
| Licença | 许可证 | 关于页小节 |
| Componentes de código aberto | 开源组件 | 关于页小节 |
| Pronto para viajar | 出行就绪 | 设置首页状态卡 |
| Roteiro de primeiro uso | 首次使用向导 | 欢迎/引导 |
| Roteiro de captura | 采集向导 | 语音/振动引导采集步骤 |
| Console da rede | 总线控制台 | CAN 监听控制台 |
| Escuta CAN | CAN 监听 | 设置 → 连接 |
| Senha do Bluetooth | 蓝牙密码 | CAN 监听固件 2.7+ |
| Telemetria remota | 远程遥测 | 配对与发送 |
| Pareamento / Parear / Desparear | 配对 / 配对 / 解除配对 | `Remover pareamento` = 解除配对 |
| Assistente IA | AI 助手 | 模型配置、故障/行程问答 |
| Computador de bordo | 行车电脑 | 详情页与行程汇总 |
| Backup completo | 完整备份 | 生成/恢复 `.zip` |
| Importar perfil / Exportar perfil | 导入配置档案 / 导出配置档案 | 配置档案 JSON |
| Firmware do ESP32 | ESP32 固件 | 蓝牙 OTA |
| Roteiro de captura | 采集向导 | 诊断步骤 |

### 3.2 仪表、传感器与车辆术语

| 葡语原文 | 简体中文 | 备注 |
| --- | --- | --- |
| Conta-giros / Rotação do Motor | 转速表 / 发动机转速 | RPM 保留 |
| Velocidade | 车速 | `km/h` 保留 |
| Motor / Temperatura do motor / Arrefecimento | 发动机 / 发动机温度 / 冷却液 | `Motor` 标签按语境译“发动机” |
| Consumo / Consumo medido / Média viagem | 油耗 / 实测油耗 / 本次行程平均油耗 | `km/l` 保留 |
| Tanque / Tanque atual / Tanque (estim.) | 油箱 / 当前油箱 / 油箱（估算） | `litros` 可译“升” |
| Bateria / Tensão | 蓄电池 / 电压 | `Bateria` 在车辆语境为蓄电池 |
| Gasolina / Gasolina aditivada / Etanol / Mistura | 汽油 / 含添加剂汽油 / 乙醇燃料 / 混合燃料 | 燃料类型键名不译 |
| Reserva / Até a reserva / Até vazio | 备用油量 / 到备用油量 / 到燃油耗尽 | 低油量提示按语境译“低油量报警” |
| Computador de bordo | 行车电脑 | `Parcial A` = 分段 A；`Desde o abastecimento` = 自上次加油以来；`Últimas viagens` = 最近行程 |
| Zerar / Zerar nível | 清零 / 水平归零 | `Segure para confirmar` = 长按确认 |
| Marcha / Câmbio | 挡位 | `P`、`D`、`R` 等挡位字符保留 |
| Marcha lenta | 怠速 | |
| Injeção / Luz de injeção (MIL) | 喷射 / 发动机故障灯（MIL） | MIL 保留；`falha de ignição` = 失火 |
| Sonda lambda | 氧传感器 | 前后氧传感器按上下文补充 |
| Catalisador / Catalisador aquecido | 催化器 / 加热催化器 | |
| Sistema evaporativo (cânister) | 蒸发排放系统（碳罐） | |
| Recirculação de gases (EGR) | 废气再循环（EGR） | EGR 保留 |
| Sistema de combustível | 燃油系统 | |
| Borboleta / Posição da Borboleta | 节气门 / 节气门位置 | TPS 保留 |
| Coletor / Pressão do Coletor (MAP) | 进气歧管 / 进气歧管压力（MAP） | MAP 保留 |
| Fluxo de Ar (MAF) | 空气流量（MAF） | MAF 保留 |
| Carga do motor | 发动机负荷 | |
| Avanço de ignição | 点火提前角 | |
| Vida do óleo / Óleo | 机油寿命 / 机油 | `Mineral` = 矿物油；`Semissintético` = 半合成；`Sintético` = 全合成 |
| Troca / Item / Vencido / Em dia / Próximo | 更换 / 项目 / 已逾期 / 正常 / 即将到期 | 保养状态；`Vencido` 也可按语境译“已到期” |
| Dinâmica / Inclinação / Rumo / Força G / Curva / Altitude | 动态 / 倾斜角 / 航向 / G 值 / 转弯 / 海拔 | Android Auto 与 App 动态页 |
| Bússola / Sem sensor / Reta / Esquerda / Direita | 指南针 / 无传感器 / 直线 / 左转 / 右转 | 保留 `GPS`、`D`、`E` 等来源/方向缩写 |
| Viagem / Trajeto / Rota / Mapa | 行程 / 行驶轨迹 / 路线 / 地图 | `Trajeto` 指轨迹，`Rota` 指路线 |
| Zona de privacidade | 隐私区域 | |
| Compartilhamento / Link para a oficina | 分享 / 维修厂链接 | |
| Ficha para a oficina | 维修厂车辆档案 | 工单式车辆档案页 |

### 3.3 账户、设备与 server/web / server/api 术语

| 葡语原文 | 简体中文 | 备注 |
| --- | --- | --- |
| Dispositivo / Dispositivos | 设备 | `Parear dispositivo` = 配对设备；`Código de pareamento` = 配对码 |
| Usuário / Conta | 用户 / 账户 | |
| Entrar / Criar conta / Sair | 登录 / 注册 / 退出 | |
| Senha / Trocar senha / Criar nova senha / Esqueci minha senha | 密码 / 修改密码 / 设置新密码 / 忘记密码 | |
| Meus Dados | 我的数据 | 账户中心页 |
| Sessões ativas | 活跃会话 | |
| Passkey / Passkeys | 通行密钥（Passkey） | 技术协议名可保留原文 |
| Verificação em duas etapas | 两步验证 | |
| Aplicativo autenticador | 身份验证器应用 | |
| Código de recuperação / Códigos de recuperação | 恢复代码 | |
| Código (OTP/2FA) | 验证码 | 与“恢复代码/配对码/故障码”按语境区分 |
| E-mail / Confirmar e-mail | 邮箱 / 确认邮箱 | |
| Painel (server/web) | 管理面板 / 面板 | 登录后的管理主页；不要译“仪表盘” |
| Dispositivos (server/web) | 设备 | 设备列表与管理 |
| Ficha para a oficina | 维修厂车辆档案 | |
| Viagem / Relatórios | 行程 / 报告 | |
| Mapas / Áreas | 地图 / 区域 | 管理员地图配置 |
| Auditoria | 审计 | 管理员操作记录 |
| Notas do projeto | 项目动态/项目说明 | 页面外壳可译；历史长文不译 |
| Projeto / Sobre / Placa / Perfis / Veículos | 项目 / 关于 / 电路板 / 配置档案 / 车辆库 | 公开项目区导航 |
| Mapa da rede / Medidas / Ligação / Notas | 总线网络图 / 测量数据 / 接线 / 备注 | 车辆详情页标签 |
| Avisos do carro por e-mail | 车辆邮件提醒 | 账户设置与邮件 |
| Alertas de segurança por e-mail | 安全邮件提醒 | 安全事件通知邮件 |
| Redefinir senha / Sua senha foi alterada | 重置密码 / 您的密码已更改 | 邮件主题 |
| Confirme seu e-mail / Seu e-mail foi alterado | 确认您的邮箱 / 您的邮箱已更改 | 邮件主题 |

## 4. 常用动词

| 葡语原文 | 简体中文 | 说明/示例 |
| --- | --- | --- |
| Iniciar / Começar | 启动 / 开始 | 采集按钮 `Iniciar` = 启动 |
| Parar / Encerrar | 停止 / 结束 | `Encerrar captura?` = 结束采集？ |
| Pausar / Retomar | 暂停 / 继续 | |
| Salvar | 保存 | |
| Cancelar | 取消 | |
| Confirmar | 确认 | |
| Excluir | 删除 | 删除记录/数据 |
| Remover | 移除 / 解除 | 移除设备/配对；`Remover pareamento` = 解除配对 |
| Limpar | 清除 | 清除历史/数据 |
| Zerar | 清零 | `Zerar nível` = 水平归零 |
| Reiniciar | 重启 | |
| Atualizar | 更新 / 刷新 | 固件更新用“更新”，页面数据用“刷新” |
| Calibrar | 校准 | |
| Conectar / Desconectar | 连接 / 断开 | |
| Parear / Desparear | 配对 / 解除配对 | |
| Enviar / Receber | 发送 / 接收 | |
| Exportar / Importar | 导出 / 导入 | |
| Restaurar | 恢复 | 恢复备份 |
| Instalar | 安装 | |
| Baixar | 下载 | |
| Escanear / Identificar | 扫描 / 识别 | `Escanear` 也可按语境译“搜索设备” |
| Testar | 测试 | |
| Tentar novamente | 重试 | |
| Fechar / Voltar / Abrir | 关闭 / 返回 / 打开 | |
| Ler | 读取 | 读取故障码/数据 |
| Gravar | 录制 / 烧录 | 录音/录制用“录制”；固件用“烧录” |
| Selecionar / Escolher | 选择 | |
| Copiar / Editar / Criar | 复制 / 编辑 / 创建 | |
| Revogar | 吊销 | 吊销设备/会话 |
| Ativar / Desativar | 启用 / 禁用 | 通知/功能开关；也可按语境用“激活/关闭” |
| Permitir | 允许 | 权限 |
| Continuar / Finalizar / Concluir | 继续 / 结束 / 完成 | |
| Ver / Exibir / Ocultar | 查看 / 显示 / 隐藏 | |
| Segurar / Tocar | 长按 / 点击 | `Segure para confirmar` = 长按确认 |
| Pesquisar / Adicionar / Registrar | 搜索 / 添加 / 记录 | |
| Compartilhar / Gerar | 分享 / 生成 | |
| Aplicar / Ignorar / Pular | 应用 / 忽略 / 跳过 | |
| Entrar / Cadastrar / Sair | 登录 / 注册 / 退出 | |
| Redefinir / Alterar / Trocar | 重置 / 更改 / 更换 | |
| Verificar / Solicitar / Aguardar | 验证 / 请求 / 等待 | |
| Carregar / Processar / Manter | 加载 / 处理 / 保留 | |

## 5. 状态与提示语

### 5.1 状态

| 葡语原文 | 简体中文 | 备注 |
| --- | --- | --- |
| Parado / Captura parada | 已停止 / 采集已停止 | |
| Iniciando / Conectando… / Em execução | 正在启动 / 正在连接… / 运行中 | |
| Capturando / Captura em andamento | 正在采集 | 通知与状态 |
| Conectado / Desconectado / Pareado / Não pareado | 已连接 / 已断开 / 已配对 / 未配对 | |
| Ativo / Inativo / Habilitado / Desabilitado | 已激活/活跃 / 未激活 / 已启用 / 已禁用 | 按控件语境选择 |
| Pendente / Em andamento / Concluído | 待处理 / 进行中 / 已完成 | |
| Pausado / Interrompido / Cancelado | 已暂停 / 已中断 / 已取消 | |
| Normal / OK / Tudo OK | 正常 / 正常 / 一切正常 | |
| Atenção / Aviso / Alerta | 注意 / 警告 / 警报 | 级别由低到高；标题可统一用“警报” |
| Crítico / CRÍTICO | 严重 | |
| Erro / Falha / Inválido | 错误 / 失败 / 无效 | |
| Vencido / Em dia / Próximo | 已逾期 / 正常 / 即将到期 | 保养状态 |
| Válido / Expirado / Revogado / Bloqueado | 有效 / 已过期 / 已吊销 / 已锁定 | |
| Salvo / Salvando / Enviado / Enviando / Aguardando | 已保存 / 正在保存 / 已发送 / 正在发送 / 等待中 | |
| Sincronizando / Atualizado / Ainda não | 同步中 / 已更新 / 尚未 | |
| Atualização disponível / Versão mais recente | 有可用更新 / 已是最新版本 | |
| Sem dados / Sem sensor / Sem conexão / Desconhecido | 无数据 / 无传感器 / 无连接 / 未知 | |
| Automático / Manual / Personalizado / Padrão / De fábrica | 自动 / 手动 / 自定义 / 默认 / 出厂 | `De fábrica` 用于蓝牙密码时译“出厂密码” |
| Aceita / Recusada / Própria | 已接受 / 已拒绝 / 自定义 | 蓝牙密码状态；`Própria` 表示用户自设密码 |
| Estimado / Média / Total / Último / Próximo | 估算 / 平均 / 总计 / 上次 / 下次 | |
| Hoje / Ontem / Agora / Nunca / Sempre | 今天 / 昨天 / 现在 / 从不 / 始终 | |
| Aprendendo / Verificar | 学习中 / 需检查 | 健康检查状态 |

### 5.2 常见提示语

| 葡语原文 | 简体中文 |
| --- | --- |
| Carregando… | 正在加载… |
| Salvando… / Enviando… | 正在保存… / 正在发送… |
| Nenhum … ainda | 尚无… |
| Nenhuma falha lida ainda | 尚未读取到故障 |
| Nenhum abastecimento ainda | 尚无加油记录 |
| Não foi possível… | 无法… |
| Tente novamente / Tentar de novo | 请重试 |
| Tem certeza? | 确定吗？ |
| Segure para confirmar / Solte para cancelar | 长按确认 / 松开取消 |
| Toque para… | 点击以… |
| Ação concluída / Salvo com sucesso / Copiado | 操作完成 / 保存成功 / 已复制 |
| Notificações desativadas / Ativar notificações | 通知已关闭 / 开启通知 |
| Permitir o tempo todo | 始终允许 |
| Firmware novo disponível | 有新固件可用 |
| Já está na versão mais recente | 已是最新版本 |
| Aguardando envio / Último envio: ainda não / Enviar agora | 等待发送 / 上次发送：尚未 / 立即发送 |
| Gerar backup (.zip) / Restaurar backup (.zip)… | 生成备份（.zip） / 恢复备份（.zip）… |
| Rever o roteiro de primeiro uso | 查看首次使用向导 |
| Ir para o Painel / Sou passageiro | 前往仪表盘 / 我是乘客 |
| Com o carro andando, esta tela fica travada | 车辆行驶时此页面已锁定 |
| Ela volta sozinha quando o carro fica parado por alguns segundos. | 车辆停稳几秒后会自动恢复。 |
| Os avisos continuam no Painel e falados. | 警报仍会在仪表盘显示并语音播报。 |
| Abrir o link | 打开链接 |
| Se o botão não abrir, copie o endereço: | 如果按钮无法打开，请复制以下地址： |
| Telemetria OBD · e-mail automático, não precisa responder. | Telemetria OBD · 自动发送邮件，请勿回复。 |

## 6. 单位、数字与格式

- 保留单位符号与大小写：`km/h`、`km/l`、`L/h`、`L`、`V`、`°C`、`kPa`、`RPM`、`%`、`g`、`hPa`、`°`、`kbps`。
- `litros` 等文字单位可译为“升”，但同一字符串内的 `L` 符号不改；`km/l` 不改写为“公里/升”除非原文就是文字表述。
- 不转换货币：`R$` 保持巴西雷亚尔符号，不改为 `¥`。
- 小数逗号（`12,1`）与千位分隔属于 pt-BR 格式化结果，纯文案翻译阶段不改代码逻辑；若后续要本地化为 zh-CN 数字格式，应单独修改格式化函数并补测试。
- 日期、时间、相对时间（`há 5 min`、`ontem`）的格式同理；本表只规定文字，如“5 分钟前”。
- 葡语复数写法 `(s)`（如 `falha(s)`）在中文里改写为自然表达；同时必须更新 `AlertSpeech.kt` 的归一化规则和 `AlertSpeechTest.kt`。

## 7. 保留不译的技术标记与内容

### 7.1 标准、协议与硬件缩写（原样保留）

`OBD`、`OBD-II`、`DTC`、`ECU`、`PID`、`RPM`、`MIL`、`CAN`、`CAN-H`、`CAN-L`、`GPS`、`BLE`、`CSV`、`GPX`、`JSON`，以及项目内出现的 `ELM327`、`ESP32`、`SAE`、`SAE J1979`、`SAE J2012`、`ISO 14230-4`、`KWP`、`OTA`、`TTS`、`AI`、`VIN`、`TPS`、`MAP`、`MAF`、`IAT`、`STFT`、`LTFT`、`EGR`、`HUD`、`API`、`SQL`、`URL`、`ID`、`UUID`、`HTTP`、`HTTPS`、`ZIP`、`HTML`、`CSS`、`JS`、`3D`、`2FA`、`TOTP`。

### 7.2 品牌、产品与人名（原样保留）

`Universal OBD`、`Universal OBD Dashboard`、`Telemetria OBD`（品牌/产品名，邮件与页面页脚保持原文）、`Eletro Info Tecnologia`、`Eletro Info`、`Alan Martines`、`GitHub`、`Android`、`Android Auto`、`Google Play Services`、`AndroidX`、`Kotlin`、`Room`、`Bluetooth`、`Wi-Fi`、`Apache 2.0`、`MIT`、`Barlow Semi Condensed`、`Chakra Petch`、`SIL Open Font License 1.1`。

> 说明：通用中文里“蓝牙”可作普通名词使用，但产品名/协议字面量、系统权限名、通知渠道名中的 `Bluetooth` 不改成中文标识符。

### 7.3 代码、路由与数据标识（原样保留）

- **路由与 API 路径**：`/painel`、`/dispositivos`、`/admin`、`/meus-dados`、`/projeto/...`、`/api/v1/...` 等。
- **DOM id / class / CSS 变量**：`tab-dash`、`pane-summary`、`settings-menu`、`fw-dialog`、`senha-box` 等；`data-*` 属性名与值（`data-tab`、`data-sub`、`data-goto`、`data-welcome-go`、`data-tabs-mais-rotulo` 等）。
- **bridge 方法与原生对象**：`bridge.getStatus`、`bridge.addFuelUp`、`AndroidBridge`、`AndroidHistory`、`AndroidFuel`、`AndroidDiag`、`AndroidAi`、`AndroidRemote`、`AndroidCapture`、`AndroidMaintenance` 等。
- **存储键**：`app-theme`、`drive_lock`、`app.primeiroUso`、`app.tripSummaryOnStop`、`fw_ask_later_until`、`manutencao.avisoEm`、`capture-script-progress`、`roteiro.bateria`、`backup-restored-message`、`dash.nightScreen` 等。
- **profile / SQL / API 字段名与枚举键**：`schema_version`、`profile_id`、`vehicle_name`、`pids`、`formula`、`command`、`fuelType`、`deviceId`、`gasoline`、`ethanol`、`mix`、`user_stop`、`bluetooth_disconnected`、`ignition_off`、`idle_timeout`、`idle_confirmed`、`adapter_unreachable` 等；SQL 表/列名不改。
- **主题/外观 id**：`minimal`、`capsule`、`hud`、`sport`、`classic`、`horizon`，以及存储值 `dark`/`light`/`auto` 等。
- **日志与诊断事件名**：`android_auto_button`、`aviso-${...}` 以及诊断事件、`# falha` 解析标记、日志 TAG、采集文件内容等不改。
- **命令码与协议数据**：`ATZ`、`ATE0`、`ATL0`、`ATS0`、`ATH0`、`ATSP0`、`ATSP5`、`0100`、`0101`、`010C`、`010D`、`03`、`07`、`0A` 等；DTC 代码（`P0301`、`P0136` 等）与 CAN 帧 ID 不改。
- **占位符与模板表达式**：`{coolant_temp}`、`{battery_volts}`、`${...}`、`{{...}}`、`%s`、`%1$d`、正则表达式、HTML 实体等不改。
- **文件名、格式与 MIME**：`.csv`、`.gpx`、`.kml`、`.vbo`、`.zip`、`image/webp`、导出文件名与文件内容结构不改（表头文案如需翻译见范围文档）。

### 7.4 明确不译的内容

- **历史长文**：`CHANGELOG.md`、`server/web/src/modules/notas/linha-do-tempo.json` 及由其生成的历史时间线正文。
- **SVG / GLB / 图片 / 字体正文**：`*.svg`（含内部 `<text>`、`aria-label`、`<title>`）、`*.glb`、`*.glb.gz`、`*.png`、`*.jpg`、`*.webp`、`*.woff2`、字体许可证文本；不编辑图形资产。
- **长篇 Markdown / 数据内容**：`README*.md`、`docs/*.md`（非本目录）、`firmware/LEIA-ME.md`、`server/web/src/modules/veiculos/carros/*/notas.md`、`ligacao.md`、`veiculo.json`、`mapa.json`、`imagens.json`、3D 模型数据 `modelo3d-*.js`、`placa-kicad.mjs`、`placa3d.mjs`、`perfil.schema.json`、`docs/perfil.schema.json` 等。
- **配置档案与数据文件的结构字段**：`app/src/main/assets/profiles/*.json` 与 `server/web/src/modules/projeto/public/perfis/*.json` 中的键名、`id`、`command`、`formula`、`unit`、阈值等不译；其中供界面显示的 `vehicle_name`、PID `name`、`alerts[].message` 属于可译展示值，但必须保持文件有效并按范围文档处理镜像同步。
- **构建、测试与 CI**：`app/src/test/**`、`server/web/test/**`、`server/api/test/**`、`build.gradle.kts`、`settings.gradle.kts`、`package.json`、锁文件、`.github/**` 均不是界面文案；本次审计不得改动。
- **原始日志/诊断输出**：控制台原始输出、candump、适配器回显、诊断导出内容不翻译。

## 8. 易错示例（葡语 → 简体中文）

| 葡语原文 | 推荐译法 | 说明 |
| --- | --- | --- |
| `Ajustes → Painel e alertas` | 设置 → 仪表盘与警报 | 导航路径用 `→` 连接 |
| `Falhas (DTC)` | 故障（DTC） | DTC 保留 |
| `Pronto para viajar` | 出行就绪 | 不要译“准备旅行” |
| `Abastecer` / `Abastecimentos` | 加油 / 加油记录 | 页面标签与记录列表区分 |
| `Zerar` / `Zerar nível` / `Segure para confirmar` | 清零 / 水平归零 / 长按确认 | 保持按钮简短 |
| `Captura em andamento` / `Captura parada` | 正在采集 / 采集已停止 | `Captura` 统一译“采集” |
| `Viagem` / `Histórico` | 行程 / 历史记录 | `Trips` 对应“行程” |
| `Computador de bordo` | 行车电脑 | |
| `Sonda lambda` / `Luz de injeção (MIL)` | 氧传感器 / 发动机故障灯（MIL） | MIL 保留 |
| `Perfil`（车辆/协议） / `Perfil`（用户） | 配置档案 / 用户角色（配置） | 避免“配置文件”与“用户档案”混淆 |
| `Painel`（App 仪表屏） / `Painel`（web 管理主页） | 仪表盘 / 管理面板 | 按区域区分 |
| `Senha` / `Código`（OTP） / `Código de recuperação` / `Código de pareamento` | 密码 / 验证码 / 恢复代码 / 配对码 | 按语境区分 `Código` |
| `Aguardando envio` / `Último envio: ainda não` / `Enviar agora` | 等待发送 / 上次发送：尚未 / 立即发送 | 远程遥测状态 |
| `Tudo OK` / `Sem sensor` / `Sem dados` | 一切正常 / 无传感器 / 无数据 | 状态短句 |
| `Notificações desativadas` / `Ativar notificações` | 通知已关闭 / 开启通知 | 权限提示 |
| `Firmware novo…` / `Firmware 2.5 → 2.6` | 发现新固件… / 固件 2.5 → 2.6 | 版本号与箭头保留 |
| `Restaurar backup (.zip)…` | 恢复备份（.zip）… | 保留 `.zip` |
| `Tem certeza?` | 确定吗？ | 确认弹窗 |
| `Ela volta sozinha quando o carro fica parado por alguns segundos.` | 车辆停稳几秒后会自动恢复。 | 行驶锁定提示 |

## 9. 翻译与审核检查清单

- [ ] 第 2 节核心术语全部按“规定译法”使用，跨端一致。
- [ ] 技术缩写、品牌名、路由、DOM id、`data-*`、bridge 方法名、存储键、字段名、事件名、命令码、占位符均原样保留。
- [ ] 未改动任何测试、构建、配置、CI 或源文件（本次审计仅新增两份文档）。
- [ ] 没有把逻辑依赖的葡语字符串只改文案不改逻辑（尤其 `AlertSpeech.kt`、`mail-template.js` 的正则/页脚、`dtc-sae.js` 与 profile 镜像）。
- [ ] 未翻译 CHANGELOG / `linha-do-tempo.json` 长文、SVG/GLB/图片正文、长篇 Markdown 与数据文件。
- [ ] 文案为自然简体中文，按钮与状态简洁；标点统一。
- [ ] 新增术语已回填本表，并在对应 PR/提交说明中记录。
