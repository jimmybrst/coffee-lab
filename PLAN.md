# PLAN.md — 咖啡实验室（iPhone 14 Pro 烘焙失重、纯豆成本与金杯萃取 PWA）定稿方案与审核规范

> **文档用途（供新对话审核 / 迭代使用）**  
> 本文档是项目的**单一事实来源（Single Source of Truth）**，完整记录了与用户确认定稿的产品需求、数学公式、蓝牙协议规范、涉及文件职责、本机环境与技术约束、量化验收标准以及 GitHub 第一版发布计划。  
> **当前仓库状态**：工作区已包含按本方案完成的第一版（v1）未提交代码实现（基于 `526f51a Initial commit`）。审核 Agent（Neon）可直接对照本文档执行 **「方案合理性审查 + 现有代码逐项交叉审计与验收测试」**。

---

## 1. 项目背景与定稿范围

### 1.1 目标设备与软件形态（分阶段演进）
- **目标机型**：**iPhone 14 Pro**（逻辑视口 `393 × 852 pt`，`@3x` Retina，顶部灵动岛 Dynamic Island 安全区，底部 Home Indicator 横条安全区）。
- **第一阶段（当前 v1 定稿）**：**零构建依赖的离线 PWA 手机网页应用**
  - 通过 iOS Safari「分享 → 添加到主屏幕」以 `standalone` 全屏模式独立运行，视觉与交互对齐原生 App。
  - **选型原因**：当前开发机（macOS）未安装完整 `Xcode.app` 且无 Node/npm 构建链；PWA 免编译、支持 Service Worker 全离线缓存，且**规避了苹果免费个人开发者证书每 7 天签名过期需连电脑重装的痛点**。
- **第二阶段（预留演进路径）**：**原生 iOS App 打包（SwiftUI `WKWebView` 或 Capacitor + `CoreBluetooth`）**
  - 代码中已在蓝牙层预留 `window.NativeBLEBridge` 原生桥接接口，后续接入原生 iOS 蓝牙时业务与界面代码无需重构。

### 1.2 用户已确认的三大核心功能边界
1. **功能 1 + 功能 3 同页联动（烘焙失重率 + 熟豆纯豆成本）**
   - 用户明确选择：**同页联动，且仅核算「纯生豆失重折算后的熟豆纯原料成本」**（`元/kg`、`元/500g`、`元/g`、`元/包`、`元/杯` 及本锅预计出包/出杯数），**不掺杂**包装袋、水电燃气、人工分摊或毛利率反推等冗余输入，保持极简顺手。
2. **功能 2（咖啡冲煮萃取率 + 蓝牙浓度仪支持 + 金杯图表）**
   - 用户明确选择：同时支持 **手冲/滴滤**、**意式浓缩 (Espresso)**、**浸泡式（杯测/法压/聪明杯）** 三种模式切换，各模式独立记忆输入草稿，并配备 **18%–22% 金杯区间可视化图表** 与九宫格风味调整建议。
   - 浓度仪（TDS 折射仪）：优先保障手动输入（数字键盘 + 微调步进器）1 秒完成；同时内置蓝牙 BLE 读取能力（原生支持市面主流开源协议的 **DiFluid R2 Extract** 及通用 BLE 数值透传，针对 iOS Safari 限制提供 **Bluefy** 蓝牙浏览器直连引导与一键模拟读数体验）。
3. **本地历史档案、横向对比与备份导出**
   - 用户明确选择：需要本地保存**烘焙批次**与**冲煮记录**，支持跨页关联（冲煮时可选用已存熟豆自动算出该杯粉量的纯豆成本）、关键词搜索、一键「载入复算」、勾选 2–3 条记录**横向对比**，以及 **CSV 表格导出**与 **JSON 备份导入/恢复**。

---

## 2. 核心业务逻辑与数学公式规范

审核时需严格核对代码实现（主要在 `js/formulas.js` 与 `js/bluetooth.js`）是否与以下物理及数学定义完全一致：

### 2.1 烘焙失重率与出品率
设生豆入锅重为 $W_{\text{green}}$ (g)，熟豆冷却除银皮后净重为 $W_{\text{roasted}}$ (g)，合法条件为 $W_{\text{green}} > 0$ 且 $0 < W_{\text{roasted}} \le W_{\text{green}}$：

- **脱水失重克数**：
  $$\Delta W = W_{\text{green}} - W_{\text{roasted}}$$
- **烘焙失重率 (%)**：
  $$\text{Loss (\%)} = \frac{W_{\text{green}} - W_{\text{roasted}}}{W_{\text{green}}} \times 100\%$$
- **熟豆出品率 (%)**：
  $$\text{Yield (\%)} = \frac{W_{\text{roasted}}}{W_{\text{green}}} \times 100\% = 100\% - \text{Loss (\%)}$$
- **失重成本溢价率 (%)**（同克重熟豆相比生豆的纯原料单价涨幅）：
  $$\text{Markup (\%)} = \left(\frac{W_{\text{green}}}{W_{\text{roasted}}} - 1\right) \times 100\%$$
- **烘焙度参考区间提示**：
  - `< 11.2%`：极浅烘 / 脱水偏少
  - `11.2% – 13.8%`：浅烘 · 花果酸质
  - `13.8% – 16.0%`：中浅~中烘 · 甜感均衡
  - `16.0% – 18.2%`：中深烘 · 醇厚焦糖
  - `≥ 18.2%`：深烘 · 浓郁低酸

### 2.2 熟豆纯豆成本守恒换算
支持三种生豆计价输入模式，切换计价单位时应自动平滑换算当前输入值：
1. `per_kg`（按 `元/kg` 输入 $P$）：$c_{\text{green/g}} = \frac{P}{1000}$，$C_{\text{batch}} = W_{\text{green}} \times c_{\text{green/g}}$
2. `per_500g`（按 `元/500g` 输入 $P$）：$c_{\text{green/g}} = \frac{P}{500}$，$C_{\text{batch}} = W_{\text{green}} \times c_{\text{green/g}}$
3. `batch_total`（按 `本锅生豆总价` 输入 $P$）：$C_{\text{batch}} = P$，$c_{\text{green/g}} = \frac{P}{W_{\text{green}}}$

由质量与成本守恒（本锅总成本全部归集至实得熟豆净重）：
- **熟豆每克纯成本**：$c_{\text{roasted/g}} = \frac{C_{\text{batch}}}{W_{\text{roasted}}}$
- **熟豆每公斤成本**：$C_{\text{roasted/kg}} = c_{\text{roasted/g}} \times 1000$
- **熟豆每 500g 成本**：$C_{\text{roasted/500g}} = c_{\text{roasted/g}} \times 500$
- **单包熟豆纯成本**（设单包规格 $W_{\text{bag}}$ g）：$C_{\text{bag}} = c_{\text{roasted/g}} \times W_{\text{bag}}$，本锅可装包数 $= \frac{W_{\text{roasted}}}{W_{\text{bag}}}$
- **单杯咖啡纯豆成本**（设单杯粉量 $W_{\text{dose}}$ g）：$C_{\text{cup}} = c_{\text{roasted/g}} \times W_{\text{dose}}$，本锅可出杯数 $= \frac{W_{\text{roasted}}}{W_{\text{dose}}}$

### 2.3 三模式冲煮萃取率（Extraction Yield, EY%）
设干粉重为 $D$ (g)，总注水量为 $W_{\text{water}}$ (g)，实得咖啡液重为 $W_{\text{bev}}$ (g)，浓度仪实测总溶解固形物百分比为 $\text{TDS}$ (%)，合法条件为 $D > 0$ 且 $0 < \text{TDS} < 100$：

1. **手冲 / 滴滤模式 (`filter`，渗滤体系 Percolation)**：
   - 以**实得下壶咖啡液重** $W_{\text{bev}}$ 为基准：
     $$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$$
   - **未称下壶液重快捷估算辅助**：提供一键按钮按咖啡粉平均吸水滞留比 $R = 2.0\text{ g/g}$ 估算：
     $$W_{\text{bev, est}} = \max(0,\; W_{\text{water}} - 2.0 \times D)$$
   - **金杯目标区间**：$\text{EY} \in [18.0\%,\; 22.0\%]$，$\text{TDS} \in [1.15\%,\; 1.45\%]$。

2. **意式浓缩模式 (`espresso`)**：
   - 以**杯中浓缩出液重（Yield）** $W_{\text{bev}}$ 为基准：
     $$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$$
   - 同时展示浓缩粉液比 $1 : (W_{\text{bev}} / D)$。
   - **金杯目标区间**：$\text{EY} \in [18.0\%,\; 22.0\%]$，$\text{TDS} \in [8.5\%,\; 11.5\%]$。

3. **浸泡式模式 (`immersion`，杯测 / 法压壶 / 聪明杯全浸泡体系)**：
   - **物理依据（SCA / Scott Rao / Jonathan Gagné 平衡体系）**：全浸泡过程中粉渣内部滞留液与杯中滤出液具有完全相同的 TDS 浓度，故必须以**总注水量 $W_{\text{water}}$** 计算（无需称滤出液重）：
     - 标准公式（默认）：
       $$\text{EY}_{\text{std}} (\%) = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D}$$
     - 可选开启 **Gagné 溶质质量守恒精确修正**（计入溶出咖啡固形物对溶液总质量的增量）：
       $$\text{EY}_{\text{exact}} (\%) = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D \times \left(1 - \frac{\text{TDS (\%)}}{100}\right)}$$
   - **金杯目标区间**：$\text{EY} \in [18.0\%,\; 22.0\%]$，$\text{TDS} \in [1.15\%,\; 1.45\%]$。

### 2.4 蓝牙浓度仪通讯协议规范 (`js/bluetooth.js`)
1. **原生桥接预留**：优先检测 `window.NativeBLEBridge`，供未来原生 iOS 壳注入 `CoreBluetooth` 读数。
2. **DiFluid R2 Extract 官方 BLE GATT 协议**：
   - Service UUID：`0x00FF`（兼容 `0x00EE`）
   - Characteristic UUID：`0xAA01`（订阅 Notify + Write 指令）
   - 数据帧格式：`[0xDF, 0xDF, func, cmd, dataLen, ...data, checksum]`
   - 校验和规则：`checksum === (sum(bytes[0 .. 4 + dataLen]) & 0xFF)`，校验失败必须丢弃或标记错误，严禁误填脏数据。
   - `func === 0x03` 测样数据包解析：
     - `data[0] === 0x00`：测样状态（`0` 完成、`11` 测样中、`3` 样品槽无液体）
     - `data[0] === 0x01`：棱镜与样品槽双温度传感器（Big-Endian `uint16 / 10.0` °C）
     - `data[0] === 0x02`：TDS 结果包，`data[1..2]` 为 Big-Endian `uint16`，$\text{TDS (\%)} = \text{uint16} / 100.0$
   - 远程触发单次测样指令：`Uint8Array([0xDF, 0xDF, 0x03, 0x00, 0x00, 0xC1])`。
3. **通用 BLE 兼容回退**：当收到非 `0xDF 0xDF` 帧时，尝试按 UTF-8 文本提取 `(0, 30)` 范围内的浮点数值（兼容串口透传型蓝牙折射仪）。
4. **iOS Safari 降级体验**：当检测到 `navigator.bluetooth` 不可用时，弹窗清晰说明苹果对 iOS Safari 的限制、提供 **Bluefy** 浏览器使用指引，并提供一键「模拟浓度仪蓝牙读数」按钮验证自动填入与金杯打点流程。

---

## 3. 涉及文件清单与职责边界

项目采用清晰的模块化分层，所有文件均位于项目根目录 `./`：

| 文件路径 | 模块职责与边界约束 |
| :--- | :--- |
| `index.html` | 单页应用语义骨架、iPhone 14 Pro 视口与 Apple PWA Meta 声明、三栏底部 Tab 面板、三个底部弹窗（蓝牙连接、横向对比、主屏安装指引）。不包含内联业务脚本。 |
| `manifest.webmanifest` | 标准 PWA 清单（`display: "standalone"`, `orientation: "portrait"`, 主题背景色 `#14110F`, 多尺寸图标声明）。 |
| `sw.js` | 离线优先（Stale-While-Revalidate / Cache Fallback）Service Worker，预缓存全部 HTML/CSS/JS/图标静态资源，确保无网环境下完整可用。 |
| `css/styles.css` | 视觉设计系统（默认浓缩深色主题 + 羊皮纸浅色主题切换）、iPhone 14 Pro `env(safe-area-inset-top/bottom)` 安全区适配、桌面浏览器 `393 × 852` 仿真机身外框、`tabular-nums` 等宽数字排版。 |
| `js/formulas.js` | **纯函数计算层（零 DOM 依赖）**：烘焙失重率、纯豆成本三模式换算、三模式萃取率与 Gagné 修正、液重吸水估算、金杯九宫格诊断与冲煮调整建议。必须可独立单元测试。 |
| `js/chart.js` | **SVG 金杯控制图渲染层**：自适应手冲/浸泡与意式浓缩两套纵轴量纲，绘制网格、等水粉比/粉液比斜线、18%–22% 金杯甜区、近期同模式历史幽灵点及当前发光落点（含越界坐标安全钳制）。 |
| `js/bluetooth.js` | **蓝牙硬件通讯层**：包含纯函数 `parseDiFluidPacket`、`buildDiFluidSingleTestCommand`、`parseGenericTdsPayload` 以及状态管理类 `RefractometerBLE`。 |
| `js/storage.js` | **本地持久化与备份层**：封装 `localStorage` 读写异常保护、输入草稿自动记忆、烘焙/冲煮 CRUD、带 UTF-8 BOM (`\uFEFF`) 的 CSV 生成器、幂等去重的 JSON 备份合并导入与示例数据注入。 |
| `js/app.js` | **界面状态与事件控制器**：连接 DOM 事件、`+/-` 微调步进器、快捷规格胶囊、跨页熟豆成本关联、历史检索与 2–3 条横向对比表渲染、Service Worker 注册。 |
| `assets/icon.svg` | 咖啡豆 + 金杯弧线 + 折射仪液滴定制矢量图标。 |
| `assets/apple-touch-icon.png` | `180×180` iOS 主屏幕专用高清 PNG 图标。 |
| `assets/icon-192.png` / `assets/icon-512.png` | `192×192` 与 `512×512` PWA 标准 PNG 图标。 |
| `README.md` | 快速启动命令、iPhone 14 Pro 局域网/主屏安装步骤与功能说明。 |
| `PLAN.md` | 本定稿方案、技术约束与审核验收规范文档。 |

---

## 4. 环境与技术硬约束（Technical Constraints）

审核或修改代码时，**必须严格遵守以下硬约束，不得破坏**：

1. **零构建工具与零外部运行时依赖**：
   - 本机无 `node`、`npm`、`bun`，也未安装完整 `Xcode.app`（仅有 macOS 自带 `python3` 与 WebKit `jsc`）。
   - 严禁引入需要打包编译的框架/语法（如 TypeScript、JSX、Vite、Webpack）或任何外部 CDN 脚本/字体（会导致离线断网时白屏或排版崩坏）。必须保持标准原生浏览器 **ES Modules (`<script type="module">`) + 原生 CSS 变量**，任何静态服务器（如 `python3 -m http.server` 或 GitHub Pages）托管即可直接运行。
2. **iPhone 14 Pro 交互与 Safari 兼容性红线**：
   - 所有 `<input>`、`<select>`、`<textarea>` 的计算字号 **必须 `>= 16px`**（防止 iOS Safari 点击输入框时强制放大页面导致布局错位）。
   - 所有数值输入框必须使用 `type="text" inputmode="decimal"`（兼容小数点键盘且避免 iOS `type="number"` 对末尾小数点或本地化分隔符的吞字问题）。
   - 顶部 Header 必须计入 `env(safe-area-inset-top)` 以避让 iPhone 14 Pro 灵动岛（独立主屏模式下约 `59pt`）；底部 TabBar 与浮动弹窗必须计入 `env(safe-area-inset-bottom)` 以避让底部横条（约 `34pt`）。
   - 动态变化的数值区域必须应用 `font-variant-numeric: tabular-nums`，防止增减步进时数字抖动。
3. **安全性与健壮性约束**：
   - 所有写入 `innerHTML` 的用户自定义文本（豆名、烘焙度备注、研磨度、风味笔记等）**必须经过 HTML 转义 (`escapeHTML`)**，严防存储型或导入 JSON 触发的 DOM XSS。
   - `localStorage` 读写与 JSON 导入必须具备 `try/catch` 容错，损坏数据不得导致应用启动崩溃。
   - `sw.js` 中的 `PRECACHE_ASSETS` 列表必须与磁盘真实静态文件路径 100% 匹配（任一路径 404 会导致 `cache.addAll` 整个安装事务失败）。

---

## 5. 量化验收标准与 Neon 审核清单（Acceptance Criteria）

请审核 Agent（Neon）逐项核查并运行自动化脚本或静态审计验证以下标准：

### 5.1 核心数学公式标准测试向量（Test Vectors）
- [ ] **烘焙失重率与成本溢价**：
  - 输入：`生豆 500g`，`熟豆 425g` → 期望：`失重率 = 15.00%`，`出品率 = 85.00%`，`脱水失重 = -75.0 g`，`失重成本溢价 = +17.6%`（精确值 `17.647%`）。
  - 异常边界：`熟豆 520g > 生豆 500g`、`生豆 0g`、`熟豆 0g` 或非数字字符 → 必须安全拦截并提示，不得出现 `NaN`、`Infinity` 或负成本。
- [ ] **纯豆成本三模式等价性**：
  - 在 `生豆 500g → 熟豆 425g`、`单包 200g`、`单杯 15g` 下：
    - 模式 A（`90 元/kg`）、模式 B（`45 元/500g`）、模式 C（`本锅总价 45 元`）三者计算结果必须完全一致：
    - 期望：`本锅生豆投入 = ¥45.00`，`熟豆每公斤 = ¥105.88`（`90 / 0.85`），`单包(200g) = ¥21.18`，`单杯(15g) = ¥1.59`，`可装约 2.1 包 / 可出约 28.3 杯`。
  - 切换计价模式按钮时，输入框金额应按当前生豆克重平滑换算，不丢失原成本基准。
- [ ] **三模式冲煮萃取率准确性**：
  - **手冲/滴滤 (`filter`)**：`粉重 15g`、`注水 225g`、`液重 195g`、`TDS 1.45%` → 期望 `EY = 18.85%`（落入金杯甜区 `badge-green`）；点击「按注水扣2倍吸水估算」应填入 `225 - 15 × 2 = 195.0g`。
  - **意式浓缩 (`espresso`)**：`粉重 18g`、`出液重 36g`、`TDS 10.00%` → 期望 `EY = 20.00%`，`浓缩粉液比 = 1 : 2.00`，落入金杯甜区。
  - **浸泡式 (`immersion`)**：`粉重 12g`、`总注水 200g`、`TDS 1.25%`：
    - 关闭 Gagné 修正 → 期望 `EY = 20.83%`（`200 × 1.25 / 12`）；
    - 开启 Gagné 修正 → 期望 `EY = 21.10%`（`200 × 1.25 / (12 × 0.9875)`）。

### 5.2 蓝牙协议解析与容错验收
- [ ] **DiFluid R2 数据帧解码**：
  - 给定合法 TDS 数据帧 `[0xDF, 0xDF, 0x03, 0x00, 0x03, 0x02, 0x00, 0x8A, 0x50]`（校验和 `(0xDF+0xDF+0x03+0x00+0x03+0x02+0x00+0x8A) & 0xFF = 0x50`，`0x008A = 138`）→ 必须精确解析出 `type: "tds", tdsPct: 1.38`。
  - 篡改末位校验和字节时 → 必须返回 `checksum_error` 并拒绝更新界面 TDS 输入框。
  - 远程测样指令生成必须精确为 `[0xDF, 0xDF, 0x03, 0x00, 0x00, 0xC1]`。

### 5.3 界面绑定、图表、存储与离线 PWA 验收
- [ ] **DOM ID 零断链**：`js/app.js` 中引用的所有静态 DOM ID 必须在 `index.html` 中 100% 存在。
- [ ] **SVG 金杯图表边界安全**：当输入极端值（如 `TDS = 0.2%` 或 `EY = 35%`）时，落点圆标必须安全钳制在绘图区边界内（配合 `clip-path`），不得撑破 SVG 视口。
- [ ] **跨页熟豆关联**：保存一条烘焙记录后，切到「冲煮萃取」页下拉选中该熟豆，修改冲煮粉量（如 `15g → 18g`）时，「本杯豆成本」徽标必须实时联动重算。
- [ ] **历史对比与导出**：
  - 历史列表勾选 2–3 条记录可正常弹出横向对比表；超过 3 条时给出友好提示；切换「烘焙/冲煮」子列表时自动清空已选对比集合。
  - 导出的 CSV 首字符必须包含 UTF-8 BOM (`\uFEFF`)，包含英文逗号或双引号的备注需符合 RFC 4180 转义。
  - 重复导入同一份 JSON 备份文件时，必须按记录 `id` 幂等去重，不得产生重复条目。
- [ ] **PWA 离线完整性**：`sw.js` 预缓存列表与 `manifest.webmanifest` 图标文件全部真实存在且相对路径正确（以 `./` 相对路径适配 GitHub Pages 子目录部署）。

### 5.4 本机免 Node 快速自动化验证方法
审核时可直接利用 macOS 内置的 Apple WebKit JavaScriptCore 引擎（与 iPhone Safari 同源引擎）及 Python3 执行校验：
- WebKit JSC 路径：`/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc`
- 本地预览启动：`python3 -m http.server 8080 --bind 0.0.0.0`

---

## 6. 第一版 GitHub 提交与上线计划（待 Neon 审核通过后执行）

1. **前置核对项（提交前与用户确认）**：
   - **GitHub 仓库配置确认**：正式建仓推送前确认目标 GitHub 用户名、仓库名称（建议如 `coffee-lab`）及可见性（建议 `Public` 以便免费开启 GitHub Pages）。
   - **Git 隐私提交身份与认证**：推送前需配置干净的 `git config user.name` 与 GitHub 匿名邮箱（`<ID>+<username>@users.noreply.github.com`），重写本地默认初始提交作者信息，并完成 `gh auth login`（或通过 Token 安全认证）。
2. **推荐上线方式（GitHub Pages）**：
   - 本项目所有资源引用（`manifest.webmanifest`、`sw.js`、`css/`、`js/`、`assets/`）均已采用相对路径 `./` 编写，天然兼容 `https://<username>.github.io/<repo>/` 子路径部署。
   - 第一版推送到 GitHub `main` 分支并开启 GitHub Pages 后，用户的 **iPhone 14 Pro** 可直接通过 HTTPS 网址在蜂窝网络/任意 Wi‑Fi 下访问并「添加到主屏幕」，获得完整的离线 Service Worker 缓存体验。
