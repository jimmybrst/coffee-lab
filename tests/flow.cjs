const {chromium} = require("playwright");
const assert = require("node:assert/strict");
const url = process.argv[2];
(async()=>{
  const browser = await chromium.launch({channel:"chrome",headless:true});
  const errors = [];
  const page = async (width,height)=>{
    const p = await browser.newPage({viewport:{width,height}});
    p.setDefaultTimeout(5000);
    p.on("pageerror",e=>{errors.push(e);console.log(e);});
    await p.goto(url);
    await p.click('[data-tab=stock]');
    await p.waitForSelector('#stock-state[data-online=true]');
    return p;
  };
  try {
    const mac = await page(1280,850);
    const phone = await page(393,852);
    const submit = async (p,expected)=>{
      await p.click('#stock-submit');
      await p.locator('#stock-totals').getByText(expected,{exact:true}).first().waitFor();
    };
    await mac.fill("#stock-name","花魁");
    await mac.fill("#stock-price","120");
    await mac.fill("#stock-grams","1000");
    await submit(mac,"1,000 g");
    await phone.click("#stock-refresh");
    await phone.click("[data-lot='1']");
    await phone.setInputFiles("#stock-file",{name:"test.alog",mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify({weight:[1,.85,"kg"],timex:[0,100,360,420],temp2:[200,110,190,201],timeindex:[0,1,2,0,0,0,3,0]}))});
    await phone.waitForSelector("#stock-chart svg");
    await submit(phone,"850 g");
    await mac.click("#stock-refresh");
    await mac.click("[data-key=roasted]");
    await mac.click("[data-profile='2']");
    await mac.waitForSelector("#stock-list svg");
    await mac.click("[data-lot='2']");
    await mac.fill(".amount","400");
    await mac.fill("#stock-amount","136");
    await submit(mac,"450 g");
    await mac.getByText("¥79.53",{exact:true}).first().waitFor();
    await phone.click('[data-tab=brew]');
    await phone.click('#glass-select-trigger');
    await phone.click('[data-value="stock-2"]');
    assert.match(await phone.innerText('#linked-cup-cost-badge'),/2.12/);
    await phone.click('#stock-brew');
    await phone.waitForSelector(".source option[value='2']",{state:"attached"});
    assert.equal(await phone.inputValue(".source"),"2");
    await submit(phone,"435 g");
    await phone.click('[data-key=log]');
    await mac.click("#stock-refresh");
    await mac.click('[data-key=log]');
    for(const p of [phone,mac]) {
      assert(await p.evaluate(()=>document.querySelector('.app-main').scrollWidth<=document.querySelector('.app-main').clientWidth));
      if (process.env.SCREENSHOTS) await p.screenshot({path:'./.local/'+(p===mac?'mac':'phone')+'.png'});
    }
    await phone.evaluate(()=>navigator.serviceWorker.ready);
    await phone.context().setOffline(true);
    await phone.reload();
    await phone.click('[data-tab=stock]');
    await phone.waitForSelector('#stock-state[data-online=false]');
    assert(await phone.isDisabled('#stock-submit'));
    assert.match(await phone.innerText('#stock-totals'),/435 g/);
    await phone.click('[data-tab=roast]');
    await phone.fill('#input-roasted-weight','400');
    assert.equal(await phone.innerText('#roast-loss-pct'),'20.00');
    await phone.context().setOffline(false);
    await phone.click('[data-tab=stock]');
    await phone.waitForSelector('#stock-state[data-online=true]');
    assert.deepEqual(errors,[]);
    console.log('PASS dual browsers, purchase, Artisan, roast, sale, brew, offline reload and reconnect');
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
