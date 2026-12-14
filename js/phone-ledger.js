// The standalone Pages preview has no server. One read/write transaction per order.
export const phonePreview = typeof location !== "undefined" && location.pathname.startsWith("/coffee-lab-dev/");

function check(ok, message) {
  if (!ok) throw Object.assign(new Error(message), {rejected:true});
}
function units(value, digits=3) {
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

// Operate only on the private structured clone read by the current transaction.
export function book(data, input, today) {
  const {kind, token, day, note=""} = input;
  const previous = data.events.find(e=>e.token===token);
  if (previous) {
    check(previous.request===JSON.stringify(input),"相同单号不能更改内容");
    return;
  }
  check(["buy","roast","blend","sale","brew","sample","gift","loss","void"].includes(kind),"业务类型错误");
  check(/^\d{4}-\d{2}-\d{2}$/.test(day) && day<=today && Number.isFinite(Date.parse(day)) &&
    new Date(day).toISOString().slice(0,10)===day, "请核对业务日期");
  const id = data.revision+1;
  const event = {id, token, day, kind, note, lines:[], revenue:0, cost:0,
    created:new Date().toISOString(), request:JSON.stringify(input)};
  const lookup = key => data.lots.find(l=>l.id===key);
  function move(lot, mg, fen) {
    lot.mg+=mg;
    lot.fen+=fen;
    event.lines.push({event:id,lot:lot.id,name:lot.name,mg,fen});
  }
  let output, price=null;
  if (kind==="void") {
    const old = data.events.find(e=>e.id===input.target);
    check(old && old.kind!=="void" && !old.voided && day>=old.day,"无法撤销，请核对流水");
    for (const line of old.lines) {
      const lot=lookup(line.lot);
      check(lot && (line.mg<0 || lot.mg===line.mg),"请先撤销下游流水");
      move(lot,-line.mg,-line.fen);
    }
    old.voided=id;
    event.reverses=old.id;
    event.cost=-old.cost;
    event.revenue=-old.revenue;
    data.lots=data.lots.filter(l=>l.id!==old.id);
  } else if (kind==="buy") {
    output=units(input.grams);
    price=units(input.price,2);
    event.cost=share(output, price, 1000000);
    check(event.cost<1e13,"采购总额过大");
  } else {
    const seen=new Set();
    let total=0;
    check(input.lines?.length && input.lines.length<=30,"请选择来源批次");
    for (const line of input.lines) {
      const lot=lookup(line.lot);
      check(lot && !seen.has(line.lot),"来源批次无效或重复");
      check(day>=lot.day,"业务日期不能早于入库");
      check(kind==="loss" || lot.stage===(kind==="roast"?"green":"roasted"),"批次类型错误");
      seen.add(lot.id);
      const mg=units(line.grams);
      check(mg<=lot.mg,"批次 #"+lot.id+" 库存不足，剩余 "+lot.mg/1000+" g");
      const fen=share(lot.fen,mg,lot.mg);
      move(lot,-mg,-fen);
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
    const name=input.name?.trim();
    check(name && name.length<=80,"请填写批次名称");
    const lot={id,day,name,initial:output,original:event.cost,price,stage:kind==="buy"?"green":"roasted",mg:0,fen:0};
    move(lot,output,event.cost);
    data.lots.unshift(lot);
  }
  data.events.unshift(event);
  data.revision=id;
}

export function phoneStock(body,today) {
  return new Promise((resolve,reject)=>{
    const open=indexedDB.open("tianny-coffee-lab-dev",1);
    open.onupgradeneeded=()=>open.result.createObjectStore("inventory");
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result;
      const tx=db.transaction("inventory",body?"readwrite":"readonly");
      const store=tx.objectStore("inventory");
      const read=store.get("current");
      let data;
      read.onsuccess=()=>{
        data=read.result || {revision:0,events:[],lots:[]};
        if (!body) return;
        try {
          book(data,JSON.parse(body),today);
          store.put(data,"current");
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
      tx.oncomplete=()=>{ db.close(); resolve(data); };
      tx.onabort=()=>{
        db.close();
        reject(Object.assign(new Error("本机存储不可用，未记账"),{rejected:true}));
      };
    };
  });
}
