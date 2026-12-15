import {validDay} from "./phone-ledger.js";

export const names = { buy:"采购", roast:"烘焙", blend:"熟拼", sale:"销售", brew:"冲煮", sample:"杯测", gift:"赠送", loss:"损耗", void:"撤销" };

// The cache and API share a display schema. Never reuse a display snapshot for
// booking or recovery. Reject the whole snapshot if a required relation is lost.
export function snapshot(raw) {
  const integer = Number.isSafeInteger;
  const natural = n => integer(n) && n>=0;
  const id = n => integer(n) && n>0;
  const text = (s,max) => typeof s==="string" && [...s].length<=max;
  function require(ok) {
    if (!ok) throw new Error("库存快照无效");
  }
  require(natural(raw?.revision) && Array.isArray(raw.events) && Array.isArray(raw.lots) &&
    raw.events.length===raw.revision);
  const events = raw.events.map(({id:key,day,token,kind,note,revenue,cost,reverses,voided,created,lines},i)=>{
    require(key===raw.revision-i && validDay(day) && typeof kind==="string" && Object.hasOwn(names,kind) &&
      typeof token==="string" && /^[a-zA-Z0-9-]{16,64}$/.test(token) && text(note,400) && text(created,40) &&
      integer(revenue) && integer(cost) && (reverses==null || id(reverses)) && (voided==null || id(voided)) &&
      Array.isArray(lines) && lines.length>0 && lines.length<=31);
    return {id:key,day,token,kind,note,revenue,cost,reverses,voided,created,
      lines:lines.map(({event,lot,name,mg,fen})=>{
        require(event===key && id(lot) && lot<=key && text(name,80) && integer(mg) && mg!==0 && integer(fen));
        return {event,lot,name,mg,fen};
      })};
  });
  const seen = new Set();
  const lots = raw.lots.map(({id:key,day,name,stage,initial,original,price,mg,fen,hasProfile})=>{
    const source = events[raw.revision-key];
    require(id(key) && !seen.has(key) && source && !source.voided && day===source.day &&
      text(name,80) && name.trim() && id(initial) && natural(original) && (price===null || id(price)) &&
      natural(mg) && mg<=initial && natural(fen) && fen<=original &&
      (stage==="green" ? source.kind==="buy" : stage==="roasted" && ["roast","blend"].includes(source.kind)) &&
      (source.kind!=="roast" || source.lines.some(line=>line.mg<0)));
    seen.add(key);
    return {id:key,day,name,stage,initial,original,price,mg,fen,hasProfile:hasProfile===1 || hasProfile===true};
  });
  return {lots,events,revision:raw.revision};
}

export function chart(profile) {
  const {points, events={}, unit} = profile ?? {};
  const point = p => Array.isArray(p) && p.length===2 && p.every(n=>Number.isFinite(n) && Math.abs(n)<=1e6);
  if (!Array.isArray(points) || points.length<2 || points.length>1000 || !points.every(point) ||
      !events || typeof events!=="object" || Array.isArray(events) || !Object.values(events).every(point)) return "";
  const start = points[0][0], duration = points.at(-1)[0]-start;
  if (!(duration>0)) return "";
  const ys = points.map(p => p[1]);
  const low = Math.min(...ys), high = Math.max(...ys);
  const coords = points.map(([t,y]) => [5+310*((t-start)/duration),92-84*((y-low)/(high-low || 1))].join(",")).join(" ");
  if (/NaN|Infinity/.test(coords)) return "";
  const labels = ["投豆","转黄","一爆","下豆"].filter(k => events[k]).map(k =>
    k+" "+Math.round(events[k][0]-(events["投豆"]?.[0] ?? start))+"s · "+events[k][1]+(unit === "°F" ? "°F":"°C"));
  const drop = events["下豆"]?.[0], crack = events["一爆"]?.[0], charge = events["投豆"]?.[0];
  if (drop > crack && crack > charge) labels.push("DTR "+((drop-crack)/(drop-charge)*100).toFixed(1)+"%");
  return '<svg viewBox="0 0 320 100" role="img" aria-label="Artisan 豆温曲线"><polyline fill="none" stroke="var(--accent-gold)" stroke-width="2" points="'+coords+'"/></svg><small>'+labels.join("　")+'</small>';
}
