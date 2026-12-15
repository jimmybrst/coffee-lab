// Static sites use IndexedDB. Only the loopback server serves the SQLite API.
export function environment(url, localServer=false) {
  const preview = url?.pathname.startsWith("/coffee-lab-dev/") ?? false;
  const api = ["127.0.0.1","localhost"].includes(url?.hostname) &&
    ["/","/index.html"].includes(url.pathname) && (url.port==="8765" || localServer);
  return {preview, browserLedger:!api, dbName:preview?"tianny-coffee-lab-dev":"tianny-coffee-lab"};
}
export const {preview, browserLedger, dbName} = environment(globalThis.location,
  !!globalThis.document?.querySelector('meta[name="coffee-lab-server"]'));

function check(ok, message="库存数据格式错误") {
  if (!ok) throw Object.assign(new Error(message), {rejected:true});
}
function units(value, digits=3) {
  check(typeof value==="string" || typeof value==="number");
  const text = String(value).trim();
  check(new RegExp("^[0-9]{1,8}([.][0-9]{1,"+digits+"})?$").test(text), "请输入正数，最多 "+digits+" 位小数");
  const [whole, fraction=""] = text.split(".");
  const n = Number(whole + fraction.padEnd(digits,"0"));
  check(n>0, "重量和金额必须大于零");
  return n;
}
function share(a,b,c) {
  const den = BigInt(c);
  return Number((2n*BigInt(a)*BigInt(b)+den)/(2n*den));
}
const fields = {
  buy:["name","grams","price","lines"], roast:["name","lines","output"], blend:["name","lines"],
  sale:["lines","amount"], brew:["lines"], sample:["lines"], gift:["lines"], loss:["lines"], void:["target"]
};
function only(obj, keys) {
  check(obj && typeof obj==="object" && !Array.isArray(obj) && Object.keys(obj).every(k=>keys.includes(k)));
}
function canonical(obj) {
  return JSON.stringify(obj, (_,v) => v && typeof v==="object" && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v);
}
export function validDay(day) {
  return typeof day==="string" && /^\d{4}-\d{2}-\d{2}$/.test(day) && day>="0001-01-01" &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
}

export function book(data, input, today) {
  post(data,input,today);
}

// Build a complete set of movements first. Even direct callers retain the
// original balances and reversal flags on any validation failure.
function post(data, input, today, replay=null) {
  const {kind, token, day, note=""} = input ?? {};
  check(typeof kind==="string" && Object.hasOwn(fields,kind),"业务类型错误");
  only(input,["kind","token","day","note",...fields[kind]]);
  check(typeof token==="string" && /^[a-zA-Z0-9-]{16,64}$/.test(token),"请求编号无效");
  check(typeof note==="string" && [...note].length<=400,"备注最多 400 字");
  const request = canonical(input);
  const previous = replay ? replay.tokens.has(token) : data.events.find(e=>e.token===token);
  if (previous) {
    check(!replay && canonical(JSON.parse(previous.request))===request,"相同单号不能更改内容");
    return;
  }
  check(validDay(day) && day<=today, "请核对业务日期");
  const id = data.revision+1;
  const event = {id, token, day, kind, note, lines:[], revenue:0, cost:0,
    created:new Date().toISOString(), request};
  const lookup = key => replay ? replay.lots.get(key) : data.lots.find(l=>l.id===key);
  const moves = [];
  let output, price=null, old, createdLot;
  if (kind==="void") {
    check(Number.isSafeInteger(input.target) && input.target>0);
    old = replay ? data.events[input.target-1] : data.events.find(e=>e.id===input.target);
    check(old && old.kind!=="void" && !old.voided && day>=old.day,"无法撤销，请核对流水");
    for (const line of old.lines) {
      const lot=lookup(line.lot);
      check(lot && (line.mg<0 || lot.mg===line.mg),"请先撤销下游流水");
      moves.push([lot,-line.mg,-line.fen]);
    }
    event.reverses=old.id;
    event.cost=-old.cost;
    event.revenue=-old.revenue;
  } else if (kind==="buy") {
    check(input.lines===undefined || (Array.isArray(input.lines) && !input.lines.length));
    output=units(input.grams);
    price=units(input.price,2);
    event.cost=share(output, price, 1000000);
    check(event.cost<1e13,"采购总额过大");
  } else {
    const seen=new Set();
    let total=0;
    check(Array.isArray(input.lines) && input.lines.length && input.lines.length<=30,"请选择来源批次");
    for (const line of input.lines) {
      only(line,["lot","grams"]);
      const lot=lookup(line.lot);
      check(lot && !seen.has(line.lot),"来源批次无效或重复");
      check(day>=lot.day,"业务日期不能早于入库");
      check(kind==="loss" || lot.stage===(kind==="roast"?"green":"roasted"),"批次类型错误");
      seen.add(lot.id);
      const mg=units(line.grams);
      check(mg<=lot.mg,"批次 #"+lot.id+" 库存不足，剩余 "+lot.mg/1000+" g");
      check(replay || mg>=100 || mg===lot.mg,"每批至少出库 0.1 g，清仓除外");
      const fen=share(lot.fen,mg,lot.mg);
      moves.push([lot,-mg,-fen]);
      total+=mg;
      event.cost+=fen;
      check(Number.isSafeInteger(event.cost),"总金额过大");
    }
    if (kind==="sale") event.revenue=units(input.amount,2);
    if (kind==="roast") {
      output=units(input.output);
      check(output<=total,"出锅重不能大于投豆量");
    }
    if (kind==="blend") {
      check(seen.size>=2,"熟拼至少需要两个批次");
      output=total;
    }
  }
  if (output) {
    const name=typeof input.name==="string" && input.name.trim();
    check(name && [...name].length<=80,"请填写批次名称");
    createdLot={id,day,name,initial:output,original:event.cost,price,stage:kind==="buy"?"green":"roasted",mg:0,fen:0};
    moves.push([createdLot,output,event.cost]);
  }

  for (const [lot,mg,fen] of moves) {
    lot.mg+=mg;
    lot.fen+=fen;
    event.lines.push({event:id,lot:lot.id,name:lot.name,mg,fen});
  }
  if (old) old.voided=id;
  if (replay) {
    // Append in booking order and index lookups to keep recovery linear.
    if (old) replay.lots.delete(old.id);
    if (createdLot) replay.lots.set(id,createdLot);
    replay.tokens.add(token);
    data.events.push(event);
  } else {
    if (old) data.lots=data.lots.filter(l=>l.id!==old.id);
    if (createdLot) data.lots.unshift(createdLot);
    data.events.unshift(event);
  }
  data.revision=id;
  return event;
}

const empty = () => ({revision:0, events:[], lots:[]});

// Old phone exports also contain the original requests. Recompute every field,
// including all reversals, instead of trusting the supplied balances or profit.
export function verifyLedger(raw,today) {
  only(raw,["revision","events","lots"]);
  check(Array.isArray(raw.events) && Array.isArray(raw.lots) && raw.revision===raw.events.length);
  const data=empty();
  const replay={tokens:new Set(),lots:new Map()};
  for (let i=raw.events.length-1; i>=0; i--) {
    const e=raw.events[i];
    check(typeof e?.request==="string" && typeof e.created==="string" &&
      Number.isFinite(Date.parse(e.created)) && new Date(e.created).toISOString()===e.created,
      "缺少原始流水或时间无效，请使用浏览器库存备份");
    const event=post(data,JSON.parse(e.request),today,replay);
    // Preserve legacy request key order after checking its parsed contents.
    event.created=e.created;
    event.request=e.request;
  }
  data.events.reverse();
  data.lots=[...replay.lots.values()].reverse();
  // Compare one record at a time instead of allocating two more full JSON files.
  const matches = (rows,expected) => rows.length===expected.length &&
    rows.every((row,i)=>canonical(row)===canonical(expected[i]));
  check(matches(data.events,raw.events) && matches(data.lots,raw.lots),"流水、库存或金额核对失败");
  return data;
}

function transaction(update,saveHistory) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open(dbName,1);
    open.onupgradeneeded=()=>open.result.createObjectStore("inventory");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      let tx, data, rollback;
      try {
        tx=db.transaction("inventory",update?"readwrite":"readonly");
        const store=tx.objectStore("inventory");
        const read=store.get("current");
        read.onsuccess=()=>{
          data=read.result ?? empty();
          if (!update) return;
          try {
            data=update(data);
            store.put(data,"current");
            // localStorage cannot participate in the IndexedDB transaction.
            // Abort on quota failure, compensate history if the IDB commit fails.
            rollback=saveHistory?.();
          } catch (error) {
            tx.abort();
            reject(error);
          }
        };
        tx.oncomplete=()=>resolve(data);
        tx.onabort=()=>{
          try { rollback?.(); }
          finally { reject(Object.assign(new Error("本机存储不可用，未写入"),{rejected:true})); }
        };
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

export function phoneStock(body,today) {
  if (!body) return transaction();
  return transaction(data=>{
    book(data,JSON.parse(body),today);
    return data;
  });
}

export function restoreLedger(raw,today,saveHistory) {
  const restored=verifyLedger(raw,today);
  return transaction(current=>{
    // Check again under the write lock, including writes from other tabs.
    const offset=restored.revision-current.revision;
    check(offset>=0 && current.events.every((e,i)=>{
      const next=restored.events[offset+i];
      return next?.token===e.token && next.request===e.request && next.created===e.created;
    }),"现有账本有更新或来自另一份账本，已取消覆盖");
    return restored;
  },saveHistory);
}
