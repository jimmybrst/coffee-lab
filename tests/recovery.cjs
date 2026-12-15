// Additional real IndexedDB / service worker checks in isolated Chrome contexts.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const preview=process.argv[2], site=new URL("../coffee-lab/",preview).href;

(async()=>{
  const browser=await chromium.launch({channel:"chrome",headless:true});
  const errors=[];
  async function page(url=site) {
    const p=await browser.newPage({viewport:{width:393,height:852}});
    p.setDefaultTimeout(7000);
    p.on("request",r=>{if(r.url().includes("/api/"))errors.push(r.url());});
    p.on("pageerror",e=>errors.push(e.message));
    p.on("dialog",d=>d.accept());
    await p.goto(url);
    await p.waitForSelector("#stock-state[data-online=true]",{state:"attached"});
    return p;
  }
  async function download(p,selector) {
    const [file]=await Promise.all([p.waitForEvent("download"),p.click(selector)]);
    return JSON.parse(await fs.readFile(await file.path(),"utf8"));
  }
  async function restore(p,backup,message,full=backup.version===2) {
    await p.click(full?"[data-tab=history]":"[data-tab=stock]");
    const [picker]=await Promise.all([p.waitForEvent("filechooser"),p.click(full?"#btn-import-json":"#stock-import")]);
    await p.evaluate(()=>document.getElementById("app-toast").textContent="");
    await picker.setFiles({name:"backup.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))});
    await p.waitForFunction(text=>document.querySelector("#app-toast").textContent.includes(text),message);
  }
  const ledger=p=>p.evaluate(async()=> (await import("./js/phone-ledger.js")).phoneStock());
  try {
    const p=await page();
    await p.evaluate(()=>{
      localStorage.coffee_lab_roasts_v1=JSON.stringify([{id:"old",beanName:"旧档案",greenWeight:500,roastedWeight:425}]);
      localStorage.coffee_lab_stock_preview_v1=JSON.stringify({data:{lots:[null],events:{}}});
      localStorage.tianny_dev_snapshot=JSON.stringify({data:{lots:[{id:"<img>"}],events:[]}});
    });
    await p.reload();
    await p.waitForSelector("#stock-state[data-online=true]",{state:"attached"});
    assert(await p.isVisible("#panel-roast"));
    await p.click("[data-tab=brew]");
    await p.click("#glass-select-trigger");
    await p.click('[data-value="old"]');
    await p.click("#stock-brew");
    assert(await p.isVisible("#panel-brew"));
    assert.match(await p.innerText("#app-toast"),/仅供试算/);
    await p.click("[data-tab=stock]");
    await p.fill("#stock-name","<img src=x> 花魁");
    await p.fill("#stock-grams","1000");
    await p.fill("#stock-price","120");
    await p.click("#stock-submit");
    await p.click('[data-lot="1"]');
    assert.equal(await p.locator("#stock-file").count(),0);
    await p.fill(".amount","1000");
    await p.fill("#stock-output","850");
    await p.click("#stock-submit");
    await p.click('[data-lot="2"]');
    await p.fill(".amount","400");
    await p.fill("#stock-amount","136");
    await p.click("#stock-submit");
    await p.getByText("¥79.53",{exact:true}).first().waitFor();
    await p.click("[data-tab=brew]");
    await p.click("#glass-select-trigger");
    await p.click('[data-value="stock-2"]');
    await p.fill("#input-brew-tds","");
    await p.click("#stock-brew");
    assert.equal(await p.inputValue(".source"),"2");
    assert.doesNotMatch(await p.inputValue("#stock-note"),/TDS|EY|--/);
    const raw=await download(p,"#stock-export");
    assert.equal(raw.revision,3);
    await p.click("[data-tab=history]");
    await p.click("#btn-theme-toggle");
    const full=await download(p,"#btn-export-json");
    assert.equal(full.prefs.theme,"light");
    assert.equal(full.roasts[0].id,"old");
    assert.deepEqual(full.inventory,raw);
    await p.goto(preview);
    await p.waitForSelector("#stock-state[data-online=true]");
    assert.equal((await ledger(p)).revision,0);
    assert.equal(await p.textContent("#count-roast"),"0");
    await p.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
    const keys=await p.evaluate(()=>caches.keys());
    assert(keys.includes("coffee-lab-pwa-v8") && keys.includes("tianny-preview-v11-dev"));
    await p.goto(site);
    await p.waitForSelector("#stock-state[data-online=true]",{state:"attached"});
    assert.deepEqual(await ledger(p),raw);
    console.log("PASS production tab, v1 keys, corrupt cache, isolated preview, brew handoff, no API");

    const fresh=await page();
    await fresh.click("[data-tab=stock]");
    const bad=JSON.parse(JSON.stringify(full));
    bad.inventory.lots[0].fen++;
    await restore(fresh,bad,"核对失败");
    assert.equal((await ledger(fresh)).revision,0);
    assert.equal(await fresh.evaluate(()=>localStorage.getItem("coffee_lab_roasts_v1")),null);
    await fresh.evaluate(()=>{
      const save=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,...args){
        if(key==="coffee_lab_prefs_v1")throw new Error("Quota");
        return save.call(this,key,...args);
      };
      window.undoQuota=()=>Storage.prototype.setItem=save;
    });
    await restore(fresh,full,"空间不足");
    await fresh.evaluate(()=>window.undoQuota());
    assert.equal(await fresh.evaluate(()=>localStorage.getItem("coffee_lab_roasts_v1")),null);
    assert.equal((await ledger(fresh)).revision,0);
    await fresh.evaluate(()=>{
      const put=IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put=function(...args){
        const req=put.apply(this,args);
        req.onsuccess=()=>this.transaction.abort();
        return req;
      };
      window.undoAbort=()=>IDBObjectStore.prototype.put=put;
    });
    await restore(fresh,full,"未写入");
    await fresh.evaluate(()=>window.undoAbort());
    assert.equal((await ledger(fresh)).revision,0);
    assert.equal(await fresh.evaluate(()=>localStorage.getItem("coffee_lab_roasts_v1")),null);
    assert.equal(await fresh.evaluate(()=>JSON.parse(localStorage.coffee_lab_prefs_v1).theme),"dark");
    await restore(fresh,full,"恢复成功");
    assert.equal(await fresh.getAttribute("body","data-theme"),"light");
    assert.equal(await fresh.inputValue("#input-brew-tds"),"");
    await fresh.reload();
    await fresh.click("[data-tab=stock]");
    await fresh.getByText("¥79.53",{exact:true}).first().waitFor();
    assert.deepEqual(await ledger(fresh),raw);
    assert.equal(await fresh.textContent("#count-roast"),"1");
    assert.equal(await fresh.locator("#stock-list img").count(),0);
    await fresh.click("#stock-tabs [data-key=sale]");
    await fresh.click('[data-void="3"]');
    await fresh.locator("#stock-totals").getByText("850 g").waitFor();
    await restore(fresh,raw,"已取消覆盖");
    assert.equal((await ledger(fresh)).revision,4);
    const empty=await page();
    await empty.click("[data-tab=stock]");
    await restore(empty,raw,"恢复成功");
    assert.deepEqual(await ledger(empty),raw);
    await restore(empty,full,"恢复成功",false);
    assert.equal(await empty.textContent("#count-roast"),"0");
    assert.equal(await empty.getAttribute("body","data-theme"),"dark");
    await restore(empty,await ledger(fresh),"恢复成功");
    assert.deepEqual(await ledger(empty),await ledger(fresh));
    assert.deepEqual(errors,[]);
    console.log("PASS JSON download, invalid file and quota rollback, reload, reversal, stale rejection, ledger continuation");
  } finally { await browser.close(); }
})().catch(e=>{console.error(e);process.exitCode=1});
