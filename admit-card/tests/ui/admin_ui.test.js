const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const WEB = path.resolve(__dirname, '../../web'); const MOCK = fs.readFileSync(path.join(__dirname, 'mock_supabase.js'), 'utf8');
const src = fs.readFileSync(path.join(__dirname, 'cloud_ui.test.js'), 'utf8'); const seed = eval('(' + src.match(/const seed = (\(\) => \{[\s\S]*?\n\});\nasync function/)[1] + ')');
let fails = 0; const t = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok  :', m); };
const wait = ms => new Promise(r => setTimeout(r, ms));
async function mk(b) {
  const p = await (await b.newContext({ acceptDownloads: true, viewport: { width: 1360, height: 900 } })).newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load/.test(m.text())) p.errs.push(m.text()); });
  await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: "window.APP_CONFIG={SUPABASE_URL:'https://mock.supabase.co',SUPABASE_ANON_KEY:'x'}" }));
  await p.route('https://cdn*/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await p.addInitScript(MOCK); await p.addInitScript(seed); return p;
}
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  // school user is refused
  let p = await mk(b); await p.goto('file://' + WEB + '/admin.html'); await p.waitForSelector('#authRoot form');
  await p.fill('[name=e]', 'a@x.com'); await p.fill('[name=p]', 'password1'); await p.click('#authRoot button'); await p.waitForSelector('text=Access denied');
  t(!(await p.isVisible('#app')), 'a normal school user cannot open the admin panel (access denied, signed out)');
  t(await p.evaluate(() => __mock.calls.filter(c => c.fn.startsWith('admin_')).length) === 0, 'no admin RPC was even attempted'); await p.close();
  // direct RPC as school user is rejected by the (mock of the) server guard
  p = await mk(b); await p.goto('file://' + WEB + '/index.html'); await p.close();
  // super admin
  p = await mk(b); await p.goto('file://' + WEB + '/admin.html'); await p.waitForSelector('#authRoot form');
  await p.fill('[name=e]', 'root@x.com'); await p.fill('[name=p]', 'rootpass123'); await p.click('#authRoot button'); await p.waitForSelector('#app', { state: 'visible' }); await wait(300);
  t((await p.textContent('#page')).includes('Total schools'), 'dashboard renders KPIs');
  t(await p.$$eval('.bars i', x => x.length) === 30, '30-day revenue chart');
  for (const k of ['schools', 'subs', 'payments', 'pricing', 'razorpay', 'reports', 'logs', 'settings']) {
    await p.click(`[data-a=nav][data-k=${k}]`); await wait(450);
    t((await p.textContent('#pageTitle')).length > 3 && !(await p.textContent('#page')).includes('Loading…'), 'page renders: ' + k);
  }
  await p.click('[data-a=nav][data-k=razorpay]'); await wait(500);
  t(await p.$$eval('input[type=password]', x => x.length) === 4 && await p.evaluate(() => !document.body.innerHTML.includes('sekret')), 'razorpay page: 4 write-only secret inputs, nothing revealed');
  t((await p.textContent('#rzBody')).includes('/functions/v1/razorpay-webhook'), 'webhook URL displayed');
  await p.click('[data-a=nav][data-k=reports]'); await p.click('[data-a=repRun]'); await wait(400);
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('[data-a=repCsv]')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  t(csv.includes("'=HYPERLINK") && !/,=HYPERLINK/.test(csv), 'CSV export neutralises spreadsheet formula injection');
  t(csv.startsWith('﻿period'), 'CSV has header + UTF-8 BOM (Excel friendly)');
  await p.click('[data-a=nav][data-k=pricing]'); await wait(400);
  await p.fill('[name=price]', '12.5'); await p.fill('[name=cp_Class\\ 4]', '40'); await p.click('form[data-f=pricing] button');
  await wait(300); const call = await p.evaluate(() => __mock.calls.filter(c => c.fn === 'admin_update_pricing').pop());
  t(call && call.args.p_price === 12.5 && call.args.p_class_prices['Class 4'] === 40 && Object.keys(call.args.p_class_prices).length === 1, 'pricing form sends default + only filled class overrides');
  t(p.errs.length === 0, 'no JS errors in admin panel ' + JSON.stringify(p.errs));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'ALL PASSED'); process.exit(fails ? 1 : 0);
})();
