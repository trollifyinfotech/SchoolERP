/* Super Admin panel. Every data call is an RPC that re-checks super_admin on the SERVER (_require_admin);
   hiding this page from other users is cosmetic only – the database enforces access. */
(() => {
'use strict';
const cfg = window.APP_CONFIG || {};
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const when = iso => { try { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const day = iso => iso ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '–';
const CLASSES = ['Nursery', 'LKG', 'UKG', ...Array.from({ length: 12 }, (_, i) => 'Class ' + (i + 1))];
const PAGES = [['dashboard', 'Dashboard'], ['schools', 'Schools'], ['subs', 'Subscriptions'], ['payments', 'Payments'], ['pricing', 'Pricing Settings'], ['razorpay', 'Razorpay Settings'], ['reports', 'Reports'], ['logs', 'Activity Logs'], ['settings', 'Settings']];
let sb, me;
const S = { schools: { q: '', st: '' }, subs: { status: '', q: '', off: 0 }, pays: { status: '', q: '', from: '', to: '', off: 0 }, logs: { q: '', off: 0 }, rep: { kind: 'daily_revenue', from: '', to: '', rows: null } };
const LIM = 25;

function toast(msg, type = 'ok') { const el = document.createElement('div'); el.className = 'toast ' + (type === 'ok' ? '' : 'error'); el.textContent = msg; $('#toasts').appendChild(el); setTimeout(() => el.remove(), type === 'ok' ? 3500 : 7000); }
function modal(title, body, footer = '') { $('#modalRoot').innerHTML = `<div class="modal-backdrop"><div class="modal lg"><div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-a="close">✕</button></div><div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div></div>`; }
const closeModal = () => { $('#modalRoot').innerHTML = ''; };
const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) { const m = error.message || ''; throw new Error(/FORBIDDEN/.test(m) ? 'Not allowed (super admin only).' : m); } return data; };
const guard = fn => async (...a) => { try { await fn(...a); } catch (e) { toast(e.message || String(e), 'err'); } };
async function fn(name, body) { const { data, error } = await sb.functions.invoke(name, { body }); if (error) { let m = error.message; try { const j = await error.context.json(); m = j.message || j.error || m; } catch (e) { /* */ } throw new Error(m); } if (data && data.error) throw new Error(data.message || data.error); return data; }

/* ---------- export ---------- */
function toTable(rows) { const cols = [...new Set(rows.flatMap(r => Object.keys(r)))]; return { cols, data: rows.map(r => cols.map(c => r[c] ?? '')) }; }
function csvCell(v) { let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }   // neutralises spreadsheet formula injection
function dl(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 400); }
function exportCSV(rows, name) { const { cols, data } = toTable(rows); dl(new Blob(['﻿' + [cols, ...data].map(r => r.map(csvCell).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' }), name + '.csv'); }
async function exportXLSX(rows, name) {
  if (!window.XLSX) await new Promise(r => { const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js'; s.onload = r; s.onerror = r; document.head.appendChild(s); });
  if (!window.XLSX) return toast('Excel library not available offline – use CSV, or place xlsx.full.min.js in /lib.', 'err');
  const { cols, data } = toTable(rows); const ws = XLSX.utils.aoa_to_sheet([cols, ...data]); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Report'); XLSX.writeFile(wb, name + '.xlsx');
}

/* ---------- auth ---------- */
function authCard(html) { let r = $('#authRoot'); if (!r) { r = document.createElement('div'); r.id = 'authRoot'; document.body.appendChild(r); } r.innerHTML = `<div class="auth-card split"><div class="auth-form">${html}</div><div class="auth-art"><p>Admit cards, ready in minutes.<small>Design, generate and print — for every class and exam.</small></p></div></div>`; return r; }
function login(msg) {
  const r = authCard(`<h2>Hello Again!</h2><p class="muted">Sign in with your administrator account</p>${msg ? `<div class="hint warn">${esc(msg)}</div>` : ''}<form><label class="f">Email</label><input name="e" type="email" required><label class="f">Password</label><input name="p" type="password" required><button class="btn primary block" type="submit">Sign in</button></form>`);
  return new Promise(res => { $('form', r).onsubmit = async ev => { ev.preventDefault(); const f = ev.target; const { error } = await sb.auth.signInWithPassword({ email: f.e.value.trim(), password: f.p.value }); if (error) return res(login('Invalid email or password.')); res(); }; });
}

/* ---------- pages ---------- */
const table = (cols, rows) => `<div class="table-wrap"><table class="tbl"><thead><tr>${cols.map(c => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr><td colspan="${cols.length}" class="muted">No records.</td></tr>`}</tbody></table></div>`;
const chip = s => `<span class="chip ${['active', 'successful'].includes(s) ? 'ok' : ['pending', 'created', 'partially_refunded'].includes(s) ? 'warn' : 'bad'}">${esc(s)}</span>`;
const pager = (t, off, k) => `<div class="pager"><button class="btn sm" data-a="pg" data-k="${k}" data-d="-1" ${off <= 0 ? 'disabled' : ''}>‹ Prev</button><span class="small">${t ? off + 1 : 0}–${Math.min(off + LIM, t)} of ${t}</span><button class="btn sm" data-a="pg" data-k="${k}" data-d="1" ${off + LIM >= t ? 'disabled' : ''}>Next ›</button></div>`;
let cur = 'dashboard';
const render = guard(async () => {
  cur = (location.hash || '#dashboard').slice(1); if (!PAGES.some(p => p[0] === cur)) cur = 'dashboard';
  $('#pageTitle').textContent = PAGES.find(p => p[0] === cur)[1];
  $('#nav').innerHTML = PAGES.map(([k, l]) => `<button data-a="nav" data-k="${k}" class="${k === cur ? 'active' : ''}"><span>${l}</span></button>`).join('');
  $('#page').innerHTML = '<div class="empty">Loading…</div>';
  $('#page').innerHTML = await ({ dashboard, schools, subs, payments, pricing, razorpay, reports, logs, settings })[cur]();
  if (cur === 'razorpay') loadRz();
});

async function dashboard() {
  const d = await rpc('admin_dashboard_stats'); const mx = Math.max(1, ...d.series.map(x => Number(x.amount)));
  const k = (v, l) => `<div class="kpi"><b>${v}</b><span>${l}</span></div>`;
  return `<div class="kpis">${k(d.total_schools, 'Total schools')}${k(d.active_schools, 'Active schools')}${k(d.suspended_schools, 'Suspended')}${k(inr(d.total_revenue), 'Total revenue (net of refunds)')}${k(inr(d.revenue_today), 'Today')}${k(inr(d.revenue_month), 'This month')}${k(d.active_subscriptions, 'Active subscriptions')}${k(d.expired_subscriptions, 'Expired subscriptions')}${k(d.successful_payments, 'Successful payments')}${k(d.pending_payments, 'Pending payments')}${k(d.failed_payments, 'Failed payments')}${k(d.refunded_payments, 'Refunded')}</div>
  <h3>Revenue – last 30 days</h3><div class="bars">${d.series.map(x => `<i title="${x.day}: ${inr(x.amount)}" style="height:${Math.round(Number(x.amount) / mx * 100)}%"></i>`).join('')}</div>`;
}
async function schools() {
  const all = await rpc('admin_schools'); const q = S.schools.q.toLowerCase();
  const rows = all.filter(s => (!S.schools.st || s.status === S.schools.st) && (!q || [s.name, s.email, s.mobile, s.dise_code, s.principal_name].some(v => String(v || '').toLowerCase().includes(q))));
  return `<div class="filters"><div><label class="f">Search</label><input id="fq" value="${esc(S.schools.q)}" placeholder="Name, email, mobile, DISE"></div><div><label class="f">Status</label><select id="fst"><option value="">All</option><option ${S.schools.st === 'active' ? 'selected' : ''}>active</option><option ${S.schools.st === 'suspended' ? 'selected' : ''}>suspended</option></select></div><button class="btn" data-a="schoolFilter">Filter</button><button class="btn" data-a="schoolCsv">CSV</button></div>
  ${table(['School', 'Contact', 'Students', 'Exams', 'Active classes', 'Paid', 'Registered', 'Status', ''], rows.map(s => `<tr><td><b>${esc(s.name)}</b><br><span class="small muted">DISE ${esc(s.dise_code || '–')}</span></td><td class="small">${esc(s.email)}<br>${esc(s.mobile)}</td><td>${s.students}</td><td>${s.examinations}</td><td>${s.active_classes}</td><td>${inr(s.total_paid)}</td><td>${day(s.created_at)}</td><td>${chip(s.status)}</td>
    <td><button class="btn sm sbtn" data-a="schoolView" data-id="${s.id}">View</button><button class="btn sm sbtn" data-a="schoolGrant" data-id="${s.id}" data-n="${esc(s.name)}">Grant</button><button class="btn sm sbtn" data-a="schoolToggle" data-id="${s.id}" data-st="${s.status === 'active' ? 'suspended' : 'active'}">${s.status === 'active' ? 'Suspend' : 'Activate'}</button><button class="btn sm outline-danger" data-a="schoolDel" data-id="${s.id}" data-n="${esc(s.name)}">Delete</button></td></tr>`))}`;
}
async function subs() {
  const r = await rpc('admin_subscriptions', { p_status: S.subs.status || null, p_search: S.subs.q || null, p_limit: LIM, p_offset: S.subs.off });
  return `<div class="filters"><div><label class="f">Status</label><select id="fst">${['', 'active', 'expired', 'cancelled', 'suspended', 'pending'].map(v => `<option ${S.subs.status === v ? 'selected' : ''} value="${v}">${v || 'All'}</option>`).join('')}</select></div><div><label class="f">Search</label><input id="fq" value="${esc(S.subs.q)}" placeholder="School / exam / session"></div><button class="btn" data-a="subFilter">Filter</button></div>
  ${table(['School', 'Session / Exam', 'Classes', 'Source', 'Total', 'Purchased', 'Expires', 'Status', ''], r.rows.map(s => `<tr><td>${esc(s.school_name || '(deleted)')}</td><td>${esc(s.session)}<br><span class="small">${esc(s.examination_name)}</span></td><td class="small">${(s.classes || []).map(esc).join(', ')}</td><td>${esc(s.source)}</td><td>${inr(s.total_amount)}</td><td>${day(s.purchased_at || s.created_at)}</td><td>${day(s.expires_at)}</td><td>${chip(s.status)}</td>
    <td>${['active', 'expired'].includes(s.status) ? `<button class="btn sm sbtn" data-a="subExtend" data-id="${s.id}">Extend</button>` : ''}${s.status === 'active' ? `<button class="btn sm sbtn" data-a="subSet" data-id="${s.id}" data-st="suspended">Suspend</button>` : ''}${s.status === 'suspended' ? `<button class="btn sm sbtn" data-a="subSet" data-id="${s.id}" data-st="active">Resume</button>` : ''}${['active', 'suspended'].includes(s.status) ? `<button class="btn sm outline-danger" data-a="subSet" data-id="${s.id}" data-st="cancelled">Cancel</button>` : ''}</td></tr>`))}${pager(r.total, S.subs.off, 'subs')}`;
}
async function payments() {
  const P = S.pays; const r = await rpc('admin_payments', { p_status: P.status || null, p_search: P.q || null, p_from: P.from || null, p_to: P.to || null, p_limit: LIM, p_offset: P.off });
  return `<div class="filters"><div><label class="f">Status</label><select id="fst">${['', 'successful', 'pending', 'created', 'failed', 'refunded'].map(v => `<option ${P.status === v ? 'selected' : ''} value="${v}">${v || 'All'}</option>`).join('')}</select></div><div><label class="f">Search</label><input id="fq" value="${esc(P.q)}" placeholder="School / order / payment id"></div><div><label class="f">From</label><input id="ff" type="date" value="${P.from}"></div><div><label class="f">To</label><input id="ft" type="date" value="${P.to}"></div><button class="btn" data-a="payFilter">Filter</button></div>
  ${table(['Date', 'School', 'Order / Payment', 'Exam', 'Amount', 'Method', 'Mode', 'Status'], r.rows.map(p => `<tr><td>${when(p.created_at)}</td><td>${esc(p.school_name)}</td><td class="mono">${esc(p.razorpay_order_id)}<br>${esc(p.razorpay_payment_id || '–')}</td><td class="small">${esc(p.session || '')} ${esc(p.examination_name || '')}</td><td>${inr(p.amount)}${Number(p.refunded_amount) ? `<br><span class="small muted">refunded ${inr(p.refunded_amount)}</span>` : ''}</td><td>${esc(p.method || '–')}</td><td>${esc(p.mode)}</td><td>${chip(p.status)}${p.error_description ? `<br><span class="small">${esc(p.error_description)}</span>` : ''}</td></tr>`))}${pager(r.total, P.off, 'pays')}`;
}
async function pricing() {
  const { data: p, error } = await sb.from('pricing_settings').select('*').eq('id', 1).single(); if (error) throw error; const cp = p.class_prices || {};
  return `<div class="panel" style="max-width:760px"><h3>Pricing</h3><p class="muted">Changes apply to <b>new</b> purchases only. Existing subscriptions keep the price they were bought at.</p>
  <form data-f="pricing"><div class="grid"><div><label class="f">Default price per class per exam (₹)</label><input name="price" type="number" min="0" step="0.01" value="${p.price_per_class}" required></div><div><label class="f">Validity (days)</label><input name="validity" type="number" min="1" max="3650" value="${p.validity_days}" required></div>
  <div><label class="f">Tax % (0 = none)</label><input name="tax" type="number" min="0" max="100" step="0.01" value="${p.tax_percent}"></div><div><label class="f">Tax label</label><input name="taxl" value="${esc(p.tax_label)}" maxlength="20"></div></div>
  <label class="chk"><input type="checkbox" name="enabled" ${p.purchases_enabled ? 'checked' : ''}> New purchases enabled</label><br><label class="chk"><input type="checkbox" name="repurchase" ${p.allow_repurchase ? 'checked' : ''}> Allow buying a class again while it is still active (default OFF – prevents double charging)</label>
  <h4 style="margin:16px 0 4px">Class-specific price override (leave blank to use default)</h4><div class="cls-grid">${CLASSES.map(c => `<div><label class="f">${c}</label><input name="cp_${c}" type="number" min="0" step="0.01" value="${cp[c] ?? ''}" placeholder="default"></div>`).join('')}</div>
  <div style="margin-top:14px"><button class="btn primary" type="submit">Save pricing</button></div></form></div>`;
}
async function razorpay() {
  return `<div class="panel" style="max-width:760px"><h3>Razorpay</h3><div id="rzBody" class="muted">Loading…</div></div>`;
}
const loadRz = guard(async () => {
  const s = await fn('admin-razorpay', { action: 'get' });
  $('#rzBody').innerHTML = `<form data-f="razorpay"><div class="grid"><div><label class="f">Active mode</label><select name="mode"><option value="test" ${s.mode === 'test' ? 'selected' : ''}>Test</option><option value="live" ${s.mode === 'live' ? 'selected' : ''}>Live</option></select></div><div><label class="f">Online payments</label><select name="enabled"><option value="false" ${!s.enabled ? 'selected' : ''}>Disabled</option><option value="true" ${s.enabled ? 'selected' : ''}>Enabled</option></select></div></div>
  ${['test', 'live'].map(m => `<fieldset class="panel" style="margin-top:12px"><legend><b>${m.toUpperCase()}</b> credentials</legend><label class="f">Key ID (rzp_${m}_…)</label><input name="key_id_${m}" value="${esc(s['key_id_' + m])}" autocomplete="off">
    <label class="f">Key secret ${s.secret_set[m] ? '<span class="chip ok">saved</span>' : '<span class="chip warn">not set</span>'}</label><input name="key_secret_${m}" type="password" autocomplete="new-password" placeholder="${s.secret_set[m] ? '•••••••• (leave blank to keep)' : 'paste key secret'}">
    <label class="f">Webhook secret ${s.webhook_secret_set[m] ? '<span class="chip ok">saved</span>' : '<span class="chip warn">not set</span>'}</label><input name="webhook_secret_${m}" type="password" autocomplete="new-password" placeholder="${s.webhook_secret_set[m] ? '•••••••• (leave blank to keep)' : 'the secret you typed in Razorpay > Webhooks'}">
    <button type="button" class="btn sm" data-a="rzTest" data-m="${m}" style="margin-top:8px">Test ${m} connection</button></fieldset>`).join('')}
  <p class="small" style="margin-top:12px">Webhook URL (paste in Razorpay Dashboard &gt; Webhooks):<br><span class="mono">${esc(s.webhook_url)}</span><br>Events: payment.captured, payment.failed, order.paid, refund.created, refund.processed</p>
  <p class="small muted">Secrets are write-only: they are stored encrypted in Supabase Vault and are never shown again.</p><button class="btn primary" type="submit">Save Razorpay settings</button></form>`;
});
async function reports() {
  const R = S.rep; const kinds = [['daily_revenue', 'Daily revenue'], ['monthly_revenue', 'Monthly revenue'], ['yearly_revenue', 'Yearly revenue'], ['school_revenue', 'School-wise revenue'], ['session_revenue', 'Session-wise revenue'], ['exam_revenue', 'Exam-wise revenue'], ['class_sales', 'Class-wise sales'], ['successful_payments', 'Successful payments'], ['failed_payments', 'Failed payments'], ['refunds', 'Refunds']];
  let body = '<div class="muted">Choose a report and click Run.</div>';
  if (R.rows) { const t = toTable(R.rows); body = `<div class="small">${R.rows.length} row(s)</div>` + table(t.cols.map(esc), t.data.slice(0, 500).map(r => `<tr>${r.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`)) + (R.rows.length > 500 ? '<p class="small muted">Preview shows the first 500 rows; exports contain all rows.</p>' : ''); }
  return `<div class="filters"><div><label class="f">Report</label><select id="rk">${kinds.map(([k, l]) => `<option value="${k}" ${R.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div><div><label class="f">From</label><input id="rf" type="date" value="${R.from}"></div><div><label class="f">To</label><input id="rt" type="date" value="${R.to}"></div><button class="btn primary" data-a="repRun">Run</button><button class="btn" data-a="repCsv" ${R.rows ? '' : 'disabled'}>Export CSV</button><button class="btn" data-a="repXlsx" ${R.rows ? '' : 'disabled'}>Export Excel</button></div>${body}`;
}
async function logs() {
  const r = await rpc('admin_logs', { p_search: S.logs.q || null, p_limit: 50, p_offset: S.logs.off });
  return `<div class="filters"><div><label class="f">Search</label><input id="fq" value="${esc(S.logs.q)}" placeholder="action / school / user"></div><button class="btn" data-a="logFilter">Filter</button></div>
  ${table(['Time', 'Action', 'School', 'User', 'Details'], r.rows.map(l => `<tr><td>${when(l.created_at)}</td><td><b>${esc(l.action)}</b></td><td>${esc(l.school_name || '–')}</td><td class="small">${esc(l.actor_email || 'system')}</td><td class="mono">${esc(JSON.stringify(l.details || {}).slice(0, 220))}</td></tr>`))}
  <div class="pager"><button class="btn sm" data-a="lpg" data-d="-1" ${S.logs.off <= 0 ? 'disabled' : ''}>‹ Prev</button><span class="small">${S.logs.off + 1}–${Math.min(S.logs.off + 50, r.total)} of ${r.total}</span><button class="btn sm" data-a="lpg" data-d="1" ${S.logs.off + 50 >= r.total ? 'disabled' : ''}>Next ›</button></div>`;
}
async function settings() {
  const { data } = await sb.from('super_admin_settings').select('value').eq('key', 'invoice').maybeSingle(); const v = data ? data.value : {};
  return `<div class="grid g2"><div class="panel"><h3>Receipt / invoice issuer details</h3><p class="muted small">Printed on every new receipt (older receipts keep their original details).</p><form data-f="invoice"><label class="f">Company / business name</label><input name="company_name" value="${esc(v.company_name || '')}"><label class="f">Address</label><textarea name="address" rows="2">${esc(v.address || '')}</textarea><label class="f">GSTIN (optional)</label><input name="gstin" value="${esc(v.gstin || '')}"><label class="f">Support email</label><input name="email" value="${esc(v.email || '')}"><label class="f">Footer text</label><input name="footer" value="${esc(v.footer || '')}"><div style="margin-top:12px"><button class="btn primary" type="submit">Save</button></div></form></div>
  <div class="panel"><h3>Change password</h3><form data-f="pass"><label class="f">New password (min 10)</label><input name="p1" type="password" minlength="10" required autocomplete="new-password"><label class="f">Confirm</label><input name="p2" type="password" minlength="10" required autocomplete="new-password"><div style="margin-top:12px"><button class="btn primary" type="submit">Update</button></div></form></div></div>`;
}

/* ---------- events ---------- */
document.addEventListener('click', guard(async e => {
  const el = e.target.closest('[data-a]'); if (!el) return; const a = el.dataset.a, id = el.dataset.id, g = i => $('#' + i)?.value ?? '';
  const A = {
    close: closeModal, nav: () => { location.hash = '#' + el.dataset.k; },
    pg: () => { const o = S[el.dataset.k]; o.off = Math.max(0, o.off + (Number(el.dataset.d) > 0 ? LIM : -LIM)); render(); },
    lpg: () => { S.logs.off = Math.max(0, S.logs.off + (el.dataset.d > 0 ? 50 : -50)); render(); },
    schoolFilter: () => { S.schools = { q: g('fq'), st: g('fst') }; render(); },
    schoolCsv: async () => { exportCSV((await rpc('admin_schools')).map(({ id, ...r }) => r), 'schools'); },
    subFilter: () => { S.subs = { status: g('fst'), q: g('fq'), off: 0 }; render(); },
    payFilter: () => { S.pays = { status: g('fst'), q: g('fq'), from: g('ff'), to: g('ft'), off: 0 }; render(); },
    logFilter: () => { S.logs = { q: g('fq'), off: 0 }; render(); },
    schoolToggle: async () => { if (!confirm(el.dataset.st === 'suspended' ? 'Suspend this school? Its users will be locked out immediately.' : 'Re-activate this school?')) return; await rpc('admin_set_school_status', { p_school: id, p_status: el.dataset.st }); toast('School ' + el.dataset.st + '.'); render(); },
    schoolDel: () => modal('Delete school permanently', `<p>This deletes <b>${el.dataset.n}</b>, all its students, exams, subscriptions and login accounts. Payment and receipt records are kept for accounting.</p><label class="f">Type the school name to confirm</label><input id="dn" autocomplete="off">`, `<button class="btn" data-a="close">Cancel</button><button class="btn danger" data-a="delGo" data-id="${id}" data-n="${esc(el.dataset.n)}">Delete forever</button>`),
    delGo: async () => { await fn('admin-delete-school', { school_id: id, confirm_name: g('dn') }); closeModal(); toast('School deleted.'); render(); },
    schoolView: async () => { const d = await rpc('admin_school_detail', { p_school: id }); const s = d.school;
      modal(s.name, `<div class="grid g2"><div class="small"><b>Address</b><br>${esc(s.address)}<br><br><b>Principal</b> ${esc(s.principal_name)}<br><b>Mobile</b> ${esc(s.mobile)}<br><b>Email</b> ${esc(s.email)}<br><b>DISE</b> ${esc(s.dise_code)}<br><b>Status</b> ${chip(s.status)}</div><div class="small"><b>Students</b> ${d.counts.students}<br><b>Exams</b> ${d.counts.examinations ?? ''}<br><b>Total paid</b> ${inr((d.payments || []).filter(p => p.status === 'successful').reduce((a, p) => a + Number(p.amount), 0))}</div></div>
      <h4>Active entitlements</h4>${table(['Session', 'Class', 'Expires'], (d.active_entitlements || []).map(x => `<tr><td>${esc(x.session)}</td><td>${esc(x.class_name)}</td><td>${day(x.expires_at)}</td></tr>`))}
      <h4>Subscriptions</h4>${table(['Session', 'Exam', 'Total', 'Status', 'Expires'], (d.subscriptions || []).map(x => `<tr><td>${esc(x.session)}</td><td>${esc(x.examination_name)}</td><td>${inr(x.total_amount)}</td><td>${chip(x.status)}</td><td>${day(x.expires_at)}</td></tr>`))}`); },
    schoolGrant: async () => { const ex = await rpc('admin_school_exams', { p_school: id }); if (!ex.length) return toast('This school has no examinations yet.', 'err');
      modal('Manual activation – ' + el.dataset.n, `<form data-f="grant" data-id="${id}"><label class="f">Examination</label><select name="exam">${ex.map(x => `<option value="${x.id}">${esc(x.name)} – ${esc(x.session)}${x.class_name === 'All' ? '' : ' (' + esc(x.class_name) + ')'}</option>`).join('')}</select><label class="f">Classes</label><div class="cls-grid">${CLASSES.map(c => `<label class="cls"><input type="checkbox" name="c" value="${c}"> ${c}</label>`).join('')}</div><div class="grid"><div><label class="f">Validity days (blank = default)</label><input name="days" type="number" min="1"></div><div><label class="f">Note (e.g. cash received)</label><input name="note"></div></div><div style="margin-top:12px"><button class="btn primary" type="submit">Activate (no payment recorded)</button></div></form>`); },
    subExtend: () => modal('Extend subscription', `<form data-f="extend" data-id="${id}"><label class="f">Days to add</label><input name="days" type="number" min="1" max="3650" required><div style="margin-top:12px"><button class="btn primary" type="submit">Extend</button></div></form>`),
    subSet: async () => { const st = el.dataset.st; const reason = st === 'active' ? null : prompt('Reason (optional):') ; if (st === 'cancelled' && !confirm('Cancel this subscription? Class access is revoked.')) return; await rpc('admin_set_subscription_status', { p_subscription: id, p_status: st, p_reason: reason }); toast('Subscription ' + st + '.'); render(); },
    rzTest: async () => { const r = await fn('admin-razorpay', { action: 'test', mode: el.dataset.m }); toast('Razorpay accepted the ' + r.mode + ' credentials.'); },
    repRun: async () => { S.rep = { kind: g('rk'), from: g('rf'), to: g('rt'), rows: await rpc('admin_report', { p_kind: g('rk'), p_from: g('rf') || null, p_to: g('rt') || null }) }; render(); },
    repCsv: () => exportCSV(S.rep.rows, 'report_' + S.rep.kind),
    repXlsx: () => exportXLSX(S.rep.rows, 'report_' + S.rep.kind)
  }[a];
  if (A) await A();
}));
document.addEventListener('submit', guard(async e => {
  const f = e.target; const k = f.dataset && f.dataset.f; if (!k) return; e.preventDefault(); const v = n => f.elements[n].value;
  if (k === 'pricing') {
    const cp = {}; CLASSES.forEach(c => { const x = v('cp_' + c); if (x !== '') cp[c] = Number(x); });
    await rpc('admin_update_pricing', { p_price: Number(v('price')), p_class_prices: cp, p_purchases_enabled: f.elements.enabled.checked, p_validity_days: Number(v('validity')), p_tax_percent: Number(v('tax') || 0), p_tax_label: v('taxl') || 'GST', p_allow_repurchase: f.elements.repurchase.checked });
    toast('Pricing saved.');
  } else if (k === 'razorpay') {
    const body = { action: 'save', mode: v('mode'), enabled: v('enabled') === 'true' }; ['test', 'live'].forEach(m => { body['key_id_' + m] = v('key_id_' + m).trim(); ['key_secret_', 'webhook_secret_'].forEach(p => { if (v(p + m).trim()) body[p + m] = v(p + m).trim(); }); });
    await fn('admin-razorpay', body); toast('Razorpay settings saved.'); loadRz();
  } else if (k === 'invoice') { await rpc('admin_save_invoice_settings', { p_value: Object.fromEntries(['company_name', 'address', 'gstin', 'email', 'footer'].map(n => [n, v(n).trim()])) }); toast('Saved.'); }
  else if (k === 'pass') { if (v('p1') !== v('p2')) throw new Error('Passwords do not match.'); const { error } = await sb.auth.updateUser({ password: v('p1') }); if (error) throw error; f.reset(); toast('Password updated.'); }
  else if (k === 'grant') { const cl = [...f.querySelectorAll('input[name=c]:checked')].map(x => x.value); if (!cl.length) throw new Error('Select at least one class.'); await rpc('admin_grant_subscription', { p_school: f.dataset.id, p_exam: v('exam'), p_classes: cl, p_days: v('days') ? Number(v('days')) : null, p_note: v('note') || null }); closeModal(); toast('Subscription activated.'); render(); }
  else if (k === 'extend') { await rpc('admin_extend_subscription', { p_subscription: f.dataset.id, p_days: Number(v('days')) }); closeModal(); toast('Extended.'); render(); }
}));
window.addEventListener('hashchange', render);

(async function boot() {
  if (!cfg.SUPABASE_URL || !window.supabase) { document.body.innerHTML = '<div style="padding:30px;font-family:sans-serif">Supabase is not configured (config.js) or failed to load.</div>'; return; }
  sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
  let { data: { session } } = await sb.auth.getSession();
  while (!session) { await login(); session = (await sb.auth.getSession()).data.session; }
  const { data: prof } = await sb.from('profiles').select('role, email').eq('id', session.user.id).maybeSingle();
  if (!prof || prof.role !== 'super_admin') { await sb.auth.signOut(); document.body.innerHTML = '<div style="padding:30px;font-family:sans-serif"><h2>Access denied</h2><p>This account is not a super admin. <a href="index.html">Go to the school app</a></p></div>'; return; }
  const r = $('#authRoot'); if (r) r.remove(); me = session.user; $('#app').style.display = ''; $('#me').textContent = me.email;
  $('#out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
  render();
})();
})();
