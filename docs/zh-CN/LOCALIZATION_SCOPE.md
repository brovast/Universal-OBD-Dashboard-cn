# 简体中文汉化范围与文件边界（LOCALIZATION_SCOPE）

> 仓库：`D:\XMH_PROJECT\Universal-OBD-Dashboard-cn`（`master` / `dccc741`）  
> 目标：为并行汉化划定全部用户界面分区、可译文案、明确不译项与测试影响。  
> 源语言：巴西葡萄牙语（pt-BR）　目标语言：简体中文（zh-CN）  
> 配套术语表：[GLOSSARY.md](./GLOSSARY.md)

## 1. 审计结论与总体原则

- 当前应用与网站的界面文案为**巴西葡萄牙语**：Android WebView（`app/src/main/assets/web/`）、Android 原生/Android Auto（`app/src/main/java/com/universal/obddashboard/`）、`server/web/src/`、`server/api/src/`（邮件与错误提示）均未接入多语言资源；`docs/zh-CN/` 在本审计前不存在。
- Android 资源 `app/src/main/res/values/strings.xml` 仅有 `app_name = Universal OBD`（品牌名），不存在 `values-zh*` 资源；原生界面文案大量直接写在 Kotlin 代码与 `assets/*.json` 中。
- 本审计**只允许新增** `docs/zh-CN/GLOSSARY.md` 与 `docs/zh-CN/LOCALIZATION_SCOPE.md`，**不得改动** `app/`、`server/`、`.github/` 下任何文件。
- 后续汉化实施只改“用户可见文案”及其必要的同步副本；不得在纯文案 PR 中夹带逻辑、结构、样式、构建、测试或数据 schema 改动。任何涉及代码逻辑的联动（语音归一化、邮件模板正则、数字/日期格式、镜像数据生成脚本）必须单独评审并补测试。

## 2. 全局禁止改动清单（硬约束）

以下内容在整个汉化过程中均**不得**因翻译而修改：

- `app/**`、`server/**`、`.github/**` 下的源码、测试、构建与工作流文件（本次审计完全只读）。
- 构建/依赖/配置：`build.gradle.kts`、`settings.gradle.kts`、`gradle.properties`、`gradle/**`、`package.json`、`package-lock.json`、`scripts/**`、`tools/**`、`firmware/**`、`veiculos/**`、`AndroidManifest.xml`。
- 所有代码标识符：路由与 API 路径、DOM id、`data-*` 属性名与值、class 名、CSS 变量、JS 函数/全局名、bridge 方法名、存储键、profile/SQL/API 字段名、枚举键、日志与诊断事件名、命令码、DTC 代码、CAN ID、占位符、正则。
- 所有资源键名与文件名：`strings.xml` 的 `name`、通知渠道 ID、Intent action、资源文件名、模板名、partial 名、i18n 键。
- 图形与长文资产：SVG/GLB/图片/字体正文，`CHANGELOG.md`、`server/web/src/modules/notas/linha-do-tempo.json`、README/`docs/*.md` 长篇文档、车辆 Markdown 数据、3D 模型数据与 JSON schema。
- 测试断言：`app/src/test/**`、`server/web/test/**`、`server/api/test/**` 在本次审计中不得改动；未来汉化如需同步断言，必须另行获批并限定在对应测试文件。
- 本审计交付边界：仅 `docs/zh-CN/GLOSSARY.md` 与 `docs/zh-CN/LOCALIZATION_SCOPE.md` 两个文件。

## 3. 通用不译项（适用于所有分区）

1. 技术缩写：`OBD`、`DTC`、`ECU`、`PID`、`RPM`、`MIL`、`CAN`、`GPS`、`BLE`、`CSV`、`GPX`、`JSON`，以及 `ELM327`、`ESP32`、`SAE`、`KWP`、`OTA`、`TTS`、`AI`、`VIN`、`TPS`、`MAP`、`MAF`、`STFT`、`LTFT`、`EGR`、`HUD`、`API`、`SQL`、`URL`、`ID`、`UUID`、`HTTP`、`HTTPS`、`ZIP`、`KML`、`VBO`、`3D`、`2FA`、`TOTP`。
2. 品牌与人名：`Universal OBD`、`Universal OBD Dashboard`、`Telemetria OBD`、`Eletro Info Tecnologia`、`Alan Martines`、`GitHub`、`Android`、`Android Auto`、`Bluetooth`、`Wi-Fi`、`Google Play Services`、`AndroidX`、`Kotlin`、`Room`、`Apache 2.0`、`MIT`、字体与许可证名。
3. 标识符：路由、API 端点、DOM id、`data-*`、class、bridge 方法名、存储键、profile/SQL/API 字段名、枚举键、主题 id、日志/诊断事件名、命令码、DTC 代码、占位符（`{...}`、`${...}`、`{{...}}`、`%s`）、文件名与 MIME 类型。
4. 单位符号：`km/h`、`km/l`、`L/h`、`L`、`V`、`°C`、`kPa`、`RPM`、`%`、`g`、`hPa`、`°`、`kbps`；`R$` 货币符号不转换为 `¥`。
5. 历史长文：`CHANGELOG.md`、`linha-do-tempo.json` 及其生成时间线正文；SVG/GLB/图片正文与字体；长篇 Markdown 文档与数据内容。
6. 原始输出：控制台原始 CAN/OBD 帧、candump、适配器回显、诊断日志与导出诊断文件内容、logcat 标签。

## 4. 分区一：Android WebView

**根目录**：`app/src/main/assets/web/`（共 30 余个前端文件；`index.html:1288-1311` 按固定顺序加载脚本）。

### 4.1 文件边界

| 文件 | 内容/职责 | 汉化处理 |
| --- | --- | --- |
| `index.html` | 全部页面结构：顶部栏、行驶锁定、通知提示、9 个标签页、设置子页、对话框/面板、底部导航 | **可译**：所有可见文本节点、`title`、`aria-label`、`placeholder`、`alt` 中非品牌文案；实施时将 `<html lang="pt-BR">` 改为 `zh-CN`。**不译**：`id`、`class`、`data-tab`/`data-sub`/`data-goto`/`data-welcome-go` 的值、`<script>` 顺序、CSP、内联 SVG 结构、品牌名与产品名。 |
| `app-core.js` | 原生桥、工具函数、标签切换、通用 toast/确认 | **可译**：提示/确认文案、通用错误。**不译**：`NATIVE_BRIDGES` 对象名、`bridge.*` 方法名、存储键、`html` 模板标签名。 |
| `app-main.js` | 初始化与剩余事件绑定、配置档案导入/导出结果 | **可译**：导入/导出结果提示、错误前缀。**不译**：`bridge.importProfile` 等方法名与 JSON 字段。 |
| `app-painel.js` | 仪表盘/详情实时数据、传感器表、状态更新 | **可译**：标签、状态、提示。**不译**：DOM id、字段 key、单位符号。 |
| `dash.js` | 六套仪表主题：`minimal`、`capsule`、`hud`、`sport`、`classic`、`horizon` | **可译**：主题内显示文字、状态标签。**不译**：主题 id、DOM 结构、数据 key。 |
| `app-computador.js` | 行车电脑（详情）与行程汇总 | **可译**：`PC_ECO` 显示文案、标签、说明。**不译**：内部键与计算逻辑。 |
| `app-resumo.js` | 总览：当前油箱、汽油×乙醇、用车统计、各箱油耗 | **可译**：标题、说明、状态。**不译**：燃料键 `gasoline`/`ethanol` 与字段名。 |
| `app-historico.js` | 历史记录、行程与故障列表 | **可译**：`REASONS` 的显示值、列表标签。**不译**：`user_stop`、`bluetooth_disconnected`、`ignition_off`、`idle_timeout`、`idle_confirmed`、`adapter_unreachable` 等键。 |
| `app-abastecimentos.js` | 加油记录、实测油耗、校准、CSV | **可译**：界面标签、燃料显示名、校准说明、按钮。**不译**：`FUEL_NAMES` 的 key、CSV 字段名/文件格式、`bridge.*`。CSV 表头是否翻译需与导出格式一并评估。 |
| `app-manutencao.js` | 保养项目、到期状态、保养记录 | **可译**：`MT_LEVEL` 显示文本、项目/记录表单文案、说明。**不译**：状态 key、数据字段。 |
| `app-falhas.js` | 故障页、DTC 描述与分析按钮 | **可译**：标题、说明、按钮、状态。**不译**：DTC 代码、描述表 key。 |
| `app-ajustes.js` | 设置首页及车辆/连接/仪表盘与警报/校准/诊断/数据与备份/关于各子页 | **可译**：全部可见设置项、说明、选项显示名、配置档案导入导出提示。**不译**：`data-sub` 值、存储键、bridge 方法名、车辆/档案字段名。 |
| `app-dispositivo.js` | 出行就绪、蓝牙与权限 | **可译**：就绪项名称、蓝牙状态、权限说明与按钮。**不译**：权限/状态 key、`bridge.*`。 |
| `app-remoto.js` | 远程遥测配对与发送 | **可译**：配对、状态、发送提示。**不译**：`bridge.getRemoteStatus` 等、状态 JSON 字段。 |
| `app-backup.js` | 完整备份/恢复界面 | **可译**：按钮、结果提示。**不译**：`bridge.*`、备份 ZIP 结构与文件名。 |
| `app-assistente.js` | AI 助手配置、故障/行程问答 | **可译**：标题、说明、按钮、错误提示。**不译**：模型 id、请求字段、`bridge.*`。 |
| `app-console.js` | 总线控制台、适配器识别 | **可译**：控件标签、按钮、提示。**不译**：波特率值（`K500` 等）、原始 CAN/OBD 输出、命令码、`bridge.*`。 |
| `app-roteiro.js` | 采集向导 UI 与步骤显示 | **可译**：界面标签、按钮、状态提示。步骤正文来自 `assets/capture-scripts/generic.json`（见 5.1）。**不译**：步骤 id、测量类型 key。 |
| `app-boasvindas.js` | 首次使用向导 | **可译**：向导文案（若在 HTML 中）与按钮。**不译**：`WELCOME_KEY`（`app.primeiroUso`）与步骤 id。 |
| `app-direcao.js` | 行驶锁定与乘客解锁 | **可译**：锁定提示与按钮（文本在 `index.html`）。**不译**：`DRIVE_LOCK_KEY`（`drive_lock`）、速度阈值。 |
| `app-firmware.js` | ESP32 固件更新对话框与状态 | **可译**：对话框文案、版本状态、进度提示。**不译**：`FW_LATER_KEY`、版本号、`bridge.*`、固件校验字段。 |
| `app-senha.js` | 蓝牙密码状态/设置 | **可译**：状态（出厂/自定义/已拒绝）、提示、按钮。**不译**：长度常量、`bridge.*`、密码值本身。 |
| `hold.js` | 长按确认提示 | **可译**：提示文案。**不译**：`HOLD_MS` 等阈值。 |
| `tema.js` | 主题初始化（`<head>` 中加载） | 无界面文案或极少；**不译**：`app-theme` 存储键与主题值。 |
| `dtc-sae.js` | SAE J2012 通用 DTC 描述（本项目撰写） | **可译**：描述文本。**不译**：`Pxxxx` 代码键、JSON 结构。必须与 `server/web/src/shared/public/js/dtc-sae.js` 保持同步（见 8.4）。 |
| `sim.js` | 浏览器预览模拟器 | **未被 `index.html` 引入**，不属于应用界面；默认不译、不改。 |
| `style.css`、`dash.css` | 样式（无界面文案） | 不改；不得为汉化调整布局/字号（如确需适配，另行视觉评审并附前后截图）。 |
| `eletroinfo.svg`、`img/*`、`fonts/*` | 品牌、图片、字体 | 不译、不改。 |

### 4.2 界面分区清单（全部用户可见区域）

- **全局顶栏**：车辆名、连接状态胶囊（`OBD · Parado`、`CAN`）、启动/停止按钮 `#toggle`。
- **行驶锁定**：`#drive-lock`（标题、说明、`Ir para o Painel`、`Sou passageiro`）。
- **全局通知条** `#notices`：保养到期提示 `#mt-aviso`、通知关闭提示 `#notif-warning`、后台定位提示 `#bgloc-warning`。
- **底部导航**（`index.html:1007-1018`）：`Painel`、`Abastecer`、`Histórico`、`Ajustes`，以及“更多”中的 `Resumo`、`Detalhes`、`Sensores`、`Manutenção`、`Falhas`。
- **标签页**：`tab-dash`（仪表盘，六套主题）、`tab-panel`（详情：警报、转速/车速/温度、油耗/电池/TPS/MAP 瓦片、行车电脑、故障摘要）、`tab-summary`（总览）、`tab-sensors`（传感器）、`tab-fuel`（加油与实测油耗）、`tab-maint`（保养：项目与文档）、`tab-history`（历史：行程与故障）、`tab-faults`（故障与就绪状态监测项）、`tab-settings`（设置）。
- **设置首页** `#settings-home`：出行就绪卡 `#ready-summary`/`#readiness`、首次使用向导入口、设置菜单。
- **设置子页**（`data-sub`）：`veiculo`（车辆/配置档案）、`conexoes`（连接：OBD、蓝牙、远程遥测、CAN 监听/固件/蓝牙密码）、`painel`（仪表盘与警报：外观、主题、语音/振动、行驶锁定）、`calibracao`（校准）、`diagnostico`（诊断：总线控制台、采集向导）、`dados`（数据与备份）、`about`（关于：版本、隐私、许可证、开源组件）。
- **对话框/浮层**：微调帮助 `#sc-help`、关于 `#about-panel`、总线控制台 `#console`、采集向导 `#script-panel`、首次使用向导、AI 助手面板、固件更新对话框、蓝牙密码对话框、备份/恢复提示、远程配对卡。

### 4.3 允许翻译 / 明确不译

- **允许翻译**：可见文本节点；`title`、`aria-label`、`placeholder`；JS 生成的用户可见标签、状态、按钮、确认/错误/空状态提示；`dtc-sae.js` 的描述文本；`REASONS`、`MT_LEVEL`、`PC_ECO`、`FUEL_NAMES` 等“显示值”；配置档案/传感器/报警规则的展示名与提示（但文件与键保持不变，见第 5 节）。
- **明确不译**：所有 `id`/`class`/`data-*`/`name`/`for` 属性；`data-tab` 与 `data-sub` 的值；`bridge.*` 方法名；存储键（`app-theme`、`drive_lock`、`app.primeiroUso`、`fw_ask_later_until`、`manutencao.avisoEm`、`capture-script-progress`、`roteiro.bateria`、`backup-restored-message`、`dash.*` 等）；状态/原因/燃料/主题的枚举键；路由与 hash；CAN/OBD 命令与原始输出；DTC 代码；SVG/图片/字体正文；品牌名；单位符号。

### 4.4 WebView 技术约束（汉化时必须保持）

- `app-*.js` 共享全局作用域：不得新增/重名顶层函数或变量（`WebAssetsTest.noDuplicateTopLevelNames`）。
- `index.html` 不得出现重复 `id`，JS 中 `$('...')` 引用的 id 必须存在（`WebAssetsTest.noDuplicateIds`、`everyElementUsedByScriptsExists`）。
- 保持脚本加载顺序：`app-core.js` 最先、`app-main.js` 最后；不得增删脚本或改为内联脚本。
- CSP 禁止内联脚本与 `on*` 属性；所有动态 HTML 必须继续通过 `html\`...\`` 转义模板写入，禁止拼接原始字符串到 `innerHTML`（`WebAssetsTest.htmlOnlyThroughEscapingTag`、`contentSecurityPolicyBlocksInlineCode`）。
- 只改文字，不改 DOM 层级、选择器、事件绑定与样式；`data-tab`/`data-sub` 值被 JS 与浏览器测试直接使用。

## 5. 分区二：Android 原生 / Android Auto

**根目录**：`app/src/main/java/com/universal/obddashboard/`、`app/src/main/res/values/strings.xml`、`app/src/main/assets/`。

### 5.1 文件边界

| 文件/目录 | 内容 | 汉化处理 |
| --- | --- | --- |
| `res/values/strings.xml` | 仅 `app_name = Universal OBD` | **不译**（品牌名）。后续如新增 `values-zh-rCN`，不得改 key 名与默认品牌名。 |
| `res/values/car_hosts.xml`、`colors.xml`、`themes.xml`、`res/xml/*`、`res/drawable/*`、`res/mipmap-anydpi/*` | 主题/颜色/图标/Android Auto 主机白名单 | 无界面文案，不改。 |
| `AndroidManifest.xml` | 组件与 `android:label="@string/app_name"` | 不改；不新增/重命名组件或权限。 |
| `car/TelemetryScreen.kt` | Android Auto 遥测屏：瓦片标题 `RPM`、`Velocidade`、`Motor`、`Consumo`、`Bateria`、`Alertas`；按钮 `Iniciar`/`Parar`；状态 `Captura parada`、`Conectando…`、`Tudo OK`、`Pendente:`、`DTC:`；toast `Abra o app no celular para iniciar`；来源标记 `android_auto_button` | **可译**：上述显示文案（`RPM`、`DTC`、`GPS` 保留）。**不译**：`android_auto_button`、图标资源名、Car App 结构/动作逻辑、`Locale.forLanguageTag("pt-BR")` 的格式逻辑（如需改数字格式须另行评审）。 |
| `car/DynamicsScreen.kt` | 动态屏：标题 `Dinâmica`；瓦片 `Câmbio`、`Inclinação`、`Rumo`、`Força G`、`Curva`、`Altitude`；方向/来源词 `Reta`、`Esquerda`、`Direita`、`bússola`、`celular`、`bússolas`、`sem sensor` | **可译**：显示文案；保留 `GPS`、`P`/`D`/`R`、`D`/`E` 等方向缩写。**不译**：`Locale` 格式逻辑、传感器枚举。 |
| `service/ObdForegroundService.kt` | 前台服务通知与确认弹窗：通知渠道名 `Captura em andamento`、`Alertas do veículo`；标题/正文如 `Universal OBD em execução`、`Encerrar captura?`、`Veículo parado há $minutes min`；通知 ID/渠道 ID/动作常量 | **可译**：通知渠道显示名/描述、通知标题与正文、弹窗文案。**不译**：`CHANNEL_STATUS`、`CHANNEL_ALERTS`、`CHANNEL_STATUS_OLD` 等 ID、Intent action、来源标记、日志 TAG。 |
| `service/AutoDisconnectReceiver.kt` | 车辆连接通知：`${name ?: "Veículo"} conectado`、`Toque para iniciar a captura de telemetria` | **可译**：通知标题/正文（`Veículo` 后备值译“车辆”）。**不译**：广播 action、通知 ID、逻辑。 |
| `service/AlertSpeech.kt`、`service/AlertVoice.kt` | 语音警报：前缀 `Alerta crítico.` / `Atenção.`；朗读归一化规则（`falha(s)`、`(MIL)`、DTC 拆读、单位读法、小数逗号、括号处理）；TTS 语言 `pt-BR` | **可译**：播报前缀与提示文本，但**必须同步**更新归一化正则与 `Locale`（否则会把葡语规则套在中文上）；`TTS` utterance id `aviso-${...}` 不改。此文件属于“代码耦合文案”，需单独评审与测试。 |
| `telemetry/HealthMonitor.kt`、`telemetry/TelemetryEngine.kt`、`obd/UserAlarm.kt`、`obd/Readiness.kt`、`maintenance/OilLife.kt`、`maintenance/Maintenance.kt`、`fuel/ConsumptionReport.kt`、`remote/DeviceStatus.kt` 等 | 状态标签、就绪状态监测项名称（`Falha de ignição`、`Sistema de combustível`、`Catalisador`、`Sonda lambda`、`EGR` 等）、机油类型显示名（`Mineral`/`Semissintético`/`Sintético`）、用户报警消息模板 | **可译**：仅用户可见显示名/消息模板。**不译**：规则/检查 id（`warmup`、`overheat`、`charging`、`stft_idle`、`crank_v` 等）、状态枚举、数据字段、阈值、公式。 |
| `assets/profiles/*.json`（`generic_obd2.json`、`fiat_uno_vivace_7gf.json`） | 车辆配置档案：`vehicle_name`、PID `name`、`alerts[].message`（如 `Superaquecimento: {coolant_temp} °C`）、DTC 自定义描述 | **可译**：上述供界面显示的文本值（保留 `{coolant_temp}`、`{battery_volts}` 等占位符与单位）。**不译**：`schema_version`、`profile_id`、`id`、`command`、`formula`、`unit`、`condition`、`sustain_ms` 等键与值、`init_commands`。此文件同时被镜像到 `server/web/src/modules/projeto/public/perfis/`，见 8.4。 |
| `assets/capture-scripts/generic.json` | 采集向导步骤：`title`、组 `title`/`note`、`before`、`phases[].say`、`pattern.on/off` 等 | **可译**：所有面向用户显示的标题、说明、步骤提示与语音文本（共约 146 个文本字段）。**不译**：`schema_version`、`profile_id`、组/步骤 `id`、`engine`、`measure`、`priority`、`phases[].s`、`pattern.on_s/off_s/repeat` 等结构字段。 |
| `assets/health-rules.json`、`assets/oil-life.json` | 健康检查规则与机油寿命规则（仅 id/阈值/注释，无界面文案） | **不译**；必须与 `server/web/src/modules/devices/health-rules.json`、`server/api/src/oil-life.json` 分别保持字节一致（有测试校验，见 8.4）。 |
| `assets/firmware/LEIA-ME.md` | 固件打包说明（开发者文档） | 非界面文案，不译。 |
| `backup/*.kt`、`bridge/*.kt`、`diagnostics/*.kt`、`export/*.kt` 等 | 备份、桥接、诊断、导出逻辑 | 仅“返回给界面显示的用户可见错误/状态文案”可作候选；**不译**：`bridge.*` 方法名、返回 JSON 字段、错误码、导出文件内容/表头结构、诊断事件名、命令码。 |

### 5.2 允许翻译 / 明确不译

- **允许翻译**：Android Auto 瓦片标题与状态、通知渠道显示名与通知文案、前台服务确认弹窗、语音播报前缀与消息模板、就绪状态监测项显示名、机油类型显示名、用户报警显示消息、配置档案展示字段、采集向导全部步骤文本。
- **明确不译**：`app_name` 品牌名；通知渠道 ID/通知 ID/Intent action/来源标记（如 `android_auto_button`）；`bridge.*` 方法名与字段；SharedPreferences/存储键；数据库表/列；规则/检查/状态枚举 id；OBD 命令码、PID 公式、DTC 代码、CAN 帧；日志 TAG 与诊断事件；单位符号；`assets/health-rules.json` 与 `assets/oil-life.json` 内容；`assets/firmware/LEIA-ME.md`。

### 5.3 原生/Android Auto 技术约束

- `AlertSpeech.kt` 的归一化规则、`AlertSpeechTest.kt` 的断言与 `Locale.forLanguageTag("pt-BR")` 与葡语文本强耦合；翻译警报/语音文案时必须一并设计中文归一化与 TTS 语言，并补/改测试（单独获批）。
- `car/TelemetryScreen.kt` 与 `car/DynamicsScreen.kt` 使用 `Locale.forLanguageTag("pt-BR")` 格式化数字；中文界面下小数/日期格式是否调整需单独决策，不在纯文案修改中改。
- `TelemetryScreenTest.kt` 断言瓦片标题顺序 `RPM, Velocidade, Motor, Consumo, Bateria, Alertas` 与按钮 `Iniciar`；改文案后需同步测试。
- 配置档案与采集向导 JSON 必须保持合法 JSON；占位符（`{coolant_temp}` 等）与结构字段不得变化。
- 任何布局/字号适配（中文较长）属于视觉回归风险，需同场景前后截图或 After-only 说明。

## 6. 分区三：server/web（Handlebars 模板、前端 JS、路由消息）

**根目录**：`server/web/src/`（模板 `*.hbs`、前端 `public/*.js`、路由 `routes.js`、共享 `shared/`）。

### 6.1 文件边界

| 文件/模块 | 内容 | 汉化处理 |
| --- | --- | --- |
| `shared/views/layout.hbs`、`error.hbs`、`shared/views/components/*.hbs`（`sidebar.hbs`、`page-header.hbs`、`empty-state.hbs`、`confirm-modal.hbs`、`form-error.hbs`、`password-strength.hbs`、`data-table.hbs`、`pagination.hbs`、`telemetry-value.hbs`） | 全站外壳、侧边栏导航、页头、空状态、确认弹窗、表单错误、密码强度、表格、分页、遥测值格式 | **可译**：可见文案、按钮、`title`/`aria-label`。**不译**：路由 `href`、partial 名、表单字段名、CSRF 隐藏字段、DOM id/class。 |
| `shared/errors.js` | `MESSAGES`：错误码 → 葡语用户提示（约 60 条） | **可译**：每个错误码对应的提示文本。**不译**：键名/错误码（如 `invalid_credentials`、`password_too_short`、`mfa_code_invalid`、`device_limit` 等）。 |
| `shared/public/js/*.js`（`confirm.js`、`toast.js`、`forms.js`、`tabs.js`、`shell.js`、`theme.js`、`pwa.js`、`otp.js`、`passkey.js`、`live-indicator.js`、`chart-theme.js`、`numeros.js`、`tooltips.js`、`dtc-sae.js`） | 前端通用交互、校验提示、图表/数字格式、DTC 描述 | **可译**：用户提示、校验消息、按钮、图表标签。**不译**：API 路径、事件名、存储键、DOM id、数字格式逻辑。`dtc-sae.js` 描述可译且需与 App 版同步（见 8.4）。 |
| `shared/pwa/offline.html`、`shared/pwa/sw.js` | 离线提示页与 Service Worker | `offline.html` 可见文案可译，`<html lang>` 可改 `zh-CN`；`sw.js` 的缓存名 `obd-offline-v1`、路径与逻辑不改。 |
| `shared/public/css/*.css` | 全站样式 | 无界面文案，不改。 |
| `modules/login/views/*.hbs`、`modules/login/routes.js` | 登录、注册、忘记密码、重置密码、MFA 页面与 `title` | **可译**：页面标题、标签、按钮、说明、错误提示。**不译**：路由、表单 `name`/`action`、cookie、CSRF、登录限流逻辑。 |
| `modules/account/views/*.hbs`、`modules/account/routes.js`、`user-agent.js` | 我的数据、修改密码、确认邮箱、MFA 设置/恢复代码、重新验证、活跃会话、Passkey；设备/浏览器描述 | **可译**：页面标题（如 `Trocar senha`、`Meus Dados`、`Confirmar e-mail`、`Códigos de recuperação`、`Sessões ativas`、`Verificação em duas etapas`）、说明、按钮、设备描述文案。**不译**：路由、字段名、会话 ID、表结构、User-Agent 解析逻辑。 |
| `modules/admin/views/*.hbs`、`modules/admin/routes.js`、`public/admin.js`、`public/mapas.js` | 管理员用户/设置/地图页 | **可译**：页面标题、表单与表格文案、`AUDIT` 操作显示标签（如 `Login recusado`、`Código 2FA recusado`）。**不译**：`AUDIT` 键/审计 action 码、路由、API 字段、地图数据格式。 |
| `modules/devices/views/*.hbs`（`devices`、`device`、`ficha`、`pairing`、`share`、`trip`）、`modules/devices/routes.js`、`adapter-status.js`、`driving.js`、`health.js`、`readiness.js`、`resumo.js`、`trip-export.js`、`public/*.js` | 设备管理/仪表盘、车辆档案、配对码、维修厂链接、行程页、健康/驾驶/总览/报告前端 | **可译**：页面标题（如 `Dispositivos`、`Parear dispositivo`、`Link para a oficina`、`Ficha para a oficina`）、标签、状态（`Sem dados`、`Aprendendo`、`Normal`、`Atenção`、`Verificar`）、说明、图表标签、空状态。**不译**：路由、API 字段、设备 ID、分享 token、下载参数、导出文件格式（CSV/GPX/KML/VBO 结构与列名需单独评估）。`health-rules.json` 不改。 |
| `modules/vehicle/views/panel.hbs`、`modules/vehicle/routes.js`、`public/dash.js`、`vehicle.js`、`dash.css`、`vehicle.css` | 网页仪表盘（与 APK 同款六套主题） | **可译**：仪表标签、状态、提示。**不译**：主题 id、DOM id、数值逻辑、单位符号、API 字段。 |
| `modules/notas/views/notas.hbs`、`modules/notas/routes.js`、`changelog.js` | 项目动态页面外壳与 CHANGELOG 解析 | **可译**：仅 `notas.hbs` 的页面标题/导航/说明等界面外壳。**不译**：`linha-do-tempo.json`、`CHANGELOG.md` 历史长文正文、解析逻辑、版本号。 |
| `modules/projeto/views/*.hbs`（`projeto`、`sobre`、`placa`、`perfis`）、`modules/projeto/routes.js`、`public/projeto.css`、`placa*.mjs`、`modelo3d-*.js`、`*.svg`、`*.glb`、`*.glb.gz`、`perfis/*.json` | 公开项目区：项目介绍、关于、3D 电路板、配置档案库 | **可译**：HBS 模板中的界面文案、标题、说明、按钮。**不译**：SVG/GLB/3D 模型数据与正文、`perfis/*.json` 的结构字段与 `id`/`command`/`formula`/`unit`（展示字段如需翻译须同步 App 版并运行画廊生成脚本）。 |
| `modules/veiculos/views/*.hbs`（`veiculos`、`carro`）、`modules/veiculos/routes.js`、`public/veiculo.js` | 车辆库页面：卡片、车辆页标签（`Resumo`、`Perfil`、`Mapa da rede`、`Medidas`、`Ligação`、`Notas`） | **可译**：模板页面标题、标签、说明、按钮。**不译**：`carros/**` 下的 `notas.md`、`ligacao.md`、`mapa.json`、`veiculo.json`、`imagens.json` 与 `public/carros/**/*.svg` 等数据/图形内容；路由与 slug 不改。 |
| `modules/gateway/routes.js` | API 网关转发 | 无界面文案，不改。 |
| `server.js`、`app.js`、`config.js`、`shared/markdown.js`、`shared/pagination.js`、`shared/protection.js`、`shared/pwned.js` | 服务器装配、配置、Markdown 渲染、分页/保护逻辑 | 非界面文案（或仅日志/错误码），不改。 |

### 6.2 允许翻译 / 明确不译

- **允许翻译**：Handlebars 模板中的全部可见文案、`title`/`aria-label`、页面 `title` 传参、客户端 JS 的提示与校验文本、`shared/errors.js` 的错误提示值、`AUDIT` 显示标签、健康/就绪/驾驶/总览等展示标签、图表标签、离线页文案、`dtc-sae.js` 描述。
- **明确不译**：全部路由与 URL、表单 `action`/`method`/`name`、CSRF 与 cookie 名、DOM id/class、`data-*`、API JSON 字段、错误码、分享 token、查询参数、图表 dataset key、主题 id、单位符号、PWA 缓存名、SVG/GLB/图片/3D 数据、`linha-do-tempo.json`/CHANGELOG 长文、车辆 Markdown/JSON 数据、profile schema 与结构字段。

### 6.3 server/web 技术约束

- 保持 Handlebars 转义与模板结构；不新增内联脚本/样式；不改 partial 引用与布局块。
- 页面标题与提示被 `server/web/test/web.test.js` 与 `server/web/test/telas.mjs` 以葡语片段断言（见第 8 节），汉化实施时必须同步更新这些断言（另行获批）。
- `modules/devices/health-rules.json` 与 App 的 `assets/health-rules.json` 由测试比对，不得单边修改。
- `modules/projeto/public/perfis/*.json` 由 `scripts/galeria-perfis.mjs` 从源档案生成，`perfis.test.js` 校验其与源一致；若翻译档案展示字段，需运行该脚本同步并重跑 `perfis.test.js`。

## 7. 分区四：server/api（用户可见消息/邮件）

**根目录**：`server/api/src/`。该服务主要返回 JSON 与错误码，用户可见文本集中在**邮件**与错误码映射（后者在 `server/web/src/shared/errors.js`）。

### 7.1 文件边界

| 文件 | 内容 | 汉化处理 |
| --- | --- | --- |
| `alerts.js` | 安全事件邮件：`ALERTS` 映射（账户被锁、陌生网络、2FA 错误次数、恢复代码使用等）的主题与正文；`RODAPE` 自动安全提醒页脚；`deOnde` 来源行 | **可译**：邮件主题、正文模板、页脚、`Endereço de origem`/`não informado` 等显示标签。**不译**：`ALERTS` 键名、模板变量、IP/时间格式逻辑、`TZ` 常量。正文中的 `Meus Dados` 等界面名称按术语表译。 |
| `vehicle-alerts.js` | 车辆邮件提醒：蓄电池低、过热、DTC、保养到期、设备静默、区域进出、碰撞等主题/正文与 `RODAPE` | **可译**：邮件主题/正文/页脚显示文本；保留 `IMPACT_EVENT`、规则 id、阈值、变量。**不译**：数据库字段、规则常量、逻辑；保持现有隐私设计（正文不带定位信息）。 |
| `routes/account.js` | 邮箱变更确认邮件（`Confirme seu e-mail`）、旧邮箱通知（`Seu e-mail foi alterado`） | **可译**：主题与正文显示文案。**不译**：路由、token、URL 结构、表/列名、审计 action。 |
| `routes/security.js` | 重置密码邮件（`Redefinir senha`）、密码已更改通知（`Sua senha foi alterada`）等 | **可译**：主题与正文显示文案。**不译**：路由、token、URL、表/列名、限流逻辑。 |
| `mail-template.js` | 邮件 HTML 包装：按钮 `Abrir o link`、提示 `Se o botão não abrir, copie o endereço:`、页脚 `Telemetria OBD · e-mail automático, não precisa responder.`、品牌名 `Telemetria OBD`；`<html lang="pt-BR">` | **可译**：按钮/提示/页脚显示文案；实施时将 `<html lang>` 改 `zh-CN`。**关键耦合**：`FOOTER_START = /^Este é um aviso automático/` 与 `LABEL_LINE = /^(Endereço de origem|Última tentativa): /` 用于识别页脚/标签行，翻译 `RODAPE`/标签时必须同步修改这两个正则，否则 HTML 排版会失效。**不译**：`LOGO_CID`、颜色 `C`、字体、HTML 结构、附件名 `logo.png`。 |
| `mailer.js` | 邮件队列发送 | 无界面文案，不改。 |
| `routes/auth.js`、`admin.js`、`device.js`、`devices.js`、`maps.js`、`passkeys.js`、`shares.js`、`app.js`、`errors.js`、`schemas.js`、`security.js` | 认证/设备/分享/校验/错误码 | 返回错误码（如 `invalid_credentials`、`too_many_requests`、`not_found`）；**不译**错误码与 JSON 字段。面向用户的提示文本在 `server/web/src/shared/errors.js`。若个别响应含人类可读消息值，只译值不改 key/状态码。 |
| `consumo.js`、`maintenance.js`、`oil-life.js`、`health-trips.js`、`fuel.js`、`driving.js`、`trips.js`、`privacy-zones.js`、`alert-areas.js`、`map-match.js`、`maps.js`、`networks.js`、`session.js`、`totp.js`、`track-corrections.js`、`data-export.js`、`db.js`、`worker.js`、`config.js`、`server.js` | 业务计算、数据结构、存储与调度 | 以字段/算法/存储为主，不因汉化改动；仅邮件/用户可见消息文本可译。 |

### 7.2 允许翻译 / 明确不译

- **允许翻译**：邮件主题、正文模板、页脚、按钮与标签显示文本；错误提示映射值（在 `server/web/src/shared/errors.js`）；必要时邮件模板的 `<html lang>`。
- **明确不译**：API 路由与端点、JSON 字段与错误码、`ALERTS` 键名、规则/事件常量、数据库表/列、token/URL 结构、阈值与算法、`LOGO_CID`、邮件颜色/字体/附件、`oil-life.json` 规则内容、日志与诊断事件名。

### 7.3 server/api 技术约束

- 邮件正文为纯文本模板，可能含 URL、用户名、时间、IP 等变量；翻译时不得改变换行/空行结构（`splitBody` 以空行分段），不得破坏 URL 独立成行的规则（`URL_LINE` 会被渲染成按钮）。
- 邮件页脚/标签与 `mail-template.js` 正则强耦合（见 7.1）；翻译必须同步更新 `FOOTER_START`、`LABEL_LINE` 及测试。
- 安全邮件与车辆邮件不得新增敏感信息（密码、验证码、token、定位）；保持现有隐私约束。

## 8. 需要关注的测试目录与测试影响

以下三个测试目录在本次审计中**只读**；未来汉化时必须运行并在获批范围内更新断言。

### 8.1 `app/src/test`（Android JVM 单元测试）

重点文件与影响：

- `java/com/universal/obddashboard/car/TelemetryScreenTest.kt`：断言 Android Auto 瓦片标题 `RPM, Velocidade, Motor, Consumo, Bateria, Alertas` 与动作 `Iniciar`。
- `java/com/universal/obddashboard/service/AlertSpeechTest.kt`：断言语音前缀 `Alerta crítico.`/`Atenção.`、单位归一化（`graus`、`volts`、`litros`、`rotações por minuto`）与葡语整句输出。
- `java/com/universal/obddashboard/web/WebAssetsTest.kt`：校验 `index.html` 与 `app-*.js` 的结构约束（无重复顶层名/无重复 id/JS 引用的 id 存在/`html\`...\`` 转义/CSP/脚本顺序），任何 HTML/JS 文案修改都必须继续通过。
- `java/com/universal/obddashboard/web/DtcTableTest.kt`：校验 `assets/web/dtc-sae.js` 的 DTC 代码格式、数量与唯一性（代码键不可改）。
- `java/com/universal/obddashboard/obd/ObdCoreTest.kt`：断言配置档案中的 DTC 描述（如 `Sonda lambda pré-catalisador (HEGO 1)`）。
- `java/com/universal/obddashboard/obd/ProfileSchemaTest.kt`、`telemetry/HealthRulesTest.kt`、`maintenance/OilLifeTest.kt`：校验嵌入式 `assets/profiles/*.json`、`assets/health-rules.json`、`assets/oil-life.json` 的结构与规则；翻译展示字段时不得破坏结构。
- 其余警报/保养/就绪测试：`telemetry/FuelReservePanelAlertTest.kt`、`telemetry/UserAlarmEngineTest.kt`、`telemetry/OilAndChargeLightAlertTest.kt`、`telemetry/BatteryWeakAlertTest.kt`、`telemetry/HealthMonitorTest.kt`、`maintenance/MaintenanceTest.kt`、`obd/ReadinessTest.kt`、`fuel/ConsumptionReportTest.kt`、`bridge/BridgeContractTest.kt` 等；其中消息/标签断言需在文案变更时核对。
- 建议运行（具备 Android SDK/JDK 环境时）：`./gradlew test`（Windows：`gradlew.bat test`）。

### 8.2 `server/web/test`（Node 测试 + 浏览器屏幕测试）

重点文件与影响：

- `web.test.js`（约 81 个 `test`）：大量断言页面/响应中的葡语短语，例如 `Senha ou código incorretos`、`Nenhum abastecimento ainda`、`Escolha a conta`、`Própria.`、`Viagens e tempo dirigindo: dos últimos 90 dias guardados no painel.`、`Sensores`、`Senha do Bluetooth` 等；另校验 `health-rules.json` 与 App 版一致（约 `web.test.js:1619`）。
- `telas.mjs`（无头 Chrome 屏幕测试）：直接加载 `app/src/main/assets/web/index.html` 并操作面板与 App 界面；大量使用 id/选择器，但也有葡语文本断言，如 `/Gasolina × etanol/`、`/O manual pede 5W-30 API SL ou superior/`、`/Mineral/`、`/Classificação API/`、`Oficina (link)`、固件对话框 `2.5 → 2.6` / `firmware 3.0`、蓝牙密码状态文本等。需 `TEST_DATABASE_URL` 与 Chrome（`CHROME_BIN`）。
- `perfis.test.js`：校验所有 profile 符合 schema，且 `server/web` 画廊副本是最新（`scripts/galeria-perfis.mjs`）；翻译 profile 展示字段时需重新生成副本。
- `markdown.test.js`：Markdown 渲染测试，通常不受纯界面文案影响，但若改动模板/渲染需运行。
- 建议运行：`cd server/web && npm test`（Node ≥ 22）；屏幕测试：`TEST_DATABASE_URL=... node test/telas.mjs`。

### 8.3 `server/api/test`（Node API 测试）

重点文件与影响：

- `api.test.js`（约 123 个 `test`）：断言邮件主题/正文，例如 `/Código de recuperação usado/`、`/restam 9 códigos/`、`/código errado/`；同时大量断言错误码与状态码（这些不应因翻译改变）。
- `vehicle-alerts.test.js`：断言邮件主题 `/Avisos do carro por e-mail/` 及规则行为。
- `oil-life.test.js`：校验 `server/api/src/oil-life.json` 与 App 版 `app/src/main/assets/oil-life.json` 一致（镜像不可单边改）。
- `maintenance.test.js`、`consumo.test.js`、`maps.test.js`、`map-match.test.js`、`privacy.test.js`、`passkeys.test.js`：主要断言数据结构/错误码/行为，纯文案翻译通常不影响，但应回归。
- 建议运行：`cd server/api && npm test`（Node ≥ 22；测试环境需 PostgreSQL/`TEST_DATABASE_URL`，按仓库既有方式配置）。

### 8.4 跨文件同步与测试雷区（汉化前必读）

1. **健康规则镜像**：`app/src/main/assets/health-rules.json` ↔ `server/web/src/modules/devices/health-rules.json`，由 `server/web/test/web.test.js` 校验一致；不译，不得单边改。
2. **机油寿命规则镜像**：`app/src/main/assets/oil-life.json` ↔ `server/api/src/oil-life.json`，由 `server/api/test/oil-life.test.js` 校验；不译。
3. **配置档案镜像**：`app/src/main/assets/profiles/*.json` ↔ `server/web/src/modules/projeto/public/perfis/*.json`（由 `scripts/galeria-perfis.mjs` 生成，`perfis.test.js` 校验）。若翻译 `vehicle_name`、PID `name`、`alerts[].message` 等展示值，必须两侧同步并重跑生成脚本与测试。
4. **DTC 描述表镜像**：`app/src/main/assets/web/dtc-sae.js` ↔ `server/web/src/shared/public/js/dtc-sae.js`；描述可译，代码键不可改，两侧需同步；`DtcTableTest.kt` 校验代码格式/唯一性。
5. **语音归一化耦合**：`AlertSpeech.kt` 的朗读归一化规则和 `AlertSpeechTest.kt` 与葡语文本绑定；改警报文案必须联动。
6. **邮件模板正则耦合**：`server/api/src/mail-template.js` 的 `FOOTER_START`、`LABEL_LINE` 与葡语页脚/标签绑定；改 `RODAPE`/来源行必须联动。
7. **浏览器测试依赖**：`server/web/test/telas.mjs` 直接读取 App WebView 的 `index.html`，并断言多处中文替换后会变化的葡语文本；改 WebView 文案后必须检查并（在获批后）更新该测试。
8. **数字/日期/语音语言**：`AlertSpeech.kt`、`car/TelemetryScreen.kt`、`car/DynamicsScreen.kt` 使用 `Locale.forLanguageTag("pt-BR")`；中文界面下是否改为 `zh-CN` 属于行为变更，需单独决策与测试。
9. **HTML `lang`**：App `index.html`、`offline.html`、邮件模板中的 `<html lang="pt-BR">` 在实施汉化时应改为 `zh-CN`（元数据改动，随对应文件进行）。

## 9. 建议的并行汉化分工（未来实施，不重叠边界）

| 工作包 | 文件边界 | 说明/注意 |
| --- | --- | --- |
| A. WebView 结构层 | 仅 `app/src/main/assets/web/index.html` | 只改可见文本/`aria-label`/`placeholder`/`<html lang>`；不动 id/`data-*`/脚本顺序/CSP/样式。 |
| B. WebView 核心与仪表 JS | `app-core.js`、`app-main.js`、`app-painel.js`、`dash.js`、`app-computador.js`、`app-resumo.js`、`app-historico.js`、`hold.js`、`tema.js` | 只改字符串字面量中的显示文案；保留枚举 key、存储键、bridge 方法名。 |
| C. WebView 业务功能 JS | `app-abastecimentos.js`、`app-manutencao.js`、`app-falhas.js`、`app-ajustes.js`、`app-dispositivo.js`、`app-remoto.js`、`app-backup.js`、`app-assistente.js`、`app-console.js`、`app-roteiro.js`、`app-boasvindas.js`、`app-direcao.js`、`app-firmware.js`、`app-senha.js` | 同上；与 A 包通过约定 id 对齐，不改 HTML。 |
| D. WebView 数据文案（高耦合） | `app/src/main/assets/web/dtc-sae.js` + `server/web/src/shared/public/js/dtc-sae.js`；`app/src/main/assets/profiles/*.json` + `server/web/src/modules/projeto/public/perfis/*.json`；`app/src/main/assets/capture-scripts/generic.json` | 需同步镜像/生成脚本并运行对应测试；不改结构字段、id、command、formula。 |
| E. Android 原生/Android Auto | `app/src/main/java/com/universal/obddashboard/car/*.kt`、`service/ObdForegroundService.kt`、`service/AutoDisconnectReceiver.kt`、`service/AlertSpeech.kt`、`service/AlertVoice.kt`、`telemetry/*.kt`、`obd/UserAlarm.kt`、`obd/Readiness.kt`、`maintenance/OilLife.kt` 等（仅显示文案）；`res/values/strings.xml` 预期不改 | 不改规则 id/枚举/命令/日志；`AlertSpeech.kt` 与 `TelemetryScreenTest.kt`/`AlertSpeechTest.kt` 的联动需单独获批；不碰 D 包 JSON。 |
| F. server/web 公共与账户模块 | `shared/views/**`、`shared/errors.js`、`shared/public/js/**`（含 `dtc-sae.js` 的同步由 D 负责时此处不重复改）、`shared/pwa/offline.html`、`modules/login/**`、`modules/account/**`、`modules/admin/**` | 只改模板/提示值；保留路由/字段/错误码/cookie/CSRF。 |
| G. server/web 业务模块 | `modules/devices/views/**`、`modules/devices/public/**`、`modules/devices/routes.js` 及 `adapter-status.js`/`driving.js`/`health.js`/`readiness.js`/`resumo.js`/`trip-export.js` 的显示标签；`modules/vehicle/**`；`modules/notas/views/notas.hbs`；`modules/projeto/views/**`；`modules/veiculos/views/**` | 不改 `health-rules.json`、`linha-do-tempo.json`、SVG/GLB/3D、`carros/**` 数据、profile schema；与 F 包不重叠。 |
| H. server/api 邮件 | `alerts.js`、`vehicle-alerts.js`、`routes/account.js`、`routes/security.js`、`mail-template.js` | 只改邮件主题/正文/页脚显示文本；`mail-template.js` 正则与 `<html lang>` 联动；不改错误码/字段/算法/阈值。 |

> 说明：以上分工仅用于后续汉化实施；本审计不执行任何代码修改，只产出两份文档。

## 10. 验收与检查清单

**本次审计**：
- [x] `docs/zh-CN/GLOSSARY.md` 与 `docs/zh-CN/LOCALIZATION_SCOPE.md` 均已创建且非空。
- [x] 未改动 `app/`、`server/`、`.github/` 下任何文件（`git status --short` 仅显示两份新增文档；审计开始前已存在的未跟踪 `.agent-teams/`、`NUL` 未触碰）。

**未来汉化实施（建议验收）**：
- [ ] 允许范围内的所有用户可见葡语文案已译为简体中文，核心术语与 `GLOSSARY.md` 一致。
- [ ] 所有技术标记、品牌名、路由、DOM id、`data-*`、bridge 方法名、存储键、字段名、事件名、命令码、占位符保持不变。
- [ ] 未翻译 CHANGELOG/`linha-do-tempo.json` 长文、SVG/GLB/图片正文、长篇 Markdown 与数据内容。
- [ ] 镜像文件（health-rules、oil-life、profiles、dtc-sae）保持同步。
- [ ] 已运行 `app/src/test`、`server/web/test`、`server/api/test`；受影响的葡语断言已按获批范围同步更新。
- [ ] 若涉及布局/字号调整，已附同场景、同视口、同主题的前后截图（或 After-only 说明）。
