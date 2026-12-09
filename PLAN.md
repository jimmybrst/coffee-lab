# PLAN.md — 咖啡实验室（iPhone 14 Pro 烘焙失重、纯豆成本与金杯萃取 PWA）定稿方案与审核规范

> **文档用途（单一事实来源 · 供子代理开发与独立审核使用）**  
> 本文档完整记录了与用户确认定稿的产品需求、数学公式、涉及文件职责、本机环境与安全技术红线、量化验收标准，以及 **v1.3「纯黑 OLED + 液态流动背景 + 动态液态玻璃控件（Liquid Glass）」升级实施方案**。  
> **当前仓库基线**：`v1.2`（提交 `1a6da02`，已上线 `https://jimmybrst.github.io/coffee-lab/`，已完成 Web BLE 移除、紧凑单屏布局、CSP 与存储安全加固）。  
> **当前待执行目标**：由子代理严格对照本文档 **第 7 节（v1.3 液态玻璃与纯黑流体视觉升级规范）** 及 **第 4、5 节约束与验收标准** 完成代码升级与全量自动化回归验证。

---

## 1. 项目背景与定稿范围

### 1.1 目标设备与软件形态（分阶段演进）
- **目标机型**：**iPhone 14 Pro**（逻辑视口 `393 × 852 pt`，`@3x` Retina，顶部灵动岛 Dynamic Island 安全区，底部 Home Indicator 横条安全区，120Hz ProMotion OLED 屏幕）。
- **第一阶段（当前 PWA 形态）**：**零构建依赖的离线 PWA 手机网页应用**
  - 通过 iOS Safari「分享 → 添加到主屏幕」以 `standalone` 全屏模式独立运行，视觉与交互对齐 iOS 原生 Liquid Glass 质感。
  - **选型原因**：当前开发机（macOS）未安装完整 `Xcode.app` 且无 Node/npm 构建链；PWA 免编译、支持 Service Worker 全离线缓存，且**规避了苹果免费个人开发者证书每 7 天签名过期需连电脑重装的痛点**。
- **第二阶段（可选演进路径）**：**原生 iOS App 打包（SwiftUI `WKWebView` 或 Capacitor）**
  - 保持纯轻量离线工具架构；未来若演进至原生 iOS App，可在原生壳侧按需扩展硬件能力，无需重构计算与界面层。

### 1.2 用户已确认的三大核心业务边界（保持稳定，严禁回退）
1. **功能 1 + 功能 3 同页联动（烘焙失重率 + 熟豆纯豆成本）**
   - 同页联动，仅核算**「纯生豆失重折算后的熟豆纯原料成本」**（`元/kg`、`元/500g`、`元/g`、`元/包`、`元/杯` 及本锅预计出包/出杯数），不掺杂包装、水电、人工或毛利率反推。
2. **功能 2（咖啡冲煮萃取率 + 金杯图表）**
   - 支持 **手冲/滴滤 (`filter`)**、**意式浓缩 (`espresso`)**、**浸泡式 (`immersion`，杯测/法压/聪明杯)** 三种模式切换，各模式独立记忆输入草稿，配备 **18%–22% 金杯区间 SVG 控制图** 与九宫格风味调整建议。
   - 浓度仪 TDS 采用数字键盘 + 精细 `− / +` 动态玻璃步进器 1 秒录入。
3. **本地历史档案、横向对比与备份导出**
   - 本地保存**烘焙批次**与**冲煮记录**，支持跨页关联（冲煮页选用已存熟豆自动核算本杯豆成本）、关键词搜索、一键「载入复算」、勾选 2–3 条记录**横向对比**，以及 **CSV 表格导出**与 **JSON 备份导入/恢复**。

---

## 2. 核心业务逻辑与数学公式规范（严禁改动计算口径）

代码实现（`js/formulas.js`）必须与以下物理及数学定义严格一致：

### 2.1 烘焙失重率与出品率
设生豆入锅重为 $W_{\text{green}}$ (g)，熟豆冷却除银皮后净重为 $W_{\text{roasted}}$ (g)，合法条件为 $W_{\text{green}} > 0$ 且 $0 < W_{\text{roasted}} \le W_{\text{green}}$：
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
1. **手冲 / 滴滤 (`filter`)**：$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$；支持一键估算液重 $W_{\text{bev, est}} = \max(0, W_{\text{water}} - 2.0 \times D)$；金杯区间 `EY 18%–22%`、`TDS 1.15%–1.45%`。
2. **意式浓缩 (`espresso`)**：$\text{EY (\%)} = \frac{W_{\text{bev}} \times \text{TDS (\%)}}{D}$；金杯区间 `EY 18%–22%`、`TDS 8.5%–11.5%`。
3. **浸泡式 (`immersion`)**：以总注水量为基准，默认 $\text{EY}_{\text{std}} = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D}$，开启 Gagné 溶质质量修正时 $\text{EY}_{\text{exact}} = \frac{W_{\text{water}} \times \text{TDS (\%)}}{D \times (1 - \text{TDS (\%)} / 100)}$；金杯区间 `EY 18%–22%`、`TDS 1.15%–1.45%`。

---

## 3. 涉及文件清单与职责边界

| 文件路径 | 模块职责与 v1.3 涉及变更说明 |
| :--- | :--- |
| `index.html` | 单页应用语义骨架、严格 CSP 安全策略、iPhone 14 Pro PWA Meta 声明。**v1.3 变更**：在 `.app-shell` 内底层注入 `.liquid-bg` 流体光影容器；将 `#select-linked-roast` 升级为「隐藏原生 `<select>` 同步 + 自定义液态玻璃下拉触发器与弹层容器」双轨结构。 |
| `css/styles.css` | 视觉设计系统。**v1.3 变更**：全面升级为「纯黑 OLED / 冰博克奶咖双主题 + 液态流动背景层 + 半透黑晶毛玻璃卡片 + 自定义液态玻璃下拉选择器 + 动态玻璃晶块步进器输入框与光波脉冲动画」。 |
| `js/app.js` | 界面状态与事件控制器。**v1.3 变更**：实现自定义液态玻璃下拉组件的渲染、展开/收起、外部点击与键盘 `Escape` 关闭、与 `#select-linked-roast` 双向同步；实现步进按钮点击时的 `.glass-pulse` 动态光波反馈；实现冲煮金杯诊断状态到背景流体氛围（`data-fluid-mood`）的联动切换。 |
| `js/formulas.js` | **纯函数计算层（零 DOM 依赖）**：保持 v1.2 逻辑不变，确保全部数学向量 100% 通过。 |
| `js/chart.js` | **SVG 金杯控制图渲染层**：保持核心坐标与安全钳制逻辑，可微调玻璃容器下的网格对比度以适配纯黑背景。 |
| `js/storage.js` | **本地持久化与安全备份层**：保持 v1.2 白名单清洗、长度限制与 CSV/JSON 安全导入导出不变。 |
| `manifest.webmanifest` | 标准 PWA 清单（`background_color: "#000000"`, `theme_color: "#000000"`）。 |
| `sw.js` | 离线优先 Service Worker。**v1.3 变更**：缓存版本号由 `coffee-lab-pwa-v3` 递增至 **`coffee-lab-pwa-v4`**，确保真机平滑热更新。 |
| `assets/*` | 满出血主屏图标资源（`icon.svg`、`apple-touch-icon.png`、`icon-192.png`、`icon-512.png`）。 |
| `README.md` / `项目进度.md` | 同步记录 v1.3 视觉升级特性与回归验证结果。 |

---

## 4. 环境与技术硬约束（Technical Redlines）

子代理在开发与审核时，**必须严格遵守以下硬约束，不得破坏**：

1. **零构建工具与零外部运行时依赖**：
   - 本机无 `node`、`npm`、`bun`，未安装完整 `Xcode.app`（使用 macOS 自带 `python3` 与 WebKit `jsc` 验证）。
   - 严禁引入任何外部 CDN 脚本/样式/字体或需要打包的语法，保持纯原生 ES Modules + 原生 CSS。
2. **iPhone 14 Pro 交互、单屏紧凑度与防顶部模糊红线**：
   - 所有 `<input>`、`<select>`、`<textarea>` 及自定义下拉触发器的有效字号 **必须 `>= 16px`**（防止 iOS Safari 点击时自动放大视口）。
   - 数值输入框保持 `type="text" inputmode="decimal"`，动态数值区域保持 `font-variant-numeric: tabular-nums`。
   - **严禁破坏 v1.2 已调优的单屏紧凑垂直高度**：动态玻璃输入框与自定义下拉选择器的高度不得无故膨胀（输入框保持 `44px–46px` 量级），确保在 iPhone 14 Pro (`393 × 852 pt`) 首屏能完整浏览核心读数与输入项。
   - **严禁重现顶部标题栏模糊 Bug**：不得在 `.app-header` 上添加覆盖状态栏的半透明暗色伪元素遮罩（`::before`）；`.liquid-bg` 流体层必须固定在最底层（`z-index: 0; pointer-events: none`），不得遮挡或模糊顶部导航文字。
3. **CSP 与 XSS 安全红线**：
   - 保持 `index.html` 的严格 `Content-Security-Policy`（`script-src 'self'`，严禁任何内联事件如 `onclick="..."` 或内联 `<script>`）。
   - 自定义液态玻璃下拉菜单中渲染用户保存的烘焙豆名时，**所有文本与属性值必须经过 `escapeHTML()` 转义**（或使用 `document.createElement` + `textContent` 构建 DOM），严防存储型/导入型 XSS！

---

## 5. 量化验收标准（v1.2 基线 + v1.3 新增验收清单）

### 5.1 核心数学与安全基线（必须 0 退化）
- [ ] `500g 生豆 → 425g 熟豆`：`失重率 15.00%`、`出品率 85.00%`、`失重 -75.0g`、`溢价 +17.6%`；`90元/kg`、`45元/500g`、`本锅45元` 三模式等价（`¥105.88/kg`、`200g包 ¥21.18`、`15g杯 ¥1.59`）。
- [ ] 三模式萃取率：手冲 `15g/225g/195g/1.45% → EY 18.85%`（扣 2 倍吸水估算 `195.0g`）；意式 `18g/36g/10.00% → EY 20.00%`；浸泡 `12g/200g/1.25% → 标准 20.83% / Gagné 修正 21.10%`。
- [ ] JSON 导入白名单清洗、防 `__proto__` 污染、恶意 `<img onerror>` / `<svg onload>` 豆名在自定义玻璃下拉菜单与历史列表中 100% 安全转义不执行。
- [ ] `sw.js` 预缓存路径 100% 真实存在，缓存版本升级为 `coffee-lab-pwa-v4`。

### 5.2 v1.3 液态玻璃与纯黑流体专项验收
- [ ] **纯黑 OLED 背景生效**：深色模式下 `--bg-page` 与 `--bg-app` 均为纯黑 `#000000`（不再是旧版咖啡棕 `#14110F`），`meta[name="theme-color"]` 在深色为 `#000000`、浅色为 `#F6F2EC`（或当前浅色底色）。
- [ ] **液体流动背景层流畅且护眼**：`.liquid-bg` 仅使用 GPU 合成动画（`transform: translate3d / scale / rotate`），无高耗电 WebGL 或重绘卡顿；深色下纯黑占比 `>= 70%` 不晃眼；支持 `@media (prefers-reduced-motion: reduce)` 自动静止动画；桌面预览模式下流体严格裁剪在 `393 × 852` 仿真机身圆角框内不外溢。
- [ ] **金杯状态流体氛围联动**：在「冲煮萃取」页当萃取结果落入理想金杯甜区（`badge-green`）时，背景流体平滑晕染出柔和翡翠绿微光（`data-fluid-mood="golden"`）；过萃（`badge-roast`）时转为深琥珀红棕微光（`data-fluid-mood="over"`）；切回烘焙页/历史页或待输入状态时平滑恢复默认黑金浓缩油脂流体（`data-fluid-mood="default"`）。
- [ ] **自定义动态玻璃下拉选择器完整可用**：
  - 点击「关联熟豆」触发器可丝滑展开高模糊液态玻璃浮层菜单，**不被父卡片 `overflow` 或下方输入框遮挡裁切**；
  - 选项清晰展示「豆名」与「失重率 · ¥/kg」副标，当前选中项有流光玻璃高亮；
  - 点击任一熟豆后：菜单自动收起、触发器文案更新、自动带出冲煮豆名、实时重算并展示 `#linked-cup-cost-badge`（本杯豆成本）；
  - 在历史页点击冲煮记录「载入复算」或删除关联烘焙记录时，自定义玻璃下拉器的显示状态与 `#select-linked-roast` 完全同步，无残留脏状态；
  - 支持点击组件外部区域自动收起、`Escape` 键收起及正确的 `aria-expanded` / `role="listbox"` 状态同步。
- [ ] **动态玻璃步进器输入框与交互微反馈**：
  - 所有 `.input-box` 呈现双层高光折射液态玻璃槽质感，`:focus-within` 具备柔和流光描边；
  - `.step-btn`（`− / +`）呈现独立悬浮立体玻璃晶块质感，点击时触发弹性微缩与 `.glass-pulse` 动态光波反馈，连续快点不丢步进、不卡顿。
- [ ] **浅色模式同步适配**：切换到浅色模式（☀️）时，背景切换为「冰博克奶咖暖白柔和流体」，卡片、下拉选择器与步进输入框同步呈现清爽高透浅色毛玻璃质感，文字对比度清晰可读。

---

## 6. GitHub Pages 线上发布规范

- 公开仓库：`https://github.com/jimmybrst/coffee-lab`（`main` 分支，保持仓库级匿名邮箱 `users.noreply.github.com`）。
- 线上地址：`https://jimmybrst.github.io/coffee-lab/`。
- 注意：除非用户明确下达推送 GitHub 指令，子代理完成本地修改与全量自动化验证后应先汇报结果（若用户指令中包含推送上线则按匿名身份规范提交推送）。

---

## 7. v1.3 液态玻璃与纯黑流体视觉升级详细技术规格（供子代理直接实施）

### 7.1 色彩与玻璃材质设计 Token（`css/styles.css`）
1. **深色模式（`:root` 默认 · Pure Black OLED + Dark Crystal Glass）**：
   - 画布底色：`--bg-page: #000000; --bg-app: #000000;`
   - 外层大卡片（半透黑晶毛玻璃，大玻璃套小玻璃）：
     - `--bg-card: rgba(18, 18, 22, 0.58);`
     - `--bg-card-elevated: rgba(28, 28, 34, 0.68);`
     - 卡片模糊：`backdrop-filter: blur(22px) saturate(175%); -webkit-backdrop-filter: blur(22px) saturate(175%);`
     - 卡片高光折射边框：`border: 1px solid rgba(255, 255, 255, 0.08); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.11), 0 12px 32px rgba(0, 0, 0, 0.55);`
     - **重要层叠注意**：包含自定义下拉菜单的卡片（如冲煮参数卡片）不得设置会裁切浮层的 `overflow: hidden`（仅 `.card-hero` 需要裁切装饰光效时保留 `overflow: hidden`），且当下拉菜单展开时确保所在卡片或字段提升 `z-index`，防止浮层被下方兄弟卡片盖住。
   - 动态玻璃输入槽与控件 Token：
     - `--glass-input-bg: rgba(255, 255, 255, 0.055);`
     - `--glass-input-border: rgba(255, 255, 255, 0.12);`
     - `--glass-input-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.14), inset 0 -1px 0 rgba(0, 0, 0, 0.45);`
     - `--glass-btn-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.16) 0%, rgba(255, 255, 255, 0.05) 100%);`
     - `--glass-btn-border: rgba(255, 255, 255, 0.18);`
     - `--glass-popover-bg: rgba(20, 20, 26, 0.82);`
   - 文字与强调色：主文字 `#F7F5F2`、次文字 `#A8A39D`、弱文字 `#6E6A65`，保留琥珀金 `--accent-gold: #E2A862`、金杯翠绿 `--accent-green: #52B788`、烘焙暖红 `--accent-roast: #E07A5F`。

2. **浅色模式（`[data-theme="light"]` · 冰博克奶咖浅色动态玻璃）**：
   - 画布底色：`--bg-page: #F6F2EC; --bg-app: #F6F2EC;`
   - 外层大卡片：`--bg-card: rgba(255, 255, 255, 0.62); --bg-card-elevated: rgba(255, 255, 255, 0.78);` + `inset 0 1px 0 rgba(255, 255, 255, 0.9), 0 8px 24px rgba(58, 40, 22, 0.07)`。
   - 动态玻璃输入槽：`--glass-input-bg: rgba(255, 255, 255, 0.56); --glass-input-border: rgba(120, 88, 54, 0.15); --glass-input-highlight: inset 0 1px 0 rgba(255, 255, 255, 0.92), 0 2px 6px rgba(60, 42, 24, 0.04);`
   - 步进晶块按钮：`--glass-btn-bg: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(244, 237, 228, 0.78) 100%); --glass-btn-border: rgba(140, 102, 62, 0.18);`
   - 下拉浮层：`--glass-popover-bg: rgba(252, 248, 242, 0.86);`

### 7.2 液态流动背景层架构（`.liquid-bg`）
1. **DOM 位置**：作为 `.app-shell` 的第一个子元素：
   ```html
   <div class="liquid-bg" id="liquid-bg" data-fluid-mood="default" aria-hidden="true">
     <span class="liquid-blob blob-1"></span>
     <span class="liquid-blob blob-2"></span>
     <span class="liquid-blob blob-3"></span>
   </div>
   ```
2. **定位与裁剪**：
   - 移动端（`< 500px`）：`.liquid-bg { position: fixed; inset: 0; z-index: 0; pointer-events: none; overflow: hidden; }`
   - 桌面仿真机身（`@media (min-width: 500px)`）：`.liquid-bg { position: absolute; inset: 0; border-radius: inherit; }`，确保流体严格留在 `393px` iPhone 14 Pro 预览框内。
   - `.app-header`、`.app-main`、`.tab-bar` 均确保 `position: relative` / `sticky` / `fixed` 且 `z-index >= 1`，位于流体层之上。
3. **流体动效与金杯联动**：
   - 3 个 `.liquid-blob` 采用大尺寸柔和 `radial-gradient(...)`（或配合适度 `filter: blur(48px)` 在合成层缓存，不在动画帧中改变 `filter`），仅对 `transform: translate3d(...) scale(...) rotate(...)` 做 `18s` / `23s` / `27s` 无限平滑往返动画（`alternate ease-in-out`）。
   - `data-fluid-mood="default"`：暗琥珀浓缩油脂微光（深色下峰值不透明度控制在 `0.18–0.26`，确保纯黑底色主导、数值极高对比度）。
   - `data-fluid-mood="golden"`：`blob-3` 平滑过渡显露幽暗金杯翡翠绿（`rgba(82, 183, 136, 0.24)`）。
   - `data-fluid-mood="over"`：`blob-3` 平滑过渡显露深烘焙红棕微光（`rgba(224, 122, 95, 0.24)`）。
   - 切换 Tab 时：离开「冲煮萃取」Tab 时重置 `data-fluid-mood="default"`；进入「冲煮萃取」Tab 或冲煮参数更新时根据 `res.valid` 与 `res.badgeClass` 实时同步氛围。

### 7.3 自定义液态玻璃下拉选择器实现规范
1. **双轨 DOM 结构（置于 `.field-inline-select` 内）**：
   - 保留 `<select id="select-linked-roast" class="sr-only-select" tabindex="-1" aria-hidden="true">` 供底层状态读写与既有逻辑兼容；
   - 新增自定义容器 `.glass-select`（`id="glass-linked-roast"`）：
     - 触发按钮 `button#glass-select-trigger.glass-select-trigger`（`type="button"`, `aria-haspopup="listbox"`, `aria-expanded="false"`, `aria-labelledby` 关联「关联熟豆」label）：内含当前选中文本 `<span id="glass-select-label">` 与旋转箭头 SVG；
     - 浮动玻璃列表 `div#glass-select-menu.glass-select-menu`（`role="listbox"`, `hidden` 或 `.open` 状态控制）：高模糊 `backdrop-filter: blur(30px) saturate(200%)`、液态高光边框、弹簧展开过渡（`transform-origin: top center`）。
2. **同步机制**：
   - `refreshLinkedRoastSelect()` 在更新原生 `<select>` 的同时，使用安全 DOM API（或严格 `escapeHTML`）同步生成 `#glass-select-menu` 选项列表，并封装统一的 `syncGlassSelectUI()` 函数更新 `#glass-select-label` 与当前激活态；
   - 用户点击玻璃菜单任一选项时：更新 `select.value` → 调用 `syncGlassSelectUI()` → 收起菜单 → 派发 `select.dispatchEvent(new Event("change", { bubbles: true }))`；
   - 在 `load-brew` 等通过代码直接修改 `select.value` 的位置，同步调用 `syncGlassSelectUI()` 确保界面文字一致。

### 7.4 动态玻璃步进器输入框与光波脉冲规范
1. **玻璃槽与悬浮晶块样式**：
   - `.input-box` 应用 `--glass-input-bg`、`backdrop-filter: blur(16px) saturate(175%)`、立体高光内描边 `--glass-input-highlight`；聚焦时过渡至琥珀金流光边框与柔光外环。
   - `.step-btn` 应用 `--glass-btn-bg` 与顶部镜面高光边 `--glass-btn-border`，圆角 `10px`，点击 `:active` 弹簧微缩 `transform: scale(0.90)`。
   - 分段切换器 `.segmented` 与激活滑块 `.seg-btn.active`、快捷胶囊 `.pill-btn` 同步升级为同色系半透玻璃晶块质感，保持整套 UI 材质语言高度统一。
2. **点击动态光波微反馈（`.glass-pulse`）**：
   - 当用户点击 `.step-btn` 或 `.pill-btn` 更新输入框数值时，在目标 `.input-box`（及按钮）上移除再重挂 `.glass-pulse` 类（利用 `void el.offsetWidth` 强制重触发或 `animationend` 清理），播放约 `260ms` 的柔和玻璃流光掠过反馈动画。
