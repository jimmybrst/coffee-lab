const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
const browser=await chromium.launch({channel:"chrome",headless:true});
try {
const p=await browser.newPage({viewport:{width:393,height:852}});
p.setDefaultTimeout(10000);p.setDefaultNavigationTimeout(45000);
const errors=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('request',r=>{if(r.url().includes('/api/'))errors.push(r.url())});
await p.goto(process.argv[2]);
await p.waitForSelector('#stock-state[data-online=true]');
console.log(await p.title(),await p.innerText('#stock-state'));
const fill=(id,v)=>p.fill('#stock-'+id,v);
const submit=async v=>{await p.click('#stock-submit');await p.locator('#stock-totals').getByText(v,{exact:true}).first().waitFor()};
await fill('name','花魁');await fill('grams','1000');await fill('price','120');await submit('1,000 g');
await p.click('[data-lot="1"]');await p.fill('.amount','1000');await fill('output','850');await submit('850 g');
await p.click('[data-lot="2"]');await p.fill('.amount','400');await fill('amount','136');await submit('450 g');
await p.reload();await p.waitForSelector('#stock-state[data-online=true]');
assert.match(await p.innerText('#stock-totals'),/450 g/);assert.match(await p.innerText('#stock-totals'),/79.53/);
await p.click('#stock-tabs [data-key=sale]');p.once('dialog',d=>d.accept());await p.click('[data-void="3"]');
await p.locator('#stock-totals').getByText('850 g').waitFor();
assert.deepEqual(errors,[]);console.log("PASS",await p.innerText('#stock-totals'));
} finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
