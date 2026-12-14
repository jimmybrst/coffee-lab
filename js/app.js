/**
 * Tianny Coffee Lab · 主界面交互控制器 (适配 iPhone 14 Pro PWA)
 */

import {
  parsePositiveNumber,
  calculateRoastMetrics,
  calculatePureBeanCost,
  getModeConfig,
  calculateExtraction,
} from "./formulas.js";
import { initStock } from "./stock.js";
import { renderGoldenCupChart } from "./chart.js";
import {
  getTodayISO,
  getPrefs,
  savePrefs,
  getLastStorageWriteOk,
  getRoasts,
  addRoastRecord,
  deleteRoastRecord,
  getBrews,
  addBrewRecord,
  deleteBrewRecord,
  buildRoastsCSV,
  buildBrewsCSV,
  buildBackupJSON,
  mergeBackupJSON,
  seedDemoRecords,
} from "./storage.js";

const $ = (id) => document.getElementById(id);

const VALID_BREW_MODES = new Set(["filter", "espresso", "immersion"]);
const VALID_PRICE_MODES = new Set(["per_kg", "per_500g", "batch_total"]);

const state = {
  activeTab: "roast",
  theme: "dark",
  priceMode: "per_kg",
  brewMode: "filter",
  useGagneExact: false,
  brewDrafts: {
    filter: { dose: "15.0", water: "225.0", beverage: "195.0", tds: "1.42" },
    espresso: { dose: "18.0", water: "0", beverage: "36.0", tds: "10.00" },
    immersion: { dose: "12.0", water: "200.0", beverage: "0", tds: "1.30" },
  },
  historyType: "roast",
  compareSelectedIds: new Set(),
};

let toastTimer = null;
function showToast(msg) {
  const el = $("app-toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2500);
}

function escapeHTML(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtNum(val, decimals = 2) {
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(decimals) : "--";
}

function fmtCompactNum(val) {
  const n = Number(val);
  return Number.isFinite(n) ? String(Number(n.toFixed(2))) : "--";
}

function getBrewBadgeClass(record) {
  const allowed = new Set(["badge-green", "badge-gold", "badge-blue", "badge-roast", "badge-neutral"]);
  if (record?.badgeClass && allowed.has(record.badgeClass)) {
    return record.badgeClass;
  }
  const res = calculateExtraction({
    mode: VALID_BREW_MODES.has(record?.mode) ? record.mode : "filter",
    dose: record?.dose,
    water: record?.water,
    beverage: record?.beverage,
    tds: record?.tdsPct,
    useGagneExact: Boolean(record?.useGagneExact),
  });
  return res.badgeClass || "badge-neutral";
}

/* ==================== 主题与 Tab 导航 ==================== */

function applyTheme(theme) {
  state.theme = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", state.theme);
  document.body.setAttribute("data-theme", state.theme);
  const icon = $("theme-icon");
  if (icon) icon.textContent = state.theme === "dark" ? "☀️" : "🌙";
  const metaTheme = $("meta-theme-color");
  if (metaTheme) {
    metaTheme.setAttribute("content", state.theme === "dark" ? "#000000" : "#F6F2EC");
  }
  savePrefs({ theme: state.theme });
}

function setFluidMood(mood = "default") {
  const bg = $("liquid-bg");
  if (!bg) return;
  const safeMood = mood === "golden" || mood === "over" ? mood : "default";
  bg.setAttribute("data-fluid-mood", safeMood);
}

function triggerGlassPulse(el) {
  if (!el || !el.classList) return;
  el.classList.remove("glass-pulse");
  void el.offsetWidth;
  el.classList.add("glass-pulse");
}

function switchTab(tabName) {
  state.activeTab = tabName;
  closeGlassSelect();
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    const active = btn.dataset.tab === tabName;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".tab-panel").forEach((panel) => {
    panel.classList.toggle("active", panel.id === `panel-${tabName}`);
  });

  if (tabName === "brew") {
    refreshLinkedRoastSelect();
    updateBrewCalculations();
  } else {
    setFluidMood("default");
    if (tabName === "history") {
      renderHistoryList();
    }
  }
}

/* ==================== TAB 1: 烘焙失重率 + 纯豆成本联动 ==================== */

function setPriceMode(mode, convertValue = true) {
  const safeMode = VALID_PRICE_MODES.has(mode) ? mode : "per_kg";
  const prevMode = state.priceMode;
  const rawPrice = parsePositiveNumber($("input-green-price").value, 0);
  const greenW = parsePositiveNumber($("input-green-weight").value, 0);

  if (convertValue && prevMode !== safeMode && rawPrice > 0) {
    const needsWeight = prevMode === "batch_total" || safeMode === "batch_total";
    if (needsWeight && greenW <= 0) {
      showToast("生豆重量为 0，已切换计价方式（保留原输入金额）");
    } else {
      // 先换算为每克生豆成本，再平滑切换到新单位，免去重输
      let perGram = 0;
      if (prevMode === "per_kg") perGram = rawPrice / 1000;
      else if (prevMode === "per_500g") perGram = rawPrice / 500;
      else if (prevMode === "batch_total" && greenW > 0) perGram = rawPrice / greenW;

      let converted = rawPrice;
      if (safeMode === "per_kg") converted = perGram * 1000;
      else if (safeMode === "per_500g") converted = perGram * 500;
      else if (safeMode === "batch_total") converted = perGram * greenW;

      $("input-green-price").value = Number(converted.toFixed(2));
    }
  }

  state.priceMode = safeMode;
  document.querySelectorAll("#price-mode-seg .seg-btn").forEach((btn) => {
    const active = btn.dataset.priceMode === safeMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const labelMap = {
    per_kg: ["生豆采购单价", "元/kg"],
    per_500g: ["生豆采购单价（按斤）", "元/500g"],
    batch_total: ["本锅投入生豆总价", "元/本锅"],
  };
  const [lbl, unit] = labelMap[safeMode] || labelMap.per_kg;
  $("green-price-label").textContent = lbl;
  $("green-price-unit").textContent = unit;

  updateRoastAndCost();
}

function syncRoastGuideState(roast) {
  const summaryEl = $("roast-guide-live-summary");
  if (summaryEl) {
    summaryEl.textContent = roast.valid
      ? `当前失重率 ${roast.lossPct.toFixed(2)}% · 已高亮对应常规参考区间`
      : "输入有效的生豆与熟豆重量后，将自动高亮对应参考区间";
  }
  document.querySelectorAll(".roast-guide-tier[data-roast-tier]").forEach((el) => {
    const isMatch = Boolean(roast.valid && roast.tierKey && el.dataset.roastTier === roast.tierKey);
    el.classList.toggle("active-tier", isMatch);
  });
}

function updateRoastAndCost() {
  const greenWeight = parsePositiveNumber($("input-green-weight").value, 0);
  const roastedWeight = parsePositiveNumber($("input-roasted-weight").value, 0);
  const priceInput = parsePositiveNumber($("input-green-price").value, 0);
  const bagSize = parsePositiveNumber($("input-bag-size").value, 0);
  const cupDose = parsePositiveNumber($("input-cup-dose").value, 0);

  const roast = calculateRoastMetrics(greenWeight, roastedWeight);
  const cost = calculatePureBeanCost({
    greenWeight,
    roastedWeight,
    priceMode: state.priceMode,
    priceInput,
    bagSize,
    cupDose,
  });

  // 更新顶部失重率看板与烘焙度建议弹窗高亮状态
  $("roast-loss-pct").textContent = roast.valid ? roast.lossPct.toFixed(2) : "--";
  syncRoastGuideState(roast);

  $("roast-spectrum-thumb").style.left = `${roast.spectrumPosPct.toFixed(1)}%`;
  $("roast-yield-pct").textContent = roast.valid ? `${roast.yieldPct.toFixed(2)}%` : "--";
  $("roast-loss-grams").textContent = roast.valid ? `-${roast.lossGrams.toFixed(1)} g` : "--";
  $("roast-cost-markup").textContent = roast.valid ? `+${roast.costMarkupPct.toFixed(1)}%` : "--";

  const warnEl = $("roast-weight-warning");
  if (!roast.valid && roast.error) {
    warnEl.textContent = roast.error;
    warnEl.style.display = "inline";
  } else {
    warnEl.style.display = "none";
  }

  // 更新纯豆成本看板
  $("green-raw-gram-hint").textContent = `折合生豆 ¥${cost.greenCostPerGram.toFixed(3)}/g (¥${cost.greenCostPerKg.toFixed(1)}/kg)`;
  $("cost-bag-title").textContent = bagSize > 0 ? `单包 (${bagSize}g)` : "单包 (--)";
  $("cost-cup-title").textContent = cupDose > 0 ? `单杯 (${cupDose}g)` : "单杯 (--)";

  if (cost.valid) {
    $("cost-per-kg").textContent = `¥${cost.roastedCostPerKg.toFixed(2)}`;
    $("cost-per-gram-sub").textContent = `¥${cost.roastedCostPer500g.toFixed(2)} / 500g`;
    $("cost-per-bag").textContent = bagSize > 0 ? `¥${cost.costPerBag.toFixed(2)}` : "--";
    $("cost-bag-count-sub").textContent = bagSize > 0 ? `本锅约 ${cost.bagsPerBatch.toFixed(1)} 包` : "请填写克重";
    $("cost-per-cup").textContent = cupDose > 0 ? `¥${cost.costPerCup.toFixed(2)}` : "--";
    $("cost-cup-count-sub").textContent = cupDose > 0 ? `本锅约 ${cost.cupsPerBatch.toFixed(1)} 杯` : "请填写粉量";
    $("cost-batch-total").textContent = `¥${cost.batchTotalCost.toFixed(2)}`;
    $("cost-per-single-gram").textContent = `¥${cost.roastedCostPerGram.toFixed(4)} / g`;
  } else {
    $("cost-per-kg").textContent = "--";
    $("cost-per-gram-sub").textContent = "等待有效称重";
    $("cost-per-bag").textContent = "--";
    $("cost-bag-count-sub").textContent = "--";
    $("cost-per-cup").textContent = "--";
    $("cost-cup-count-sub").textContent = "--";
    $("cost-batch-total").textContent = `¥${cost.batchTotalCost.toFixed(2)}`;
    $("cost-per-single-gram").textContent = "--";
  }

  // 高亮匹配的快捷按钮
  syncPresetActiveState("input-green-weight");
  syncPresetActiveState("input-bag-size");
  syncPresetActiveState("input-cup-dose");

  // 保存草稿到本地
  savePrefs({
    roastDraft: {
      greenWeight: $("input-green-weight").value,
      roastedWeight: $("input-roasted-weight").value,
      priceMode: state.priceMode,
      greenPrice: $("input-green-price").value,
      bagSize: $("input-bag-size").value,
      cupDose: $("input-cup-dose").value,
    },
  });

  return { roast, cost };
}

function handleSaveRoast() {
  const { roast, cost } = updateRoastAndCost();
  if (!roast.valid) {
    showToast(roast.error || "请先检查生熟豆重量");
    return;
  }
  const beanName = $("input-roast-bean").value.trim() || `未命名烘焙豆 (${roast.lossPct.toFixed(1)}%失重)`;
  const date = $("input-roast-date").value || getTodayISO();
  const roastLevelTag = $("input-roast-level-tag").value.trim();
  const note = $("input-roast-note").value.trim();

  addRoastRecord({
    beanName,
    date,
    roastLevelTag,
    levelLabel: "",
    greenWeight: roast.greenWeight,
    roastedWeight: roast.roastedWeight,
    lossPct: roast.lossPct,
    yieldPct: roast.yieldPct,
    lossGrams: roast.lossGrams,
    priceMode: state.priceMode,
    priceInput: parsePositiveNumber($("input-green-price").value, 0),
    greenCostPerKg: cost.greenCostPerKg,
    batchTotalCost: cost.batchTotalCost,
    roastedCostPerGram: cost.roastedCostPerGram,
    roastedCostPerKg: cost.roastedCostPerKg,
    bagSize: cost.bagSize,
    costPerBag: cost.costPerBag,
    cupDose: cost.cupDose,
    costPerCup: cost.costPerCup,
    note,
  });

  updateHistoryCounts();
  refreshLinkedRoastSelect();
  if (!getLastStorageWriteOk()) {
    showToast("⚠️ 本机存储已满或处于隐私浏览模式，保存失败");
    return;
  }
  showToast("✅ 已保存至烘焙与成本档案");
}

/* ==================== TAB 2: 冲煮萃取率 + 金杯图表 ==================== */

function saveCurrentBrewDraft() {
  state.brewDrafts[state.brewMode] = {
    dose: $("input-brew-dose").value,
    water: $("input-brew-water").value,
    beverage: $("input-brew-bev").value,
    tds: $("input-brew-tds").value,
  };
  savePrefs({
    brewMode: state.brewMode,
    useGagneExact: state.useGagneExact,
    brewDrafts: state.brewDrafts,
  });
}

function setBrewMode(mode, savePrevious = true) {
  const safeMode = VALID_BREW_MODES.has(mode) ? mode : "filter";
  if (savePrevious) {
    saveCurrentBrewDraft();
  }
  state.brewMode = safeMode;
  document.querySelectorAll("#brew-mode-seg .seg-btn").forEach((btn) => {
    const active = btn.dataset.brewMode === safeMode;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  const cfg = getModeConfig(safeMode);
  const draft = state.brewDrafts[safeMode] || {
    dose: String(cfg.defaultDose),
    water: String(cfg.defaultWater),
    beverage: String(cfg.defaultBev),
    tds: String(cfg.defaultTds),
  };

  $("input-brew-dose").value = draft.dose ?? String(cfg.defaultDose);
  $("input-brew-water").value = draft.water ?? String(cfg.defaultWater);
  $("input-brew-bev").value = draft.beverage ?? String(cfg.defaultBev);
  $("input-brew-tds").value = draft.tds ?? String(cfg.defaultTds);

  // 根据模式切换显示的输入项与步进精度
  const waterField = $("field-brew-water");
  const bevField = $("field-brew-bev");
  const gagneWrap = $("immersion-gagne-wrap");

  if (safeMode === "filter") {
    waterField.style.display = "flex";
    bevField.style.display = "flex";
    gagneWrap.style.display = "none";
    $("label-brew-water").textContent = "总注水量 (Water)";
    $("label-brew-bev").textContent = "咖啡液重 (Beverage)";
    $("dose-mode-hint").textContent = "手冲常用 15g – 20g";
    $("tds-target-hint").textContent = "手冲理想参考 1.15% – 1.45%";
  } else if (safeMode === "espresso") {
    waterField.style.display = "none";
    bevField.style.display = "flex";
    gagneWrap.style.display = "none";
    $("label-brew-bev").textContent = "浓缩出液重 (Yield)";
    $("dose-mode-hint").textContent = "双份粉碗常用 18g – 20g";
    $("tds-target-hint").textContent = "浓缩理想参考 8.0% – 12.0%";
  } else if (safeMode === "immersion") {
    waterField.style.display = "flex";
    bevField.style.display = "none";
    gagneWrap.style.display = "block";
    $("label-brew-water").textContent = "总注水量 (浸泡计算基准)";
    $("dose-mode-hint").textContent = "杯测常用 12g:200g (1:16.7)";
    $("tds-target-hint").textContent = "浸泡理想参考 1.15% – 1.45%";
  }

  $("btn-tds-minus").dataset.step = String(-cfg.tdsStep);
  $("btn-tds-plus").dataset.step = String(cfg.tdsStep);

  updateBrewCalculations();
}

function closeGlassSelect() {
  const wrap = $("glass-linked-roast");
  const trigger = $("glass-select-trigger");
  const menu = $("glass-select-menu");
  const card = $("card-brew-params");
  if (wrap) wrap.classList.remove("open");
  if (trigger) trigger.setAttribute("aria-expanded", "false");
  if (menu) menu.hidden = true;
  if (card) card.classList.remove("dropdown-open");
}

function openGlassSelect() {
  const wrap = $("glass-linked-roast");
  const trigger = $("glass-select-trigger");
  const menu = $("glass-select-menu");
  const card = $("card-brew-params");
  if (wrap) wrap.classList.add("open");
  if (trigger) trigger.setAttribute("aria-expanded", "true");
  if (menu) menu.hidden = false;
  if (card) card.classList.add("dropdown-open");
}

function toggleGlassSelect() {
  const wrap = $("glass-linked-roast");
  if (!wrap) return;
  if (wrap.classList.contains("open")) {
    closeGlassSelect();
  } else {
    openGlassSelect();
  }
}

let stockRoasts = [];
function brewSources() {
  return [...stockRoasts, ...getRoasts()];
}

function sourceLabel(r) {
  return r.stockId ? `库存 #${r.stockId} · ${r.remaining} g` : `${fmtNum(r.lossPct, 1)}%失重`;
}

function syncGlassSelectUI() {
  const select = $("select-linked-roast");
  const labelEl = $("glass-select-label");
  const menu = $("glass-select-menu");
  const currentVal = select ? String(select.value || "") : "";
  const roasts = brewSources();
  const matched = currentVal ? roasts.find((r) => r.id === currentVal) : null;

  if (labelEl) {
    if (matched) {
      const costPerG = Number(matched.roastedCostPerGram || 0);
      labelEl.textContent = `${matched.beanName} (${sourceLabel(matched)} · ¥${fmtNum(costPerG * 1000, 0)}/kg)`;
    } else {
      labelEl.textContent = "不关联（手动输入）";
    }
  }

  if (menu && typeof menu.querySelectorAll === "function") {
    menu.querySelectorAll("[data-glass-option]").forEach((opt) => {
      const isSelected = String(opt.dataset.value || "") === currentVal;
      opt.classList.toggle("selected", isSelected);
      opt.setAttribute("aria-selected", String(isSelected));
    });
  }
}

function refreshLinkedRoastSelect() {
  const select = $("select-linked-roast");
  if (!select) return;
  const currentVal = select.value;
  const roasts = brewSources();

  const hasCurrent = Boolean(currentVal && roasts.some((r) => r.id === currentVal));
  const nextVal = hasCurrent ? currentVal : "";

  const options = [`<option value="">不关联（手动输入）</option>`];
  const glassOptions = [
    `<button type="button" class="glass-select-option ${nextVal === "" ? "selected" : ""}" role="option" aria-selected="${nextVal === "" ? "true" : "false"}" data-glass-option="1" data-value="">
      <span class="glass-opt-title">不关联（手动输入）</span>
      <span class="glass-opt-sub">手动填写豆名或临时计算</span>
    </button>`,
  ];

  for (const r of roasts) {
    const costPerG = Number(r.roastedCostPerGram || 0);
    const label = `${escapeHTML(r.beanName)} (${sourceLabel(r)} · ¥${fmtNum(costPerG * 1000, 0)}/kg)`;
    options.push(`<option value="${escapeHTML(r.id)}">${label}</option>`);

    const isSelected = nextVal === r.id;
    glassOptions.push(
      `<button type="button" class="glass-select-option ${isSelected ? "selected" : ""}" role="option" aria-selected="${isSelected ? "true" : "false"}" data-glass-option="1" data-value="${escapeHTML(r.id)}">
        <span class="glass-opt-title">${escapeHTML(r.beanName)}</span>
        <span class="glass-opt-sub tabular">${sourceLabel(r)} · ¥${fmtNum(costPerG * 1000, 0)}/kg</span>
      </button>`
    );
  }

  select.innerHTML = options.join("");
  select.value = nextVal;

  const menu = $("glass-select-menu");
  if (menu) {
    menu.innerHTML = glassOptions.join("");
  }
  syncGlassSelectUI();
}

function getSelectedLinkedRoast() {
  const id = $("select-linked-roast")?.value;
  if (!id) return null;
  return brewSources().find((r) => r.id === id) || null;
}

function updateBrewCalculations() {
  const dose = parsePositiveNumber($("input-brew-dose").value, 0);
  const water = parsePositiveNumber($("input-brew-water").value, 0);
  const beverage = parsePositiveNumber($("input-brew-bev").value, 0);
  const tds = parsePositiveNumber($("input-brew-tds").value, 0);
  state.useGagneExact = Boolean($("toggle-gagne-exact").checked);

  const res = calculateExtraction({
    mode: state.brewMode,
    dose,
    water,
    beverage,
    tds,
    useGagneExact: state.useGagneExact,
  });

  $("brew-ey-formula-label").textContent = res.formulaText;
  $("brew-ey-pct").textContent = res.valid ? res.eyPct.toFixed(2) : "--";

  const diagBadge = $("brew-diagnosis-badge");
  diagBadge.textContent = res.diagnosisLabel;
  diagBadge.className = `badge ${res.badgeClass}`;

  $("brew-tds-display").textContent = tds > 0 && tds < 100 ? `${tds.toFixed(2)}%` : "--";

  if (state.brewMode === "filter") {
    const wr = res.waterRatio > 0 ? `1:${res.waterRatio.toFixed(1)}` : "--";
    const br = res.bevRatio > 0 ? `1:${res.bevRatio.toFixed(1)}` : "--";
    $("brew-ratio-label").textContent = "粉水 / 粉液比";
    $("brew-ratio-display").textContent = `${wr} / ${br}`;
    $("water-ratio-live").textContent = res.waterRatio > 0 ? `粉水比 1:${res.waterRatio.toFixed(1)}` : "";
  } else if (state.brewMode === "espresso") {
    $("brew-ratio-label").textContent = "浓缩粉液比";
    $("brew-ratio-display").textContent = res.bevRatio > 0 ? `1:${res.bevRatio.toFixed(2)}` : "--";
  } else {
    $("brew-ratio-label").textContent = "浸泡粉水比";
    $("brew-ratio-display").textContent = res.waterRatio > 0 ? `1:${res.waterRatio.toFixed(1)}` : "--";
    $("water-ratio-live").textContent = res.waterRatio > 0 ? `粉水比 1:${res.waterRatio.toFixed(1)}` : "";
  }

  $("brew-solids-display").textContent = res.valid ? `${res.solidsGrams.toFixed(2)} g` : "--";
  $("brew-advice-box").textContent = res.advice;

  // 冲煮页流体氛围联动：金杯理想区间 → 翡翠绿微光；过萃 → 深红棕微光；其余恢复默认
  if (state.activeTab === "brew") {
    if (!res.valid) {
      setFluidMood("default");
    } else if (res.badgeClass === "badge-green") {
      setFluidMood("golden");
    } else if (res.badgeClass === "badge-roast") {
      setFluidMood("over");
    } else {
      setFluidMood("default");
    }
  }

  // 若关联了烘焙豆，实时核算这杯冲煮用粉量的纯豆成本！
  const linkedRoast = getSelectedLinkedRoast();
  const costBadge = $("linked-cup-cost-badge");
  let cupBeanCost = null;
  if (linkedRoast && dose > 0) {
    cupBeanCost = Number(linkedRoast.roastedCostPerGram || 0) * dose;
    costBadge.textContent = `本杯豆成本 ¥${cupBeanCost.toFixed(2)}`;
    costBadge.style.display = "inline-flex";
  } else {
    costBadge.style.display = "none";
  }

  // 更新金杯图表（叠加最近同模式的冲煮落点）
  const sameModeHistory = getBrews().filter((b) => b.mode === state.brewMode && b.eyPct > 0 && b.tdsPct > 0);
  $("chart-coord-caption").textContent = res.valid
    ? `EY ${res.eyPct.toFixed(2)}% · TDS ${res.tdsPct.toFixed(2)}%`
    : "等待完整数据";

  renderGoldenCupChart($("golden-cup-chart-container"), {
    mode: state.brewMode,
    eyPct: res.eyPct,
    tdsPct: res.tdsPct,
    valid: res.valid,
    historyPoints: sameModeHistory,
  });

  saveCurrentBrewDraft();
  return { res, dose, water, beverage, tds, cupBeanCost, linkedRoast };
}

function handleSaveBrew() {
  const { res, dose, water, beverage, tds, cupBeanCost, linkedRoast } = updateBrewCalculations();
  if (!res.valid) {
    showToast("请先填写有效的粉重、液重/水量与 TDS");
    return;
  }

  const beanInput = $("input-brew-bean").value.trim();
  const beanName = beanInput || linkedRoast?.beanName || `未命名冲煮 (${getModeConfig(state.brewMode).name})`;
  const grind = $("input-brew-grind").value.trim();
  const temp = $("input-brew-temp").value.trim();
  const note = $("input-brew-note").value.trim();

  addBrewRecord({
    date: getTodayISO(),
    mode: state.brewMode,
    beanName,
    linkedRoastId: linkedRoast?.id || "",
    cupBeanCost,
    dose,
    water: state.brewMode === "espresso" ? 0 : water,
    beverage: state.brewMode === "immersion" ? 0 : beverage,
    tdsPct: tds,
    eyPct: res.eyPct,
    solidsGrams: res.solidsGrams,
    diagnosisLabel: res.diagnosisLabel,
    badgeClass: res.badgeClass,
    useGagneExact: state.brewMode === "immersion" ? state.useGagneExact : false,
    grind,
    temp,
    note,
  });

  updateHistoryCounts();
  updateBrewCalculations();
  if (!getLastStorageWriteOk()) {
    showToast("⚠️ 本机存储已满或处于隐私浏览模式，保存失败");
    return;
  }
  showToast("✅ 已保存本次冲煮萃取记录");
}

/* ==================== TAB 3: 历史档案、对比与导入导出 ==================== */

function updateHistoryCounts() {
  $("count-roast").textContent = String(getRoasts().length);
  $("count-brew").textContent = String(getBrews().length);
}

function updateCompareButton() {
  const count = state.compareSelectedIds.size;
  const btn = $("btn-open-compare");
  btn.textContent = `对比 (${count})`;
  btn.disabled = count < 2;
}

function renderHistoryList() {
  updateHistoryCounts();
  updateCompareButton();

  const container = $("history-list-container");
  const keyword = ($("input-history-search").value || "").trim().toLowerCase();

  if (state.historyType === "roast") {
    const roasts = getRoasts().filter((r) => {
      if (!keyword) return true;
      return `${r.beanName} ${r.roastLevelTag} ${r.levelLabel} ${r.note} ${r.date}`.toLowerCase().includes(keyword);
    });

    if (roasts.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          暂无匹配的烘焙批次档案。<br>
          可在「烘焙与成本」页保存，或点击下方「✨ 载入示例记录」体验对比功能。
        </div>`;
      return;
    }

    container.innerHTML = roasts
      .map((r) => {
        const isChecked = state.compareSelectedIds.has(r.id);
        const metaLine = [r.date, r.roastLevelTag].filter(Boolean).map(escapeHTML).join(" · ");
        return `
          <article class="history-item ${isChecked ? "selected-compare" : ""}">
            <div class="history-item-top">
              <div>
                <div class="history-bean">${escapeHTML(r.beanName)}</div>
                <div class="history-date">${metaLine}</div>
              </div>
              <span class="badge badge-gold tabular">失重 ${fmtNum(r.lossPct, 2)}%</span>
            </div>
            <div class="history-metrics tabular">
              <span>生→熟: <strong>${fmtCompactNum(r.greenWeight)}g → ${fmtCompactNum(r.roastedWeight)}g</strong></span>
              <span>熟豆: <strong>¥${fmtNum(r.roastedCostPerKg, 1)}/kg</strong></span>
              <span>单包(${fmtCompactNum(r.bagSize)}g): <strong>¥${fmtNum(r.costPerBag, 2)}</strong></span>
              <span>单杯(${fmtCompactNum(r.cupDose)}g): <strong>¥${fmtNum(r.costPerCup, 2)}</strong></span>
            </div>
            ${r.note ? `<div class="history-note">${escapeHTML(r.note)}</div>` : ""}
            <div class="history-actions">
              <button type="button" class="text-btn gold" data-action="toggle-compare" data-id="${escapeHTML(r.id)}">
                ${isChecked ? "✓ 已选对比" : "+ 加入对比"}
              </button>
              <button type="button" class="text-btn" data-action="load-roast" data-id="${escapeHTML(r.id)}">载入复算</button>
              <button type="button" class="text-btn danger" data-action="delete-roast" data-id="${escapeHTML(r.id)}">删除</button>
            </div>
          </article>
        `;
      })
      .join("");
  } else {
    const modeMap = { filter: "手冲/滴滤", espresso: "意式浓缩", immersion: "浸泡式" };
    const brews = getBrews().filter((b) => {
      if (!keyword) return true;
      return `${b.beanName} ${b.grind} ${b.temp} ${b.note} ${b.diagnosisLabel} ${modeMap[b.mode]}`.toLowerCase().includes(keyword);
    });

    if (brews.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          暂无匹配的冲煮萃取记录。<br>
          可在「冲煮萃取」页保存每次冲煮的 TDS 与金杯结果。
        </div>`;
      return;
    }

    container.innerHTML = brews
      .map((b) => {
        const isChecked = state.compareSelectedIds.has(b.id);
        const waterOrBev = b.mode === "immersion"
          ? `注水 <strong>${fmtCompactNum(b.water)}g</strong>`
          : `液重 <strong>${fmtCompactNum(b.beverage)}g</strong>`;
        const eyBadgeClass = getBrewBadgeClass(b);
        return `
          <article class="history-item ${isChecked ? "selected-compare" : ""}">
            <div class="history-item-top">
              <div>
                <div class="history-bean">${escapeHTML(b.beanName)}</div>
                <div class="history-date">${escapeHTML(b.date || "")} · ${escapeHTML(modeMap[b.mode] || b.mode)}</div>
              </div>
              <span class="badge ${eyBadgeClass} tabular">EY ${fmtNum(b.eyPct, 2)}%</span>
            </div>
            <div class="history-metrics tabular">
              <span>粉重: <strong>${fmtCompactNum(b.dose)}g</strong></span>
              <span>${waterOrBev}</span>
              <span>TDS: <strong>${fmtNum(b.tdsPct, 2)}%</strong></span>
              ${b.cupBeanCost !== null && b.cupBeanCost > 0 ? `<span>豆成本: <strong>¥${fmtNum(b.cupBeanCost, 2)}</strong></span>` : ""}
            </div>
            ${b.grind || b.temp ? `<div class="history-metrics"><span>参数: ${escapeHTML([b.grind, b.temp].filter(Boolean).join(" · "))}</span></div>` : ""}
            ${b.note ? `<div class="history-note">${escapeHTML(b.note)}</div>` : ""}
            <div class="history-actions">
              <button type="button" class="text-btn gold" data-action="toggle-compare" data-id="${escapeHTML(b.id)}">
                ${isChecked ? "✓ 已选对比" : "+ 加入对比"}
              </button>
              <button type="button" class="text-btn" data-action="load-brew" data-id="${escapeHTML(b.id)}">载入复算</button>
              <button type="button" class="text-btn danger" data-action="delete-brew" data-id="${escapeHTML(b.id)}">删除</button>
            </div>
          </article>
        `;
      })
      .join("");
  }
}

function openComparisonModal() {
  const ids = Array.from(state.compareSelectedIds);
  if (ids.length < 2) return;

  const container = $("compare-table-container");
  if (state.historyType === "roast") {
    const items = getRoasts().filter((r) => ids.includes(r.id)).slice(0, 3);
    if (items.length < 2) return showToast("所选记录不足 2 条，无法对比");
    const rows = [
      ["豆名", ...items.map((i) => escapeHTML(i.beanName))],
      ["日期", ...items.map((i) => escapeHTML(i.date || "-"))],
      ["生豆 → 熟豆", ...items.map((i) => `${fmtCompactNum(i.greenWeight)}g → ${fmtCompactNum(i.roastedWeight)}g`)],
      ["失重率", ...items.map((i) => `${fmtNum(i.lossPct, 2)}%`)],
      ["出品率", ...items.map((i) => `${fmtNum(i.yieldPct, 2)}%`)],
      ["生豆单价", ...items.map((i) => `¥${fmtNum(i.greenCostPerKg, 1)}/kg`)],
      ["熟豆纯成本", ...items.map((i) => `¥${fmtNum(i.roastedCostPerKg, 2)}/kg`)],
      ["单包成本", ...items.map((i) => `¥${fmtNum(i.costPerBag, 2)} (${fmtCompactNum(i.bagSize)}g)`)],
      ["单杯豆成本", ...items.map((i) => `¥${fmtNum(i.costPerCup, 2)} (${fmtCompactNum(i.cupDose)}g)`)],
      ["备注", ...items.map((i) => escapeHTML(i.note || "-"))],
    ];
    container.innerHTML = buildCompareTableHTML(rows);
  } else {
    const modeMap = { filter: "手冲/滴滤", espresso: "意式浓缩", immersion: "浸泡式" };
    const items = getBrews().filter((b) => ids.includes(b.id)).slice(0, 3);
    if (items.length < 2) return showToast("所选记录不足 2 条，无法对比");
    const rows = [
      ["豆名", ...items.map((i) => escapeHTML(i.beanName))],
      ["模式", ...items.map((i) => escapeHTML(modeMap[i.mode] || i.mode))],
      ["干粉重", ...items.map((i) => `${fmtCompactNum(i.dose)}g`)],
      [
        "注水 / 液重",
        ...items.map((i) => {
          const wStr = i.water > 0 ? `${fmtCompactNum(i.water)}g` : "-";
          const bStr = i.beverage > 0 ? `${fmtCompactNum(i.beverage)}g` : "-";
          return `${wStr} / ${bStr}`;
        }),
      ],
      ["浓度 TDS", ...items.map((i) => `${fmtNum(i.tdsPct, 2)}%`)],
      ["萃取率 EY", ...items.map((i) => `${fmtNum(i.eyPct, 2)}%`)],
      ["金杯诊断", ...items.map((i) => escapeHTML(i.diagnosisLabel || "-"))],
      [
        "单杯豆成本",
        ...items.map((i) => (i.cupBeanCost !== null && i.cupBeanCost > 0 ? `¥${fmtNum(i.cupBeanCost, 2)}` : "-")),
      ],
      ["研磨/器具", ...items.map((i) => escapeHTML(i.grind || "-"))],
      ["水温/时间", ...items.map((i) => escapeHTML(i.temp || "-"))],
      ["风味备注", ...items.map((i) => escapeHTML(i.note || "-"))],
    ];
    container.innerHTML = buildCompareTableHTML(rows);
  }

  $("modal-compare").classList.add("open");
}

function buildCompareTableHTML(rows) {
  return `
    <table class="compare-table tabular">
      <tbody>
        ${rows
          .map(
            ([header, ...cols]) => `
            <tr>
              <th>${header}</th>
              ${cols.map((c) => `<td>${c}</td>`).join("")}
            </tr>`
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function triggerDownload(filename, content, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ==================== 通用步进器与快捷预设事件 ==================== */

function syncPresetActiveState(targetId) {
  const val = parsePositiveNumber($(targetId)?.value, -1);
  document.querySelectorAll(`[data-preset-target="${targetId}"]`).forEach((btn) => {
    const bVal = Number(btn.dataset.val);
    btn.classList.toggle("active", Math.abs(val - bVal) < 0.01);
  });
}

function bindEvents() {
  // 底部主导航切换
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  // 顶部主题与主屏安装指南
  $("btn-theme-toggle").addEventListener("click", () => {
    applyTheme(state.theme === "dark" ? "light" : "dark");
  });
  $("btn-install-guide").addEventListener("click", () => {
    $("modal-install").classList.add("open");
  });
  $("btn-roast-guide").addEventListener("click", (ev) => {
    triggerGlassPulse(ev.currentTarget);
    updateRoastAndCost();
    $("modal-roast-guide").classList.add("open");
  });

  // 关闭弹窗
  document.querySelectorAll("[data-close-modal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      $(btn.dataset.closeModal)?.classList.remove("open");
    });
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) backdrop.classList.remove("open");
    });
  });

  // 通用 + / - 步进按钮、快捷预设与自定义玻璃下拉外部点击关闭
  document.addEventListener("click", (ev) => {
    const glassWrap = $("glass-linked-roast");
    if (glassWrap && glassWrap.classList.contains("open")) {
      const labelEl = $("label-linked-roast");
      const insideGlass = typeof glassWrap.contains === "function"
        ? glassWrap.contains(ev.target)
        : Boolean(ev.target?.closest?.("#glass-linked-roast"));
      const onLabel = Boolean(labelEl && (ev.target === labelEl || labelEl.contains?.(ev.target)));
      if (!insideGlass && !onLabel) {
        closeGlassSelect();
      }
    }

    const stepBtn = ev.target.closest("[data-step-target]");
    if (stepBtn) {
      const target = $(stepBtn.dataset.stepTarget);
      if (!target) return;
      const step = Number(stepBtn.dataset.step || 1);
      const curr = parsePositiveNumber(target.value, 0);
      const stepStr = String(Math.abs(step));
      const stepDecimals = stepStr.includes(".") ? stepStr.split(".")[1].length : 0;
      const currClean = String(target.value || "").trim().replace(",", ".");
      const currDecimals = /^\d+\.\d+$/.test(currClean) ? Math.min(3, currClean.split(".")[1].length) : 0;
      const outDecimals = Math.max(stepDecimals, currDecimals);
      const next = Math.max(0, Number((curr + step).toFixed(Math.max(outDecimals, 3))));
      target.value = outDecimals > 0 ? next.toFixed(outDecimals) : String(next);
      triggerGlassPulse(stepBtn);
      triggerGlassPulse(target.closest?.(".input-box"));
      target.dispatchEvent(new Event("input", { bubbles: true }));
      return;
    }

    const presetBtn = ev.target.closest("[data-preset-target]");
    if (presetBtn) {
      const target = $(presetBtn.dataset.presetTarget);
      if (!target) return;
      target.value = presetBtn.dataset.val;
      triggerGlassPulse(presetBtn);
      triggerGlassPulse(target.closest?.(".input-box"));
      target.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });

  document.addEventListener("animationend", (ev) => {
    if (ev.target?.classList?.contains("glass-pulse")) {
      ev.target.classList.remove("glass-pulse");
    }
  });

  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape") {
      const glassWrap = $("glass-linked-roast");
      if (glassWrap && glassWrap.classList.contains("open")) {
        closeGlassSelect();
        $("glass-select-trigger")?.focus?.();
        return;
      }
      document.querySelectorAll(".modal-backdrop.open").forEach((m) => m.classList.remove("open"));
    }
  });

  // Tab 1 监听
  ["input-green-weight", "input-roasted-weight", "input-green-price", "input-bag-size", "input-cup-dose"].forEach((id) => {
    $(id).addEventListener("input", updateRoastAndCost);
  });

  document.querySelectorAll("#price-mode-seg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setPriceMode(btn.dataset.priceMode, true));
  });

  $("btn-save-roast").addEventListener("click", handleSaveRoast);

  // Tab 2 监听
  document.querySelectorAll("#brew-mode-seg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => setBrewMode(btn.dataset.brewMode, true));
  });

  ["input-brew-dose", "input-brew-water", "input-brew-bev", "input-brew-tds"].forEach((id) => {
    $(id).addEventListener("input", updateBrewCalculations);
  });

  $("toggle-gagne-exact").addEventListener("change", updateBrewCalculations);

  $("glass-select-trigger")?.addEventListener("click", () => {
    toggleGlassSelect();
  });

  $("glass-select-menu")?.addEventListener("click", (ev) => {
    const optBtn = ev.target.closest("[data-glass-option]");
    if (!optBtn) return;
    const select = $("select-linked-roast");
    if (!select) return;
    select.value = optBtn.dataset.value ?? "";
    syncGlassSelectUI();
    closeGlassSelect();
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  $("select-linked-roast").addEventListener("change", () => {
    syncGlassSelectUI();
    const linked = getSelectedLinkedRoast();
    if (linked) {
      $("input-brew-bean").value = linked.beanName;
    }
    updateBrewCalculations();
  });

  $("btn-save-brew").addEventListener("click", handleSaveBrew);

  // Tab 3 历史档案监听
  document.querySelectorAll("#history-type-seg .seg-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.historyType = btn.dataset.historyType;
      state.compareSelectedIds.clear();
      document.querySelectorAll("#history-type-seg .seg-btn").forEach((b) => {
        const active = b.dataset.historyType === state.historyType;
        b.classList.toggle("active", active);
        b.setAttribute("aria-selected", String(active));
      });
      renderHistoryList();
    });
  });

  $("input-history-search").addEventListener("input", renderHistoryList);
  $("btn-open-compare").addEventListener("click", openComparisonModal);

  $("history-list-container").addEventListener("click", (ev) => {
    const btn = ev.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;

    if (action === "toggle-compare") {
      if (state.compareSelectedIds.has(id)) {
        state.compareSelectedIds.delete(id);
      } else {
        if (state.compareSelectedIds.size >= 3) {
          showToast("每次最多勾选 3 条记录进行横向对比");
          return;
        }
        state.compareSelectedIds.add(id);
      }
      renderHistoryList();
    } else if (action === "delete-roast") {
      deleteRoastRecord(id);
      if (!getLastStorageWriteOk()) {
        showToast("⚠️ 本机存储受限，删除未能保存");
        return;
      }
      state.compareSelectedIds.delete(id);
      refreshLinkedRoastSelect();
      renderHistoryList();
      showToast("已删除该条烘焙记录");
    } else if (action === "delete-brew") {
      deleteBrewRecord(id);
      if (!getLastStorageWriteOk()) {
        showToast("⚠️ 本机存储受限，删除未能保存");
        return;
      }
      state.compareSelectedIds.delete(id);
      renderHistoryList();
      showToast("已删除该条冲煮记录");
    } else if (action === "load-roast") {
      const r = getRoasts().find((x) => x.id === id);
      if (!r) return;
      $("input-green-weight").value = r.greenWeight;
      $("input-roasted-weight").value = r.roastedWeight;
      $("input-green-price").value = r.priceInput ?? r.greenCostPerKg ?? 0;
      $("input-bag-size").value = r.bagSize || 200;
      $("input-cup-dose").value = r.cupDose || 15;
      $("input-roast-bean").value = r.beanName || "";
      $("input-roast-date").value = r.date || getTodayISO();
      $("input-roast-level-tag").value = r.roastLevelTag || "";
      $("input-roast-note").value = r.note || "";
      state.priceMode = VALID_PRICE_MODES.has(r.priceMode) ? r.priceMode : "per_kg";
      setPriceMode(state.priceMode, false);
      switchTab("roast");
      showToast("已载入该批次参数");
    } else if (action === "load-brew") {
      const b = getBrews().find((x) => x.id === id);
      if (!b) return;
      const mode = VALID_BREW_MODES.has(b.mode) ? b.mode : "filter";
      state.brewDrafts[mode] = {
        dose: String(b.dose),
        water: String(b.water || 0),
        beverage: String(b.beverage || 0),
        tds: String(b.tdsPct),
      };
      $("input-brew-bean").value = b.beanName || "";
      $("input-brew-grind").value = b.grind || "";
      $("input-brew-temp").value = b.temp || "";
      $("input-brew-note").value = b.note || "";
      $("toggle-gagne-exact").checked = Boolean(b.useGagneExact);
      refreshLinkedRoastSelect();
      const select = $("select-linked-roast");
      if (select) {
        const hasMatch = b.linkedRoastId && brewSources().some((r) => r.id === b.linkedRoastId);
        select.value = hasMatch ? b.linkedRoastId : "";
        syncGlassSelectUI();
      }
      setBrewMode(mode, false);
      switchTab("brew");
      showToast("已载入该条冲煮参数");
    }
  });

  // 导入导出与示例
  $("btn-export-csv").addEventListener("click", () => {
    const dateTag = getTodayISO();
    if (state.historyType === "roast") {
      const roasts = getRoasts();
      if (!roasts.length) return showToast("当前没有可导出的烘焙记录");
      triggerDownload(`咖啡烘焙与成本_${dateTag}.csv`, buildRoastsCSV(roasts), "text/csv;charset=utf-8");
      showToast("已导出烘焙成本 CSV 表格");
    } else {
      const brews = getBrews();
      if (!brews.length) return showToast("当前没有可导出的冲煮记录");
      triggerDownload(`咖啡冲煮萃取记录_${dateTag}.csv`, buildBrewsCSV(brews), "text/csv;charset=utf-8");
      showToast("已导出冲煮萃取 CSV 表格");
    }
  });

  $("btn-export-json").addEventListener("click", () => {
    triggerDownload(`Tianny_Coffee_Lab_备份_${getTodayISO()}.json`, buildBackupJSON(), "application/json;charset=utf-8");
    showToast("已导出完整 JSON 备份文件");
  });

  $("btn-import-json").addEventListener("click", () => {
    $("file-import-json").click();
  });

  $("file-import-json").addEventListener("change", async (ev) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast("⚠️ 备份文件超过 5MB 上限，已取消导入");
      ev.target.value = "";
      return;
    }
    try {
      const text = await file.text();
      const { addedRoasts, addedBrews, skippedInvalid, saved } = mergeBackupJSON(text);
      refreshLinkedRoastSelect();
      renderHistoryList();
      if (!saved) {
        showToast("⚠️ 本地存储空间不足或受限，备份未能保存");
      } else {
        const skipNote = skippedInvalid > 0 ? `（已跳过 ${skippedInvalid} 条无效数据）` : "";
        showToast(`✅ 恢复成功：新增 ${addedRoasts} 条烘焙、${addedBrews} 条冲煮${skipNote}`);
      }
    } catch (err) {
      showToast(`导入失败：${err.message || "JSON 格式错误"}`);
    } finally {
      ev.target.value = "";
    }
  });

  $("btn-seed-demo").addEventListener("click", () => {
    const { addedRoasts, addedBrews, saved } = seedDemoRecords();
    refreshLinkedRoastSelect();
    renderHistoryList();
    if (!saved) {
      showToast("⚠️ 本地存储空间不足或受限，示例未能保存");
    } else if (addedRoasts + addedBrews > 0) {
      showToast(`✨ 已载入 ${addedRoasts} 条烘焙、${addedBrews} 条冲煮示例`);
    } else {
      showToast("示例记录已在列表中，可直接勾选「+ 加入对比」体验");
    }
  });
}

/* ==================== 初始化与 Service Worker 注册 ==================== */

function initApp() {
  const isStandalone =
    Boolean(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    window.navigator.standalone === true;
  if (isStandalone) {
    document.documentElement.classList.add("is-standalone");
  }

  const prefs = getPrefs();
  $("input-roast-date").value = getTodayISO();

  // 恢复上次草稿
  if (prefs.roastDraft) {
    $("input-green-weight").value = prefs.roastDraft.greenWeight ?? "500";
    $("input-roasted-weight").value = prefs.roastDraft.roastedWeight ?? "425";
    $("input-green-price").value = prefs.roastDraft.greenPrice ?? "90";
    $("input-bag-size").value = prefs.roastDraft.bagSize ?? "200";
    $("input-cup-dose").value = prefs.roastDraft.cupDose ?? "15";
    state.priceMode = prefs.roastDraft.priceMode || "per_kg";
  }
  if (prefs.brewDrafts) {
    state.brewDrafts = { ...state.brewDrafts, ...prefs.brewDrafts };
  }
  state.brewMode = prefs.brewMode || "filter";
  state.useGagneExact = Boolean(prefs.useGagneExact);
  $("toggle-gagne-exact").checked = state.useGagneExact;

  applyTheme(prefs.theme || "dark");
  bindEvents();

  setPriceMode(state.priceMode, false);
  setBrewMode(state.brewMode, false);
  refreshLinkedRoastSelect();
  updateHistoryCounts();

  // 注册 PWA 离线 Service Worker（支持后台静默检查更新与平滑切换新版）
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") {
            reg.update().catch(() => {});
          }
        });
      })
      .catch(() => {
        // 本地 file:// 打开时忽略 SW 限制
      });
  }
}

document.addEventListener("DOMContentLoaded", initApp);

document.addEventListener("DOMContentLoaded", () =>
  initStock({
    switchTab, getTodayISO, escapeHTML, showToast,
    brewMode: () => state.brewMode,
    selectedLot: () => getSelectedLinkedRoast()?.stockId,
    syncLots(lots) {
      stockRoasts = lots.filter(l => l.stage === "roasted" && l.mg > 0).map(l => ({
        id: "stock-" + l.id, stockId: l.id, beanName: l.name,
        remaining: l.mg / 1000, roastedCostPerGram: l.original * 10 / l.initial,
      }));
      if (state.activeTab === "brew") {
        refreshLinkedRoastSelect();
        updateBrewCalculations();
      }
    },
  })
);
