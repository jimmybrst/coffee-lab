/**
 * Tianny Coffee Lab · 核心计算公式模块
 * 涵盖：
 * 1. 烘焙失重率、出品率、脱水克重、烘焙度区间评估
 * 2. 联动熟豆纯豆成本（元/kg、元/500g、元/g、元/包、元/杯、批次出包/出杯数）
 * 3. 三模式冲煮萃取率（手冲滴滤、意式浓缩、浸泡式平衡体系 + Gagné 溶质修正）及金杯九宫格诊断
 */

export function parsePositiveNumber(raw, fallback = 0) {
  if (typeof raw === "number") {
    return Number.isFinite(raw) && raw >= 0 ? raw : fallback;
  }
  if (typeof raw !== "string") return fallback;
  let cleaned = raw.trim();
  if (!cleaned) return fallback;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(cleaned)) {
    cleaned = cleaned.replace(/,/g, "");
  } else if (/^\d+,\d+$/.test(cleaned)) {
    cleaned = cleaned.replace(",", ".");
  }
  const num = Number(cleaned);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

/**
 * 1. 烘焙失重率计算
 * @param {number} greenWeight 生豆入锅重 (g)
 * @param {number} roastedWeight 熟豆出锅重 (g)
 */
export function calculateRoastMetrics(greenWeight, roastedWeight) {
  const g = parsePositiveNumber(greenWeight, 0);
  const r = parsePositiveNumber(roastedWeight, 0);

  if (g <= 0) {
    return {
      valid: false,
      error: "请输入大于 0 的生豆重量",
      lossPct: 0,
      yieldPct: 0,
      lossGrams: 0,
      costMarkupPct: 0,
      spectrumPosPct: 0,
      levelLabel: "待输入生豆重",
      tierKey: "",
      badgeClass: "badge-neutral",
    };
  }

  if (r > g) {
    return {
      valid: false,
      error: "熟豆出锅重不能大于生豆入锅重",
      lossPct: 0,
      yieldPct: 100,
      lossGrams: 0,
      costMarkupPct: 0,
      spectrumPosPct: 0,
      levelLabel: "称重异常 (熟>生)",
      tierKey: "",
      badgeClass: "badge-roast",
    };
  }

  if (r <= 0) {
    return {
      valid: false,
      error: "请输入大于 0 的熟豆重量",
      lossPct: 0,
      yieldPct: 0,
      lossGrams: 0,
      costMarkupPct: 0,
      spectrumPosPct: 0,
      levelLabel: "待输入熟豆重",
      tierKey: "",
      badgeClass: "badge-neutral",
    };
  }

  const lossGrams = g - r;
  const lossPct = (lossGrams / g) * 100;
  const yieldRatio = r / g;
  const yieldPct = yieldRatio * 100;
  // 因失重导致的单位克重纯豆成本上浮比例: (1 / yieldRatio - 1) * 100
  const costMarkupPct = (1 / yieldRatio - 1) * 100;

  // 映射到 10% ~ 22% 进度条位置
  const spectrumPosPct = Math.min(100, Math.max(0, ((lossPct - 10) / 12) * 100));

  let levelLabel = "中浅~中烘 · 均衡";
  let tierKey = "medium";
  let badgeClass = "badge-gold";

  if (lossPct < 11.2) {
    levelLabel = "极浅烘 / 脱水偏少";
    tierKey = "very_light";
    badgeClass = "badge-blue";
  } else if (lossPct < 13.8) {
    levelLabel = "浅烘 · 花果酸质";
    tierKey = "light";
    badgeClass = "badge-green";
  } else if (lossPct < 16.0) {
    levelLabel = "中浅~中烘 · 甜感均衡";
    tierKey = "medium";
    badgeClass = "badge-gold";
  } else if (lossPct < 18.2) {
    levelLabel = "中深烘 · 醇厚焦糖";
    tierKey = "med_dark";
    badgeClass = "badge-roast";
  } else {
    levelLabel = "深烘 · 浓郁低酸";
    tierKey = "dark";
    badgeClass = "badge-roast";
  }

  return {
    valid: true,
    error: "",
    greenWeight: g,
    roastedWeight: r,
    lossPct,
    yieldPct,
    yieldRatio,
    lossGrams,
    costMarkupPct,
    spectrumPosPct,
    levelLabel,
    tierKey,
    badgeClass,
  };
}

/**
 * 2. 熟豆纯豆成本联动计算
 * @param {object} params
 * @param {number} params.greenWeight 生豆入锅重 (g)
 * @param {number} params.roastedWeight 熟豆出锅重 (g)
 * @param {'per_kg'|'per_500g'|'batch_total'} params.priceMode 计价方式
 * @param {number} params.priceInput 价格数值 (元)
 * @param {number} params.bagSize 单包熟豆克重 (g)
 * @param {number} params.cupDose 单杯咖啡粉重 (g)
 */
export function calculatePureBeanCost({
  greenWeight,
  roastedWeight,
  priceMode = "per_kg",
  priceInput = 0,
  bagSize = 200,
  cupDose = 15,
}) {
  const g = parsePositiveNumber(greenWeight, 0);
  const r = parsePositiveNumber(roastedWeight, 0);
  const price = parsePositiveNumber(priceInput, 0);
  const bag = parsePositiveNumber(bagSize, 200);
  const dose = parsePositiveNumber(cupDose, 15);

  let greenCostPerGram = 0;
  let batchTotalCost = 0;

  if (priceMode === "per_kg") {
    greenCostPerGram = price / 1000;
    batchTotalCost = g * greenCostPerGram;
  } else if (priceMode === "per_500g") {
    greenCostPerGram = price / 500;
    batchTotalCost = g * greenCostPerGram;
  } else if (priceMode === "batch_total") {
    batchTotalCost = price;
    greenCostPerGram = g > 0 ? price / g : 0;
  }

  if (g <= 0 || r <= 0 || r > g) {
    return {
      valid: false,
      greenCostPerGram,
      greenCostPerKg: greenCostPerGram * 1000,
      batchTotalCost,
      roastedCostPerGram: 0,
      roastedCostPerKg: 0,
      roastedCostPer500g: 0,
      costPerBag: 0,
      costPerCup: 0,
      bagsPerBatch: 0,
      cupsPerBatch: 0,
    };
  }

  // 核心守恒：本锅生豆总投入成本 ÷ 本锅实得熟豆克重 = 熟豆每克纯豆成本
  const roastedCostPerGram = batchTotalCost / r;
  const roastedCostPerKg = roastedCostPerGram * 1000;
  const roastedCostPer500g = roastedCostPerGram * 500;
  const costPerBag = roastedCostPerGram * bag;
  const costPerCup = roastedCostPerGram * dose;

  const bagsPerBatch = bag > 0 ? r / bag : 0;
  const cupsPerBatch = dose > 0 ? r / dose : 0;

  return {
    valid: true,
    greenCostPerGram,
    greenCostPerKg: greenCostPerGram * 1000,
    batchTotalCost,
    roastedCostPerGram,
    roastedCostPerKg,
    roastedCostPer500g,
    costPerBag,
    costPerCup,
    bagsPerBatch,
    cupsPerBatch,
    bagSize: bag,
    cupDose: dose,
  };
}

/**
 * 手冲滴滤：按总注水量估算咖啡液重（扣除咖啡粉约 2.0 倍吸水滞留率）
 */
export function estimateBeverageFromWater(waterGrams, doseGrams, retentionRatio = 2.0) {
  const w = parsePositiveNumber(waterGrams, 0);
  const d = parsePositiveNumber(doseGrams, 0);
  return Math.max(0, Number((w - d * retentionRatio).toFixed(1)));
}

/**
 * 获取各冲煮模式的金杯目标区间与图表坐标范围
 */
export function getModeConfig(mode) {
  if (mode === "espresso") {
    return {
      mode: "espresso",
      name: "意式浓缩",
      eyMin: 18.0,
      eyMax: 22.0,
      tdsMin: 8.0,
      tdsMax: 12.0,
      chartEyRange: [14, 26],
      chartTdsRange: [6.0, 14.0],
      ratioLines: [1.5, 2.0, 2.5, 3.0],
      defaultDose: 18.0,
      defaultWater: 0,
      defaultBev: 36.0,
      defaultTds: 10.0,
      tdsStep: 0.05,
    };
  }
  if (mode === "immersion") {
    return {
      mode: "immersion",
      name: "浸泡式",
      eyMin: 18.0,
      eyMax: 22.0,
      tdsMin: 1.15,
      tdsMax: 1.45,
      chartEyRange: [14, 26],
      chartTdsRange: [0.8, 1.85],
      ratioLines: [12, 15, 16.7, 18],
      defaultDose: 12.0,
      defaultWater: 200.0,
      defaultBev: 0,
      defaultTds: 1.30,
      tdsStep: 0.01,
    };
  }
  // 默认 filter (手冲 / 滴滤)
  return {
    mode: "filter",
    name: "手冲/滴滤",
    eyMin: 18.0,
    eyMax: 22.0,
    tdsMin: 1.15,
    tdsMax: 1.45,
    chartEyRange: [14, 26],
    chartTdsRange: [0.8, 1.85],
    ratioLines: [11, 13, 15, 17],
    defaultDose: 15.0,
    defaultWater: 225.0,
    defaultBev: 195.0,
    defaultTds: 1.42,
    tdsStep: 0.01,
  };
}

/**
 * 3. 三模式冲煮萃取率计算与金杯九宫格诊断
 * @param {object} params
 * @param {'filter'|'espresso'|'immersion'} params.mode
 * @param {number} params.dose 干粉重 (g)
 * @param {number} params.water 总注水量 (g)
 * @param {number} params.beverage 咖啡液重 (g)
 * @param {number} params.tds 浓度仪读数 (%)
 * @param {boolean} params.useGagneExact 浸泡式是否启用溶质质量修正 ÷(1 - TDS/100)
 */
export function calculateExtraction({
  mode = "filter",
  dose = 15,
  water = 225,
  beverage = 195,
  tds = 1.38,
  useGagneExact = false,
}) {
  const cfg = getModeConfig(mode);
  const d = parsePositiveNumber(dose, 0);
  const w = parsePositiveNumber(water, 0);
  const b = parsePositiveNumber(beverage, 0);
  const t = parsePositiveNumber(tds, 0);

  if (d <= 0 || t <= 0 || t >= 100) {
    const isTdsOverflow = t >= 100;
    return {
      valid: false,
      mode,
      eyPct: 0,
      tdsPct: isTdsOverflow ? 0 : t,
      solidsGrams: 0,
      waterRatio: 0,
      bevRatio: 0,
      formulaText: isTdsOverflow ? "TDS 浓度须小于 100%" : "请输入大于 0 的粉重与 TDS 数值",
      diagnosisLabel: isTdsOverflow ? "TDS 数值越界" : "待输入参数",
      badgeClass: isTdsOverflow ? "badge-roast" : "badge-neutral",
      advice: isTdsOverflow
        ? "TDS 百分比必须处于 0% – 100% 之间（手冲常见 1.1%–1.6%，意式常见 8%–13%），请检查小数点位置。"
        : "输入干粉重、水量/液重以及浓度仪测得的 TDS(%) 即可实时定位金杯落点。",
    };
  }

  let eyPct = 0;
  let solidsGrams = 0;
  let formulaText = "";
  const waterRatio = w > 0 ? w / d : 0;
  const bevRatio = b > 0 ? b / d : 0;

  if (mode === "immersion") {
    if (w <= 0) {
      return {
        valid: false,
        mode,
        eyPct: 0,
        tdsPct: t,
        solidsGrams: 0,
        waterRatio: 0,
        bevRatio: 0,
        formulaText: "请输入总注水量",
        diagnosisLabel: "待输入注水量",
        badgeClass: "badge-neutral",
        advice: "浸泡式（杯测/法压）按总注水量计算，无需称滤出咖啡液重。",
      };
    }
    if (useGagneExact) {
      // Gagné / VST 浸泡溶质质量守恒精确修正: EY = (Water * TDS) / (Dose * (1 - TDS/100))
      eyPct = (w * t) / (d * (1 - t / 100));
      formulaText = "萃取率 EY · Gagné 溶质修正";
    } else {
      // SCA / Scott Rao 标准浸泡式公式: EY = Water * TDS / Dose
      eyPct = (w * t) / d;
      formulaText = "萃取率 EY · 注水量 × TDS ÷ 粉重";
    }
    solidsGrams = (d * eyPct) / 100;
  } else {
    // 手冲滴滤 (filter) 与 意式浓缩 (espresso) 均以实得咖啡液重计算
    if (b <= 0) {
      return {
        valid: false,
        mode,
        eyPct: 0,
        tdsPct: t,
        solidsGrams: 0,
        waterRatio,
        bevRatio: 0,
        formulaText: "请输入实得咖啡液重",
        diagnosisLabel: "待输入液重",
        badgeClass: "badge-neutral",
        advice: mode === "filter"
          ? "请输入实得下壶咖啡液重（Beverage，单位 g）。"
          : "请输入浓缩咖啡出液重（Yield，单位 g）。",
      };
    }
    eyPct = (b * t) / d;
    solidsGrams = (b * t) / 100;
    formulaText = mode === "espresso"
      ? "萃取率 EY · 浓缩液重 × TDS ÷ 粉重"
      : "萃取率 EY · 液重 × TDS ÷ 粉重";
  }

  // 金杯九宫格诊断
  const isUnder = eyPct < cfg.eyMin;
  const isOver = eyPct > cfg.eyMax;
  const isWeak = t < cfg.tdsMin;
  const isStrong = t > cfg.tdsMax;

  let diagnosisLabel = "理想金杯 · 甜感均衡";
  let badgeClass = "badge-green";
  let advice = "当前萃取率（18%–22%）与浓度均落入理想金杯甜区，酸甜醇厚度平衡，可保存参数作为基准配方。";

  if (!isUnder && !isOver && !isWeak && !isStrong) {
    diagnosisLabel = "理想金杯 · 甜感均衡";
    badgeClass = "badge-green";
  } else if (isUnder && isWeak) {
    diagnosisLabel = "萃取不足 · 偏淡寡水";
    badgeClass = "badge-blue";
    advice = "调整建议：萃取率 <18% 且浓度偏低（易尖酸、水感重）。建议【调细研磨度】、适当提高水温，或延长萃取接触时间。";
  } else if (isUnder && !isWeak && !isStrong) {
    diagnosisLabel = "萃取不足 · 浓度适中";
    badgeClass = "badge-blue";
    advice = "调整建议：浓度适口但溶出率 <18%（甜感尚未完全打开）。建议稍微【调细研磨】或略增注水水量/搅拌效率。";
  } else if (isUnder && isStrong) {
    diagnosisLabel = "萃取不足 · 偏浓厚重";
    badgeClass = "badge-gold";
    advice = "调整建议：粉水比偏紧导致浓但未萃透（常见于 Ristretto 或小水粉比手冲，酸感集中）。若偏酸紧，可【增加出液量/注水量】拉高萃取率。";
  } else if (!isUnder && !isOver && isStrong) {
    diagnosisLabel = "萃取达标 · 口感偏浓";
    badgeClass = "badge-gold";
    advice = "调整建议：萃取率在 18%–22% 黄金区间内，风味完整但浓度偏高。若觉得浓郁压口，可加少量热水（Bypass）稀释，或下次略增水粉比并稍调粗研磨。";
  } else if (!isUnder && !isOver && isWeak) {
    diagnosisLabel = "萃取达标 · 口感偏淡";
    badgeClass = "badge-gold";
    advice = "调整建议：萃取率在 18%–22% 黄金区间内，层次清晰但醇厚度偏轻（茶感风格）。若想更饱满，可略增加粉量并同步微调粗一格研磨。";
  } else if (isOver && isStrong) {
    diagnosisLabel = "过度萃取 · 浓苦杂涩";
    badgeClass = "badge-roast";
    advice = "调整建议：萃取率 >22% 且高浓（易出苦涩、木质干燥感）。建议【调粗研磨度】、适当降低水温或缩短萃取时间。";
  } else if (isOver && !isWeak && !isStrong) {
    diagnosisLabel = "过度萃取 · 浓度适中";
    badgeClass = "badge-roast";
    advice = "调整建议：萃取率 >22%，若尾段出现涩感或干苦，建议【调粗研磨度】或提前截流收尾。";
  } else if (isOver && isWeak) {
    diagnosisLabel = "过度萃取 · 偏淡空洞";
    badgeClass = "badge-roast";
    advice = "调整建议：水量偏大导致过萃且寡淡（空洞苦涩）。建议【减少总注水/出液量】（缩小水粉比）并适当调粗研磨。";
  }

  if (eyPct > 100) {
    diagnosisLabel = "萃取率异常 (>100%)";
    badgeClass = "badge-roast";
    advice = "物理提示：计算结果超过 100%（溶出固形物大于干粉重），请检查是否选错冲煮模式（如手冲模式误填了意式 TDS）或称重单位。";
  } else if (eyPct > 35) {
    advice += "（注意：萃取率超过 35% 已高于咖啡豆常规可溶物上限，建议复核称重与 TDS 读数。）";
  }

  return {
    valid: true,
    mode,
    eyPct,
    tdsPct: t,
    solidsGrams,
    waterRatio,
    bevRatio,
    formulaText,
    diagnosisLabel,
    badgeClass,
    advice,
  };
}
