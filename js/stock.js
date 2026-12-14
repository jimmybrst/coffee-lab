import {phonePreview, phoneStock} from "./phone-ledger.js";
import {getTodayISO as localDay} from "./storage.js";
const pendingKey = phonePreview ? "tianny_dev_pending" : "stock-pending";
const $ = id => document.getElementById(id);
const names = { buy:"采购", roast:"烘焙", blend:"熟拼", sale:"销售", brew:"冲煮", sample:"杯测", gift:"赠送", loss:"损耗", void:"撤销" };
const actions = { buy:"采购", roast:"烘焙", blend:"熟拼", sale:"销售", use:"消耗" };
const tabs = { green:"生豆", roasted:"熟豆", sale:"销售", log:"流水" };
const grams = mg => (mg/1000).toLocaleString("zh-CN",{maximumFractionDigits:3})+" g";
const money = fen => "¥"+(fen/100).toFixed(2);
const cacheKey = phonePreview ? "tianny_dev_snapshot" : "coffee_lab_stock_preview_v1";
const uuid = () => crypto.randomUUID();

async function request(path, body) {
  if (phonePreview && path==="stock") return phoneStock(body,localDay());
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

function chart(profile) {
  const {points, events, unit} = profile;
  if (!Array.isArray(points) || !points.length) return "";
  const ys = points.map(p => p[1]);
  const low = Math.min(...ys), high = Math.max(...ys);
  const start = points[0][0], duration = points.at(-1)[0]-start;
  const coords = points.map(([t,y]) => [5+310*(t-start)/duration,92-84*(y-low)/(high-low || 1)].join(",")).join(" ");
  const labels = ["投豆","转黄","一爆","下豆"].filter(k => events[k]).map(k =>
    k+" "+Math.round(events[k][0]-(events["投豆"]?.[0] ?? start))+"s · "+Number(events[k][1])+(unit === "°F" ? "°F":"°C"));
  const drop = events["下豆"]?.[0], crack = events["一爆"]?.[0], charge = events["投豆"]?.[0];
  if (drop > crack && crack > charge) labels.push("DTR "+((drop-crack)*100/(drop-charge)).toFixed(1)+"%");
  return '<svg viewBox="0 0 320 100" role="img" aria-label="Artisan 豆温曲线"><polyline fill="none" stroke="var(--accent-gold)" stroke-width="2" points="'+coords+'"/></svg><small>'+labels.join("　")+'</small>';
}

export function initStock({ switchTab, getTodayISO, escapeHTML:esc, showToast, brewMode, selectedLot, syncLots }) {
  const form = $("stock-form"), list = $("stock-list"), state = $("stock-state");
  let data = {lots:[], events:[], revision:-1}, mode = "buy", tab = "green";
  let online = false, saving = false, importing = false, generation = 0, profile = null, cachedTime = "";
  let pending = null;
  try {
    const cache = JSON.parse(localStorage.getItem(cacheKey));
    if (cache?.data?.lots && cache.data.events) ({data, cachedTime} = cache);
    pending = JSON.parse(sessionStorage.getItem(pendingKey));
  } catch {}
  const message = value => { $("stock-message").textContent = value; };
  const lotOf = id => data.lots.find(l => l.id === Number(id));
  const options = (obj, active) => Object.entries(obj).map(([key,label]) =>
    `<button type="button" data-key="${key}" aria-pressed="${active===key}">${label}</button>`).join("");
  function status() {
    state.dataset.online = online;
    state.textContent = online ? "本机测试库 · 已同步 "+cachedTime :
      "只读 · 未连接测试库"+(cachedTime ? " · 缓存 "+cachedTime : "");
    if (phonePreview) state.textContent = online ? "测试版 · 数据仅保存在此浏览器" : "测试版 · 只读，请检查网络和浏览器存储";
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
        const detail = e.lines.map(x=>`#${x.lot} ${esc(lotOf(x.lot)?.name || x.name || "")}　${x.mg>0?"+":""}${grams(x.mg)}`).join("<br>");
        return `<article><div class="stock-header"><strong>#${e.id} ${names[e.kind]}${e.voided?" · 已撤销":""}${e.reverses?" #"+e.reverses:""}</strong><b>${sale?money(e.revenue):e.day}</b></div>
          <small>${sale?e.day+" · ":""}成本 ${money(e.cost)}${sale?" · 毛利 "+money(e.revenue-e.cost):""}</small>
          <small>${detail}</small><small>${esc(e.note)}</small>
          ${e.voided||e.reverses?"":`<button class="text-btn" data-void="${e.id}">撤销此笔</button>`}</article>`;
      }).join("");
    } else {
      list.innerHTML = data.lots.filter(l=>l.stage===tab).map(l=>{
        const event = data.events.find(e=>e.id===l.id);
        const input = -event.lines.filter(x=>x.mg<0).reduce((s,x)=>s+x.mg,0);
        return `<article><div class="stock-header"><strong>#${l.id} ${esc(l.name)}</strong><b>${grams(l.mg)}</b></div>
          <small>${l.day} · ${names[event.kind]} ${grams(l.initial)}${event.kind==="roast"?" · 失重 "+(100-100*l.initial/input).toFixed(2)+"%":""}</small>
          <small>${money(l.price ?? l.original*1000000/l.initial)}/kg · 余值 ${money(l.fen)}</small>
          <small>${esc(event.note)}</small>
          ${l.mg?`<button class="text-btn" data-lot="${l.id}">${tab==="green"?"用此批烘焙":"称重销售"}</button>`:""}
          ${l.hasProfile?`<button class="text-btn" data-profile="${l.id}">查看豆温曲线</button>`:""}</article>`;
      }).join("");
    }
    if (!list.innerHTML) list.innerHTML = "<small>"+(data.revision<0?"暂无缓存":({green:"先录入第一笔采购",roasted:"烘焙入库后在这里查看熟豆",sale:"还没有销售记录",log:"入库和出库都会记录在这里"})[tab])+"</small>";
    status();
  }
  function receive(result) {
    const changed = !online || result.revision !== data.revision;
    data = result;
    cachedTime = new Date().toLocaleString("zh-CN",{hour12:false});
    try { localStorage.setItem(cacheKey, JSON.stringify({data,cachedTime})); } catch {}
    online = navigator.onLine;
    if (changed) { syncLots(data.lots); render(); updateSources(); } else status();
  }
  async function refresh() {
    if (saving) return;
    const id = ++generation;
    try {
      const result = await request("stock");
      if (id === generation) receive(result);
    } catch {
      if (id === generation) { online = false; status(); }
    }
  }
  function updateSources() {
    const stage = mode==="roast"?"green":"roasted";
    const any = $("stock-reason")?.value==="loss";
    const lots = data.lots.filter(l=>l.mg && (any || l.stage===stage));
    for (const select of form.querySelectorAll(".source")) {
      const old = select.value;
      select.innerHTML = `<option value="">${lots.length?"选择来源批次":"暂无可用库存"}</option>`+
        lots.map(l=>`<option value="${l.id}">#${l.id} ${esc(l.name)} · ${grams(l.mg)}</option>`).join("");
      select.value = lots.some(l=>String(l.id)===old)?old:"";
    }
    preview();
  }
  const field = (id,label,hint="",value="",type="decimal") =>
    `<label>${label}<input id="stock-${id}" type="${type==="date"?"date":"text"}" inputmode="${type==="decimal"?"decimal":"text"}" maxlength="${id==="note"?400:80}" placeholder="${hint}" value="${esc(value)}" ${id==="note"?"":"required"}></label>`;
  function addLine(id="", grams="") {
    const row = document.createElement("div");
    row.className = "stock-line";
    row.innerHTML = `<label>来源批次<select class="source" required></select></label><label>重量 g<input class="amount" type="text" inputmode="decimal" required placeholder="克"></label>`+
      ($("stock-lines").children.length ? '<button type="button" class="text-btn" aria-label="移除此行">×</button>' : "");
    row.querySelector("button")?.addEventListener("click",()=>{row.remove();preview();});
    $("stock-lines").append(row);
    updateSources();
    row.querySelector("select").value = String(id);
    row.querySelector("input").value = grams;
  }
  function edit(next, preset={}) {
    if (saving || importing) return;
    mode = next;
    profile = null;
    message("");
    $("stock-actions").innerHTML = options(actions,mode);
    const roast = mode==="roast", buy = mode==="buy";
    form.innerHTML =
      (mode==="use"?'<label>用途<select id="stock-reason"><option value="brew">日常冲煮</option><option value="sample">杯测</option><option value="gift">赠送</option><option value="loss">损耗</option></select></label>':"")+
      (roast && !phonePreview?'<label class="drop">选择或拖入 Artisan .alog<input type="file" accept=".alog,.json" id="stock-file"></label><div id="stock-chart"></div>':"")+
      (buy||roast||mode==="blend"?field("name",buy?"生豆名称":"熟豆批次名称","填写豆名或拼配名称",preset.name || "","text"):"")+
      (buy?`<div class="stock-pair">${field("grams","入库重量 g","1000")}${field("price","单价 ¥/kg","120")}</div>`:'<div id="stock-lines"></div>')+
      (["roast","blend","sale"].includes(mode)?`<button class="btn-secondary" type="button" id="stock-add">＋ 添加${roast?"生拼来源":"批次"}</button>`:"")+
      (roast?field("output","实称出锅重 g","850",preset.output):"")+
      (mode==="sale"?field("amount","整单实收 ¥","按称重后的总价填写"):"")+
      field("day","业务日期","",preset.day||getTodayISO(),"date")+
      field("note","备注（可选）",buy?"供应商、产区、处理法":"批次说明",preset.note,"text")+
      '<div id="stock-preview" class="tabular"></div><button class="btn-primary" id="stock-submit">'+
      ({buy:"确认采购入库",roast:"扣生豆并入熟豆",blend:"确认熟拼入库",sale:"确认销售出库",use:"确认扣减库存"})[mode]+"</button>";
    $("stock-day").max = getTodayISO();
    if (!buy) addLine(preset.id,preset.grams);
    if (mode==="blend") addLine();
    $("stock-add")?.addEventListener("click",()=>addLine());
    $("stock-reason")?.addEventListener("change",updateSources);
    if (roast && !phonePreview) {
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
    const items = lines();
    let cost = 0, total = 0, hint = "";
    for (const item of items) {
      const lot = lotOf(item.lot), mg = Math.round(Number(item.grams)*1000);
      if (!lot || !mg || mg < 0) continue;
      if (mg > lot.mg) hint = "超出可用库存";
      cost += Math.round(lot.fen*mg/lot.mg);
      total += mg;
    }
    if (mode==="buy") {
      cost = Math.round(Number($("stock-grams").value)*Number($("stock-price").value)/10);
    }
    const output = Number($("stock-output")?.value)*1000;
    if (mode==="roast" && total && output) hint = output>total?"出锅重超过投豆量":"失重 "+(100-100*output/total).toFixed(2)+"%";
    if (mode==="sale" && $("stock-amount").value) hint = "纯豆毛利 "+money(Number($("stock-amount").value)*100-cost);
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
    if (mode==="roast" && e.target.matches(".source") && !$("stock-name").value)
      $("stock-name").value = lotOf(e.target.value)?.name || "";
    preview();
  };
  form.onsubmit = e=>{
    e.preventDefault();
    if (pending || !online || saving || importing) return;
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
        if (value) button.outerHTML = chart(value);
      } catch { showToast("查看曲线需要连接测试库"); }
    }
  };
  $("stock-actions").onclick = e=>{ if (e.target.dataset.key) edit(e.target.dataset.key); };
  $("stock-tabs").onclick = e=>{ if (e.target.dataset.key) { tab=e.target.dataset.key; render(); } };
  $("stock-refresh").onclick = refresh;
  $("stock-export").onclick = ()=>{
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    link.download = "咖啡库存明细-"+getTodayISO()+".json";
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),5000);
  };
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
  $("stock-brew").onclick = ()=>open("use",{
    id:selectedLot(), grams:$("input-brew-dose").value,
    note:[{filter:"手冲",espresso:"意式",immersion:"浸泡"}[brewMode()],$("input-brew-bean").value,
      "TDS "+$("input-brew-tds").value+"%", "EY "+$("brew-ey-pct").textContent+"%",$("input-brew-note").value].join(" ")
  });
  syncLots(data.lots);
  edit(mode);
  render();
  if (phonePreview || location.hash === "#stock") switchTab("stock");
  refresh();
  document.querySelector('[data-tab="brew"]').addEventListener("click",refresh);
  document.querySelector('[data-tab="stock"]').addEventListener("click", refresh);
  window.addEventListener("offline",()=>{ ++generation; online=false; status(); });
  window.addEventListener("online",refresh);
  const active = () => !document.hidden && ["stock","brew"].some(key => $("panel-"+key).classList.contains("active"));
  document.addEventListener("visibilitychange",()=>{ if (active()) refresh(); });
  setInterval(()=>{ if (active() && navigator.onLine) refresh(); },15000);
}
