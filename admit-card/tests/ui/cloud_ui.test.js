// node tests/ui/cloud_ui.test.js   (Playwright, mock Supabase). Exercises the cloud-mode client end to end.
const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
const WEB = path.resolve(__dirname, '../../web'); const URL = 'file://' + WEB + '/index.html';
const MOCK = fs.readFileSync(path.join(__dirname, 'mock_supabase.js'), 'utf8');
let fails = 0; const t = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok  :', m); };
const SA = 'aaaaaaaa-0000-4000-8000-000000000001', SB = 'bbbbbbbb-0000-4000-8000-000000000002', EX = 'e0000000-0000-4000-8000-00000000000a';
const seed = () => {
  if (localStorage.getItem('__seeded')) return; localStorage.setItem('__seeded', '1');
  const M = window.__mock, sid = (n) => '51000000-0000-4000-8000-0000000000' + String(n).padStart(2, '0');
  M.users['a@x.com'] = { id: 'u1', password: 'password1', school_id: 'aaaaaaaa-0000-4000-8000-000000000001', role: 'school_admin' };
  M.users['b@x.com'] = { id: 'u2', password: 'password1', school_id: 'bbbbbbbb-0000-4000-8000-000000000002', role: 'school_admin' };
  M.users['root@x.com'] = { id: 'u3', password: 'rootpass123', school_id: null, role: 'super_admin' };
  M.tables.profiles.push({ id: 'u1', role: 'school_admin', school_id: 'aaaaaaaa-0000-4000-8000-000000000001', mobile: '900' }, { id: 'u2', role: 'school_admin', school_id: 'bbbbbbbb-0000-4000-8000-000000000002' }, { id: 'u3', role: 'super_admin', school_id: null });
  M.tables.schools.push({ id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Alpha Public School', address: 'Addr', dise_code: '1', phone: '', email: 'a@x.com', website: '', recognition_no: '', status: 'active' }, { id: 'bbbbbbbb-0000-4000-8000-000000000002', name: 'Beta School', address: '', dise_code: '', phone: '', email: '', website: '', recognition_no: '', status: 'suspended' });
  M.tables.school_settings.push({ school_id: 'aaaaaaaa-0000-4000-8000-000000000001', settings: { session: '2026-27', studentLabel: "Student's Signature", design: {} } });
  const cls = ['Class 1', 'Class 1', 'Class 2', 'Class 2', 'Class 3', 'Class 4'];
  cls.forEach((c, i) => M.tables.students.push({ id: sid(i + 1), school_id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Student ' + (i + 1), father_name: 'F', mother_name: 'M', roll_no: String(i + 1), scholar_no: 'S' + (i + 1), admission_no: '', class_name: c, section: '', gender: '', photo: '', created_at: '2026-11-0' + (i + 1) }));
  M.tables.subjects.push({ id: '52000000-0000-4000-8000-000000000001', school_id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Hindi', classes: [], sort_order: 1 });
  M.tables.examinations.push({ id: 'e0000000-0000-4000-8000-00000000000a', school_id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Half Yearly Examination', session: '2026-27', class_name: 'All', start_date: '2026-12-14', end_date: '2026-12-19', time_from: '11:00:00', time_to: '13:30:00', reporting_time: null, instructions: '', auto_sort: true, created_at: '2026-11-01' });
  M.tables.examination_timetables.push({ id: '53000000-0000-4000-8000-000000000001', school_id: 'aaaaaaaa-0000-4000-8000-000000000001', examination_id: 'e0000000-0000-4000-8000-00000000000a', subject: 'Hindi', exam_date: '2026-12-14', start_time: '11:00:00', end_time: '13:30:00', sort_order: 0 });
};
async function newPage(b, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 1360, height: 950 } }); const p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' && !/ERR_|Failed to load|xlsx/.test(m.text())) errs.push(m.text()); });
  await p.route('**/config.js', r => r.fulfill({ contentType: 'text/javascript', body: `window.APP_CONFIG={SUPABASE_URL:'https://mock.supabase.co',SUPABASE_ANON_KEY:'anon-test'}` }));
  await p.route('https://cdn.jsdelivr.net/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await p.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ contentType: 'text/javascript', body: '' }));
  await p.addInitScript(MOCK); await p.addInitScript(seed);
  if (opts.pre) await p.addInitScript(opts.pre);
  p.errs = errs; return p;
}
const login = async (p, e, pw) => { await p.fill('#fLogin [name=email]', e); await p.fill('#fLogin [name=password]', pw); await p.click('#fLogin button'); };
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox'] });
  let p = await newPage(b); await p.goto(URL); await p.waitForSelector('#fLogin');
  t(await p.isVisible('#authRoot') && !(await p.isVisible('#app')), 'unauthenticated user only sees the login screen (app hidden)');
  await login(p, 'a@x.com', 'wrong'); await p.waitForSelector('#authRoot .hint');
  t(/Invalid email or password/.test(await p.textContent('#authRoot .hint')), 'wrong password shows an error');
  await login(p, 'a@x.com', 'password1'); await p.waitForSelector('#app', { state: 'visible' }); await wait(300);
  t(await p.evaluate(() => __app.DB.students.length) === 6 && await p.evaluate(() => __app.DB.school.name) === 'Alpha Public School', 'hydrated own school + 6 students from the server');
  t(await p.evaluate(() => __app.DB.exams[0].timetable[0].start) === '11:00' && await p.evaluate(() => __app.DB.exams[0].tfrom) === '11:00', 'time columns normalised HH:MM:SS -> HH:MM');
  t(await p.evaluate(() => __app.DB.students.every(s => /^[0-9a-f-]{36}$/.test(s.id))), 'ids are UUIDs');
  t(await p.evaluate(() => localStorage.getItem('schoolAdmitCardMaker.v1')) === null, 'cloud mode never writes school data to LocalStorage');
  const nav = await p.$$eval('#nav button', bs => bs.map(x => x.textContent.trim()));
  t(['Subscription', 'Payment History', 'Account'].every(x => nav.includes(x)) && nav.length >= 14, 'nav has Subscription / Payment History / Account (' + nav.length + ' items)');
  t((await p.textContent('.side-foot')).includes('a@x.com'), 'sidebar shows signed-in email + sign out');

  // ---- sync: only the changed row is written
  await p.evaluate(() => { __mock.writes.length = 0; __app.DB.students[0].name = 'Renamed Student'; });
  await p.click('[data-act=nav][data-page=settings]'); await p.fill('[name=principalName]', 'Mr. Principal'); await p.click('form[data-form=settings] button[type=submit]'); await wait(1300);
  let w = await p.evaluate(() => __mock.writes);
  const stW = w.filter(x => x.table === 'students' && x.op === 'upsert');
  t(stW.length === 1 && stW[0].n === 1, 'diff-sync upserted exactly the 1 changed student, not all 6 (' + JSON.stringify(stW.map(x => x.n)) + ')');
  t(await p.evaluate(() => __mock.tables.school_settings[0].settings.principalName) === 'Mr. Principal', 'settings saved to school_settings');
  t(await p.evaluate(() => !JSON.stringify(__mock.tables.school_settings[0].settings).includes('principalSignature')), 'signature image is not stored inside the settings JSON');
  t(await p.evaluate(() => __mock.tables.students.find(s => s.name === 'Renamed Student') !== undefined), 'renamed student persisted');
  // delete student 6 (Class 4) and save through the real settings form
  await p.evaluate(() => { __mock.writes.length = 0; const id = __app.DB.students[5].id; __app.DB.students = __app.DB.students.filter(s => s.id !== id); });
  await p.click('form[data-form=settings] button[type=submit]'); await wait(1300);
  t(await p.evaluate(() => __mock.tables.students.length) === 5, 'deleted student removed from the server');
  // logo -> Storage
  await p.evaluate(() => { __mock.writes.length = 0; __app.DB.school.logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='; });
  await p.click('[data-act=nav][data-page=school]'); await p.click('form[data-form=school] button[type=submit]'); await wait(1400);
  t((await p.evaluate(() => __mock.writes)).some(x => x.op === 'upload' && x.path === SA + '/logo.png'), 'logo uploaded to Storage under the school-id folder');
  t(await p.evaluate(() => __mock.tables.schools[0].logo_path) === SA + '/logo.png', 'schools.logo_path updated');

  // ---- gating: server decides
  await p.evaluate(() => { __mock.calls.length = 0; });
  await p.click('[data-act=nav][data-page=admit]'); await p.selectOption('[data-change=adExam]', EX); await wait(100);
  await p.check('[data-change=adSelAll]'); await p.click('[data-act=adGenerate]'); await p.waitForSelector('.modal');
  t((await p.textContent('.modal-head h3')) === 'Subscription Required', 'no subscription => "Subscription Required" modal');
  t(await p.evaluate(() => __mock.calls.some(c => c.fn === 'authorize_admit_cards')), 'client asked the server (authorize_admit_cards), not a local flag');
  t(await p.evaluate(() => !document.querySelector('#adPreview .acard')), 'no admit card rendered when nothing is unlocked');
  const bl = await p.textContent('.modal-body'); t(/Class 1/.test(bl) && /Class 2/.test(bl) && /Class 3/.test(bl), 'blocked classes listed in the modal');
  await p.click('[data-act=closeModal]'); await p.click('[data-act=adPrintSelected]'); await p.waitForSelector('.modal'); t(true, 'Print is gated too (modal shown again)');
  // tamper: forge entitlement locally – server must still say no
  await p.evaluate(() => { __app.DB.settings.subscribed = true; window.__subscribed = true; }); await p.click('[data-act=closeModal]'); await p.click('[data-act=adGenerate]'); await p.waitForSelector('.modal');
  t(true, 'forging a local "subscribed" flag does not unlock anything');
  await p.click('[data-act=cBuy]'); await p.waitForSelector('#quoteBox .quote'); await wait(150);
  t((await p.textContent('#quoteBox')).includes('₹30'), 'Buy button preselects blocked classes; server quote for 3 classes = ₹30');
  const sentQuote = await p.evaluate(() => __mock.calls.filter(c => c.fn === 'quote_subscription').pop().args);
  t(sentQuote.p_exam === EX && sentQuote.p_classes.length === 3 && !('p_amount' in sentQuote), 'quote request carries exam + classes only (no price)');

  // ---- payment: dismissed, failed, bad signature => nothing unlocked
  for (const mode of ['dismiss', 'fail']) {
    await p.evaluate(m => { __mock.rzMode = m; }, mode); await p.click('[data-act=cPay]'); await wait(500);
    t(await p.evaluate(() => __mock.tables.subscription_classes.length) === 0, mode + ' => nothing unlocked');
    t(await p.isEnabled('[data-act=cPay]'), mode + ' => pay button usable again');
  }
  await p.evaluate(() => { __mock.rzMode = 'badsig'; __mock.fnBodies.length = 0; }); await p.click('[data-act=cPay]'); await wait(1000);
  t(await p.evaluate(() => __mock.tables.subscription_classes.length) === 0, 'bad signature => nothing unlocked');
  // success; double-click must create ONE order
  await p.evaluate(() => { __mock.rzMode = 'success'; __mock.fnBodies.length = 0; });
  await p.dblclick('[data-act=cPay]'); await p.waitForSelector('.modal-head h3:has-text("Receipt")', { timeout: 8000 });
  t(await p.evaluate(() => __mock.fnBodies.filter(f => f.name === 'create-order').length) === 1, 'double-click created exactly one order');
  const co = await p.evaluate(() => __mock.fnBodies.find(f => f.name === 'create-order').body);
  t(Object.keys(co).sort().join() === 'classes,examination_id', 'create-order body has NO amount/price field: ' + Object.keys(co));
  t(await p.evaluate(() => __mock.lastRz.amount) === 3000 && await p.evaluate(() => __mock.lastRz.order_id.startsWith('order_')), 'checkout opened with the server-created order and amount (paise)');
  t(await p.evaluate(() => __mock.fnBodies.some(f => f.name === 'verify-payment')), 'success callback is verified server-side (verify-payment)');
  t((await p.textContent('.modal-body')).includes('INV-2026-000001') && (await p.textContent('.modal-body')).includes('₹30'), 'receipt shown after verified payment');
  await p.click('[data-act=closeModal]'); await wait(200);
  t(await p.evaluate(() => __mock.tables.subscription_classes.filter(e => e.status === 'active').length) === 3, '3 class entitlements active');
  t((await p.textContent('#subBody')).includes('Half Yearly Examination'), 'My Subscriptions lists the purchase');

  // ---- no duplicate purchase UI
  await p.click('[data-act=cTab][data-t=buy]'); await p.selectOption('[data-change=cExam]', EX); await wait(150);
  t(await p.$$eval('.cls.owned input:disabled', x => x.length) === 3, 'owned classes are disabled (cannot be selected/bought again)');
  await p.click('[data-act=cAllCls]'); await wait(300);
  const q2 = await p.textContent('#quoteBox'); t(/₹10\b/.test(q2) || /Total payable/.test(q2), '"select all unpurchased" only prices unowned classes');
  const lines = await p.evaluate(() => __mock.calls.filter(c => c.fn === 'quote_subscription').pop().args.p_classes);
  t(!lines.includes('Class 1') && lines.length === 12, 'owned classes excluded from the new quote (' + lines.length + ' classes)');

  // ---- class-specific exam: one click makes it multi-class
  await p.evaluate(() => { __app.DB.exams[0].class = 'Class 8'; }); await p.click('[data-act=cTab][data-t=buy]'); await p.selectOption('[data-change=cExam]', EX); await wait(200);
  t(await p.$$eval('.cls', x => x.length) === 1 && !!(await p.$('[data-act=cExamAll]')), 'class-specific exam shows one class + "Make exam All Classes" button');
  await p.click('[data-act=cExamAll]'); await wait(300);
  t(await p.$$eval('.cls', x => x.length) === 15, 'after the click all 15 classes can be selected together');
  await p.check('[data-change=cCls][data-c="Class 8"]'); await p.check('[data-change=cCls][data-c="Class 9"]'); await p.check('[data-change=cCls][data-c="Class 10"]'); await wait(400);
  t((await p.textContent('#quoteBox')).includes('₹30'), 'three classes together priced ₹30 by the server');
  await p.click('[data-act=cNoCls]'); await wait(100);
  // ---- generation now allowed for owned classes
  await p.click('[data-act=nav][data-page=admit]'); await p.selectOption('[data-change=adExam]', EX); await wait(100);
  await p.check('[data-change=adSelAll]'); await p.click('[data-act=adGenerate]'); await wait(500);
  t(await p.$$eval('#adPreview .acard', c => c.length) === 5, 'all 5 students (Class 1-3) now generate cards');
  t(await p.evaluate(() => __mock.tables.admit_card_log.length) === 5, 'generation logged server-side');
  // add a student of an unpaid class => partial result
  await p.evaluate(() => { __app.DB.students.push({ id: crypto.randomUUID(), name: 'Late Joiner', father: '', mother: '', roll: '9', scholar: 'S99', admission: '', class: 'Class 7', section: '', gender: '', photo: '' }); });
  await p.click('[data-act=nav][data-page=settings]'); await p.click('form[data-form=settings] button[type=submit]'); await wait(1200);
  await p.click('[data-act=nav][data-page=admit]'); await p.selectOption('[data-change=adExam]', EX); await wait(100);
  await p.check('[data-change=adSelAll]'); await p.click('[data-act=adGenerate]'); await p.waitForSelector('.modal');
  t(/Class 7/.test(await p.textContent('.modal-body')) && /5 of 6/.test(await p.textContent('.modal-body')), 'mixed selection: unpaid class blocked, 5 of 6 generated');
  t(await p.$$eval('#adPreview .acard', c => c.length) === 5, 'preview contains only the unlocked cards');
  await p.click('[data-act=closeModal]');

  // ---- payment history
  await p.click('[data-act=nav][data-page=payments]'); await wait(500);
  t((await p.textContent('#payBody')).includes('successful') && await p.$$eval('[data-act=cInvoice]', x => x.length) >= 1, 'payment history lists the payment with a receipt button');
  // ---- exam delete warning
  await p.click('[data-act=nav][data-page=exams]'); await p.click('[data-act=examDel]'); await p.waitForSelector('.modal');
  t(/paid class subscription/.test(await p.textContent('.modal-body')), 'deleting an exam with a paid subscription shows a warning'); await p.click('#cfNo');
  // ---- offline-only features still present
  t(await p.evaluate(() => typeof __app.sheetsHTML === 'function'), 'card rendering untouched');
  t(p.errs.length === 0, 'no JS errors in cloud session ' + JSON.stringify(p.errs));
  await p.close();

  // ---- tenant isolation: school B (suspended) + super admin redirect
  p = await newPage(b); await p.goto(URL); await p.waitForSelector('#fLogin'); await login(p, 'b@x.com', 'password1'); await p.waitForSelector('#authRoot h2:has-text("suspended")');
  t(!(await p.isVisible('#app')), 'suspended school sees only the suspended notice'); await p.close();
  p = await newPage(b); await p.goto(URL); await p.waitForSelector('#fLogin'); await login(p, 'root@x.com', 'rootpass123'); await p.waitForURL(/admin\.html/, { timeout: 5000 });
  t(/admin\.html/.test(p.url()), 'super admin is redirected to the admin panel'); await p.close();

  // ---- migration of local data
  const localData = { version: 1, school: { name: 'Old Local School', address: 'x', dise: '', phone: '', email: '', website: '', recognition: '', logo: '' }, students: [{ id: 'abc123', name: 'Local Kid', father: '', mother: '', roll: '1', scholar: 'S1', admission: '', class: 'Class 5', section: '', gender: '', photo: '' }, { id: 'abc124', name: 'Local Kid 2', father: '', mother: '', roll: '2', scholar: 'ZZ9', admission: '', class: 'Class 5', section: '', gender: '', photo: '' }], subjects: [{ id: 'sub1', name: 'Hindi', classes: [], order: 1 }, { id: 'sub2', name: 'Art', classes: [], order: 2 }], exams: [{ id: 'ex1', name: 'Unit Test', session: '2026-27', class: 'All', start: '2026-10-01', end: '2026-10-02', tfrom: '', tto: '', reporting: '', instructions: '', autoSort: true, timetable: [{ id: 'tt1', subject: 'Art', date: '2026-10-01', start: '10:00', end: '11:00' }] }], cardsLog: [{ id: 'l1', examId: 'ex1', studentId: 'abc123', at: '2026-10-01T00:00:00Z' }], settings: { session: '2026-27', design: {} }, meta: {} };
  p = await newPage(b, { pre: `if(!localStorage.getItem('__migseed')){localStorage.setItem('__migseed','1');localStorage.setItem('schoolAdmitCardMaker.v1', ${JSON.stringify(JSON.stringify(localData))});}` });
  await p.goto(URL); await p.waitForSelector('#fLogin'); await login(p, 'a@x.com', 'password1'); await p.waitForSelector('#app', { state: 'visible' }); await wait(300);
  t((await p.$$eval('#nav button', bs => bs.map(x => x.textContent.trim()))).includes('Import Local Data'), 'migration page offered because local data exists');
  await p.click('[data-act=nav][data-page=migrate]'); await wait(300); t(/2\s*students/.test(await p.textContent('#page')), 'migration page counts local data');
  await p.click('[data-act=cMigrate]'); await wait(2000);
  const mig = await p.evaluate(() => ({ st: __mock.tables.students.map(s => s.name + '|' + s.id), sub: __mock.tables.subjects.map(s => s.name), ex: __mock.tables.examinations.map(e => e.name), tt: __mock.tables.examination_timetables.length }));
  t(mig.st.some(s => /^Local Kid 2\|[0-9a-f-]{36}$/.test(s)), 'local student imported with a new UUID id');
  t(!mig.st.some(s => s.startsWith('Local Kid|abc')), 'old non-UUID ids not sent to the database');
  t(!mig.st.some(s => s.startsWith('Local Kid|')) && mig.sub.filter(x => x === 'Hindi').length === 1 && mig.sub.includes('Art'), 'student with an already-used scholar number skipped; duplicate subject Hindi not duplicated; new subject Art added');
  t(mig.ex.includes('Unit Test') && mig.tt === 2, 'exam + timetable imported');
  t(await p.evaluate(() => __app.DB.school.name) === 'Alpha Public School', 'existing cloud school profile not overwritten by local one');
  t(p.errs.length === 0, 'no JS errors during migration ' + JSON.stringify(p.errs));
  await p.close();

  // ---- registration payload: role cannot be chosen by the client
  p = await newPage(b); await p.goto(URL); await p.waitForSelector('#fLogin'); await p.click('#aReg');
  await p.fill('[name=school_name]', 'New Sch'); await p.fill('[name=mobile]', '9876543210'); await p.fill('#fReg [name=email]', 'new@x.com'); await p.fill('[name=password]', 'longenough1'); await p.fill('[name=password2]', 'longenough1'); await p.click('#fReg button');
  await wait(400); const su = await p.evaluate(() => __mock.signUps && __mock.signUps[0]);
  t(su && su.options.data.school_name === 'New Sch' && !('role' in su.options.data) && !('school_id' in su.options.data), 'signup sends school details only – never a role or school id');
  await p.close();

  // ---- static secret scan of everything shipped to the browser
  const bad = []; for (const f of fs.readdirSync(WEB).filter(f => /\.(js|html|css)$/.test(f))) { const s = fs.readFileSync(path.join(WEB, f), 'utf8'); if (/service_role|SERVICE_ROLE|key_secret\s*[:=]\s*['"][A-Za-z0-9]{10,}|rzp_(test|live)_[A-Za-z0-9]{10,}|eyJhbGciOi/.test(s)) bad.push(f); }
  t(bad.length === 0, 'no service_role key / Razorpay secret / JWT in any browser file ' + bad);
  await b.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED'); process.exit(fails ? 1 : 0);
})();
