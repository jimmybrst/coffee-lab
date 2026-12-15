const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const url = process.argv[2];
const passed = name => console.log("PASS",name);
(async()=>{
  const browser = await chromium.launch({channel:"chrome",headless:true});
  const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
  p.setDefaultTimeout(10000);
  p.setDefaultNavigationTimeout(45000);
  const errors = [];
  p.on("pageerror",e=>{ console.error(e);errors.push(e.message); });
  p.on("request",r=>{if(r.url().includes('/api/'))errors.push(r.url());});
  const snap=async name=>{
    if(!process.env.SCREENSHOTS)return;
    fs.mkdirSync(".local",{recursive:true});
    await p.evaluate(()=>Promise.allSettled(document.getAnimations().filter(a=>a.effect.getTiming().iterations!==Infinity).map(a=>a.finished)));
    await p.screenshot({path:".local/"+name+".png"});
  };
  const click=sel=>p.locator(sel).tap();
  const action=key=>click('#stock-actions [data-key='+key+']');
  const submit=async expected=>{
    await click('#stock-submit');
    await p.locator('#stock-totals').getByText(expected,{exact:true}).first().waitFor();
  };
  const field=(id,value)=>p.fill('#stock-'+id,value);
  const choose=async (row,id)=>{
    const root=p.locator('.stock-line').nth(row);
    await root.locator(".glass-select-trigger").tap();
    await root.locator('[data-value="'+id+'"]').tap();
    assert.equal(await root.locator("select").inputValue(),String(id));
    assert.equal(await root.locator(".selected").getAttribute("data-value"),String(id));
  };
  const layout=async()=>{
    const issues=await p.evaluate(()=>{
      const errs=[];
      const all=[...document.querySelectorAll('[id]')].map(el=>el.id);
      if(new Set(all).size!==all.length)errs.push("duplicate ID");
      for(const el of document.querySelectorAll('[for],[aria-controls],[aria-labelledby],[data-step-target],[data-preset-target]')){
        for(const attr of ["for","aria-controls","aria-labelledby","data-step-target","data-preset-target"]){
          for(const id of (el.getAttribute(attr)||"").split(" "))if(id&&!document.getElementById(id))errs.push(id);
        }
      }
      if(document.documentElement.scrollWidth>innerWidth || document.querySelector(".app-main").scrollWidth>document.querySelector(".app-main").clientWidth)errs.push(["overflow",innerWidth,...[...document.querySelectorAll("body *")].filter(n=>n.getBoundingClientRect().right>innerWidth+1).slice(0,10).map(n=>n.className)]);
      for(const el of document.querySelectorAll("#stock-form input,#stock-form select,#stock-form .glass-select-trigger")){
        if(parseFloat(getComputedStyle(el).fontSize)<16)errs.push(el.id+" font");
        if(el.matches('select')&&(!el.classList.contains("sr-only-select")||el.tabIndex!==-1))errs.push("native");
        if(el.inputMode==="decimal"){
          const box=el.closest(".input-box");
          if(!box||box.offsetHeight!==44||el.type!=="text"||getComputedStyle(el).fontVariantNumeric!=="tabular-nums")errs.push(el.id+" trough");
          else if(box.querySelectorAll(".step-btn").length!==2||box.querySelector(".step-btn").offsetWidth!==32)errs.push("steps");
        }
      }
      return errs;
    });
    assert.deepEqual(issues,[]);
  };
  try{
    await p.goto(url);
    await p.waitForSelector("#stock-state[data-online=true]");
    await layout();
    await snap("purchase");
    const fluid = ()=>p.evaluate(()=>Array.from(document.querySelectorAll(".liquid-blob"), el=>{
      const s=getComputedStyle(el);return [s.animationDuration,s.transform,s.filter];
    }));
    const start=await fluid();
    assert.deepEqual(start.map(a=>a[0]),["18s","23s","27s"]);
    assert(start.every(a=>a[2]==="blur(48px)"));
    assert.equal(await p.locator(".app-shell").evaluate(el=>getComputedStyle(el).backgroundColor),"rgb(0, 0, 0)");
    assert.equal(await p.locator('meta[name=apple-mobile-web-app-status-bar-style]').getAttribute("content"),"black-translucent");
    assert.match(await p.locator(".status-bar-blur").evaluate(el=>getComputedStyle(el).backdropFilter),/18px/);
    assert.equal(await p.locator(".app-header").evaluate(el=>getComputedStyle(el).position),"relative");
    await click('#btn-theme-toggle');
    assert.equal(await p.locator('#meta-theme-color').getAttribute("content"),"#F6F2EC");
    await snap("light");
    await click('#btn-theme-toggle');
    assert((await fluid()).every((a,i)=>a[1]!==start[i][1]));
    passed("OLED / milk themes, moving 18/23/27s blobs, translucent status and header");
    await click('#stock-form [data-val="227"]');
    assert.equal(await p.inputValue('#stock-grams'),'227');
    const pulse=await p.evaluate(()=>{
      const plus=document.querySelector('[data-step-target="stock-grams"][data-step="10"]');
      for(let i=0;i<5;i++)plus.click();
      const box=plus.closest(".input-box");
      return [box.querySelector("input").value,getComputedStyle(box,"::after").animationName,getComputedStyle(plus).animationDuration,getComputedStyle(box).backdropFilter];
    });
    assert.deepEqual(pulse,["277","glassPulseSweep","0.26s","blur(16px) saturate(1.75)"]);
    await p.waitForSelector("#stock-form .glass-pulse",{state:"detached"});
    passed("44px inputs / 32px buttons, 5 quick steps, 260ms sweep and cleanup");
    await field('name','花魁 · 低温日晒');await field('grams','1000');await field('price','120');await submit('1,000 g');
    await field('name','<img src=x> 第二批'+ '咖啡'.repeat(20));await field('grams','500');await field('price','100');await submit('1,500 g');
    await action('roast');
    await layout();
    const btn=".stock-line .glass-select-trigger";
    await click('.stock-line label[for$="-trigger"]');
    const menu=p.locator("#stock-form .glass-select-menu");
    await menu.waitFor();
    assert.equal(await menu.evaluate(el=>getComputedStyle(el).backdropFilter),"blur(30px) saturate(2)");
    assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationDuration),"0.2s");
    assert.equal(await p.locator('#stock-form img,#stock-list img').count(),0);
    await p.waitForFunction(()=>document.querySelector("#stock-form .glass-select-chevron").getBoundingClientRect().width===16);
    await snap("menu");
    assert(await menu.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+15,r.y+r.height-15))}));
    await p.keyboard.press('Escape');
    assert(await p.locator(btn).evaluate(el=>el===document.activeElement));
    await click(btn);await click("#stock-name");
    assert(await menu.isHidden());
    await choose(0,2);
    assert.match(await p.inputValue("#stock-name"),/第二批/);
    await choose(0,1);
    assert.equal(await p.inputValue("#stock-name"),"花魁 · 低温日晒");
    await field("name","自定义拼配");
    await p.fill('.amount','600');
    await click('#stock-add');await choose(1,2);await layout();
    await p.locator('.amount').nth(1).fill('400');
    await click('.remove-source');
    assert.equal(await p.inputValue(".source"),"1");
    await click('#stock-add');await choose(1,2);
    await p.locator('.amount').nth(1).fill('400');
    assert.equal(await p.inputValue("#stock-name"),"自定义拼配");
    await field("name","双产地");await field('output','850');await submit('850 g');
    passed("label, Escape/focus, outside tap, listbox, long name, safe text, independent blend rows, green blend");
    await choose(0,1);await p.fill(".amount","200");await field("output","170");await submit("1,020 g");
    await action('blend');await layout();
    await field('name','熟拼');await choose(0,3);await choose(1,4);
    await p.locator('.amount').nth(0).fill('100');await p.locator('.amount').nth(1).fill('100');
    await click('#stock-submit');await p.locator('[data-lot="5"]').waitFor();
    await action("sale");await layout();await choose(0,5);
    await click('#stock-form [data-val="100"]');await field('amount','60');await submit('920 g');
    await action('use');await layout();
    await click("#stock-reason-trigger");await click('#stock-reason-menu [data-value="loss"]');
    await choose(0,1);
    await click("#stock-reason-trigger");await click('#stock-reason-menu [data-value="brew"]');
    assert.equal(await p.inputValue(".source"),"");
    await choose(0,5);await p.fill('.amount','15.25');await click('#stock-form [data-step="0.5"]');
    assert.equal(await p.inputValue('.amount'),'15.75');
    await submit('904.25 g');
    passed("roasted blend, sale, reset ineligible source, preserve 15.25 + 0.5, consume");
    for(const width of [320,375,393,430,1024]){
      await p.setViewportSize({width,height:852});
      for(const mode of ["buy","roast","blend","sale","use"]){await action(mode);await layout();}
    }
    passed("all five forms at 320/375/393/430/1024, ID references, input fonts, no overflow");
    await p.setViewportSize({width:393,height:852});
    await p.emulateMedia({reducedMotion:'reduce'});
    await click("#stock-reason-trigger");
    assert((await fluid()).every(a=>a[0]==="0s"));
    assert.equal(await p.locator("#stock-reason-menu").evaluate(el=>getComputedStyle(el).animationName),"none");
    await click('#stock-reason-trigger');
    assert(await p.locator("#stock-reason-menu").isHidden());
    await click('#stock-form [data-step="0.5"]');
    assert.equal(await p.locator(".glass-pulse").count(),0);
    await p.emulateMedia({reducedMotion:'no-preference'});
    passed("reduced motion, no residual classes");
    await click('[data-tab=brew]');
    assert.equal(await p.innerText("#brew-ey-pct"),"18.46");
    const mood=()=>p.getAttribute('#liquid-bg','data-fluid-mood');
    assert.equal(await mood(),"golden");
    await click('#glass-select-trigger');await click('#glass-select-menu [data-value="stock-5"]');
    assert(await p.isVisible("#linked-cup-cost-badge"));
    await p.fill("#input-brew-tds","2.0");assert.equal(await mood(),"over");
    await click('[data-brew-mode=espresso]');
    assert.match(await p.innerText('#tds-target-hint'),/8.0%.*12.0%/);
    for(const [tds,bev] of [['8.2','44'],['11.8','31']]){
      await p.fill("#input-brew-tds",tds);await p.fill("#input-brew-bev",bev);
      assert.equal(await mood(),"golden");
    }
    await click('[data-brew-mode=immersion]');
    await click('[data-tab=roast]');
    assert.equal(await mood(),"default");
    await click('#btn-roast-guide');
    assert.equal(await p.locator('.roast-guide-tier.active-tier').count(),1);
    await p.keyboard.press("Escape");
    await click('[data-preset-target=input-bag-size][data-val="1000"]');
    assert.equal(await p.inputValue('#input-bag-size'),'1000');
    passed("brew source, 18.46%, espresso edges, 3 modes, mood reset, guide, bag preset");
    await p.fill("#input-roast-bean","本机烘焙");
    await click("#btn-save-roast");
    await click("[data-tab=brew]");
    await click("[data-brew-mode=filter]");
    await p.fill("#input-brew-tds","1.42");
    await click("#glass-select-trigger");
    await p.locator("#glass-select-menu .glass-select-option").filter({hasText:"本机烘焙"}).tap();
    await click("#btn-save-brew");
    await click("[data-tab=history]");
    await click("[data-history-type=brew]");
    await click("[data-action=load-brew]");
    assert.match(await p.innerText("#glass-select-label"),/本机烘焙/);
    await click("[data-tab=history]");
    await click("[data-history-type=roast]");
    await click("[data-action=delete-roast]");
    await click("[data-tab=brew]");
    assert.equal(await p.inputValue("#select-linked-roast"),"");
    assert.equal(await p.innerText("#glass-select-label"),"不关联（手动输入）");
    assert(await p.isHidden("#linked-cup-cost-badge"));
    passed("load historical brew, clear stale cost and selected value after roast deletion");
    await p.evaluate(()=>navigator.serviceWorker.ready);
    const cached=await p.evaluate(async()=>{
      const cache=await caches.open("tianny-preview-v11-dev");
      return (await cache.keys()).map(r=>new URL(r.url).pathname);
    });
    assert.equal(cached.length,16);
    assert(cached.some(k=>k.endsWith("/js/glass.js")));
    await p.context().setOffline(true);
    await p.goto(url+"?offline=1");
    await p.waitForSelector('#stock-state[data-online=false]');
    assert(await p.isDisabled("#stock-submit"));
    assert.match(await p.innerText('#stock-totals'),/904.25 g/);
    await p.context().setOffline(false);
    await p.waitForSelector('#stock-state[data-online=true]');
    assert.deepEqual(errors,[]);
    passed("offline cached balances and read-only, reconnect, no backend requests or page errors");
  }catch(e){await snap("failure");throw e;}
  finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
