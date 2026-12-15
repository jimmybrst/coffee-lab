/**
 * 本地持久化存储与导入导出模块 (LocalStorage + CSV/JSON)
 */

import {preview} from "./phone-ledger.js";
const prefix = preview ? "tianny_dev_" : "";
const KEY_ROASTS = prefix + "coffee_lab_roasts_v1";
const KEY_BREWS = prefix + "coffee_lab_brews_v1";
const KEY_PREFS = prefix + "coffee_lab_prefs_v1";
const MAX_IMPORT_RECORDS = 2000;

const VALID_BREW_MODES = new Set(["filter", "espresso", "immersion"]);
const VALID_PRICE_MODES = new Set(["per_kg", "per_500g", "batch_total"]);
const VALID_BADGE_CLASSES = new Set([
  "badge-gold",
  "badge-green",
  "badge-roast",
  "badge-blue",
  "badge-neutral",
]);

let lastStorageWriteOk = true;

function isPlainObject(val) {
  return Boolean(val) && typeof val === "object" && !Array.isArray(val);
}

function toSafeNumber(val, fallback = 0) {
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

function toSafeOptionalNumber(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  return Number.isFinite(num) && num >= 0 ? num : null;
}

function toSafeString(val, fallback = "", maxLen = 500) {
  let str;
  if (typeof val === "string") str = val;
  else if (val === null || val === undefined) str = fallback;
  else str = String(val);
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

function getDefaultPrefs() {
  return {
    theme: "dark",
    roastDraft: {
      greenWeight: "500",
      roastedWeight: "425",
      priceMode: "per_kg",
      greenPrice: "90",
      bagSize: "200",
      cupDose: "15",
    },
    brewMode: "filter",
    useGagneExact: false,
    brewDrafts: {
      filter: { dose: "15.0", water: "225.0", beverage: "195.0", tds: "1.42" },
      espresso: { dose: "18.0", water: "0", beverage: "36.0", tds: "10.00" },
      immersion: { dose: "12.0", water: "200.0", beverage: "0", tds: "1.30" },
    },
  };
}

function sanitizeBrewDraft(raw, fallback) {
  const src = isPlainObject(raw) ? raw : {};
  return {
    dose: toSafeString(src.dose, fallback.dose, 24),
    water: toSafeString(src.water, fallback.water, 24),
    beverage: toSafeString(src.beverage, fallback.beverage, 24),
    tds: toSafeString(src.tds, fallback.tds, 24),
  };
}

function sanitizePrefs(raw) {
  const def = getDefaultPrefs();
  if (!isPlainObject(raw)) return def;

  const rd = isPlainObject(raw.roastDraft) ? raw.roastDraft : {};
  const bd = isPlainObject(raw.brewDrafts) ? raw.brewDrafts : {};

  return {
    theme: raw.theme === "light" ? "light" : "dark",
    roastDraft: {
      greenWeight: toSafeString(rd.greenWeight, def.roastDraft.greenWeight, 24),
      roastedWeight: toSafeString(rd.roastedWeight, def.roastDraft.roastedWeight, 24),
      priceMode: VALID_PRICE_MODES.has(rd.priceMode) ? rd.priceMode : def.roastDraft.priceMode,
      greenPrice: toSafeString(rd.greenPrice, def.roastDraft.greenPrice, 24),
      bagSize: toSafeString(rd.bagSize, def.roastDraft.bagSize, 24),
      cupDose: toSafeString(rd.cupDose, def.roastDraft.cupDose, 24),
    },
    brewMode: VALID_BREW_MODES.has(raw.brewMode) ? raw.brewMode : def.brewMode,
    useGagneExact: Boolean(raw.useGagneExact),
    brewDrafts: {
      filter: sanitizeBrewDraft(bd.filter, def.brewDrafts.filter),
      espresso: sanitizeBrewDraft(bd.espresso, def.brewDrafts.espresso),
      immersion: sanitizeBrewDraft(bd.immersion, def.brewDrafts.immersion),
    },
  };
}

export function sanitizeRoastRecord(raw) {
  if (!isPlainObject(raw)) return null;
  const id = toSafeString(raw.id, "", 100).trim();
  if (!id) return null;

  return {
    id,
    createdAt: toSafeString(raw.createdAt, new Date().toISOString(), 40),
    beanName: toSafeString(raw.beanName, "未命名烘焙豆", 120),
    date: toSafeString(raw.date, "", 32),
    roastLevelTag: toSafeString(raw.roastLevelTag, "", 80),
    levelLabel: toSafeString(raw.levelLabel, "", 80),
    greenWeight: toSafeNumber(raw.greenWeight, 0),
    roastedWeight: toSafeNumber(raw.roastedWeight, 0),
    lossPct: toSafeNumber(raw.lossPct, 0),
    yieldPct: toSafeNumber(raw.yieldPct, 0),
    lossGrams: toSafeNumber(raw.lossGrams, 0),
    priceMode: VALID_PRICE_MODES.has(raw.priceMode) ? raw.priceMode : "per_kg",
    priceInput: toSafeNumber(raw.priceInput, 0),
    greenCostPerKg: toSafeNumber(raw.greenCostPerKg, 0),
    batchTotalCost: toSafeNumber(raw.batchTotalCost, 0),
    roastedCostPerGram: toSafeNumber(raw.roastedCostPerGram, 0),
    roastedCostPerKg: toSafeNumber(raw.roastedCostPerKg, 0),
    bagSize: toSafeNumber(raw.bagSize, 0),
    costPerBag: toSafeNumber(raw.costPerBag, 0),
    cupDose: toSafeNumber(raw.cupDose, 0),
    costPerCup: toSafeNumber(raw.costPerCup, 0),
    note: toSafeString(raw.note, "", 500),
  };
}

export function sanitizeBrewRecord(raw) {
  if (!isPlainObject(raw)) return null;
  const id = toSafeString(raw.id, "", 100).trim();
  if (!id) return null;

  const mode = VALID_BREW_MODES.has(raw.mode) ? raw.mode : "filter";
  return {
    id,
    createdAt: toSafeString(raw.createdAt, new Date().toISOString(), 40),
    date: toSafeString(raw.date, "", 32),
    mode,
    beanName: toSafeString(raw.beanName, "未命名冲煮", 120),
    linkedRoastId: toSafeString(raw.linkedRoastId, "", 100),
    cupBeanCost: toSafeOptionalNumber(raw.cupBeanCost),
    dose: toSafeNumber(raw.dose, 0),
    water: toSafeNumber(raw.water, 0),
    beverage: toSafeNumber(raw.beverage, 0),
    tdsPct: toSafeNumber(raw.tdsPct, 0),
    eyPct: toSafeNumber(raw.eyPct, 0),
    solidsGrams: toSafeNumber(raw.solidsGrams, 0),
    diagnosisLabel: toSafeString(raw.diagnosisLabel, "", 80),
    badgeClass: VALID_BADGE_CLASSES.has(raw.badgeClass) ? raw.badgeClass : "",
    useGagneExact: Boolean(raw.useGagneExact),
    grind: toSafeString(raw.grind, "", 80),
    temp: toSafeString(raw.temp, "", 80),
    note: toSafeString(raw.note, "", 500),
  };
}

function safeReadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function safeWriteJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    lastStorageWriteOk = true;
    return true;
  } catch (_) {
    lastStorageWriteOk = false;
    return false;
  }
}

export function getLastStorageWriteOk() {
  return lastStorageWriteOk;
}

export function generateId(prefix = "rec") {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function getTodayISO() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

/* ==================== 偏好与草稿状态 ==================== */

export function getPrefs() {
  return sanitizePrefs(safeReadJSON(KEY_PREFS, null));
}

export function savePrefs(partial) {
  const current = getPrefs();
  const patch = isPlainObject(partial) ? partial : {};
  const merged = sanitizePrefs({
    ...current,
    ...patch,
    roastDraft: { ...current.roastDraft, ...(isPlainObject(patch.roastDraft) ? patch.roastDraft : {}) },
    brewDrafts: { ...current.brewDrafts, ...(isPlainObject(patch.brewDrafts) ? patch.brewDrafts : {}) },
  });
  safeWriteJSON(KEY_PREFS, merged);
  return merged;
}

/* ==================== 烘焙与成本档案 ==================== */

export function getRoasts() {
  const list = safeReadJSON(KEY_ROASTS, []);
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeRoastRecord).filter(Boolean);
}

export function addRoastRecord(record) {
  const list = getRoasts();
  const src = isPlainObject(record) ? record : {};
  const safeId = toSafeString(src.id, "", 100).trim() || generateId("roast");
  const safeCreatedAt = toSafeString(src.createdAt, "", 40).trim() || new Date().toISOString();
  const item = sanitizeRoastRecord({
    ...src,
    id: safeId,
    createdAt: safeCreatedAt,
  });
  if (!item) return null;
  list.unshift(item);
  safeWriteJSON(KEY_ROASTS, list);
  return item;
}

export function deleteRoastRecord(id) {
  const targetId = toSafeString(id);
  const list = getRoasts().filter((r) => r.id !== targetId);
  safeWriteJSON(KEY_ROASTS, list);
  return list;
}

/* ==================== 冲煮萃取记录 ==================== */

export function getBrews() {
  const list = safeReadJSON(KEY_BREWS, []);
  if (!Array.isArray(list)) return [];
  return list.map(sanitizeBrewRecord).filter(Boolean);
}

export function addBrewRecord(record) {
  const list = getBrews();
  const src = isPlainObject(record) ? record : {};
  const safeId = toSafeString(src.id, "", 100).trim() || generateId("brew");
  const safeCreatedAt = toSafeString(src.createdAt, "", 40).trim() || new Date().toISOString();
  const item = sanitizeBrewRecord({
    ...src,
    id: safeId,
    createdAt: safeCreatedAt,
  });
  if (!item) return null;
  list.unshift(item);
  safeWriteJSON(KEY_BREWS, list);
  return item;
}

export function deleteBrewRecord(id) {
  const targetId = toSafeString(id);
  const list = getBrews().filter((b) => b.id !== targetId);
  safeWriteJSON(KEY_BREWS, list);
  return list;
}

/* ==================== CSV 与 JSON 导出 / 导入 ==================== */

function escapeCSV(val) {
  if (val === null || val === undefined) return "";
  let str = String(val);
  // 防御 Excel/Numbers 表格公式注入（含前导空白/制表符绕过）
  if (typeof val === "string" && /^(?:[\t\r ]*[=+\-@]|[\t\r])/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildRoastsCSV(roasts = getRoasts()) {
  const headers = [
    "烘焙日期",
    "豆名/批次",
    "烘焙度",
    "生豆重(g)",
    "熟豆重(g)",
    "失重率(%)",
    "出品率(%)",
    "生豆折合单价(元/kg)",
    "本锅生豆成本(元)",
    "熟豆纯豆成本(元/kg)",
    "单包克重(g)",
    "单包纯豆成本(元)",
    "单杯粉量(g)",
    "单杯纯豆成本(元)",
    "备注",
  ];
  const rows = roasts.map((r) => [
    r.date || "",
    r.beanName || "",
    r.roastLevelTag || "",
    toSafeNumber(r.greenWeight, 0),
    toSafeNumber(r.roastedWeight, 0),
    toSafeNumber(r.lossPct, 0).toFixed(2),
    toSafeNumber(r.yieldPct, 0).toFixed(2),
    toSafeNumber(r.greenCostPerKg, 0).toFixed(2),
    toSafeNumber(r.batchTotalCost, 0).toFixed(2),
    toSafeNumber(r.roastedCostPerKg, 0).toFixed(2),
    toSafeNumber(r.bagSize, 0),
    toSafeNumber(r.costPerBag, 0).toFixed(2),
    toSafeNumber(r.cupDose, 0),
    toSafeNumber(r.costPerCup, 0).toFixed(2),
    r.note || "",
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCSV).join(","));
  // UTF-8 BOM 确保 Mac Numbers 与 Excel 打开中文不乱码
  return "\uFEFF" + lines.join("\r\n");
}

export function buildBrewsCSV(brews = getBrews()) {
  const modeMap = { filter: "手冲/滴滤", espresso: "意式浓缩", immersion: "浸泡式" };
  const headers = [
    "记录时间",
    "冲煮模式",
    "豆名",
    "粉重(g)",
    "注水量(g)",
    "咖啡液重(g)",
    "浓度TDS(%)",
    "萃取率EY(%)",
    "金杯诊断",
    "单杯豆成本(元)",
    "研磨度/器具",
    "水温/时间",
    "风味备注",
  ];
  const rows = brews.map((b) => [
    (b.date || b.createdAt || "").slice(0, 16).replace("T", " "),
    modeMap[b.mode] || b.mode,
    b.beanName || "",
    toSafeNumber(b.dose, 0),
    b.water > 0 ? toSafeNumber(b.water, 0) : "",
    b.beverage > 0 ? toSafeNumber(b.beverage, 0) : "",
    toSafeNumber(b.tdsPct, 0).toFixed(2),
    toSafeNumber(b.eyPct, 0).toFixed(2),
    b.diagnosisLabel || "",
    b.cupBeanCost !== null && b.cupBeanCost !== undefined && b.cupBeanCost > 0
      ? toSafeNumber(b.cupBeanCost, 0).toFixed(2)
      : "",
    b.grind || "",
    b.temp || "",
    b.note || "",
  ]);

  const lines = [headers, ...rows].map((row) => row.map(escapeCSV).join(","));
  return "\uFEFF" + lines.join("\r\n");
}

export function buildBackupJSON(inventory) {
  return JSON.stringify(
    {
      app: "coffee-lab-iphone14pro",
      version: inventory ? 2 : 1,
      inventory,
      prefs: inventory ? getPrefs() : undefined,
      exportedAt: new Date().toISOString(),
      roasts: getRoasts(),
      brews: getBrews(),
    },
    null,
    inventory ? 0 : 2
  );
}

export function mergeBackupJSON(jsonText) {
  return mergeHistory(JSON.parse(jsonText));
}

export function mergeHistory(data, restorePrefs=false) {
  if (!isPlainObject(data) || (!Array.isArray(data.roasts) && !Array.isArray(data.brews))) {
    throw new Error("备份文件格式无效（需包含 roasts 或 brews 数组）");
  }
  // A full site export must never be partially restored at the legacy import cap.
  const limit = data.version===2 ? Infinity : MAX_IMPORT_RECORDS;
  const incomingRoasts = Array.isArray(data.roasts) ? data.roasts.slice(0, limit) : [];
  const incomingBrews = Array.isArray(data.brews) ? data.brews.slice(0, limit) : [];
  let skippedInvalid =
    (Array.isArray(data.roasts) ? Math.max(0, data.roasts.length - limit) : 0) +
    (Array.isArray(data.brews) ? Math.max(0, data.brews.length - limit) : 0);

  const existingRoasts = getRoasts();
  const roastIds = new Set(existingRoasts.map((r) => r.id));
  let addedRoasts = 0;

  for (const raw of incomingRoasts) {
    const clean = sanitizeRoastRecord(raw);
    if (!clean) {
      skippedInvalid++;
      continue;
    }
    if (!roastIds.has(clean.id)) {
      existingRoasts.push(clean);
      roastIds.add(clean.id);
      addedRoasts++;
    }
  }
  existingRoasts.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  const existingBrews = getBrews();
  const brewIds = new Set(existingBrews.map((b) => b.id));
  let addedBrews = 0;
  for (const raw of incomingBrews) {
    const clean = sanitizeBrewRecord(raw);
    if (!clean) {
      skippedInvalid++;
      continue;
    }
    if (!brewIds.has(clean.id)) {
      existingBrews.push(clean);
      brewIds.add(clean.id);
      addedBrews++;
    }
  }
  existingBrews.sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));

  const changed = [];
  function rollback() {
    for (const [key,old,written] of changed) {
      // Do not undo a newer write from another tab.
      if (localStorage.getItem(key)!==written) continue;
      if (old===null) localStorage.removeItem(key);
      else localStorage.setItem(key,old);
    }
  }
  const writes = [];
  if (addedRoasts) writes.push([KEY_ROASTS,existingRoasts]);
  if (addedBrews) writes.push([KEY_BREWS,existingBrews]);
  if (restorePrefs) {
    if (!isPlainObject(data.prefs)) throw new Error("偏好备份无效");
    writes.push([KEY_PREFS,sanitizePrefs(data.prefs)]);
  }
  let saved = true;
  try {
    for (const [key,value] of writes) {
      const old=localStorage.getItem(key), written=JSON.stringify(value);
      localStorage.setItem(key,written);
      changed.push([key,old,written]);
    }
  } catch {
    saved = false;
    rollback();
  }
  lastStorageWriteOk = saved;

  return {
    addedRoasts,
    addedBrews,
    skippedInvalid,
    saved, rollback,
  };
}

export function seedDemoRecords() {
  const today = getTodayISO();
  const demoRoasts = [
    {
      id: "demo_roast_1",
      createdAt: new Date(Date.now() - 86400000 * 2).toISOString(),
      beanName: "埃塞 耶加雪菲 果丁丁 水洗 G1",
      date: today,
      roastLevelTag: "浅烘 Agtron 75",
      levelLabel: "",
      greenWeight: 500,
      roastedWeight: 432,
      lossPct: 13.6,
      yieldPct: 86.4,
      lossGrams: 68,
      priceMode: "per_kg",
      priceInput: 105,
      greenCostPerKg: 105,
      batchTotalCost: 52.5,
      roastedCostPerGram: 52.5 / 432,
      roastedCostPerKg: (52.5 / 432) * 1000,
      bagSize: 200,
      costPerBag: (52.5 / 432) * 200,
      cupDose: 15,
      costPerCup: (52.5 / 432) * 15,
      note: "一爆 8'50\"，发展 1'18\"，199.5°C 下豆，茉莉柠檬香明显",
    },
    {
      id: "demo_roast_2",
      createdAt: new Date(Date.now() - 86400000).toISOString(),
      beanName: "哥伦比亚 粉红波旁 厌氧水洗",
      date: today,
      roastLevelTag: "中浅烘 Agtron 68",
      levelLabel: "",
      greenWeight: 500,
      roastedWeight: 423,
      lossPct: 15.4,
      yieldPct: 84.6,
      lossGrams: 77,
      priceMode: "per_kg",
      priceInput: 138,
      greenCostPerKg: 138,
      batchTotalCost: 69.0,
      roastedCostPerGram: 69.0 / 423,
      roastedCostPerKg: (69.0 / 423) * 1000,
      bagSize: 200,
      costPerBag: (69.0 / 423) * 200,
      cupDose: 15,
      costPerCup: (69.0 / 423) * 15,
      note: "一爆 9'05\"，发展 1'35\"，203°C 下豆，西柚与熟桃甜感",
    },
  ];

  const demoBrews = [
    {
      id: "demo_brew_1",
      createdAt: new Date(Date.now() - 3600000 * 5).toISOString(),
      date: today,
      mode: "filter",
      beanName: "埃塞 耶加雪菲 果丁丁 水洗 G1",
      linkedRoastId: "demo_roast_1",
      cupBeanCost: (52.5 / 432) * 15,
      dose: 15,
      water: 225,
      beverage: 196,
      tdsPct: 1.39,
      eyPct: (196 * 1.39) / 15,
      solidsGrams: (196 * 1.39) / 100,
      diagnosisLabel: "理想金杯 · 甜感均衡",
      badgeClass: "badge-green",
      grind: "C40 23格 / V60 01",
      temp: "93°C / 2'08\"",
      note: "三段式注水，白花与佛手柑香气饱满",
    },
    {
      id: "demo_brew_2",
      createdAt: new Date(Date.now() - 3600000 * 2).toISOString(),
      date: today,
      mode: "filter",
      beanName: "哥伦比亚 粉红波旁 厌氧水洗",
      linkedRoastId: "demo_roast_2",
      cupBeanCost: (69.0 / 423) * 15,
      dose: 15,
      water: 230,
      beverage: 200,
      tdsPct: 1.44,
      eyPct: (200 * 1.44) / 15,
      solidsGrams: (200 * 1.44) / 100,
      diagnosisLabel: "理想金杯 · 甜感均衡",
      badgeClass: "badge-green",
      grind: "C40 24格 / Origami",
      temp: "91°C / 2'15\"",
      note: "蜜桃果汁感强，冷后甜度高",
    },
  ];

  return mergeBackupJSON(JSON.stringify({ roasts: demoRoasts, brews: demoBrews }));
}
