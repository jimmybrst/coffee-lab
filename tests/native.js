import "../js/app.js";
import {book, verifyLedger, environment, dbName, browserLedger} from "../js/phone-ledger.js";
import {snapshot, chart} from "../js/stock-data.js";
import {buildBackupJSON, mergeBackupJSON, getRoasts, getPrefs, savePrefs} from "../js/storage.js";
import {bindGlassPickers, mountPicker, setPickerOptions} from "../js/glass.js";

function assert(ok, what) { if (!ok) throw new Error(what); }
function rejects(fn) {
  try { fn(); } catch { return; }
  throw new Error("Unexpected success: "+fn);
}
const copy = obj=>JSON.parse(JSON.stringify(obj));
assert(ready.length===2 && ready.every(fn=>typeof fn==="function"),"app and stock initialization");
const dev=location.pathname==="/coffee-lab-dev/";
assert(browserLedger && dbName===(dev?"tianny-coffee-lab-dev":"tianny-coffee-lab"),"engine/namespace");
for (const hostname of ["localhost","127.0.0.1"]) {
  assert(!environment({hostname,pathname:"/",port:"8765"}).browserLedger,"SQLite");
  assert(environment({hostname,pathname:"/",port:"8000"}).browserLedger,"static loopback");
}
const memory=new Map();
globalThis.localStorage={getItem:k=>memory.get(k)??null,setItem:(k,v)=>memory.set(k,v),removeItem:k=>memory.delete(k)};
memory.set("coffee_lab_roasts_v1",'[{"id":"v1"}]');
assert(getRoasts().length===(dev?0:1),"v1 isolation");
savePrefs({theme:"light"});
assert(getPrefs().theme==="light" && memory.has((dev?"tianny_dev_":"")+"coffee_lab_prefs_v1"),"prefs");
mergeBackupJSON('{"roasts":[{"id":"one","beanName":"<x>","extra":true}]}');
assert(!("extra" in getRoasts().find(r=>r.id==="one")),"history allowlist");

const day="2026-01-20";
const data={revision:0,events:[],lots:[]};
const line=(lot,grams)=>({lot,grams});
let seq=0;
const order=(kind,kw)=>({kind,token:"test-request-num-"+(++seq),day,...kw});
const post=(kind,kw)=>book(data,order(kind,kw),day);
function fail(kind,kw) {
  const before=JSON.stringify(data);
  rejects(()=>post(kind,kw));
  assert(before===JSON.stringify(data),"partial mutation "+kind);
}
const buy={name:"A",price:120,grams:1000};
for (const token of [null,123,"x","x".repeat(65),"!".repeat(16)]) fail("buy",{...buy,token});
for (const note of [null,[], "豆".repeat(401)]) fail("buy",{...buy,note});
for (const date of ["2025-02-29","2026-02-01"]) fail("buy",{...buy,day:date});
const first=order("buy",{...buy,note:"豆".repeat(400),token:"a".repeat(16)});
book(data,first,day);
data.events[0].request=JSON.stringify(first); // legacy key order
book(data,Object.fromEntries(Object.entries(first).reverse()),day);
assert(data.revision===1,"retry");
fail("buy",{...first,price:121});
const roast={name:"B",lines:[line(1,1000)],output:850};
for (const lines of [[line(1,500),line(1,500)],[line(1,500),line(99,500)], [line(1,.04)]])
  fail("roast",{...roast,lines});
fail("roast",{...roast,output:1001});
fail("roast",{...roast,name:" "});
post("roast",roast);
fail("sale",{lines:[line(2,5)],amount:0});
fail("blend",{name:"C",lines:[line(2,5)]});
const sale=order("sale",{lines:[line(2,400)],amount:136});
book(data,sale,day);
book(data,{...sale,lines:[{grams:400,lot:2}]},day);
assert(data.revision===3 && data.lots[0].mg===450000 && data.events[0].cost===5647,"sale");
fail("void",{target:2});
post("void",{target:3});
fail("void",{target:3});
assert(data.lots[0].fen===12000,"reversal");
post("buy",{...buy,grams:1.04,price:100});
for(let i=0;i<10;i++) post("loss",{lines:[line(5,.1)]});
post("loss",{lines:[line(5,.04)]});
assert(data.lots[0].mg===0 && data.lots[0].fen===0,"tail");
post("buy",buy);
post("roast",{...roast,lines:[line(17,1000)]});
post("blend",{name:"AB",lines:[line(2,100),line(18,200)]});
post("brew",{lines:[line(19,15)]});
post("sample",{lines:[line(19,5)]});
post("gift",{lines:[line(19,10)]});
assert(data.lots[0].mg===270000,"blending, brew, sample and gift");
const ledger=JSON.parse(buildBackupJSON(data)).inventory;
assert(JSON.stringify(verifyLedger(ledger,day))===JSON.stringify(data),"round trip");
for (const mutate of [
  d=>d.lots[0].fen++, d=>d.lots[1].mg++, d=>d.events[0].lines[0].fen++,
  d=>d.events[0].cost++, d=>d.events[0].revenue++, d=>d.events[0].extra=1,
  d=>d.events.pop(), d=>d.events[0].request='{}', d=>d.events[0].token="x".repeat(16),
  d=>d.events[0].request=JSON.stringify({...JSON.parse(d.events[0].request),extra:1}),
  d=>delete d.events.find(e=>e.kind==="sale").voided
]) {
  const bad=copy(ledger);
  mutate(bad);
  rejects(()=>verifyLedger(bad,day));
}
const clean=snapshot({...data,extra:"discard"});
assert(!("extra" in clean) && !("request" in clean.events[0]),"view fields");
for (const mutate of [d=>d.events={},d=>d.lots=[null],d=>d.events[0].day="<img>",
  d=>d.events[0].lines[0].lot="<x>",d=>d.lots[0].id=999,d=>d.events[0].lines=[]]) {
  const bad=copy(data);
  mutate(bad);
  rejects(()=>snapshot(bad));
}
assert(chart({points:[[0,180],[1,180]]}).includes("polyline"),"legacy chart");
for(const p of [null,{}, {points:[[0,0],[0,1]]},{points:[[0,1],null]},
  {points:[[0,0],[1,1]],events:{"投豆":["<img>",0]}}]) assert(chart(p)==="","invalid chart");

// jsc has no DOM. Exercise the real delegated glass handlers with a narrow
// select/listbox fixture. Static ID and label references are checked in Python.
const handlers={};
function element() {
  const classes=new Set();
  return {children:[],dataset:{},style:{},attrs:{},
    setAttribute(k,v){this.attrs[k]=v;},
    classList:{add:k=>classes.add(k),remove:(...keys)=>keys.forEach(k=>classes.delete(k)),
      toggle:(k,v)=>v?classes.add(k):classes.delete(k),contains:k=>classes.has(k)},
    append(...nodes){this.children.push(...nodes);},
    replaceChildren(fragment){this.children=fragment.children;},
    contains(){return false;},focus(){document.activeElement=this;},
    getBoundingClientRect(){return {top:400,bottom:450};},
    addEventListener(){},closest(){return null;}
  };
}
const label=element(), trigger=element(), menu=element(), card=element(), wrap=element();
const select={...element(),value:"",nextElementSibling:wrap,matches:()=>true,
  get selectedOptions(){return this.children.filter(o=>o.value===this.value);},
  dispatchEvent(e){handlers[e.type]({target:this});}};
wrap.previousElementSibling=select;
wrap.closest=()=>card;
wrap.querySelector=q=>({".glass-select-menu":menu,".glass-select-trigger":trigger,".glass-select-label":label})[q];
wrap.querySelectorAll=()=>menu.children;
menu.querySelector=()=>menu.children.find(el=>el.classList.contains("selected"));
trigger.closest=q=>[".glass-select",".glass-select-trigger"].includes(q)?wrap:null;
globalThis.document={createElement:element,createDocumentFragment:element,querySelector:element,
  addEventListener:(k,v)=>handlers[k]=v};
globalThis.window={innerHeight:852,addEventListener(){}};
globalThis.Option=class {constructor(text,value){this.textContent=text;this.value=value;}};
globalThis.Event=class {constructor(type){this.type=type;}};
document.getElementById=id=>({cloneNode(){
  const el=element();
  if (id==="glass-select-trigger") el.querySelector=()=>element();
  return el;
}});
for (const id of ["source-1","source-2"]) {
  const node={id,closest:()=>({querySelector:()=>({id:id+"-label",htmlFor:id+"-trigger"})}),
    after(wrap){this.wrap=wrap;}};
  mountPicker(node);
  const [button,list]=node.wrap.children;
  assert(button.id===id+"-trigger" && list.id===id+"-menu" && button.attrs["aria-controls"]===list.id,"dynamic picker IDs");
}
bindGlassPickers();
setPickerOptions(select,[{value:"",title:"选择"},{value:"2",title:"<豆>"}]);
handlers.click({target:trigger});
assert(!menu.hidden && trigger.attrs["aria-expanded"]==="true","open");
handlers.keydown({key:"Escape",target:trigger,preventDefault(){}});
assert(menu.hidden && document.activeElement===trigger,"Escape");
handlers.click({target:trigger});
const item=menu.children[1];
item.closest=q=>q===".glass-select"?wrap:q==="[data-glass-option]"?item:null;
handlers.click({target:item});
assert(menu.hidden && select.value==="2" && item.attrs["aria-selected"]==="true" && label.textContent==="<豆>","select");
setPickerOptions(select,[{value:"",title:"清空"}]);
assert(select.value==="" && label.textContent==="清空","stale source reset");
handlers.click({target:trigger});
handlers.click({target:element()});
assert(menu.hidden,"outside click");
print("PASS "+location.pathname+" ledger, backups, storage, cache, chart, glass");
