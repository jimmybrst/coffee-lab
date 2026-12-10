# PLAN.md — Tianny Coffee Lab（iPhone 14 Pro 烘焙失重、纯豆成本与金杯萃取 PWA）定稿方案与审核规范

> **文档用途（单一事实来源 · 供子代理开发与独立审核使用）**  
> 本文档完整记录了与用户确认定稿的产品需求、数学公式、涉及文件职责、本机环境与安全技术红线、量化验收标准，以及当前待执行的 **v1.4「Tianny Coffee Lab 品牌与新图标焕新 + 去软件刘海通透顶栏 + 规格与金杯参数精调」升级实施方案**。  
> **当前仓库基线**：`v1.3`（提交 `3e95939`，已上线 `https://jimmybrst.github.io/coffee-lab/`，已完成纯黑 OLED + 液态流动背景 + Liquid Glass 动态玻璃控件升级，`sw.js` 为 `coffee-lab-pwa-v4`）。  
> **当前待执行目标**：由子代理严格对照本文档 **第 8 节（v1.4 品牌图标、无刘海顶栏与烘焙/冲煮细节精调详细技术规格）** 及 **第 4、5 节约束与验收标准** 完成代码与图标升级，并跑通全量自动化回归验证。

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

| 文件路径 | 模块职责与 v1.4 涉及变更说明 |
| :--- | :--- |
| `assets/apple-touch-icon.png` | `180×180` iOS 主屏幕专用满出血 PNG 图标（**v1.4 替换为用户提供的全新品牌图标**）。 |
| `assets/icon-192.png` / `assets/icon-512.png` | `192×192` 与 `512×512` PWA 标准满出血 PNG 图标（**v1.4 替换为用户提供的全新品牌图标**；同时移除旧版 `assets/icon.svg`）。 |
| `manifest.webmanifest` | PWA 清单。**v1.4 变更**：`name` 改为 `"Tianny Coffee Lab"`，`short_name` 改为 `"Tianny Lab"`，移除旧 `assets/icon.svg` 图标条目。 |
| `index.html` | 页面骨架与 PWA Meta。**v1.4 变更**：更新标题与主屏短名（`Tianny Lab`）、顶栏品牌改为 `[新图标] Tianny Coffee Lab` 并移除下方副标题、生豆快捷克重改为 `100g/227g/454g/500g/1kg`、删除熟豆旁「冷却除银皮后净重」、单包克重改为 `100g/200g/227g/250g/454g/1kg`、冲煮页移除 `#btn-estimate-bev` 估算按钮。 |
| `css/styles.css` | 视觉设计系统。**v1.4 变更**：取消 `.app-header` 软件刘海（移除 `sticky` 吸顶、毛玻璃底板与底边框，改为无背景无边框透明自然流顶栏）；新增单包克重 6 胶囊 `3×2` 等宽网格排版样式；清理废弃估算按钮样式。 |
| `js/formulas.js` | 纯函数计算层。**v1.4 变更**：意式浓缩 `tdsMin: 8.0, tdsMax: 12.0`；更新手冲未填液重时的文字建议（不再提及已移除的估算按钮）。 |
| `js/app.js` | 界面交互控制器。**v1.4 变更**：彻底移除 `#btn-estimate-bev` 的 DOM 读取与点击事件监听（防空指针异常）；意式浓缩提示文案同步改为 `浓缩理想参考 8.0% – 12.0%`；备份导出文件名前缀同步更新为 `Tianny_Coffee_Lab_备份_`。 |
| `js/chart.js` | SVG 金杯控制图渲染层：读取 `getModeConfig("espresso")` 后自动将意式浓缩绿色金杯甜区扩展对齐至纵轴 `8% – 12%` 主刻度线。 |
| `js/storage.js` | 本地持久化与安全备份层：**严禁修改既有 `localStorage` 存储键名（`coffee_lab_roasts_v1` 等）**，确保用户本机历史档案 100% 无损兼容。 |
| `sw.js` | 离线优先 Service Worker。**v1.4 变更**：移除预缓存列表中的 `./assets/icon.svg`，将 `CACHE_NAME` 从 `coffee-lab-pwa-v4` 升级至 **`coffee-lab-pwa-v5`**。 |
| `README.md` / `项目进度.md` | 同步更新品牌名称、新图标引用与 v1.4 验证记录。 |

---

## 4. 环境与技术硬约束（Technical Redlines）

1. **零构建工具与零外部运行时依赖**：
   - 本机无 `node`、`npm`、`bun`，未安装完整 `Xcode.app`（使用 macOS 自带 `python3`、`sips` 与 WebKit `jsc` 处理图像和自动化验证）。
   - 保持纯原生 ES Modules + 原生 CSS，严禁引入外部 CDN 资源。
2. **iPhone 14 Pro 交互与兼容性红线**：
   - 所有表单控件与自定义玻璃选择器触发器字号 **必须 `>= 16px`**（防 Safari 自动缩放）；数值框保持 `type="text" inputmode="decimal"`；数值展示保持 `tabular-nums`。
   - 保持 v1.3 的纯黑 OLED 底色、液态流动背景（`.liquid-bg`）、金杯状态流体联动、自定义液态玻璃下拉选择器与动态玻璃步进器体验零退化。
3. **安全、存储兼容与隐私红线**：
   - 保持严格 `Content-Security-Policy`（`script-src 'self'`）与 `escapeHTML()` 转义。
   - **严禁更改 `localStorage` 既有 Key 名称**，确保老版本升级无缝继承全部本地数据。
   - **隐私零泄露**：提交代码或更新 `PLAN.md` / `项目进度.md` / `README.md` 时，严禁写入本机用户目录绝对路径（如 `/Users/...`）、真实邮箱或任何敏感信息。

---

## 5. 量化验收标准（v1.3 基线 + v1.4 专项验收清单）

### 5.1 v1.4 八项改动专项验收
- [ ] **1. 新 App 图标满出血与一致性**：
  - `assets/icon-512.png` (`512×512`)、`assets/icon-192.png` (`192×192`)、`assets/apple-touch-icon.png` (`180×180`) 均由用户提供的新品牌原图生成为合法 PNG，四角满出血深黑底无白边；
  - 旧 `assets/icon.svg` 已彻底删除，全仓库（含 `index.html`、`manifest.webmanifest`、`sw.js`、`README.md`）无任何 `icon.svg` 残留引用，防止 Service Worker `cache.addAll` 404 失败。
- [ ] **2. 取消软件刘海（无横条通透顶栏）**：
  - `.app-header` 已移除 `position: sticky`、`background`、`backdrop-filter` 与 `border-bottom`，顶部不再有悬浮毛玻璃横条遮挡滚动内容，直接通透融于底层背景并正确保留灵动岛 `var(--safe-top)` 顶部安全间距。
- [ ] **3. 顶栏品牌与桌面短名精准匹配**：
  - 顶栏左侧显示新品牌图标（圆角清晰）+ 单行 **`Tianny Coffee Lab`**，下方旧小字副标题已删除；
  - `apple-mobile-web-app-title` 与 `manifest.webmanifest` 的 `short_name` 均为 **`Tianny Lab`**，`name` 为 **`Tianny Coffee Lab`**。
- [ ] **4. 生豆入锅重快捷预设**：
  - `#green-weight-presets` 精确显示 5 个胶囊：**`100g`、`227g`、`454g`、`500g`、`1kg`**（对应 `data-val` 为 `100`、`227`、`454`、`500`、`1000`，「样豆」二字已移除），点击各胶囊可正确填入数值并联动高亮。
- [ ] **5. 熟豆出锅重右侧小字精准清理**：
  - 「熟豆出锅重」右侧的 `冷却除银皮后净重` 已删除；「生豆入锅重」右侧的 `常用锅量快捷选` **保持原样未删**。
- [ ] **6. 单包熟豆克重加入 `1kg` 与 3×2 网格**：
  - 单包熟豆克重下方精确显示 6 个胶囊：**`100g`、`200g`、`227g`、`250g`、`454g`、`1kg`**（对应 `data-val` 为 `100`、`200`、`227`、`250`、`454`、`1000`），采用 **3 列 × 2 行** 等宽网格排版，窄列下对齐美观不溢出。
- [ ] **7. 冲煮页移除「按注水扣2倍吸水估算」无报错**：
  - `index.html` 中 `#btn-estimate-bev` 已移除；`js/app.js` 中所有对该 ID 的引用与事件绑定已彻底清理，页面初始化与切换手冲/意式/浸泡模式时**零 JS 控制台报错**。
- [ ] **8. 意式浓缩 `8% – 12%` 三处全联动**：
  - `getModeConfig("espresso")` 的 `tdsMin === 8.0`、`tdsMax === 12.0`；
  - 切到意式浓缩时：`#tds-target-hint` 显示 `浓缩理想参考 8.0% – 12.0%`；当输入 `18g 粉 / 36g 液 / TDS 8.2%`（`EY = 16.4%` 为不足；输入 `18g 粉 / 45g 液 / TDS 8.2% → EY = 20.5%`）或 `18g 粉 / 32g 液 / TDS 11.8% → EY = 20.98%` 时，均正确判定为 **理想金杯甜区 (`badge-green`)**（旧版 `8.5–11.5` 下会误判为偏淡/偏浓）；
  - 意式浓缩 SVG 金杯控制图的绿色理想金杯矩形上下边精确对齐 `8%` 与 `12%` 纵轴刻度线。

### 5.2 回归基线验收
- [ ] 全部既有数学公式向量、JSON 导入 XSS 防护、CSV 防公式注入、DOM ID 零断链检查、`sw.js` (`coffee-lab-pwa-v5`) 预缓存完整性与离线导航回退测试 100% 通过。

---

## 6. GitHub Pages 线上发布规范

- 公开仓库：`https://github.com/jimmybrst/coffee-lab`（`main` 分支，仓库级匿名邮箱 `users.noreply.github.com`）。
- 线上地址：`https://jimmybrst.github.io/coffee-lab/`。
- **iOS 真机更新图标提示**：由于 iOS 主屏幕 WebClip 强缓存旧图标与短名称，线上部署后若需在 iPhone 14 Pro 桌面刷新为新图标与 `Tianny Lab` 名称，建议先在「历史档案」导出一次 JSON 备份，删除旧桌面图标后重新通过 Safari「添加到主屏幕」，再导入备份即可无损焕新。

---

## 7. v1.3 液态玻璃与纯黑流体基线架构（保持不变）

- 纯黑 OLED 画布（`--bg-page: #000000; --bg-app: #000000;`）与浅色冰博克奶咖双主题；
- `.liquid-bg` 三光球纯 GPU `translate3d` 慢速流体动画 + 冲煮金杯状态 `data-fluid-mood`（`default` / `golden` / `over`）氛围微变色联动 + `prefers-reduced-motion` 静止保护；
- `#glass-linked-roast` 自定义液态玻璃下拉选择器 + 隐藏 `#select-linked-roast` 双轨数据同步；
- `.input-box` 曲面内凹玻璃槽 + `.step-btn` 悬浮立体玻璃晶块 + `.glass-pulse` 点按流光微反馈。

---

## 8. v1.4 品牌图标、无刘海顶栏与烘焙/冲煮细节精调详细技术规格（供子代理直接实施）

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
