# Tianny Coffee Lab · v2 本地联调计划

### 2026-12-15 · dev 账本与恢复

静态站使用浏览器库存账本。正式路径继承 v1 档案键和首屏，独立预览使用单独的数据库和存储键。本机服务继续用 SQLite。静态站第 3 栏备份档案、偏好、草稿和库存，第 4 栏可单独备份及恢复库存。恢复边界见[数据结构](数据结构.md)。离线回归入口为 `python3 -B tests/preview.py`。

### 手机预览范围

独立站点 coffee-lab-dev 仅部署静态资源。手机在本浏览器记账，无云端服务，离线保留只读。不得将 SQLite、真实订单、测试库或凭据发布到测试站。

更新于 2026-12-14。沿用原项目与 dev → main 流程。先自用跑通，再评估商业化。下方保留 v1 明确的计算公式和发布规范，库存功能以本节和关联文档为准。

1. 共用一套 PWA。Mac 用浏览器，iPhone 沿用原版交互。保留独立试算、本机历史、JSON 和 CSV。
2. 本期只做本地库存管理，不开发云端数据库、云端账号或跨设备同步。Mac 测试版继续使用本机 SQLite，记账需要连接本机服务，无需公网。服务不可用时只查缓存、查历史与计算。
3. 采购 → 烘焙及生拼 → 熟豆及熟拼 → 称重销售或自用。只计纯豆成本，暂不管理预包装商品、客户或多租户。
4. Mac 可导入单锅 Artisan 文件。导入只预填数据，手工确认日期和实际重量后才记账。
5. 每次功能迭代同步维护 [进度](项目进度.md)、[数据结构](数据结构.md)、[业务规则](业务规则.md) 和 [测试清单](测试清单.md)。新功能在 dev 联调，不向 main 发布测试后端。

### 库存表单与原版交互一致性

- 冲煮关联熟豆、库存来源批次和消耗用途共用 `js/glass.js`。单个字段只有一个原生值，玻璃菜单跟随该值显示。动态增加来源时，每行必须有独立的标签、触发器与菜单编号。选择后同步，按 Escape 回焦，点外部关闭，窄屏允许向上展开。
- 采购、烘焙、熟拼、销售和消耗复用原版 `.input-box`、`.step-btn`、`.pill-btn` 和 `.glass-pulse`。字号、槽高、动效与原第 4、7 节一致。业务日期使用系统日期选择器，保留玻璃外框。
- 库存页沿用默认黑金或浅色奶咖光影。仅在冲煮页按金杯结果变色。手机独立站保持测试版短名称和存储隔离。
- 更改控件后在本机测试页及独立测试站验证 [逐项验收](测试清单.md)，覆盖选择、步进、预设、两种主题、减弱动态效果、库存守恒和历史复算。

## v1 历史基线

## PLAN.md — Tianny Coffee Lab（iPhone 14 Pro 烘焙失重、纯豆成本与金杯萃取 PWA）定稿方案与审核规范

> **文档用途（单一事实来源 · 供开发、子代理迭代与独立审核使用）**  
> 本文档完整记录了与用户确认定稿的产品需求、数学公式、涉及文件职责、本机环境与安全技术红线、量化验收标准，以及已完整落地并上线的 **v1.3（纯黑 OLED 流体与液态玻璃）**、**v1.4（Tianny Coffee Lab 品牌焕新、无刘海顶栏、规格与意式 `8%–12%` 精调）**、**v1.5（全屏通铺渐进模糊状态栏与无文字纯净图标）** 与 **v1.6.0（「烘焙度建议」交互参考弹窗、大一号饱满豆子桌面图标与 Git/Pages 工程发布规范化）** 全部技术规格。  
> **v1 线上基线**：**`v1.6.0`**（线上地址 `https://jimmybrst.github.io/coffee-lab/`，`sw.js` 为 `coffee-lab-pwa-v7`，已启用 `dev → main` 分支缓冲、`v1.1.0–v1.6.0` Git Tag 版本标签与 `.github/workflows/deploy-pages.yml` 文档免触发部署工作流）。
> **v1 历史状态**：v1.1.0–v1.6.0 全部需求与自动化回归及深度安全隐私审计已全绿通过，本文档作为后续迭代的单一事实来源。

---

## 1. 项目背景与定稿范围

### 1.1 目标设备、品牌与软件形态
- **应用品牌名称**：
  - 应用全称 / 顶栏品牌名：**`Tianny Coffee Lab`**
  - iPhone 主屏幕图标短名称（`short_name` / `apple-mobile-web-app-title`）：**`Tianny Lab`**
- **目标机型**：**iPhone 14 Pro**（逻辑视口 `393 × 852 pt`，`@3x` Retina，顶部灵动岛 Dynamic Island 安全区，底部 Home Indicator 横条安全区，120Hz ProMotion OLED 屏幕）。
- **软件形态**：**零构建依赖的离线 PWA 手机网页应用**
  - 通过 iOS Safari「分享 → 添加到主屏幕」以 `standalone` 全屏模式独立运行，视觉采用纯黑 OLED + 液态流动光影 + iOS Liquid Glass 动态毛玻璃质感。
  - 免编译、支持 Service Worker 全离线缓存，规避苹果免费开发者证书每 7 天签名过期痛点。

### 1.2 用户已确认的三大核心业务边界
1. **功能 1 + 功能 3 同页联动（烘焙失重率 + 熟豆纯豆成本）**
   - 同页联动，仅核算**「纯生豆失重折算后的熟豆纯原料成本」**（`元/kg`、`元/500g`、`元/g`、`元/包`、`元/杯` 及本锅预计出包/出杯数），不掺杂包装、水电、人工或毛利率反推。
   - 生豆入锅重快捷预设：**`100g`、`227g`、`454g`、`500g`、`1kg`**。
   - 单包熟豆克重快捷预设（3×2 整齐网格）：**`100g`、`200g`、`227g`、`250g`、`454g`、`1kg`**。
2. **功能 2（咖啡冲煮萃取率 + 金杯图表）**
   - 支持 **手冲/滴滤 (`filter`)**、**意式浓缩 (`espresso`)**、**浸泡式 (`immersion`，杯测/法压/聪明杯)** 三种模式切换，各模式独立记忆输入草稿，配备 **18%–22% 金杯区间 SVG 控制图** 与九宫格风味调整建议。
   - 手冲/滴滤模式直接输入实得下壶咖啡液重（**不显示**「按注水扣2倍吸水估算」辅助按钮）。
   - 意式浓缩模式理想浓度（TDS）金杯参考区间为 **`8.0% – 12.0%`**（萃取率 `18.0% – 22.0%`）。
3. **本地历史档案、横向对比与备份导出**
   - 本地保存**烘焙批次**与**冲煮记录**，支持跨页关联（冲煮页通过自定义液态玻璃下拉选择器选用已存熟豆，自动核算本杯豆成本）、关键词搜索、一键「载入复算」、勾选 2–3 条记录**横向对比**，以及 **CSV 表格导出**与 **JSON 备份导入/恢复**。

---

## 2. 核心业务逻辑与数学公式规范

代码实现（`js/formulas.js`）必须与以下物理及数学定义严格一致：

### 2.1 烘焙失重率与出品率
设生豆入锅重为 $W_{\text{green}}$ (g)，熟豆出锅净重为 $W_{\text{roasted}}$ (g)，合法条件为 $W_{\text{green}} > 0$ 且 $0 < W_{\text{roasted}} \le W_{\text{green}}$：
- **脱水失重克数**：$\Delta W = W_{\text{green}} - W_{\text{roasted}}$
- **烘焙失重率 (%)**：$\text{Loss (\%)} = \frac{W_{\text{green}} - W_{\text{roasted}}}{W_{\text{green}}} \times 100\%$
- **熟豆出品率 (%)**：$\text{Yield (\%)} = \frac{W_{\text{roasted}}}{W_{\text{green}}} \times 100\% = 100\% - \text{Loss (\%)}$
- **失重成本溢价率 (%)**：$\text{Markup (\%)} = \left(\frac{W_{\text{green}}}{W_{\text{roasted}}} - 1\right) \times 100\%$
- **烘焙度参考区间**：`< 11.2%` 极浅烘/脱水偏少；`11.2%–13.8%` 浅烘·花果酸质；`13.8%–16.0%` 中浅~中烘·甜感均衡；`16.0%–18.2%` 中深烘·醇厚焦糖；`≥ 18.2%` 深烘·浓郁低酸。

### 2.2 熟豆纯豆成本守恒换算
支持三种生豆计价输入模式（切换单位时自动平滑换算输入金额）：
1. `per_kg`（按 `元/kg` 输入 $P$）：$c_{\text{green/g}} = P / 1000$，$C_{\text{batch}} = W_{\text{green}} \times c_{\text{green/g}}$
2. `per_500g`（按 `元/500g` 输入 $P$）：$c_{\text{green/g}} = P / 500$，$C_{\text{batch}} = W_{\text{green}} \times c_{\text{green/g}}$
3. `batch_total`（按 `本锅生豆总价` 输入 $P$）：$C_{\text{batch}} = P$，$c_{\text{green/g}} = P / W_{\text{green}}$

由质量与成本守恒：
- **熟豆每克纯成本**：$c_{\text{roasted/g}} = C_{\text{batch}} / W_{\text{roasted}}$
- **熟豆每公斤 / 每 500g 成本**：$C_{\text{roasted/kg}} = c_{\text{roasted/g}} \times 1000$，$C_{\text{roasted/500g}} = c_{\text{roasted/g}} \times 500$
- **单包成本**（规格 $W_{\text{bag}}$ g）：$C_{\text{bag}} = c_{\text{roasted/g}} \times W_{\text{bag}}$，可装包数 $= W_{\text{roasted}} / W_{\text{bag}}$
- **单杯成本**（粉量 $W_{\text{dose}}$ g）：$C_{\text{cup}} = c_{\text{roasted/g}} \times W_{\text{dose}}$，可出杯数 $= W_{\text{roasted}} / W_{\text{dose}}$

### 2.3 三模式冲煮萃取率（Extraction Yield, EY%）
设干粉重 $D > 0$，总注水量 $W_{\text{water}}$，实得液重 $W_{\text{bev}}$，实测浓度 $0 < \text{TDS} < 100$：
1. **手冲 / 滴滤 (`filter`)**：$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$；金杯目标区间：`EY 18.0% – 22.0%`，`TDS 1.15% – 1.45%`。
2. **意式浓缩 (`espresso`)**：$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$；金杯目标区间：**`EY 18.0% – 22.0%`，`TDS 8.0% – 12.0%`**（v1.4 更新）。
3. **浸泡式 (`immersion`)**：以总注水量为基准，默认 $\text{EY}_{\text{std}} = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D}$，开启 Gagné 溶质质量修正时 $\text{EY}_{\text{exact}} = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D \times (1 - \text{TDS (\%)} / 100)}$；金杯目标区间：`EY 18.0% – 22.0%`，`TDS 1.15% – 1.45%`。

---

## 3. 涉及文件清单与职责边界

| 文件路径 | 模块职责与 v1.4 / v1.5 现状说明 |
| :--- | :--- |
| `assets/apple-touch-icon.png` | `180×180` iOS 主屏幕专用满出血 PNG 图标（v1.5 无文字纯净版，**v1.6.0 按 `1590×1590` 居中紧致重裁放大豆子主体至画布高度 `85.3%`**，已剥离全部 EXIF/XMP 元数据）。 |
| `assets/icon-192.png` / `assets/icon-512.png` | `192×192` 与 `512×512` PWA 标准满出血 PNG 图标（**v1.6.0 同步重裁放大豆子主体**，覆盖桌面图标与应用内顶栏 Logo）。 |
| `.github/workflows/deploy-pages.yml` | **v1.6.0 新增**：GitHub Pages 官方 Actions 部署工作流，配置 `paths-ignore: ['**.md']`（修改 Markdown 文档不触发冗余部署），并仅打包运行时静态资产。 |
| `manifest.webmanifest` | PWA 清单（v1.4 已完成）：`name` 为 `"Tianny Coffee Lab"`，`short_name` 为 `"Tianny Lab"`，仅保留 192/512 PNG（`any` 与 `maskable`），无 `icon.svg` 引用。 |
| `index.html` | 页面骨架与 PWA Meta（v1.4 + v1.5 已完成）：标题 `Tianny Coffee Lab`、主屏短名 `Tianny Lab`、顶栏单行图标+品牌名、生豆预设 `100g/227g/454g/500g/1kg`、删除「冷却除银皮后净重」、单包 `3×2` 预设含 `1kg`、移除 `#btn-estimate-bev`；**v1.5 升级 `apple-mobile-web-app-status-bar-style="black-translucent"` 并新增 `.status-bar-blur` 渐进模糊层**。 |
| `css/styles.css` | 视觉设计系统（v1.4 + v1.5 已完成）：`.app-header` 为透明自然流无边框顶栏；新增单包 `.preset-pills-grid-3` `3×2` 网格并清理 `.field-hint-btn`；**v1.5 新增 `.status-bar-blur` 顶部安全区渐进式毛玻璃模糊过渡与深/浅双主题 `--status-blur-bg` 柔光变量**。 |
| `js/formulas.js` | 纯函数计算层（v1.4 已完成）：意式浓缩 `tdsMin: 8.0, tdsMax: 12.0`；更新手冲缺液重提示文案（不再提及已移除的估算按钮）。 |
| `js/app.js` | 界面交互控制器（v1.4 已完成）：彻底移除 `#btn-estimate-bev` DOM 引用与事件监听；意式浓缩提示文案为 `浓缩理想参考 8.0% – 12.0%`；JSON 备份导出前缀为 `Tianny_Coffee_Lab_备份_`。 |
| `js/chart.js` | SVG 金杯控制图渲染层：读取 `getModeConfig("espresso")` 自动将意式浓缩绿色金杯甜区上下边精确对齐至纵轴 `8% – 12%` 主刻度线。 |
| `js/storage.js` | 本地持久化与安全备份层：**严禁修改既有 `localStorage` 存储键名（`coffee_lab_roasts_v1` 等）**，确保用户本机历史档案 100% 无损兼容。 |
| `sw.js` | 离线优先 Service Worker：已移除 `./assets/icon.svg`（精确预缓存 11 项静态文件），缓存版本已升级至 **`coffee-lab-pwa-v7`（v1.6.0）**。 |
| `README.md` / `项目进度.md` | 同步记录品牌名称、无文字新图标引用、v1.4/v1.5 里程碑与全量验证结果。 |

---

## 4. 环境与技术硬约束（Technical Redlines）

1. **零构建工具与零外部运行时依赖**：
   - 本机无 `node`、`npm`、`bun`，未安装完整 `Xcode.app`（使用 macOS 自带 `python3`、`sips` 与 WebKit `jsc` 处理图像和自动化验证）。
   - 保持纯原生 ES Modules + 原生 CSS，严禁引入外部 CDN 资源。
2. **iPhone 14 Pro 交互与兼容性红线**：
   - 所有表单控件与自定义玻璃选择器触发器字号 **必须 `>= 16px`**（防 Safari 自动缩放）；数值框保持 `type="text" inputmode="decimal"`；数值展示保持 `tabular-nums`。
   - 保持 v1.3 的纯黑 OLED 底色、液态流动背景（`.liquid-bg`）、金杯状态流体联动、自定义液态玻璃下拉选择器与动态玻璃步进器体验零退化。
   - 保持 v1.5 的 `apple-mobile-web-app-status-bar-style="black-translucent"` 全屏通铺与 `.status-bar-blur` 渐进式毛玻璃过渡（禁止回退为在浅色模式产生顶部实心黑条的 `default` 模式，亦禁止在 `.app-header::before` 上添加遮罩）。
3. **安全、存储兼容与隐私红线**：
   - 保持严格 `Content-Security-Policy`（`script-src 'self'`）与 `escapeHTML()` 转义。
   - **严禁更改 `localStorage` 既有 Key 名称**，确保老版本升级无缝继承全部本地数据。
   - **隐私零泄露**：提交代码、图片资产或更新 `PLAN.md` / `项目进度.md` / `README.md` 时，严禁写入本机用户目录绝对路径、真实邮箱或任何敏感信息，PNG 图标须剥离全部 EXIF/XMP 元数据块。

---

## 5. 量化验收标准（v1.3 基线 + v1.4 & v1.5 已验收清单）

### 5.1 v1.4 八项改动专项验收（提交 `760745c` · 已验收）
- [x] **1. 新 App 图标满出血与一致性**：
  - `assets/icon-512.png` (`512×512`)、`assets/icon-192.png` (`192×192`)、`assets/apple-touch-icon.png` (`180×180`) 均生成为合法 PNG，四角满出血深黑底无白边且剥离全部 EXIF/XMP 元数据；
  - 旧 `assets/icon.svg` 已彻底删除，全仓库运行时与 README 无任何 `icon.svg` 残留引用。
- [x] **2. 取消软件刘海（无横条通透顶栏）**：
  - `.app-header` 已移除 `position: sticky`、`background`、`backdrop-filter` 与 `border-bottom`，顶部不再有悬浮毛玻璃横条遮挡滚动内容，直接通透融于底层背景并保留灵动岛安全间距。
- [x] **3. 顶栏品牌与桌面短名精准匹配**：
  - 顶栏左侧显示品牌图标（圆角清晰）+ 单行 **`Tianny Coffee Lab`**，下方旧小字副标题已删除；
  - `apple-mobile-web-app-title` 与 `manifest.webmanifest` 的 `short_name` 均为 **`Tianny Lab`**，`name` 为 **`Tianny Coffee Lab`**。
- [x] **4. 生豆入锅重快捷预设**：
  - `#green-weight-presets` 精确显示 5 个胶囊：**`100g`、`227g`、`454g`、`500g`、`1kg`**（对应 `data-val` 为 `100`、`227`、`454`、`500`、`1000`），点击可正确填入数值并联动高亮。
- [x] **5. 熟豆出锅重右侧小字精准清理**：
  - 「熟豆出锅重」右侧的 `冷却除银皮后净重` 已删除；「生豆入锅重」右侧的 `常用锅量快捷选` **保持原样未删**。
- [x] **6. 单包熟豆克重加入 `1kg` 与 3×2 网格**：
  - 单包熟豆克重下方精确显示 6 个胶囊：**`100g`、`200g`、`227g`、`250g`、`454g`、`1kg`**，采用 `.preset-pills-grid-3` **3 列 × 2 行** 等宽网格排版。
- [x] **7. 冲煮页移除「按注水扣2倍吸水估算」无报错**：
  - `index.html` 中 `#btn-estimate-bev` 已移除；`js/app.js` 中所有对该 ID 的引用与事件绑定及废弃 CSS 已彻底清理，页面初始化与切换三模式时**零 JS 控制台报错**。
- [x] **8. 意式浓缩 `8% – 12%` 三处全联动**：
  - `getModeConfig("espresso")` 的 `tdsMin === 8.0`、`tdsMax === 12.0`；
  - `#tds-target-hint` 显示 `浓缩理想参考 8.0% – 12.0%`，`8.2%` / `11.8%` 均正确判定为理想金杯甜区（`badge-green`）；
  - 意式浓缩 SVG 金杯控制图绿色理想金杯矩形上下边精确对齐 `8%`（`y=152.0`）与 `12%`（`y=60.0`）纵轴刻度线。

### 5.2 v1.5 两项精调专项验收（提交 `a35dcd8` · 已验收）
- [x] **1. 消除顶部实心黑条，升级全屏通铺渐进式毛玻璃状态栏**：
  - `index.html` 已将 `apple-mobile-web-app-status-bar-style` 设为 `black-translucent`，配合 `viewport-fit=cover` 使深/浅页面及流动背景通铺至灵动岛后方；
  - `.status-bar-blur` 固定于视口顶端（`z-index: 45; pointer-events: none;`），采用 `backdrop-filter: blur(18px) saturate(160%)` 与 `mask-image` 渐隐遮罩实现无边框渐进模糊；深色/浅色模式分别配以对应 `--status-blur-bg` 柔光渐隐，桌面 `393×852` 预览下自动隐藏，`.app-header` 顶部间距微调至 `+10px` 保障静止时图标清晰无虚边。
- [x] **2. 全套品牌图标升级为无文字纯净版 PNG & SW `v6`**：
  - 桌面图标（`apple-touch-icon.png` / `icon-192.png` / `icon-512.png`）与应用内顶栏图标全部替换为无文字纯净版满出血 PNG（剥离全部 EXIF/XMP 块，四角深色满出血）；
  - `sw.js` `CACHE_NAME` 升级至 **`coffee-lab-pwa-v6`**，激活时自动清理 `v1–v5` 旧缓存，GitHub Pages 线上字节级核验通过。

### 5.3 v1.6.0 专项验收（已验收）
- [x] **1. 烘焙失重率右上角「烘焙度建议」液态玻璃按钮与参考弹窗**：
  - 取消原 `#roast-level-badge` 自动动态跳出的“中浅~中烘…”文案，改为固定显示液态玻璃胶囊按钮 **`烘焙度建议`**（`#btn-roast-guide`）；
  - 点击 `#btn-roast-guide` 滑出 `#modal-roast-guide` 五档失重率与烘焙度参考建议卡，并自动高亮当前有效失重率所处参考档位（支持遮罩点击、关闭按钮与 `Escape` 键关闭）；
  - 保存烘焙记录时若用户未填写「烘焙度备注」，历史列表与导出 CSV 均不再擅自填入自动猜测的烘焙度文字，且日期旁无多余分隔符残留。
- [x] **2. 桌面 App 豆子头像放大一号且符合 iOS 圆角安全区**：
  - `assets/icon-512.png`、`assets/icon-192.png`、`assets/apple-touch-icon.png` 豆子主体高度占比由 `67.4%` 提升至 **`85.3%`**（宽度占比 `65.1%`），四周保留约 `7.4%` 安全呼吸黑边不触碰 iOS 圆角裁切，剥离全部 EXIF/XMP 块，四角深色满出血；`sw.js` 升级至 **`coffee-lab-pwa-v7`**。

### 5.4 回归基线验收（已验收）
- [x] 全部既有数学公式向量、JSON 导入 XSS 防护、CSV 防公式注入、DOM ID 零断链检查、`sw.js` (`coffee-lab-pwa-v7`) 11 项预缓存完整性与离线导航回退测试、全仓安全隐私扫描 100% 通过。

---

## 6. 分支、版本标签与 GitHub Pages 线上发布规范（v1.6.0 起强制执行）

所有后续开发与子代理操作必须遵守以下轻量工程发布规范：

1. **双分支缓冲机制（`dev` 开发 → `main` 稳定上线）**：
   - 日常功能开发、样式调整与自动化回归测试一律在 **`dev` 分支**（或独立 Worktree 分支）完成；
   - **`main` 分支**仅承载经自动化验证通过、用户确认可上线的稳定版本，杜绝未验证代码直推 `main` 覆盖真机线上环境。
2. **统一提交信息规范（Conventional Commits）**：
   - 格式严格为 `<type>(<scope>): <summary>`，括号内仅写**模块名**（如 `feat(ui): ...`、`fix(calc): ...`、`docs(plan): ...`、`ci(pages): ...`），**严禁将版本号（如 `v1.6`）塞入 `<scope>` 括号内**。
3. **Git Tag 语义化版本管理（`vX.Y.Z`）**：
   - 每次正式合入 `main` 发版时，必须在对应发布提交上打标准附注标签（如 `git tag -a v1.6.0 -m "Release v1.6.0"`）并推送标签（历史版本已完整补标 `v1.1.0` ～ `v1.5.0`），便于按版本比对差异或 10 秒精准回滚。
4. **文档免触发部署与纯净产物打包（`.github/workflows/deploy-pages.yml`）**：
   - 公开仓库：`https://github.com/jimmybrst/coffee-lab`（仓库级匿名邮箱 `users.noreply.github.com`）；线上地址：`https://jimmybrst.github.io/coffee-lab/`。
   - GitHub Pages 通过 `.github/workflows/deploy-pages.yml` 部署：已配置 `paths-ignore: ['**.md']`（仅修改 `PLAN.md`、`项目进度.md`、`README.md` 不会触发无意义的网站重构建），且仅将运行时静态文件（`index.html`、`manifest.webmanifest`、`sw.js`、`css/`、`js/`、`assets/`）打包上传至线上环境。
5. **iOS 真机更新图标提示**：
   - iOS 主屏幕 WebClip 会强缓存旧图标与短名称；线上更新图标后若需在 iPhone 14 Pro 桌面刷新为大号豆子图标，建议先在「历史档案」导出一次 JSON 备份，删除旧桌面图标后通过 Safari 打开 `https://jimmybrst.github.io/coffee-lab/?v=1.6` 重新「添加到主屏幕」，再导入备份即可无损焕新。

---

## 7. v1.3 液态玻璃与纯黑流体基线架构（保持不变）

- 纯黑 OLED 画布（`--bg-page: #000000; --bg-app: #000000;`）与浅色冰博克奶咖双主题；
- `.liquid-bg` 三光球纯 GPU `translate3d` 慢速流体动画 + 冲煮金杯状态 `data-fluid-mood`（`default` / `golden` / `over`）氛围微变色联动 + `prefers-reduced-motion` 静止保护；
- `#glass-linked-roast` 自定义液态玻璃下拉选择器 + 隐藏 `#select-linked-roast` 双轨数据同步；
- `.input-box` 曲面内凹玻璃槽 + `.step-btn` 悬浮立体玻璃晶块 + `.glass-pulse` 点按流光微反馈。

---

## 8. v1.4 品牌图标、无刘海顶栏与烘焙/冲煮细节精调技术规格（已落地 · 提交 `760745c`）

### 8.1 品牌图标替换与旧矢量图标清理
1. **生成三尺寸标准 PNG**：
   - 使用 macOS 原生 `sips` 将用户提供的 `2000×2000` 方形品牌原图转换为 PNG 并缩放：
     - `sips -s format png -z 512 512 "<原图路径>" --out assets/icon-512.png`
     - `sips -s format png -z 192 192 "<原图路径>" --out assets/icon-192.png`
     - `sips -s format png -z 180 180 "<原图路径>" --out assets/apple-touch-icon.png`
2. **清理旧 `assets/icon.svg` 并同步引用**：
   - 删除 `assets/icon.svg`；
   - `index.html`：
     - `<title>Tianny Coffee Lab</title>`
     - `<meta name="apple-mobile-web-app-title" content="Tianny Lab">`
     - `<link rel="icon" type="image/png" href="assets/icon-192.png">`
     - 顶栏 `.brand-logo`：`<img src="assets/icon-192.png" alt="Tianny Coffee Lab" class="brand-logo">`
     - 主屏安装引导弹窗 `#modal-install` 文案中的“咖啡实验室”同步更新为 `Tianny Coffee Lab`；
   - `manifest.webmanifest`：
     - `"name": "Tianny Coffee Lab"`
     - `"short_name": "Tianny Lab"`
     - `icons` 数组中移除 `assets/icon.svg` 条目，保留 `icon-192.png` 与 `icon-512.png`（`any` 与 `maskable`）；
   - `sw.js`：
     - `CACHE_NAME` 更新为 `"coffee-lab-pwa-v5"`；
     - `PRECACHE_ASSETS` 中移除 `"./assets/icon.svg"`；
   - `README.md`：顶部图标改为 `<img src="assets/icon-192.png" width="72" height="72" alt="Tianny Coffee Lab">`，标题同步更新为 `Tianny Coffee Lab`。

### 8.2 取消软件刘海（通透自然流顶栏 `css/styles.css` & `index.html`）
1. **`index.html` 顶栏精简**：
   ```html
   <header class="app-header">
     <div class="brand-group">
       <img src="assets/icon-192.png" alt="Tianny Coffee Lab" class="brand-logo">
       <div class="brand-title">Tianny Coffee Lab</div>
     </div>
     <div class="header-actions">
       <button type="button" class="icon-btn" id="btn-install-guide" aria-label="安装到手机指南">
         <span>📱 装到主屏</span>
       </button>
       <button type="button" class="icon-btn" id="btn-theme-toggle" aria-label="切换明暗主题">
         <span id="theme-icon">☀️</span>
       </button>
     </div>
   </header>
   ```
2. **`css/styles.css` `.app-header` 去刘海样式**：
   - 将 `position: sticky; top: 0;` 改为 `position: relative; z-index: 10;`（不吸顶悬浮、不遮挡滚动内容）；
   - 将 `background` 设为 `transparent`，移除 `backdrop-filter`、`-webkit-backdrop-filter` 与 `border-bottom`；
   - 保持顶部灵动岛安全间距 `padding: calc(max(var(--safe-top), 12px) + 4px) max(16px, var(--safe-right)) 6px max(16px, var(--safe-left));`；
   - `.brand-logo` 可设为 `width: 34px; height: 34px; border-radius: 9px; object-fit: cover;`，`.brand-title` 字号 `17px`、`font-weight: 700`、垂直居中对齐。

### 8.3 烘焙与成本页细节调整（`index.html` & `css/styles.css`）
1. **生豆入锅重快捷预设（`#green-weight-presets`）**：
   - 保留上方 `<span class="card-caption">常用锅量快捷选</span>` 不变；
   - 胶囊列表改为：
     ```html
     <div class="preset-pills" id="green-weight-presets">
       <button type="button" class="pill-btn" data-preset-target="input-green-weight" data-val="100">100g</button>
       <button type="button" class="pill-btn" data-preset-target="input-green-weight" data-val="227">227g</button>
       <button type="button" class="pill-btn" data-preset-target="input-green-weight" data-val="454">454g</button>
       <button type="button" class="pill-btn active" data-preset-target="input-green-weight" data-val="500">500g</button>
       <button type="button" class="pill-btn" data-preset-target="input-green-weight" data-val="1000">1kg</button>
     </div>
     ```
2. **熟豆出锅重小字删除**：
   - 在 `for="input-roasted-weight"` 所在的 `.field-label-row` 中，**仅删除** `<span class="card-caption">冷却除银皮后净重</span>`。
3. **单包熟豆克重 6 胶囊 3×2 网格**：
   - 胶囊列表改为（加上 `preset-pills-grid-3` 类）：
     ```html
     <div class="preset-pills preset-pills-grid-3">
       <button type="button" class="pill-btn" data-preset-target="input-bag-size" data-val="100">100g</button>
       <button type="button" class="pill-btn active" data-preset-target="input-bag-size" data-val="200">200g</button>
       <button type="button" class="pill-btn" data-preset-target="input-bag-size" data-val="227">227g</button>
       <button type="button" class="pill-btn" data-preset-target="input-bag-size" data-val="250">250g</button>
       <button type="button" class="pill-btn" data-preset-target="input-bag-size" data-val="454">454g</button>
       <button type="button" class="pill-btn" data-preset-target="input-bag-size" data-val="1000">1kg</button>
     </div>
     ```
   - `css/styles.css` 新增：
     ```css
     .preset-pills-grid-3 {
       display: grid;
       grid-template-columns: repeat(3, minmax(0, 1fr));
       gap: 5px;
     }
     .preset-pills-grid-3 .pill-btn {
       padding: 5px 4px;
       text-align: center;
       justify-content: center;
     }
     ```

### 8.4 冲煮萃取页细节调整（`index.html`、`js/app.js`、`js/formulas.js`）
1. **取消「按注水扣2倍吸水估算」按钮**：
   - `index.html`：删除 `#field-brew-bev` 中的 `<button type="button" class="field-hint-btn" id="btn-estimate-bev">按注水扣2倍吸水估算</button>`；
   - `js/app.js`：在 `setBrewMode()` 中移除 `const estBtn = $("btn-estimate-bev")` 及其 `estBtn.style.display = ...` 赋值；在 `bindEvents()` 中移除 `$("btn-estimate-bev").addEventListener(...)` 整段绑定；
   - `js/formulas.js`：在 `calculateExtraction()` 当 `b <= 0` 且 `mode === "filter"` 时，将 `advice` 文案更新为 `"请输入实得下壶咖啡液重（Beverage，单位 g）。"`（不再提示点击估算按钮）。
2. **意式浓缩参考范围改为 `8% – 12%`**：
   - `js/formulas.js` `getModeConfig("espresso")`：将 `tdsMin: 8.5, tdsMax: 11.5` 修改为 **`tdsMin: 8.0, tdsMax: 12.0`**；
   - `js/app.js` `setBrewMode()` `espresso` 分支：将 `$("tds-target-hint").textContent` 修改为 **`"浓缩理想参考 8.0% – 12.0%"`**。

---

## 9. v1.5 全屏通铺渐进模糊状态栏与无文字纯净图标技术规格（已落地 · 提交 `a35dcd8`）

### 9.1 全屏通铺状态栏与渐进式毛玻璃过渡（消除顶部实心黑条）
1. **根因与目标**：
   - 原 `apple-mobile-web-app-status-bar-style="default"` 在 iPhone 14 Pro `standalone` 主屏模式下会在屏幕最顶端强制绘制不透明实心黑色状态栏，在浅色主题下会形成生硬黑条截断页面；
   - 目标对齐原生 iOS 视觉：页面与流动背景直接全屏通铺到灵动岛与时间/电量后方，内容向上滚动经过状态栏区域时通过无边框渐进式毛玻璃自然虚化融出。
2. **`index.html` 变更**：
   - `<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">`（配合 `viewport-fit=cover` 启用真全屏通铺）；
   - 在 `.app-shell` 内 `.liquid-bg` 之后新增 `<div class="status-bar-blur" aria-hidden="true"></div>`。
3. **`css/styles.css` 变更**：
   - 新增双主题柔光变量：
     - 深色 `:root`：`--status-blur-bg: linear-gradient(to bottom, rgba(0, 0, 0, 0.56) 0%, rgba(0, 0, 0, 0.22) 66%, transparent 100%);`
     - 浅色 `[data-theme="light"]`：`--status-blur-bg: linear-gradient(to bottom, rgba(42, 31, 22, 0.34) 0%, rgba(42, 31, 22, 0.12) 64%, transparent 100%);`（兼顾无黑条自然过渡与 `black-translucent` 白色系统时间可读性）
   - `.status-bar-blur` 固定于视口顶部（`position: fixed; top: 0; left: 0; right: 0; z-index: 45; pointer-events: none;`），配置 `backdrop-filter: blur(18px) saturate(160%)` 与 `mask-image: linear-gradient(to bottom, #000 0%, #000 56%, rgba(0, 0, 0, 0.42) 82%, transparent 100%)`；在 `standalone` 模式下高度为 `calc(max(var(--safe-top), 47px) + 14px)`，桌面预览 `@media (min-width: 500px)` 下自动隐藏；
   - `.app-header` 顶部安全间距微调为 `calc(max(var(--safe-top), 12px) + 10px)`，保证页面未滚动时顶栏图标与标题 100% 锐利无虚边。

### 9.2 无文字纯净版品牌图标与离线缓存升级
1. **无文字版 PNG 替换**：
   - 使用 macOS `sips` 基于用户提供的 `2000×2000` 无文字纯净版品牌原图重新生成 `assets/icon-512.png`（`512×512`）、`assets/icon-192.png`（`192×192`）与 `assets/apple-touch-icon.png`（`180×180`），同时覆盖 iPhone 桌面图标与 App 内部顶栏 Logo；
   - 剥离全部 `eXIf` / `iTXt` / `tEXt` / `zTXt` 元数据块，四角校验为满出血深色无白边。
2. **Service Worker 升级**：
   - `sw.js` `CACHE_NAME` 升级至 **`coffee-lab-pwa-v6`**，激活时自动清理 `v1–v5` 旧缓存，11 项预缓存资源与磁盘 100% 匹配。
