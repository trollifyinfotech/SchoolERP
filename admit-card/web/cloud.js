/* ==========================================================
   cloud.js – Supabase auth, data sync, subscriptions (Razorpay checkout), payment history, migration.
   Loaded BEFORE script.js. Security model: the browser only holds the anon key + the user's JWT.
   Entitlements, prices and payment verification are decided by the database / Edge Functions, never here.
   ========================================================== */
(() => {
'use strict';
const cfg = window.APP_CONFIG || {};
const LOCAL_KEY = 'schoolAdmitCardMaker.v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const A = window.AdmitCloud = { active: !!(cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY), pages: {}, after: {}, nav: [] };
if (!A.active) return;

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (s, r = document) => r.querySelector(s);
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const day = iso => { try { return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch (e) { return ''; } };
const app = () => window.__app;
const uuid = () => crypto.randomUUID();
const hhmm = t => t ? String(t).slice(0, 5) : '';
const nn = v => (v === '' || v === undefined) ? null : v;

let sb = null, SESSION = null, PROFILE = null, SCHOOL = null, HYDRATED = null;
const ST = { classes: [], pricing: null, subs: [], ent: [], pays: [], invoices: {}, loaded: false };
const synced = { students: new Map(), subjects: new Map(), exams: new Map(), tt: new Map(), school: '', settings: '', logo: '', sig: '' };
let syncTimer = null, syncing = null, dirty = false, syncErr = null;

/* ---------------------------------------------------------- helpers */
function setSyncBadge(state, msg) {
  let b = $('#syncBadge'); if (!b) return;
  b.className = 'sync ' + state; b.textContent = msg;
}
const fail = e => { const m = (e && (e.message || e.error_description)) || String(e); return m; };
async function must(p) { const r = await p; if (r.error) throw r.error; return r.data; }
async function fetchAll(build) {            // PostgREST caps at 1000 rows/request
  const out = []; for (let from = 0; ; from += 1000) { const d = await must(build().range(from, from + 999)); out.push(...d); if (d.length < 1000) break; }
  return out;
}
async function blobToDataURL(blob) { return new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(blob); }); }
async function dataURLToBlob(u) { return (await fetch(u)).blob(); }

/* ---------------------------------------------------------- mapping */
const mapStudentOut = (s, school) => ({ id: s.id, school_id: school, name: s.name, father_name: s.father || '', mother_name: s.mother || '', roll_no: s.roll || '', scholar_no: s.scholar || '', admission_no: s.admission || '', class_name: s.class, section: s.section || '', gender: s.gender || '', photo: s.photo || '' });
const mapStudentIn = r => ({ id: r.id, name: r.name, father: r.father_name, mother: r.mother_name, roll: r.roll_no, scholar: r.scholar_no, admission: r.admission_no, class: r.class_name, section: r.section, gender: r.gender, photo: r.photo, createdAt: r.created_at });
const mapSubjectOut = (s, school) => ({ id: s.id, school_id: school, name: s.name, classes: s.classes || [], sort_order: Number(s.order) || 1 });
const mapSubjectIn = r => ({ id: r.id, name: r.name, classes: r.classes || [], order: r.sort_order });
const mapExamOut = (e, school) => ({ id: e.id, school_id: school, name: e.name, session: e.session, class_name: e.class || 'All', start_date: nn(e.start), end_date: nn(e.end), time_from: nn(e.tfrom), time_to: nn(e.tto), reporting_time: nn(e.reporting), instructions: e.instructions || '', auto_sort: e.autoSort !== false });
const mapExamIn = (r, tts) => ({ id: r.id, name: r.name, session: r.session, class: r.class_name, start: r.start_date || '', end: r.end_date || '', tfrom: hhmm(r.time_from), tto: hhmm(r.time_to), reporting: hhmm(r.reporting_time), instructions: r.instructions, autoSort: r.auto_sort, timetable: tts.filter(t => t.examination_id === r.id).sort((a, b) => a.sort_order - b.sort_order).map(t => ({ id: t.id, subject: t.subject, date: t.exam_date || '', start: hhmm(t.start_time), end: hhmm(t.end_time) })) });
const mapTTOut = (t, i, exam, school) => ({ id: t.id, school_id: school, examination_id: exam, subject: t.subject, exam_date: nn(t.date), start_time: nn(t.start), end_time: nn(t.end), sort_order: i });
const settingsBlob = d => { const s = JSON.parse(JSON.stringify(d.settings || {})); delete s.principalSignature; return s; };

/* ---------------------------------------------------------- hydrate */
async function hydrate() {
  const school = SCHOOL.id;
  const [sRow, setRow, students, subjects, exams, tts, log, classes, pricing] = await Promise.all([
    must(sb.from('schools').select('*').eq('id', school).single()),
    must(sb.from('school_settings').select('settings').eq('school_id', school).maybeSingle()),
    fetchAll(() => sb.from('students').select('*').eq('school_id', school).order('created_at').order('id')),
    fetchAll(() => sb.from('subjects').select('*').eq('school_id', school).order('sort_order').order('id')),
    fetchAll(() => sb.from('examinations').select('*').eq('school_id', school).order('created_at').order('id')),
    fetchAll(() => sb.from('examination_timetables').select('*').eq('school_id', school).order('id')),
    fetchAll(() => sb.from('admit_card_log').select('id, examination_id, student_id, updated_at').eq('school_id', school).order('id')),
    must(sb.from('classes').select('name, sort_order').order('sort_order')),
    must(sb.from('pricing_settings').select('*').eq('id', 1).maybeSingle())
  ]);
  ST.classes = classes.map(c => c.name); ST.pricing = pricing;
  let logo = '', sig = '';
  const dl = async p => { if (!p) return ''; try { return await blobToDataURL(await must(sb.storage.from('school-assets').download(p))); } catch (e) { console.warn('asset', p, e); return ''; } };
  [logo, sig] = await Promise.all([dl(sRow.logo_path), dl(sRow.signature_path)]);
  const settings = (setRow && setRow.settings) || {};
  const data = {
    school: { name: sRow.name, address: sRow.address, dise: sRow.dise_code, phone: sRow.phone, email: sRow.email, website: sRow.website, recognition: sRow.recognition_no, logo },
    settings: { ...settings, principalSignature: sig },
    students: students.map(mapStudentIn), subjects: subjects.map(mapSubjectIn), exams: exams.map(r => mapExamIn(r, tts)),
    cardsLog: log.map(l => ({ id: l.id, examId: l.examination_id, studentId: l.student_id, at: l.updated_at }))
  };
  HYDRATED = data;
  snapshot(data, sRow);
  if (!data.subjects.length && !students.length && !exams.length) {      // brand-new school: seed default subjects (kept off the migrated data)
    data.subjects = ['Hindi', 'English', 'Mathematics', 'Science', 'Social Science', 'Sanskrit', 'Computer'].map((name, i) => ({ id: uuid(), name, classes: [], order: i + 1 }));
  }
}
function snapshot(d, sRow) {
  synced.students = new Map(d.students.map(s => [s.id, JSON.stringify(mapStudentOut(s, SCHOOL.id))]));
  synced.subjects = new Map(d.subjects.map(s => [s.id, JSON.stringify(mapSubjectOut(s, SCHOOL.id))]));
  synced.exams = new Map(d.exams.map(e => [e.id, JSON.stringify(mapExamOut(e, SCHOOL.id))]));
  synced.tt = new Map(d.exams.flatMap(e => e.timetable.map((t, i) => [t.id, JSON.stringify(mapTTOut(t, i, e.id, SCHOOL.id))])));
  synced.school = JSON.stringify(schoolRow(d));
  synced.settings = JSON.stringify(settingsBlob(d));
  synced.logo = d.school.logo || ''; synced.sig = d.settings.principalSignature || '';
}
const schoolRow = d => ({ name: d.school.name, address: d.school.address || '', dise_code: d.school.dise || '', phone: d.school.phone || '', email: d.school.email || '', website: d.school.website || '', recognition_no: d.school.recognition || '' });

/* ---------------------------------------------------------- sync (diff local DB -> tables) */
async function upsertRows(table, rows) { for (let i = 0; i < rows.length; i += 200) await must(sb.from(table).upsert(rows.slice(i, i + 200), { onConflict: 'id' })); }
async function deleteIds(table, ids) { for (let i = 0; i < ids.length; i += 100) await must(sb.from(table).delete().in('id', ids.slice(i, i + 100)).eq('school_id', SCHOOL.id)); }
function diff(map, rows) {
  const up = [], seen = new Set();
  for (const r of rows) { seen.add(r.id); const j = JSON.stringify(r); if (map.get(r.id) !== j) up.push([r, j]); }
  return { up, del: [...map.keys()].filter(k => !seen.has(k)) };
}
async function syncNow() {
  const D = app().DB, id = SCHOOL.id;
  const sRows = D.students.map(s => mapStudentOut(s, id)), bRows = D.subjects.map(s => mapSubjectOut(s, id)), eRows = D.exams.map(e => mapExamOut(e, id));
  const tRows = D.exams.flatMap(e => e.timetable.map((t, i) => mapTTOut(t, i, e.id, id)));
  const ds = diff(synced.students, sRows), db_ = diff(synced.subjects, bRows), de = diff(synced.exams, eRows), dt = diff(synced.tt, tRows);
  // order: exams first (timetables/admit logs reference them); deletes of exams cascade timetables
  if (de.up.length) { await upsertRows('examinations', de.up.map(x => x[0])); de.up.forEach(([r, j]) => synced.exams.set(r.id, j)); }
  if (dt.up.length) { await upsertRows('examination_timetables', dt.up.map(x => x[0])); dt.up.forEach(([r, j]) => synced.tt.set(r.id, j)); }
  if (db_.up.length) { await upsertRows('subjects', db_.up.map(x => x[0])); db_.up.forEach(([r, j]) => synced.subjects.set(r.id, j)); }
  if (ds.up.length) { await upsertRows('students', ds.up.map(x => x[0])); ds.up.forEach(([r, j]) => synced.students.set(r.id, j)); }
  if (dt.del.length) { await deleteIds('examination_timetables', dt.del); dt.del.forEach(k => synced.tt.delete(k)); }
  if (ds.del.length) { await deleteIds('students', ds.del); ds.del.forEach(k => synced.students.delete(k)); }
  if (db_.del.length) { await deleteIds('subjects', db_.del); db_.del.forEach(k => synced.subjects.delete(k)); }
  if (de.del.length) { await deleteIds('examinations', de.del); de.del.forEach(k => synced.exams.delete(k)); }

  // school profile + assets
  const patch = {};
  const sj = JSON.stringify(schoolRow(D)); if (sj !== synced.school && D.school.name.trim()) { Object.assign(patch, schoolRow(D)); }
  const asset = async (dataUrl, last, name) => {
    if ((dataUrl || '') === last) return undefined;
    const path = `${id}/${name}.png`;
    if (!dataUrl) { await sb.storage.from('school-assets').remove([path]); return null; }
    if (!/^data:image\//.test(dataUrl)) return undefined;
    await must(sb.storage.from('school-assets').upload(path, await dataURLToBlob(dataUrl), { upsert: true, contentType: 'image/png' }));
    return path;
  };
  const lp = await asset(D.school.logo, synced.logo, 'logo'); if (lp !== undefined) { patch.logo_path = lp; }
  const sp = await asset(D.settings.principalSignature, synced.sig, 'signature'); if (sp !== undefined) { patch.signature_path = sp; }
  if (Object.keys(patch).length) {
    await must(sb.from('schools').update(patch).eq('id', id));
    synced.school = sj; synced.logo = D.school.logo || ''; synced.sig = D.settings.principalSignature || '';
  }
  const stj = JSON.stringify(settingsBlob(D));
  if (stj !== synced.settings) { await must(sb.from('school_settings').upsert({ school_id: id, settings: settingsBlob(D) }, { onConflict: 'school_id' })); synced.settings = stj; }
}
async function flush() {
  clearTimeout(syncTimer); syncTimer = null;
  while (syncing) await syncing.catch(() => {});
  if (!dirty) return;
  dirty = false; setSyncBadge('busy', 'Saving…');
  syncing = syncNow().then(() => { syncErr = null; setSyncBadge(dirty ? 'busy' : 'ok', dirty ? 'Saving…' : 'All changes saved'); })
    .catch(e => { dirty = true; syncErr = fail(e); setSyncBadge('err', 'Not saved – click to retry'); app().toast('Could not save to the cloud: ' + syncErr, 'error'); throw e; })
    .finally(() => { syncing = null; });
  await syncing;
  if (dirty && !syncErr) return flush();
}
A.onSave = () => { dirty = true; setSyncBadge('busy', 'Saving…'); clearTimeout(syncTimer); syncTimer = setTimeout(() => flush().catch(() => {}), 700); };
A.initialData = () => HYDRATED;
window.addEventListener('beforeunload', e => { if (dirty || syncing) { e.preventDefault(); e.returnValue = ''; } });

/* ---------------------------------------------------------- id remap (restore / migration) */
A.remapIds = function (data) {
  const d = JSON.parse(JSON.stringify(data)); const m = new Map();
  const fix = id => { if (UUID_RE.test(id || '')) return id; if (!m.has(id)) m.set(id, uuid()); return m.get(id); };
  (d.students || []).forEach(s => { s.id = fix(s.id); });
  (d.subjects || []).forEach(s => { s.id = fix(s.id); });
  (d.exams || []).forEach(e => { e.id = fix(e.id); (e.timetable || []).forEach(t => { t.id = fix(t.id); }); });
  d.cardsLog = []; // generation history is owned by the server (admit_card_log)
  return d;
};

/* ---------------------------------------------------------- server entitlement check */
A.authorize = async function (ex, ids) {
  await flush();                                                   // exam + students must exist server-side
  const res = await sb.rpc('authorize_admit_cards', { p_exam: ex.id, p_student_ids: ids });
  if (res.error) {
    const m = res.error.message || '';
    app().toast(/NO_ACTIVE_SCHOOL/.test(m) ? 'Your school account is not active.' : 'Could not verify subscription: ' + m, 'error');
    return { allowed: [], blocked: [] };
  }
  const r = res.data, D = app().DB, at = new Date().toISOString();
  r.allowed_ids.forEach(sid => { const l = D.cardsLog.find(x => x.examId === ex.id && x.studentId === sid); if (l) l.at = at; else D.cardsLog.push({ id: uuid(), examId: ex.id, studentId: sid, at }); });
  return { allowed: r.allowed_ids, blocked: r.blocked || [], cardsLog: D.cardsLog };
};
A.showBlocked = function (ex, blocked, ok, total) {
  const rows = blocked.map(b => `<li><b>${esc(b.class_name)}</b> – ${b.count} student${b.count > 1 ? 's' : ''}</li>`).join('');
  app().openModal({ title: 'Subscription Required', size: 'sm',
    body: `<p style="margin-top:0">Admit cards for <b>${esc(ex.name)} (${esc(ex.session)})</b> need an active subscription for these classes:</p><ul>${rows}</ul>
      ${ok ? `<p class="muted">${ok} of ${total} selected card(s) are covered and were generated.</p>` : '<p class="muted">No admit card was generated.</p>'}
      <p class="small muted">Viewing and editing students and your school profile always stays available.</p>`,
    footer: `<button class="btn" data-act="closeModal">Close</button><button class="btn primary" data-act="cBuy" data-exam="${ex.id}" data-classes="${esc(blocked.map(b => b.class_name).join('|'))}">Buy subscription</button>` });
};
A.examDeleteWarning = id => {
  const n = ST.ent.filter(e => e.examination_id === id && new Date(e.expires_at) > new Date()).length;
  return n ? `<br><br><b style="color:#b91c1c">Warning:</b> this exam has ${n} paid class subscription(s). Deleting it will remove that access (the payment record and receipt are kept) and it cannot be restored.` : '';
};

/* ---------------------------------------------------------- billing data */
async function loadBilling() {
  const id = SCHOOL.id;
  const [subs, ent, pays, invs, pricing] = await Promise.all([
    must(sb.from('subscriptions').select('*').eq('school_id', id).order('created_at', { ascending: false })),
    must(sb.from('subscription_classes').select('*').eq('school_id', id).order('created_at', { ascending: false })),
    must(sb.from('payments').select('*').eq('school_id', id).order('created_at', { ascending: false })),
    must(sb.from('payment_invoices').select('id, payment_id, invoice_no').eq('school_id', id)),
    must(sb.from('pricing_settings').select('*').eq('id', 1).maybeSingle())
  ]);
  ST.subs = subs; ST.ent = ent; ST.pays = pays; ST.pricing = pricing; ST.invoices = Object.fromEntries(invs.map(i => [i.payment_id, i])); ST.loaded = true;
}
const entActive = e => e.status === 'active' && new Date(e.expires_at) > new Date();

/* ---------------------------------------------------------- AUTH UI */
function authShell(html) {
  let r = $('#authRoot'); if (!r) { r = document.createElement('div'); r.id = 'authRoot'; document.body.appendChild(r); }
  r.innerHTML = `<div class="auth-card split"><div class="auth-form">${html}</div><div class="auth-art"><p>Admit cards, ready in minutes.<small>Design, generate and print — for every class and exam.</small></p></div></div>`; document.body.classList.add('auth-open'); return r;
}
function authClose() { const r = $('#authRoot'); if (r) r.remove(); document.body.classList.remove('auth-open'); }
const field = (label, name, type = 'text', extra = '') => `<label class="f">${label}</label><input name="${name}" type="${type}" ${extra}>`;
function loginView(msg = '', kind = 'err') {
  const r = authShell(`<h2>Hello Again!</h2><p class="muted">Sign in to your school account</p>
    ${msg ? `<div class="hint ${kind === 'ok' ? '' : 'warn'}">${esc(msg)}</div>` : ''}
    <form id="fLogin">${field('Email', 'email', 'email', 'required autocomplete="username"')}${field('Password', 'password', 'password', 'required autocomplete="current-password"')}
    <button class="btn primary block" type="submit">Sign in</button></form>
    <p class="small" style="display:flex;justify-content:space-between"><a href="#" id="aForgot">Forgot password?</a><a href="#" id="aReg">Register a new school</a></p>`);
  $('#aForgot', r).onclick = e => { e.preventDefault(); forgotView(); }; $('#aReg', r).onclick = e => { e.preventDefault(); registerView(); };
  return new Promise(resolve => {
    $('#fLogin', r).onsubmit = async e => {
      e.preventDefault(); const f = e.target, b = $('button', f); b.disabled = true;
      const { error } = await sb.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
      b.disabled = false;
      if (error) return loginView(/confirm/i.test(error.message) ? 'Please confirm your email first (check your inbox).' : 'Invalid email or password.').then(resolve);
      resolve();
    };
  });
}
function registerView(msg = '') {
  const r = authShell(`<h2>Register your school</h2>${msg ? `<div class="hint warn">${esc(msg)}</div>` : ''}
    <form id="fReg">${field('School name *', 'school_name', 'text', 'required maxlength="200"')}${field('Address', 'school_address', 'text', 'maxlength="500"')}
    <div class="grid">${field('DISE / UDISE code', 'dise_code', 'text', 'maxlength="50"')}${field('Mobile *', 'mobile', 'tel', 'required pattern="[0-9+ ]{8,15}"')}</div>
    ${field('Principal name', 'principal_name', 'text', 'maxlength="120"')}${field('Email *', 'email', 'email', 'required autocomplete="username"')}
    <div class="grid">${field('Password * (min 8)', 'password', 'password', 'required minlength="8" autocomplete="new-password"')}${field('Confirm password *', 'password2', 'password', 'required minlength="8" autocomplete="new-password"')}</div>
    <button class="btn primary block" type="submit" style="margin-top:12px">Create account</button></form>
    <p class="small"><a href="#" id="aBack">Back to sign in</a></p>`);
  $('#aBack', r).onclick = e => { e.preventDefault(); A._resolveLogin(loginView()); };
  $('#fReg', r).onsubmit = async e => {
    e.preventDefault(); const f = e.target;
    if (f.password.value !== f.password2.value) return A._resolveLogin(registerView('Passwords do not match.'));
    const b = $('button', f); b.disabled = true;
    const { data, error } = await sb.auth.signUp({ email: f.email.value.trim(), password: f.password.value, options: { emailRedirectTo: location.origin + location.pathname,
      data: { school_name: f.school_name.value.trim(), school_address: f.school_address.value.trim(), dise_code: f.dise_code.value.trim(), principal_name: f.principal_name.value.trim(), mobile: f.mobile.value.trim() } } });
    b.disabled = false;
    if (error) return A._resolveLogin(registerView(error.message));
    if (!data.session) return A._resolveLogin(loginView('Account created. Please confirm your email, then sign in.', 'ok'));
    A._doneLogin && A._doneLogin();
  };
}
function forgotView(msg = '') {
  const r = authShell(`<h2>Reset password</h2><p class="muted">We will email you a reset link.</p>${msg ? `<div class="hint">${esc(msg)}</div>` : ''}
    <form id="fForgot">${field('Email', 'email', 'email', 'required')}<button class="btn primary block" type="submit">Send reset link</button></form><p class="small"><a href="#" id="aBack">Back to sign in</a></p>`);
  $('#aBack', r).onclick = e => { e.preventDefault(); A._resolveLogin(loginView()); };
  $('#fForgot', r).onsubmit = async e => {
    e.preventDefault(); const { error } = await sb.auth.resetPasswordForEmail(e.target.email.value.trim(), { redirectTo: location.origin + location.pathname });
    forgotView(error ? error.message : 'If that email is registered, a reset link has been sent.');
  };
}
function recoveryView() {
  const r = authShell(`<h2>Set a new password</h2><form id="fRec">${field('New password (min 8)', 'p1', 'password', 'required minlength="8"')}${field('Confirm password', 'p2', 'password', 'required minlength="8"')}<button class="btn primary block" type="submit" style="margin-top:12px">Update password</button></form>`);
  return new Promise(resolve => { $('#fRec', r).onsubmit = async e => {
    e.preventDefault(); const f = e.target; if (f.p1.value !== f.p2.value) return;
    const { error } = await sb.auth.updateUser({ password: f.p1.value }); if (error) return alert(error.message);
    resolve();
  }; });
}
function suspendedView(name) {
  authShell(`<h2>Account suspended</h2><div class="hint warn">The account for <b>${esc(name)}</b> has been suspended by the administrator. Please contact support.</div><button class="btn block" id="bOut">Sign out</button>`);
  $('#bOut').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  return new Promise(() => {});
}
A._resolveLogin = p => p;

/* ---------------------------------------------------------- boot */
A.boot = async function () {
  if (!window.supabase || !window.supabase.createClient) { document.body.innerHTML = '<div style="padding:30px;font-family:sans-serif">Supabase library failed to load. Check your internet connection and reload.</div>'; return new Promise(() => {}); }
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } });
  A.client = sb;
  let recovery = /type=recovery/.test(location.hash + location.search);
  sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') recovery = true; if (ev === 'SIGNED_OUT' && SESSION) location.reload(); });
  await new Promise(r => setTimeout(r, 50));
  let { data: { session } } = await sb.auth.getSession();
  if (recovery && session) { await recoveryView(); authClose(); history.replaceState(null, '', location.pathname); }
  while (!session) {
    await new Promise(resolve => { A._doneLogin = resolve; loginView().then(resolve); A._resolveLogin = p => { if (p && p.then) p.then(resolve); return p; }; });
    session = (await sb.auth.getSession()).data.session;
  }
  authClose(); SESSION = session;
  const { data: prof, error: pe } = await sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle();
  if (pe || !prof) { authShell('<h2>Profile not found</h2><p>Your account has no profile. Contact support.</p><button class="btn block" id="bOut">Sign out</button>'); $('#bOut').onclick = async () => { await sb.auth.signOut(); location.reload(); }; return new Promise(() => {}); }
  PROFILE = prof;
  if (prof.role === 'super_admin') { location.replace('admin.html'); return new Promise(() => {}); }
  const { data: school } = await sb.from('schools').select('id, name, status').eq('id', prof.school_id).maybeSingle();
  if (!school) { authShell('<h2>No school linked</h2><p>Your account is not linked to a school.</p>'); return new Promise(() => {}); }
  if (school.status !== 'active') return suspendedView(school.name);
  SCHOOL = school;
  A.school = school;
  await hydrate();
  loadBilling().catch(() => {});
  A.nav = [{ id: 'subscription', label: 'Subscription', icon: 'card' }, { id: 'payments', label: 'Payment History', icon: 'file' }];
  if (localHasData()) A.nav.push({ id: 'migrate', label: 'Import Local Data', icon: 'upload' });
  A.nav.push({ id: 'account', label: 'Account', icon: 'user' });
  const foot = $('.side-foot');
  if (foot) foot.innerHTML = `<div id="syncBadge" class="sync ok" data-act="cSyncRetry" title="Cloud sync status">All changes saved</div><div class="small" style="opacity:.8;margin:6px 0">${esc(session.user.email)}</div><button class="btn sm block" data-act="cLogout">Sign out</button>`;
};

/* ---------------------------------------------------------- Subscription page */
let subUI = { tab: 'buy', exam: '', sel: new Set(), quote: null, quoting: false, err: '', paying: false, session: '', msg: '' };
function examLabel(e) { return `${e.name} – ${e.session}${e.class === 'All' ? '' : ' (' + e.class + ')'}`; }
function classState(examId, cls) {
  const rows = ST.ent.filter(e => e.examination_id === examId && e.class_name === cls);
  const live = rows.find(entActive); if (live) return { s: 'active', exp: live.expires_at };
  const old = rows.find(e => e.status === 'expired' || (e.status === 'active')); if (old) return { s: 'expired', exp: old.expires_at };
  const other = rows.find(e => e.status === 'suspended' || e.status === 'cancelled'); if (other) return { s: other.status };
  return { s: 'none' };
}
A.pages.subscription = function () {
  const D = app().DB, pr = ST.pricing;
  const tabs = [['buy', 'Buy / Renew'], ['active', 'My Subscriptions'], ['history', 'Subscription History']];
  const sessions = [...new Set(D.exams.map(e => e.session))].sort();
  return `<div class="page-head"><h2>Subscription</h2></div>
  <div class="hint">${pr ? `Price: <b>${inr(pr.price_per_class)}</b> per class per examination${Number(pr.tax_percent) ? ` + ${pr.tax_percent}% ${esc(pr.tax_label)}` : ''}. Valid for <b>${pr.validity_days}</b> days from purchase.` : 'Loading pricing…'} You only pay for classes you select, and never twice for the same class + examination.</div>
  <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${subUI.tab === k ? 'on' : ''}" data-act="cTab" data-t="${k}">${l}</button>`).join('')}</div>
  <div id="subBody">${ST.loaded ? subBody(sessions) : '<div class="empty">Loading…</div>'}</div>`;
};
function subBody(sessions) {
  const D = app().DB;
  if (subUI.tab === 'active') {
    const live = ST.ent.filter(entActive);
    if (!live.length) return '<div class="empty">No active subscription yet. Choose an exam in “Buy / Renew”.</div>';
    const by = {}; live.forEach(e => { (by[e.examination_id] = by[e.examination_id] || []).push(e); });
    return `<div class="table-wrap"><table class="tbl"><thead><tr><th>Session</th><th>Examination</th><th>Classes</th><th>Valid until</th></tr></thead><tbody>${Object.entries(by).map(([ex, list]) => {
      const e = D.exams.find(x => x.id === ex); const first = list[0];
      return `<tr><td>${esc(first.session || (e && e.session) || '')}</td><td>${esc(e ? e.name : first.examination_name || 'Deleted exam')}</td><td>${list.sort((a, b) => ST.classes.indexOf(a.class_name) - ST.classes.indexOf(b.class_name)).map(c => `<span class="chip ok">${esc(c.class_name)}</span>`).join(' ')}</td><td>${day(list.map(l => l.expires_at).sort()[0])}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  if (subUI.tab === 'history') {
    if (!ST.subs.length) return '<div class="empty">No subscriptions yet.</div>';
    return `<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Session</th><th>Examination</th><th>Classes</th><th>Price/class</th><th>Total</th><th>Status</th><th>Expires</th></tr></thead><tbody>${ST.subs.map(s => {
      const cls = ST.ent.filter(e => e.subscription_id === s.id).map(e => e.class_name);
      const st = s.status === 'active' && new Date(s.expires_at) <= new Date() ? 'expired' : s.status;
      return `<tr><td>${day(s.created_at)}</td><td>${esc(s.session)}</td><td>${esc(s.examination_name)}</td><td>${cls.map(esc).join(', ')}</td><td>${inr(s.price_per_class)}</td><td>${inr(s.total_amount)}</td><td><span class="chip ${st === 'active' ? 'ok' : st === 'pending' ? 'warn' : 'bad'}">${esc(st)}</span></td><td>${s.expires_at ? day(s.expires_at) : '–'}</td></tr>`; }).join('')}</tbody></table></div>`;
  }
  // buy tab
  const exams = D.exams.filter(e => !subUI.session || e.session === subUI.session);
  const ex = D.exams.find(e => e.id === subUI.exam);
  const classes = ex ? (ex.class === 'All' ? ST.classes : [ex.class]) : [];
  const q = subUI.quote;
  return `<div class="panel"><div class="grid">
    <div><label class="f">Academic session</label><select data-change="cSession"><option value="">All sessions</option>${sessions.map(s => `<option ${s === subUI.session ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
    <div><label class="f">Examination</label><select data-change="cExam"><option value="">Select examination</option>${exams.map(e => `<option value="${e.id}" ${e.id === subUI.exam ? 'selected' : ''}>${esc(examLabel(e))}</option>`).join('')}</select></div></div>
    ${!D.exams.length ? '<div class="hint warn" style="margin-top:10px">Create an examination first (Exam Management).</div>' : ''}
    ${ex && ex.class !== 'All' ? `<div class="hint warn" style="margin-top:10px">This exam is set for <b>${esc(ex.class)} only</b>, so only that class can be bought. To buy several classes together, make the exam apply to all classes. <button class="btn sm" data-act="cExamAll">Make exam “All Classes”</button></div>` : ''}
    ${ex ? `<h3 style="margin:16px 0 6px">Select classes</h3><div class="cls-grid">${classes.map(c => { const st = classState(ex.id, c); const own = st.s === 'active';
      return `<label class="cls ${own ? 'owned' : ''}"><input type="checkbox" data-change="cCls" data-c="${esc(c)}" ${own ? 'disabled' : ''} ${subUI.sel.has(c) ? 'checked' : ''}> <b>${esc(c)}</b><span class="small muted">${own ? 'Active until ' + day(st.exp) : st.s === 'expired' ? 'Expired – renew' : st.s === 'suspended' || st.s === 'cancelled' ? st.s : 'Not purchased'}</span></label>`; }).join('')}</div>
    <div class="small" style="margin:8px 0"><a href="#" data-act="cAllCls">Select all unpurchased</a> · <a href="#" data-act="cNoCls">Clear</a></div>` : ''}
    <div id="quoteBox">${quoteHTML(q)}</div></div>`;
}
function quoteHTML(q) {
  if (subUI.err) return `<div class="hint warn">${esc(subUI.err)}</div>`;
  if (subUI.quoting) return '<div class="muted">Calculating price…</div>';
  if (!q) return subUI.sel.size ? '' : '<div class="muted small">Select the classes you want to unlock.</div>';
  return `<div class="quote"><table class="tbl"><tbody>
    ${q.lines.map(l => `<tr><td>${esc(l.class)}</td><td class="r">${inr(l.price)}</td></tr>`).join('')}
    <tr><td><b>Subtotal</b></td><td class="r">${inr(q.subtotal)}</td></tr>
    ${Number(q.tax_percent) ? `<tr><td>${esc(q.tax_label)} (${q.tax_percent}%)</td><td class="r">${inr(q.tax_amount)}</td></tr>` : ''}
    <tr class="tot"><td><b>Total payable</b></td><td class="r"><b>${inr(q.total)}</b></td></tr></tbody></table>
    ${q.already_owned.length ? `<div class="small muted">Already active (not charged again): ${q.already_owned.map(esc).join(', ')}</div>` : ''}
    <div class="small muted">Valid for ${q.validity_days} days from payment. The amount is calculated and locked by the server.</div>
    <button class="btn primary" data-act="cPay" ${subUI.paying ? 'disabled' : ''}>${subUI.paying ? 'Processing…' : 'Pay ' + inr(q.total) + ' securely'}</button></div>`;
}
async function refreshQuote() {
  subUI.quote = null; subUI.err = '';
  const box = $('#quoteBox');
  if (!subUI.exam || !subUI.sel.size) { if (box) box.innerHTML = quoteHTML(null); return; }
  subUI.quoting = true; if (box) box.innerHTML = quoteHTML(null);
  const mine = JSON.stringify([...subUI.sel]);
  const r = await sb.rpc('quote_subscription', { p_exam: subUI.exam, p_classes: [...subUI.sel] });
  if (JSON.stringify([...subUI.sel]) !== mine) return;           // selection changed while waiting
  subUI.quoting = false;
  if (r.error) { const m = r.error.message || ''; subUI.err = ({ ALREADY_PURCHASED: 'These classes are already active for this exam – nothing to buy.', PURCHASES_DISABLED: 'New purchases are currently disabled by the administrator.', EXAM_NOT_FOUND: 'Please wait a moment for your exam to finish saving, then try again.', NO_CLASSES: 'Select at least one class.', CLASS_NOT_IN_EXAM: 'That class is not part of this examination.' }[(m.match(/[A-Z_]{6,}/) || [''])[0]]) || m; }
  else subUI.quote = r.data;
  const b2 = $('#quoteBox'); if (b2) b2.innerHTML = quoteHTML(subUI.quote);
}
function rerenderSub() { const b = $('#subBody'); if (b) b.innerHTML = subBody([...new Set(app().DB.exams.map(e => e.session))].sort()); }
A.after.subscription = async () => { if (!ST.loaded) { await loadBilling().catch(e => app().toast(fail(e), 'error')); } rerenderSub(); if (subUI.exam) refreshQuote(); };

function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve();
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.onload = res; s.onerror = () => rej(new Error('Could not load Razorpay checkout. Check your internet connection.')); document.head.appendChild(s); });
}
async function fnCall(name, body) {
  const { data, error } = await sb.functions.invoke(name, { body });
  if (error) { let m = error.message; try { const j = await error.context.json(); m = j.message || j.error || m; } catch (e) { /* ignore */ } throw new Error(m); }
  if (data && data.error) throw new Error(data.message || data.error);
  return data;
}
async function pay() {
  if (subUI.paying || !subUI.quote) return;
  subUI.paying = true; $('#quoteBox').innerHTML = quoteHTML(subUI.quote);
  const done = () => { subUI.paying = false; const b = $('#quoteBox'); if (b) b.innerHTML = quoteHTML(subUI.quote); };
  try {
    await flush();
    const o = await fnCall('create-order', { examination_id: subUI.exam, classes: [...subUI.sel] });
    await loadRazorpay();
    const school = app().DB.school;
    await new Promise((resolve, reject) => {
      const rz = new window.Razorpay({
        key: o.key_id, amount: o.amount, currency: o.currency, order_id: o.order_id, name: school.name || 'School Admit Card Maker',
        description: `${o.quote.examination_name} ${o.quote.session} – ${o.quote.classes.join(', ')}`,
        prefill: { email: SESSION.user.email, contact: PROFILE.mobile || '' }, theme: { color: '#f7931e' },
        modal: { ondismiss: () => reject(new Error('Payment window closed. You have not been charged unless the bank debited you – if so, it will unlock automatically within a few minutes.')) },
        handler: async resp => {
          // the browser callback is NOT proof of payment – the server verifies signature + re-fetches payment from Razorpay
          try { const v = await fnCall('verify-payment', { razorpay_order_id: resp.razorpay_order_id, razorpay_payment_id: resp.razorpay_payment_id, razorpay_signature: resp.razorpay_signature }); resolve({ v, orderId: o.order_id }); }
          catch (e) { resolve({ err: e, orderId: o.order_id }); }
        }
      });
      rz.on('payment.failed', r => { reject(new Error((r.error && r.error.description) || 'Payment failed. Please try again.')); });
      rz.open();
    }).then(async r => {
      if (r.err) { await pollPayment(r.orderId, 6); }
      else if (r.v.status !== 'successful') { await pollPayment(r.orderId, 10); }
      await loadBilling();
      const p = ST.pays.find(x => x.razorpay_order_id === r.orderId);
      if (p && p.status === 'successful') { subUI.sel = new Set(); subUI.quote = null; subUI.tab = 'active'; app().render(); app().toast('Payment successful. Subscription activated.'); showInvoice(p.id); }
      else if (r.err && !(p && p.status === 'successful')) { app().toast(fail(r.err), 'error'); }
      else app().toast('Payment is being confirmed by the bank. It will activate automatically – check Payment History shortly.', 'warn');
    });
  } catch (e) { app().toast(fail(e), 'error'); }
  finally { done(); }
}
async function pollPayment(orderId, tries) {       // webhook may finish the job even if the browser flow broke
  for (let i = 0; i < tries; i++) { await new Promise(r => setTimeout(r, 3000)); const { data } = await sb.from('payments').select('status').eq('razorpay_order_id', orderId).maybeSingle(); if (data && (data.status === 'successful' || data.status === 'failed')) return; }
}

/* ---------------------------------------------------------- Payment History + invoice */
A.pages.payments = function () {
  return `<div class="page-head"><h2>Payment History</h2></div><div id="payBody">${ST.loaded ? payBody() : '<div class="empty">Loading…</div>'}</div>`;
};
function payBody() {
  if (!ST.pays.length) return '<div class="empty">No payments yet.</div>';
  return `<div class="table-wrap"><table class="tbl"><thead><tr><th>Date</th><th>Order / Payment ID</th><th>Examination</th><th>Amount</th><th>Method</th><th>Status</th><th></th></tr></thead><tbody>${ST.pays.map(p => {
    const sub = ST.subs.find(s => s.id === p.subscription_id); const inv = ST.invoices[p.id];
    return `<tr><td>${when(p.created_at)}</td><td class="small">${esc(p.razorpay_order_id)}<br>${esc(p.razorpay_payment_id || '–')}</td><td>${sub ? esc(sub.examination_name + ' ' + sub.session) : esc((p.payload && p.payload.examination_name) || '–')}</td><td>${inr(p.amount)}${Number(p.refunded_amount) ? `<br><span class="small muted">refunded ${inr(p.refunded_amount)}</span>` : ''}</td><td>${esc(p.method || '–')}</td><td><span class="chip ${p.status === 'successful' ? 'ok' : p.status === 'failed' ? 'bad' : 'warn'}">${esc(p.status)}</span></td><td>${inv ? `<button class="btn sm" data-act="cInvoice" data-id="${p.id}">Receipt</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
}
A.after.payments = async () => { await loadBilling().catch(e => app().toast(fail(e), 'error')); const b = $('#payBody'); if (b) b.innerHTML = payBody(); };
function invoiceHTML(inv) {
  const i = inv.issuer || {}, b = inv.billed_to || {};
  return `<div class="invoice"><div class="inv-head"><div><h2 style="margin:0">${esc(i.company_name || 'Payment Receipt')}</h2><div class="small">${esc(i.address || '')}${i.gstin ? '<br>GSTIN: ' + esc(i.gstin) : ''}${i.email ? '<br>' + esc(i.email) : ''}</div></div>
    <div class="r"><b>${esc(inv.invoice_no)}</b><br><span class="small">${day(inv.issued_at)}</span></div></div>
    <div class="small" style="margin:14px 0"><b>Billed to</b><br>${esc(b.name || '')}<br>${esc(b.address || '')}${b.dise_code ? '<br>DISE: ' + esc(b.dise_code) : ''}</div>
    <table class="tbl"><thead><tr><th>Description</th><th class="r">Amount</th></tr></thead><tbody>${(inv.line_items || []).map(l => `<tr><td>${esc(l.description)}</td><td class="r">${inr(l.amount)}</td></tr>`).join('')}
    <tr><td class="r">Subtotal</td><td class="r">${inr(inv.subtotal)}</td></tr>${Number(inv.tax_percent) ? `<tr><td class="r">${esc(inv.tax_label)} (${inv.tax_percent}%)</td><td class="r">${inr(inv.tax_amount)}</td></tr>` : ''}
    <tr class="tot"><td class="r"><b>Total paid</b></td><td class="r"><b>${inr(inv.total_amount)}</b></td></tr></tbody></table><p class="small muted" style="margin-top:14px">${esc(i.footer || '')}</p></div>`;
}
async function showInvoice(paymentId) {
  const { data, error } = await sb.from('payment_invoices').select('*').eq('payment_id', paymentId).maybeSingle();
  if (error || !data) return app().toast('Receipt not available yet.', 'error');
  const p = ST.pays.find(x => x.id === paymentId) || {};
  app().openModal({ title: 'Receipt', size: 'lg', body: invoiceHTML(data) + `<p class="small muted">Razorpay payment: ${esc(p.razorpay_payment_id || '')}</p>`, footer: `<button class="btn" data-act="closeModal">Close</button><button class="btn primary" data-act="cPrintInv">Print / Save PDF</button>` });
  A._inv = data;
}

/* ---------------------------------------------------------- Account + Migration pages */
A.pages.account = () => `<div class="page-head"><h2>Account</h2></div><div class="grid g2"><div class="panel"><h3>Login</h3><p>Signed in as <b>${esc(SESSION.user.email)}</b></p><button class="btn" data-act="cLogout">Sign out</button></div>
  <div class="panel"><h3>Change password</h3><form data-form="cPass"><label class="f">New password (min 8)</label><input name="p1" type="password" minlength="8" required autocomplete="new-password"><label class="f">Confirm</label><input name="p2" type="password" minlength="8" required autocomplete="new-password"><div style="margin-top:12px"><button class="btn primary" type="submit">Update password</button></div></form></div></div>`;
function localData() { try { const raw = localStorage.getItem(LOCAL_KEY); return raw ? JSON.parse(raw) : null; } catch (e) { return null; } }
function localHasData() { const d = localData(); return !!(d && ((d.students || []).length || (d.exams || []).length || (d.school && d.school.name))); }
A.pages.migrate = function () {
  const d = localData() || {};
  return `<div class="page-head"><h2>Import Local Data</h2></div><div class="panel"><p>Earlier you used this app without an account – your data is still stored in <b>this browser</b>:</p>
  <ul><li><b>${(d.students || []).length}</b> students</li><li><b>${(d.subjects || []).length}</b> subjects</li><li><b>${(d.exams || []).length}</b> exams (with timetables)</li><li>School profile${d.school && d.school.logo ? ', logo' : ''}${d.settings && d.settings.principalSignature ? ', signature' : ''}, card design &amp; settings</li></ul>
  <p class="muted">Importing <b>adds</b> these to your cloud account (nothing already in your account is deleted). Students with a scholar number that already exists are skipped. Your local copy stays untouched until you choose to delete it.</p>
  <button class="btn primary" data-act="cMigrate">Import into my account</button> <button class="btn outline-danger" data-act="cLocalClear">Delete the local copy</button></div>`;
};
async function migrate() {
  const D = app().DB, src = A.remapIds(localData() || {});
  const scholars = new Set(D.students.map(s => String(s.scholar || '').trim().toLowerCase()).filter(Boolean));
  let addS = 0, skip = 0;
  (src.students || []).forEach(s => { const k = String(s.scholar || '').trim().toLowerCase(); if (k && scholars.has(k)) { skip++; return; } if (k) scholars.add(k); D.students.push(s); addS++; });
  const names = new Set(D.subjects.map(s => String(s.name).trim().toLowerCase())); let addB = 0;
  (src.subjects || []).forEach(s => { const k = String(s.name).trim().toLowerCase(); if (!names.has(k)) { names.add(k); D.subjects.push(s); addB++; } });
  (src.exams || []).forEach(e => D.exams.push(e));
  if (!D.school.name || !D.school.address) Object.assign(D.school, Object.fromEntries(Object.entries(src.school || {}).filter(([k, v]) => v && !D.school[k])));
  if (src.settings) { const keep = { session: D.settings.session }; D.settings = { ...D.settings, ...src.settings, design: { ...D.settings.design, ...(src.settings.design || {}) } }; if (!src.settings.session) D.settings.session = keep.session; }
  app().DB = D;
  const wrap = A.onSave; wrap();
  try { await flush(); } catch (e) { return; }
  app().render(); app().toast(`Imported ${addS} students, ${(src.exams || []).length} exams, ${addB} subjects.${skip ? ' Skipped ' + skip + ' duplicate scholar numbers.' : ''}`);
}

/* ---------------------------------------------------------- actions (own delegated handlers) */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]'); if (!el) return; const a = el.dataset.act; if (!a.startsWith('c')) return;
  const h = {
    cLogout: async () => { try { await flush(); } catch (x) { if (!confirm('Some changes could not be saved. Sign out anyway?')) return; } await sb.auth.signOut(); location.reload(); },
    cSyncRetry: () => { if (syncErr) flush().catch(() => {}); },
    cTab: () => { subUI.tab = el.dataset.t; app().render(); },
    cAllCls: () => { e.preventDefault(); const ex = app().DB.exams.find(x => x.id === subUI.exam); if (!ex) return; (ex.class === 'All' ? ST.classes : [ex.class]).forEach(c => { if (classState(ex.id, c).s !== 'active') subUI.sel.add(c); }); rerenderSub(); refreshQuote(); },
    cNoCls: () => { e.preventDefault(); subUI.sel = new Set(); rerenderSub(); refreshQuote(); },
    cExamAll: () => { const ex = app().DB.exams.find(x => x.id === subUI.exam); if (!ex) return; ex.class = 'All'; subUI.sel = new Set(); A.onSave(); rerenderSub(); refreshQuote(); app().toast('Exam now applies to all classes. Select the classes you want.'); },
    cPay: pay,
    cInvoice: () => showInvoice(el.dataset.id),
    cBuy: () => { app().closeModal(); subUI.tab = 'buy'; subUI.exam = el.dataset.exam; subUI.sel = new Set((el.dataset.classes || '').split('|').filter(Boolean)); const ex = app().DB.exams.find(x => x.id === subUI.exam); subUI.session = ex ? ex.session : ''; app().go('subscription'); },
    cPrintInv: () => { const w = window.open('', '_blank'); if (!w) return app().toast('Allow pop-ups to print the receipt.', 'warn'); w.document.write(`<!doctype html><title>${esc(A._inv.invoice_no)}</title><style>body{font-family:Arial,sans-serif;padding:24px;max-width:760px;margin:auto}table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #ccc;padding:6px;text-align:left}.r{text-align:right}.inv-head{display:flex;justify-content:space-between}.small{font-size:12px;color:#444}</style>${invoiceHTML(A._inv)}<script>onload=()=>print()<\/script>`); w.document.close(); },
    cMigrate: () => migrate(),
    cLocalClear: async () => { if (await app().confirmBox({ title: 'Delete local copy', message: 'Delete the data stored in this browser? Make sure the import finished and your data is visible in your account.' })) { try { localStorage.removeItem(LOCAL_KEY); } catch (x) { /* ignore */ } A.nav = A.nav.filter(n => n.id !== 'migrate'); location.hash = '#dashboard'; location.reload(); } }
  }[a];
  if (h) { if (el.tagName === 'A') e.preventDefault(); h(); }
});
document.addEventListener('change', e => {
  const el = e.target.closest('[data-change]'); if (!el) return; const k = el.dataset.change;
  if (k === 'cSession') { subUI.session = el.value; const ex = app().DB.exams.find(x => x.id === subUI.exam); if (ex && el.value && ex.session !== el.value) { subUI.exam = ''; subUI.sel = new Set(); } rerenderSub(); }
  if (k === 'cExam') { subUI.exam = el.value; subUI.sel = new Set(); rerenderSub(); refreshQuote(); }
  if (k === 'cCls') { el.checked ? subUI.sel.add(el.dataset.c) : subUI.sel.delete(el.dataset.c); refreshQuote(); }
});
document.addEventListener('submit', async e => {
  const f = e.target; if (!f.dataset || f.dataset.form !== 'cPass') return; e.preventDefault();
  if (f.p1.value !== f.p2.value) return app().toast('Passwords do not match.', 'error');
  const { error } = await sb.auth.updateUser({ password: f.p1.value }); if (error) return app().toast(error.message, 'error'); f.reset(); app().toast('Password updated.');
});
A.flush = flush;
})();
