import {closeGlassSelect, mountPicker, setPickerOptions, syncPicker} from "./glass.js";
import {preview as previewSite, browserLedger, phoneStock, restoreLedger} from "./phone-ledger.js";
import {getTodayISO as localDay} from "./storage.js";
import {chart, names, snapshot} from "./stock-data.js";
const pendingKey = previewSite ? "tianny_dev_pending" : "stock-pending";
const $ = id => document.getElementById(id);
const actions = { buy:"采购", roast:"烘焙", blend:"熟拼", sale:"销售", use:"消耗" };
const tabs = { green:"生豆", roasted:"熟豆", sale:"销售", log:"流水" };
const grams = mg => (mg/1000).toLocaleString("zh-CN",{maximumFractionDigits:3})+" g";
const money = fen => "¥"+(fen/100).toFixed(2);
const cacheKey = previewSite ? "tianny_dev_snapshot" : "coffee_lab_stock_preview_v1";
const uuid = () => crypto.randomUUID();

async function request(path, body) {
  if (browserLedger) {
    if (path!=="stock") throw new Error("静态站不支持本机接口");
    return phoneStock(body,localDay());
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch("./api/"+path, {
      cache:"no-store", signal:controller.signal,
      ...(body ? {method:"POST", headers:{"X-Coffee-Lab":"1"}, body} : {})
    });
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { rejected:response.status === 400 });
    return result;
  } finally { clearTimeout(timer); }
}

export function initStock({ switchTab, getTodayISO, escapeHTML:esc, showToast, brewMode, brewData, syncLots, downloadBackup }) {
  const form = $("stock-form"), list = $("stock-list"), state = $("stock-state");
  let data = {lots:[], events:[], revision:-1}, mode = "buy", tab = "green";
  let online = false, saving = false, importing = false, generation = 0, profile = null, cachedTime = "";
  let pending = null;
  try {
    const cache = JSON.parse(localStorage.getItem(cacheKey));
    if (cache) {
      data = snapshot(cache.data);
      if (typeof cache.cachedTime==="string") cachedTime=cache.cachedTime.slice(0,50);
    }
  } catch {}
  try {
    const order = JSON.parse(sessionStorage.getItem(pendingKey));
    if (typeof order?.token==="string" && /^[a-zA-Z0-9-]{16,64}$/.test(order.token) &&
        typeof order.kind==="string" && Object.hasOwn(names,order.kind)) pending = order;
  } catch {}
  const message = value => { $("stock-message").textContent = value; };
  const lotOf = id => data.lots.find(l => l.id === Number(id));
  const options = (obj, active) => Object.entries(obj).map(([key,label]) =>
    `<button type="button" class="seg-btn ${key===active?"active":""}" role="tab" aria-selected="${active===key}" data-key="${key}" aria-pressed="${active===key}">${label}</button>`).join("");
  function status() {
    state.dataset.online = online;
    state.textContent = online ? "本机测试库 · 已同步 "+cachedTime :
      "只读 · 未连接测试库"+(cachedTime ? " · 缓存 "+cachedTime : "");
    if (browserLedger) state.textContent = (previewSite?"测试版 · ":"")+
      (online ? "库存仅保存在此浏览器，请定期备份" : "只读，请检查网络和浏览器存储");
    const blocked = !online || saving || importing || !!pending;
    $("stock-submit").disabled = blocked;
    list.querySelectorAll("[data-void]").forEach(b => b.disabled = blocked);
    $("stock-actions").querySelectorAll("button").forEach(b => b.disabled = saving || importing);
    if (pending && !saving) {
      const done = data.events.some(e => e.token === pending.token);
      if (done) {
        clearPending();
        edit(mode);
        message("已核对，上一笔已记账。");
        return status();
      }
      message("上一笔结果未确认。请恢复连接后核对。");
      const retry = document.createElement("button");
      retry.className = "text-btn";
      retry.textContent = "用原单号重试";
      retry.disabled = !online;
      retry.onclick = () => post(pending);
      $("stock-message").append(retry);
    }
  }
  function clearPending() {
    pending = null;
    try { sessionStorage.removeItem(pendingKey); } catch {}
  }
  function render() {
    const sales = data.events.filter(e => e.kind === "sale" && !e.voided);
    const weight = stage => grams(data.lots.filter(l => l.stage === stage).reduce((s,l)=>s+l.mg,0));
    const revenue = sales.reduce((s,e)=>s+e.revenue,0);
    const totals = [["生豆库存",weight("green")],["熟豆库存",weight("roasted")],["累计销售额",money(revenue)],["纯豆毛利",money(revenue-sales.reduce((s,e)=>s+e.cost,0))]];
    $("stock-totals").innerHTML = totals.map(([label,value])=>`<div><small>${label}</small><strong>${data.revision<0?"—":value}</strong></div>`).join("");
    $("stock-tabs").innerHTML = options(tabs,tab);
    if (tab === "sale" || tab === "log") {
      list.innerHTML = data.events.filter(e => tab === "log" || e.kind === "sale").map(e => {
        const sale = e.kind === "sale";
        const detail = e.lines.map(x=>`#${esc(x.lot)} ${esc(lotOf(x.lot)?.name || x.name || "")}　${x.mg>0?"+":""}${grams(x.mg)}`).join("<br>");
        return `<article><div class="stock-header"><strong>#${esc(e.id)} ${names[e.kind]}${e.voided?" · 已撤销":""}${e.reverses?" #"+esc(e.reverses):""}</strong><b>${sale?money(e.revenue):esc(e.day)}</b></div>
          <small>${sale?esc(e.day)+" · ":""}成本 ${money(e.cost)}${sale?" · 毛利 "+money(e.revenue-e.cost):""}</small>
          <small>${detail}</small><small>${esc(e.note)}</small>
          ${e.voided||e.reverses?"":`<button class="text-btn" data-void="${esc(e.id)}">撤销此笔</button>`}</article>`;
      }).join("");
    } else {
      list.innerHTML = data.lots.filter(l=>l.stage===tab).map(l=>{
        const event = data.events.find(e=>e.id===l.id);
        const input = -event.lines.filter(x=>x.mg<0).reduce((s,x)=>s+x.mg,0);
        return `<article><div class="stock-header"><strong>#${esc(l.id)} ${esc(l.name)}</strong><b>${grams(l.mg)}</b></div>
          <small>${esc(l.day)} · ${names[event.kind]} ${grams(l.initial)}${event.kind==="roast"?" · 失重 "+(100-100*l.initial/input).toFixed(2)+"%":""}</small>
          <small>${money(l.price ?? l.original*1000000/l.initial)}/kg · 余值 ${money(l.fen)}</small>
          <small>${esc(event.note)}</small>
          ${l.mg?`<button class="text-btn" data-lot="${esc(l.id)}">${tab==="green"?"用此批烘焙":"称重销售"}</button>`:""}
          ${l.hasProfile?`<button class="text-btn" data-profile="${esc(l.id)}">查看豆温曲线</button>`:""}</article>`;
      }).join("");
    }
    if (!list.innerHTML) list.innerHTML = "<small>"+(data.revision<0?"暂无缓存":({green:"先录入第一笔采购",roasted:"烘焙入库后在这里查看熟豆",sale:"还没有销售记录",log:"入库和出库都会记录在这里"})[tab])+"</small>";
    status();
  }
  function receive(result) {
    const changed = !online || result.revision !== data.revision;
    data = snapshot(result);
    cachedTime = new Date().toLocaleString("zh-CN",{hour12:false});
    try { localStorage.setItem(cacheKey, JSON.stringify({data,cachedTime})); } catch {}
    online = navigator.onLine;
    if (changed) { syncLots(data.lots); render(); updateSources(); } else status();
  }
  async function refresh() {
    if (saving || importing) return;
    const id = ++generation;
    try {
      const result = await request("stock");
      if (id === generation) receive(result);
    } catch {
      if (id === generation) { online = false; status(); }
    }
  }
  let sequence = 0;
  function updateSources() {
    const stage = mode==="roast"?"green":"roasted";
    const any = $("stock-reason")?.value==="loss";
    const lots = data.lots.filter(l=>l.mg && (any || l.stage===stage));
    const items = lots.map(l=>({
      value:String(l.id), title:`#${l.id} ${l.name}`,
      label:`#${l.id} ${l.name} · ${grams(l.mg)}`,
      subtitle:`${l.stage==="green"?"生豆":"熟豆"} · ${l.day} · 剩余 ${grams(l.mg)}`
    }));
    items.unshift({
      value:"", title:lots.length?"选择来源批次":"暂无可用库存",
      subtitle:lots.length?"清空当前选择":(stage==="green"?"先采购生豆":"先完成烘焙入库"),
      disabled:!lots.length
    });
    for (const select of form.querySelectorAll(".source")) setPickerOptions(select,items);
    preview();
  }
  function picker(id,label,cls) {
    return `<div class="field">
      <label class="field-label" id="${id}-label" for="${id}-trigger">${label}</label>
      <select id="${id}" class="sr-only-select ${cls}" tabindex="-1" aria-hidden="true"></select>
    </div>`;
  }
  function field(id,label,hint="",value="",type="text") {
    return `<div class="field"><label class="field-label" for="stock-${id}">${label}</label>
      <div class="input-box"><input class="text-input" id="stock-${id}" type="${type}" maxlength="${id==="note"?400:80}"
        placeholder="${hint}" value="${esc(value)}" ${id==="note"?"":"required"}></div></div>`;
  }
  function numberField(key,label,unit,step,hint,value="",presets=[]) {
    const id = "stock-"+key;
    const pills = presets.map(n=>`<button type="button" class="pill-btn" data-preset-target="${id}" data-val="${n}">${n===1000?"1kg":n+"g"}</button>`).join("");
    return `<div class="field"><label class="field-label" for="${id}">${label}</label>
      <div class="input-box"><input class="tabular ${key.startsWith("line-")?"amount":""}" type="text" inputmode="decimal"
        id="${id}" placeholder="${hint}" value="${esc(value)}" autocomplete="off" required>
        <span class="input-unit">${unit}</span>
        <div class="stepper-group">
          <button type="button" class="step-btn" data-step-target="${id}" data-step="-${step}" aria-label="${label}减少 ${step} ${unit}">−</button>
          <button type="button" class="step-btn" data-step-target="${id}" data-step="${step}" aria-label="${label}增加 ${step} ${unit}">+</button>
        </div>
      </div>
      ${pills?`<div class="preset-pills ${presets.length===6?"preset-pills-grid-3":""}">${pills}</div>`:""}
    </div>`;
  }
  function addLine(id="", amount="") {
    const row = document.createElement("div");
    const key = ++sequence;
    const label = {roast:"投豆重量",sale:"售出重量",blend:"拼配重量",use:"使用重量"}[mode];
    const presets = mode==="roast" ? [100,227,454,500,1000] : mode==="sale" ? [100,200,227,250,454,1000] : [];
    row.className = "stock-line";
    row.innerHTML = picker("source-"+key, "来源批次", "source")+
      numberField("line-"+key,label,"g",mode==="use"?0.5:mode==="roast"?10:1,"0",amount,presets)+
      ($("stock-lines").children.length ? '<button type="button" class="text-btn remove-source" aria-label="移除此行">移除</button>' : "");
    row.querySelector(".remove-source")?.addEventListener("click",()=>{closeGlassSelect();row.remove();preview();});
    $("stock-lines").append(row);
    const select = row.querySelector("select");
    mountPicker(select);
    updateSources();
    select.value = String(id);
    if (select.selectedIndex<0) select.value="";
    syncPicker(select);
    return row;
  }
  function edit(next, preset={}) {
    if (saving || importing) return;
    closeGlassSelect();
    mode = next;
    profile = null;
    message("");
    $("stock-actions").innerHTML = options(actions,mode);
    const roast = mode==="roast", buy = mode==="buy";
    form.innerHTML =
      (mode==="use"?picker("stock-reason","用途","reason"):"")+
      (roast && !browserLedger?'<label class="drop">选择或拖入 Artisan .alog<input type="file" accept=".alog,.json" id="stock-file"></label><div id="stock-chart"></div>':"")+
      (buy||roast||mode==="blend"?field("name",buy?"生豆名称":"熟豆批次名称","填写豆名或拼配名称",preset.name || "","text"):"")+
      (buy ? numberField("grams","入库重量","g",10,"1000","",[100,227,454,500,1000])+
        numberField("price","采购单价","¥/kg",5,"120") : '<div id="stock-lines"></div>')+
      (["roast","blend","sale"].includes(mode)?`<button class="btn-secondary" type="button" id="stock-add">＋ 添加${roast?"生拼来源":"批次"}</button>`:"")+
      (roast?numberField("output","实称出锅重","g",1,"850",preset.output):"")+
      (mode==="sale"?numberField("amount","整单实收","¥",1,"0.00"):"")+
      '<div class="stock-pair">'+field("day","业务日期","",preset.day||getTodayISO(),"date")+
      field("note","备注（可选）",buy?"供应商或产区":"批次说明",preset.note,"text")+"</div>"+
      '<div id="stock-preview" class="tabular"></div><button class="btn-primary" id="stock-submit">'+
      ({buy:"确认采购入库",roast:"扣生豆并入熟豆",blend:"确认熟拼入库",sale:"确认销售出库",use:"确认扣减库存"})[mode]+"</button>";
    $("stock-day").max = getTodayISO();
    if (mode==="use") {
      const reason = $("stock-reason");
      mountPicker(reason);
      setPickerOptions(reason,["brew","sample","gift","loss"].map(value=>({
        value, title:value==="brew"?"日常冲煮":names[value]
      })));
      reason.addEventListener("change",updateSources);
    }
    if (!buy) addLine(preset.id,preset.grams);
    if (roast && preset.id) $("stock-name").dataset.suggested = preset.name || "";
    if (mode==="blend") addLine();
    $("stock-add")?.addEventListener("click",()=>{
      const row = addLine();
      row.querySelector(".glass-select-trigger").focus({preventScroll:true});
      row.scrollIntoView({block:"center"});
    });
    if (roast && !browserLedger) {
      const file = $("stock-file");
      file.onchange = () => importFile(file.files[0]);
      file.parentNode.ondragover = e=>e.preventDefault();
      file.parentNode.ondrop = e=>{ e.preventDefault(); importFile(e.dataTransfer.files[0]); };
    }
    preview();
    status();
  }
  function lines() {
    return [...form.querySelectorAll(".stock-line")].map(row=>({
      lot:Number(row.querySelector("select").value), grams:row.querySelector("input").value.trim()
    }));
  }
  function preview() {
    for (const pill of form.querySelectorAll("[data-preset-target]")) {
      const matched = Number($(pill.dataset.presetTarget).value)===Number(pill.dataset.val);
      pill.classList.toggle("active",matched);
      pill.setAttribute("aria-pressed",String(matched));
    }
    const items = lines();
    let cost = 0, total = 0, hint = "";
    for (const item of items) {
      const lot = lotOf(item.lot), mg = Math.round(Number(item.grams)*1000);
      if (!lot || !mg || mg < 0) continue;
      if (mg < 100 && mg !== lot.mg) hint = "每批至少出库 0.1 g，清仓除外";
      if (mg > lot.mg) hint = "超出可用库存";
      cost += Math.round(lot.fen*mg/lot.mg);
      total += mg;
    }
    if (mode==="buy") {
      cost = Math.round(Number($("stock-grams").value)*Number($("stock-price").value)/10);
    }
    const output = Number($("stock-output")?.value)*1000;
    if (mode==="roast" && !hint && total && output) hint = output>total?"出锅重超过投豆量":"失重 "+(100-100*output/total).toFixed(2)+"%";
    if (mode==="sale" && !hint && $("stock-amount").value) hint = "纯豆毛利 "+money(Number($("stock-amount").value)*100-cost);
    $("stock-preview").textContent = Number.isFinite(cost)?[total?grams(total):"","纯豆成本 "+money(cost),hint].filter(Boolean).join(" · "):"请检查数字格式";
  }
  async function importFile(file) {
    if (!file || importing || saving) return;
    if (file.size > 5000000) return message("请选择 5 MB 以内的文件");
    importing = true;
    profile = null;
    $("stock-chart").textContent = "";
    $("stock-output").value = "";
    status();
    try {
      const result = await request("artisan",file);
      profile = result;
      const single = lines().length===1;
      if (result.input && single) form.querySelector(".amount").value = result.input;
      $("stock-output").value = result.output || "";
      $("stock-chart").innerHTML = chart(result);
      message("已载入豆温曲线，请核对日期、各批投豆量和实称出锅重。"+(result.input?"文件投豆 "+result.input+" g":""));
    } catch (e) { message(e.rejected?e.message:"导入失败，请检查连接和文件（不超过 5 MB）"); }
    finally { importing = false; preview(); status(); }
  }
  async function post(payload) {
    if (saving || !online || !navigator.onLine || importing) return;
    saving = true;
    ++generation;
    pending = payload;
    try { sessionStorage.setItem(pendingKey,JSON.stringify(payload)); } catch {}
    message("正在记账…");
    status();
    form.inert = true;
    try {
      const result = await request("stock",JSON.stringify(payload));
      clearPending();
      saving = false;
      tab = ({buy:"green",roast:"roasted",blend:"roasted",sale:"sale"})[payload.kind] || "log";
      receive(result);
      edit(mode);
      render();
      showToast(names[payload.kind]+"已记账");
    } catch (e) {
      saving = false;
      if (e.rejected) { clearPending(); message(e.message); refresh(); }
      else { online = false; }
      status();
    } finally { form.inert = false; }
  }
  form.oninput = preview;
  form.onchange = e=>{
    if (mode==="roast" && e.target === form.querySelector(".source")) {
      const name = $("stock-name");
      if (!name.value || name.value === name.dataset.suggested) {
        name.value = lotOf(e.target.value)?.name || "";
        name.dataset.suggested = name.value;
      }
    }
    preview();
  };
  form.onsubmit = e=>{
    e.preventDefault();
    if (pending || !online || saving || importing) return;
    const missing = [...form.querySelectorAll(".source")].find(select=>!select.value);
    if (missing) {
      const button = missing.nextElementSibling.querySelector(".glass-select-trigger");
      button.focus();
      message("请先选择来源批次");
      showToast("请先选择来源批次");
      return;
    }
    if (mode==="roast" && profile?.input) {
      const total = lines().reduce((n,l)=>n+Math.round(Number(l.grams)*1000),0);
      if (total !== Math.round(profile.input*1000) && !confirm("文件投豆量与表单不同。确认按表单扣减库存？")) return;
    }
    const payload = {kind:$("stock-reason")?.value || mode, token:uuid(), lines:lines()};
    for (const key of ["day","name","grams","price","output","amount","note"]) {
      const input = $("stock-"+key);
      if (input) payload[key] = input.value.trim();
    }
    if (profile) payload.profile = profile;
    post(payload);
  };
  list.onclick = async e=>{
    const {lot,void:target,profile:id} = e.target.dataset;
    if (lot && !saving && !importing) {
      edit(tab==="green"?"roast":"sale",{id:lot,name:lotOf(lot)?.name});
      form.scrollIntoView({block:"nearest"});
    }
    if (target && !pending && confirm("确认撤销 #"+target+"？库存与成本会同步冲回，原流水保留。"))
      post({kind:"void",target:Number(target),token:uuid(),day:getTodayISO()});
    if (id) {
      const button = e.target;
      try {
        const value = await request("profile/"+id);
        const svg = chart(value);
        if (svg) button.outerHTML = svg;
        else showToast("豆温曲线数据无效");
      } catch { showToast("查看曲线需要连接测试库"); }
    }
  };
  $("stock-actions").onclick = e=>{ if (e.target.dataset.key && e.target.dataset.key!==mode) edit(e.target.dataset.key); };
  $("stock-tabs").onclick = e=>{ if (e.target.dataset.key) { tab=e.target.dataset.key; render(); } };
  $("stock-refresh").onclick = refresh;
  if (browserLedger) {
    $("stock-export").textContent = "备份库存";
    $("stock-import").hidden = false;
    $("stock-import").onclick = ()=>$("file-import-stock").click();
  }
  $("stock-export").onclick = ()=>downloadBackup(false,data);
  async function restore(raw,saveHistory) {
    if (!browserLedger) throw new Error("本机 SQLite 请通过数据库文件恢复");
    if (saving || importing || pending || !online || !navigator.onLine) throw new Error("请先恢复连接并核对待处理流水");
    importing = true;
    ++generation;
    status();
    try {
      const result = await restoreLedger(raw,getTodayISO(),saveHistory);
      receive(result);
    } finally {
      importing = false;
      status();
    }
  }
  function open(next,preset) {
    switchTab("stock");
    edit(next,preset);
    document.querySelector(".app-main").scrollTop = 0;
    refresh();
  }
  $("stock-roast").onclick = ()=>open("roast",{
    name:$("input-roast-bean").value, grams:$("input-green-weight").value,
    output:$("input-roasted-weight").value,day:$("input-roast-date").value,
    note:[$("input-roast-level-tag").value,$("input-roast-note").value].filter(Boolean).join(" · ")
  });
  $("stock-brew").onclick = ()=>{
    const {linkedRoast, dose, tds, res} = brewData();
    if (linkedRoast && !linkedRoast.stockId) {
      showToast("历史档案仅供试算，请改选库存熟豆批次");
      return;
    }
    if (!(dose>0)) return showToast("请先填写本杯粉重");
    const metrics = res.valid && Number.isFinite(res.eyPct) ? ["TDS "+tds+"%", "EY "+res.eyPct.toFixed(2)+"%"] : [];
    const note = [{filter:"手冲",espresso:"意式",immersion:"浸泡"}[brewMode()],$("input-brew-bean").value,
      ...metrics,$("input-brew-note").value].filter(Boolean).join(" ");
    open("use",{id:linkedRoast?.stockId, grams:dose, note});
    if (!linkedRoast) message("请选择要扣减的库存熟豆批次");
  };
  syncLots(data.lots);
  edit(mode);
  render();
  if (previewSite || location.hash === "#stock") switchTab("stock");
  refresh();
  document.querySelector('[data-tab="brew"]').addEventListener("click",refresh);
  document.querySelector('[data-tab="stock"]').addEventListener("click", refresh);
  window.addEventListener("offline",()=>{ ++generation; online=false; status(); });
  window.addEventListener("online",refresh);
  const active = () => !document.hidden && ["stock","brew"].some(key => $("panel-"+key).classList.contains("active"));
  document.addEventListener("visibilitychange",()=>{ if (active()) refresh(); });
  setInterval(()=>{ if (active() && navigator.onLine) refresh(); },15000);
  return {restore};
}
