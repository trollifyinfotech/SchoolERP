/* ==========================================================
   School Admit Card Maker – script.js
   Pure JavaScript (ES6+), LocalStorage, no backend.
   ========================================================== */
(() => {
'use strict';

/* ---------------------- constants ---------------------- */
const KEY = 'schoolAdmitCardMaker.v1';
const CLOUD = window.AdmitCloud || { active: false };   // cloud.js (Supabase) – inactive => original offline/LocalStorage mode
const CLASSES = ['Nursery', 'LKG', 'UKG', ...Array.from({ length: 12 }, (_, i) => 'Class ' + (i + 1))];
const DEFAULT_INSTR = '1. Bring this admit card on every examination day.\n2. Reach the examination hall 15 minutes before time.\n3. Mobile phones and unfair means are strictly prohibited.';
const PAGE_SIZE = 50;

const ICONS = {
  grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/>',
  school: '<path d="M3 21h18"/><path d="M5 21V7l7-4 7 4v14"/><path d="M9 21v-6h6v6"/><path d="M9 10h.01M15 10h.01"/>',
  users: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
  file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/>',
  db: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  settings: '<line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/>',
  plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
  trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  printer: '<polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
  search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
  up: '<polyline points="18 15 12 9 6 15"/>',
  down: '<polyline points="6 9 12 15 18 9"/>',
  menu: '<line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="18" x2="21" y2="18"/>',
  x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
  check: '<polyline points="20 6 9 17 4 12"/>',
  alert: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  user: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>',
  refresh: '<polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/>'
};
const ic = (n, s = 18) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;

const PAGES = [
  { id: 'dashboard', label: 'Dashboard', icon: 'grid' },
  { id: 'school', label: 'School Profile', icon: 'school' },
  { id: 'students', label: 'Student Management', icon: 'users' },
  { id: 'import', label: 'Bulk Student Import', icon: 'upload' },
  { id: 'subjects', label: 'Subject Management', icon: 'book' },
  { id: 'exams', label: 'Exam Management', icon: 'calendar' },
  { id: 'timetable', label: 'Timetable Builder', icon: 'clock' },
  { id: 'designer', label: 'Card Designer', icon: 'edit' },
  { id: 'admit', label: 'Admit Card Maker', icon: 'card' },
  { id: 'backup', label: 'Backup & Restore', icon: 'db' },
  { id: 'settings', label: 'Settings', icon: 'settings' }
];

/* ---------------------- helpers ---------------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const fmtDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const dayName = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-').map(Number); return DAYS[new Date(y, m - 1, d).getDay()]; };
const fmtTime = t => { if (!t) return ''; let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')} ${ap}`; };
const timeRange = (a, b) => (a && b) ? `${fmtTime(a)} – ${fmtTime(b)}` : fmtTime(a || b);
const norm = s => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const classIdx = c => { const i = CLASSES.indexOf(c); return i < 0 ? 99 : i; };
const nowISO = () => new Date().toISOString();
const fmtStamp = iso => { try { return new Date(iso).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const clsOptions = (sel, all) => (all ? `<option value="">${all}</option>` : '') + CLASSES.map(c => `<option ${c === sel ? 'selected' : ''}>${c}</option>`).join('');

/* ---------------------- card design model ---------------------- */
const LAYOUTS = {
  p4: { o: 'p', c: 2, r: 2, label: 'Portrait A4 – 4 cards per page (2 × 2)' },
  l4: { o: 'l', c: 2, r: 2, label: 'Landscape A4 – 4 cards per page (2 × 2, compact)' },
  p2: { o: 'p', c: 1, r: 2, label: 'Portrait A4 – 2 big cards per page' },
  p6: { o: 'p', c: 2, r: 3, label: 'Portrait A4 – 6 cards per page (2 × 3, compact)' }
};
const FONTS = {
  'Arial': 'Arial, Helvetica, sans-serif', 'Verdana': 'Verdana, Geneva, sans-serif', 'Tahoma': 'Tahoma, Geneva, sans-serif',
  'Calibri': 'Calibri, Carlito, sans-serif', 'Times New Roman': "'Times New Roman', Times, serif", 'Georgia': 'Georgia, serif',
  'Courier New': "'Courier New', monospace", 'Segoe UI': "'Segoe UI', Roboto, sans-serif"
};
const DESIGN_DEFAULTS = {
  layout: 'p4', fontFamily: 'Arial', scale: 100, rowPad: 0.6, autoFill: true,
  borderColor: '#000000', borderWidth: 0.35, textColor: '#000000',
  logoSize: 14, schoolSize: 14, schoolColor: '#000000', schoolBold: true, schoolUpper: true,
  addrSize: 7.5, addrColor: '#000000', showContact: true,
  titleSize: 9.5, titleBg: '#e5e7eb', titleColor: '#000000', sessionSize: 8.5,
  detailSize: 8.5, photoW: 21, photoH: 26,
  tableSize: 8, thBg: '#e5e7eb', thColor: '#000000', tableBorder: '#000000',
  instrSize: 7, sigSize: 8, sigLine: 8, sigLineStudent: true, sigLinePrincipal: true
};
const PRESETS = {
  classic: { label: 'Classic Black', c: '#000000', v: { borderColor: '#000000', textColor: '#000000', schoolColor: '#000000', addrColor: '#000000', titleBg: '#e5e7eb', titleColor: '#000000', thBg: '#e5e7eb', thColor: '#000000', tableBorder: '#000000' } },
  blue: { label: 'Royal Blue', c: '#1e3a8a', v: { borderColor: '#1e3a8a', textColor: '#111827', schoolColor: '#1e3a8a', addrColor: '#374151', titleBg: '#1e3a8a', titleColor: '#ffffff', thBg: '#dbeafe', thColor: '#1e3a8a', tableBorder: '#1e3a8a' } },
  green: { label: 'Forest Green', c: '#166534', v: { borderColor: '#166534', textColor: '#111827', schoolColor: '#166534', addrColor: '#374151', titleBg: '#166534', titleColor: '#ffffff', thBg: '#dcfce7', thColor: '#166534', tableBorder: '#166534' } },
  maroon: { label: 'Maroon', c: '#7f1d1d', v: { borderColor: '#7f1d1d', textColor: '#111827', schoolColor: '#7f1d1d', addrColor: '#374151', titleBg: '#7f1d1d', titleColor: '#ffffff', thBg: '#fee2e2', thColor: '#7f1d1d', tableBorder: '#7f1d1d' } }
};
const curDesign = () => DB.settings.design;
const curLayout = () => LAYOUTS[curDesign().layout] || LAYOUTS.p4;

/* ---------------------- data layer ---------------------- */
let DB;
const defaults = () => ({
  version: 1,
  school: { name: '', address: '', dise: '', phone: '', email: '', website: '', recognition: '', logo: '' },
  students: [], subjects: [], exams: [], cardsLog: [],
  settings: {
    session: '2026-27', showPhoto: true, showInstructions: true, showSignatureImage: true, showAdmission: false,
    principalLabel: 'Principal', principalName: '', principalSignature: '', studentLabel: "Student's Signature",
    instructions: DEFAULT_INSTR, design: { ...DESIGN_DEFAULTS }
  },
  meta: { lastBackup: null }
});
function mergeDefaults(o) {
  const d = defaults();
  o = (o && typeof o === 'object') ? o : {};
  return {
    ...d, ...o,
    school: { ...d.school, ...(o.school || {}) },
    settings: { ...d.settings, ...(o.settings || {}), design: { ...DESIGN_DEFAULTS, ...((o.settings && o.settings.design) || {}) } },
    meta: { ...d.meta, ...(o.meta || {}) },
    students: Array.isArray(o.students) ? o.students : [],
    subjects: Array.isArray(o.subjects) ? o.subjects : [],
    exams: (Array.isArray(o.exams) ? o.exams : []).map(e => ({ timetable: [], autoSort: true, ...e, timetable: Array.isArray(e.timetable) ? e.timetable : [] })),
    cardsLog: Array.isArray(o.cardsLog) ? o.cardsLog : []
  };
}
function seedSubjects() {
  return ['Hindi', 'English', 'Mathematics', 'Science', 'Social Science', 'Sanskrit', 'Computer']
    .map((name, i) => ({ id: uid(), name, classes: [], order: i + 1 }));
}
function load() {
  if (CLOUD.active) { DB = mergeDefaults(CLOUD.initialData()); return; }   // cloud mode: Supabase is the source of truth, nothing in LocalStorage
  let raw = null;
  try { raw = localStorage.getItem(KEY); } catch (e) { console.error(e); }
  if (raw) {
    try { DB = mergeDefaults(JSON.parse(raw)); return; }
    catch (e) {
      try { localStorage.setItem(KEY + '.corrupt', raw); } catch (_) { /* ignore */ }
      console.error('Stored data was unreadable and has been kept under a .corrupt key', e);
    }
  }
  DB = defaults();
  DB.subjects = seedSubjects();
  save();
}
function save() {
  if (CLOUD.active) { CLOUD.onSave(DB); return true; }
  try { localStorage.setItem(KEY, JSON.stringify(DB)); return true; }
  catch (e) {
    toast('Could not save – browser storage is full or blocked. Remove large photos or take a backup.', 'error');
    return false;
  }
}

/* ---------------------- UI state ---------------------- */
const ui = {
  page: 'dashboard',
  stSearch: '', stClass: '', stPage: 1, sel: new Set(),
  sbSearch: '',
  ttExam: '', dsExam: '',
  admit: { examId: '', session: '', cls: '', search: '', sel: new Set(), gen: null, genExam: '' },
  imp: { rows: [], fileName: '', allowDupes: false },
  modalPhoto: null
};

/* ---------------------- toast / modal ---------------------- */
function toast(msg, type = 'success') {
  const el = document.createElement('div');
  el.className = 'toast ' + (type === 'success' ? '' : type);
  el.innerHTML = `${ic(type === 'error' || type === 'warn' ? 'alert' : 'check')}<div>${esc(msg)}</div>`;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; setTimeout(() => el.remove(), 320); }, type === 'error' ? 6000 : 3500);
}
function openModal({ title, body, footer = '', size = '' }) {
  $('#modalRoot').innerHTML = `<div class="modal-backdrop"><div class="modal ${size}" role="dialog" aria-modal="true">
    <div class="modal-head"><h3>${esc(title)}</h3><button class="icon-btn" data-act="closeModal" aria-label="Close">${ic('x')}</button></div>
    <div class="modal-body">${body}</div>${footer ? `<div class="modal-foot">${footer}</div>` : ''}</div></div>`;
  document.body.classList.add('modal-open');
  const f = $('#modalRoot input:not([type=hidden]):not([type=file]):not([type=checkbox]), #modalRoot select, #modalRoot textarea');
  if (f) f.focus();
}
function closeModal() { $('#modalRoot').innerHTML = ''; document.body.classList.remove('modal-open'); ui.modalPhoto = null; }
function confirmBox({ title = 'Please confirm', message, okText = 'Delete', danger = true }) {
  return new Promise(resolve => {
    openModal({
      title, size: 'sm', body: `<p style="margin:0;line-height:1.5">${message}</p>`,
      footer: `<button class="btn" id="cfNo">Cancel</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cfOk">${esc(okText)}</button>`
    });
    $('#cfNo').onclick = () => { closeModal(); resolve(false); };
    $('#cfOk').onclick = () => { closeModal(); resolve(true); };
  });
}
function fieldErr(form, name, msg) {
  const el = form.elements[name];
  if (!el) return;
  el.classList.add('invalid');
  const d = document.createElement('div');
  d.className = 'ferr'; d.textContent = msg;
  el.insertAdjacentElement('afterend', d);
}
function clearErrs(form) { $$('.ferr', form).forEach(e => e.remove()); $$('.invalid', form).forEach(e => e.classList.remove('invalid')); }

/* ---------------------- files ---------------------- */
function readImage(file, max, type) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Please choose an image file (PNG or JPG).'));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error('Could not read the image.'));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('This image could not be opened.'));
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * sc)); c.height = Math.max(1, Math.round(img.height * sc));
        const x = c.getContext('2d');
        if (type === 'image/jpeg') { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); }
        x.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, 0.85));
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}
function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
const hasXLSX = () => typeof window.XLSX !== 'undefined';
function toCSV(rows) {
  return rows.map(r => r.map(v => { v = String(v ?? ''); return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(',')).join('\r\n');
}
function saveTable(rows, baseName, sheetName) {
  if (hasXLSX()) {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    XLSX.writeFile(wb, baseName + '.xlsx');
    return 'xlsx';
  }
  downloadBlob(new Blob(['﻿' + toCSV(rows)], { type: 'text/csv;charset=utf-8' }), baseName + '.csv');
  return 'csv';
}
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? '\t' : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows.filter(r => r.some(c => String(c).trim() !== ''));
}

/* ---------------------- domain helpers ---------------------- */
function normClass(v) {
  let s = norm(v).replace(/\./g, '').replace(/[-_]/g, ' ');
  if (!s) return '';
  if (/^(nursery|nur|pre ?nursery|play ?group)$/.test(s)) return 'Nursery';
  if (/^(lkg|lower kg|l kg|kg ?1|kg ?i|junior kg)$/.test(s)) return 'LKG';
  if (/^(ukg|upper kg|u kg|kg ?2|kg ?ii|senior kg)$/.test(s)) return 'UKG';
  s = s.replace(/^(class|std|standard|grade|cl)\s*/, '').replace(/\s*(st|nd|rd|th)$/, '').trim();
  const words = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
  const roman = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };
  let n = NaN;
  if (/^\d+$/.test(s)) n = parseInt(s, 10); else if (words[s]) n = words[s]; else if (roman[s]) n = roman[s];
  return (n >= 1 && n <= 12) ? 'Class ' + n : '';
}
const clsLabel = s => s.class + (s.section ? ' - ' + s.section : '');
function cmpStudents(a, b) {
  return classIdx(a.class) - classIdx(b.class) || String(a.section || '').localeCompare(String(b.section || '')) ||
    String(a.roll || '').localeCompare(String(b.roll || ''), undefined, { numeric: true }) || String(a.name).localeCompare(String(b.name));
}
const getExam = id => DB.exams.find(e => e.id === id);
const sortedTT = ex => {
  const t = ex.timetable.slice();
  if (ex.autoSort !== false) t.sort((a, b) => (a.date || '').localeCompare(b.date || '') || (a.start || '').localeCompare(b.start || ''));
  return t;
};
function studentsForExam(ex, cls) {
  return DB.students.filter(s => (ex.class === 'All' || s.class === ex.class) && (!cls || s.class === cls)).sort(cmpStudents);
}
const sessions = () => [...new Set(DB.exams.map(e => e.session).filter(Boolean))].sort();

/* ---------------------- router ---------------------- */
function go(page) { if (location.hash !== '#' + page) location.hash = page; else render(); }
function render() {
  let p = (location.hash || '#dashboard').slice(1);
  if (!PAGES.some(x => x.id === p)) p = 'dashboard';
  ui.page = p;
  const meta = PAGES.find(x => x.id === p);
  $('#pageTitle').textContent = meta.label;
  $('#nav').innerHTML = PAGES.map(x => `<button data-act="nav" data-page="${x.id}" class="${x.id === p ? 'active' : ''}">${ic(x.icon)}<span>${x.label}</span></button>`).join('');
  $('#topSchool').textContent = DB.school.name || 'Set up your school in School Profile';
  document.body.classList.remove('side-open');
  const html = (CLOUD.active && CLOUD.pages && CLOUD.pages[p] ? { [p]: CLOUD.pages[p] } : {
    dashboard: pageDashboard, school: pageSchool, students: pageStudents, import: pageImport, subjects: pageSubjects,
    exams: pageExams, timetable: pageTimetable, designer: pageDesigner, admit: pageAdmit, backup: pageBackup, settings: pageSettings
  })[p]();
  $('#page').innerHTML = html;
  ({ students: renderStudentList, subjects: renderSubjectList, import: renderImportPreview, admit: afterAdmit, designer: renderDesignPreview })[p]?.();
  if (CLOUD.active && CLOUD.after && CLOUD.after[p]) CLOUD.after[p]();
  window.scrollTo(0, 0);
}

/* ====================== DASHBOARD ====================== */
function pageDashboard() {
  const classCount = new Set(DB.students.map(s => s.class)).size;
  const recent = DB.cardsLog.slice().sort((a, b) => b.at.localeCompare(a.at)).map(l => ({
    l, s: DB.students.find(x => x.id === l.studentId), e: getExam(l.examId)
  })).filter(r => r.s && r.e).slice(0, 8);
  return `
  <div class="grid g4" style="margin-bottom:18px">
    <div class="stat"><div class="si">${ic('users', 22)}</div><div><b>${DB.students.length}</b><span>Total Students</span></div></div>
    <div class="stat"><div class="si">${ic('calendar', 22)}</div><div><b>${DB.exams.length}</b><span>Total Exams</span></div></div>
    <div class="stat"><div class="si">${ic('card', 22)}</div><div><b>${DB.cardsLog.length}</b><span>Admit Cards Created</span></div></div>
    <div class="stat"><div class="si">${ic('school', 22)}</div><div><b>${classCount}</b><span>Total Classes</span></div></div>
  </div>
  ${DB.school.name ? '' : `<div class="hint warn" style="margin-bottom:18px">${ic('alert')} Start by entering your school details in <a href="#school">School Profile</a>. They appear on every admit card.</div>`}
  <div class="panel"><h3>Quick Actions</h3>
    <div class="quick">
      <button class="btn primary" data-act="nav" data-page="admit">${ic('card')} Create New Admit Card</button>
      <button class="btn" data-act="addStudentGo">${ic('plus')} Add Student</button>
      <button class="btn" data-act="nav" data-page="import">${ic('upload')} Import Students Excel</button>
      <button class="btn" data-act="nav" data-page="subjects">${ic('book')} Manage Subjects</button>
      <button class="btn" data-act="nav" data-page="exams">${ic('calendar')} Manage Exams</button>
      <button class="btn" data-act="nav" data-page="admit">${ic('printer')} Print Admit Cards</button>
    </div></div>
  <div class="panel"><h3>Recently Created Admit Cards</h3>
    ${recent.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Student</th><th>Class</th><th>Roll No.</th><th>Examination</th><th>Created</th></tr></thead><tbody>
      ${recent.map(r => `<tr><td>${esc(r.s.name)}</td><td>${esc(clsLabel(r.s))}</td><td>${esc(r.s.roll)}</td><td>${esc(r.e.name)} <span class="muted">(${esc(r.e.session)})</span></td><td class="nowrap">${esc(fmtStamp(r.l.at))}</td></tr>`).join('')}
      </tbody></table></div>` : '<div class="empty">No admit cards created yet. Use “Create New Admit Card” to get started.</div>'}
  </div>`;
}

/* ====================== SCHOOL PROFILE ====================== */
function pageSchool() {
  const s = DB.school;
  return `<form data-form="school" novalidate>
  <div class="panel"><h3>School Logo</h3>
    <div class="uploader"><div class="pv" id="logoPv">${s.logo ? `<img src="${s.logo}" alt="">` : 'No logo'}</div>
      <div><input type="file" id="logoFile" accept="image/*" data-change="logoFile">
      <div class="small muted" style="margin:6px 0">PNG or JPG. Appears on the left of every admit card.</div>
      <button type="button" class="btn sm outline-danger ${s.logo ? '' : 'hide'}" id="logoRm" data-act="logoRemove">${ic('trash', 14)} Remove logo</button></div></div></div>
  <div class="panel"><h3>School Details</h3>
    <div class="grid g2">
      <div class="span2"><label class="f">School Name <span class="req">*</span></label><input type="text" name="name" value="${esc(s.name)}" placeholder="e.g. Saraswati Vidya Mandir Higher Secondary School" required></div>
      <div class="span2"><label class="f">School Address</label><textarea name="address" style="min-height:60px">${esc(s.address)}</textarea></div>
      <div><label class="f">DISE / UDISE Code</label><input type="text" name="dise" value="${esc(s.dise)}"></div>
      <div><label class="f">Phone Number</label><input type="tel" name="phone" value="${esc(s.phone)}"></div>
      <div><label class="f">Email</label><input type="email" name="email" value="${esc(s.email)}"></div>
      <div><label class="f">Website (optional)</label><input type="text" name="website" value="${esc(s.website)}"></div>
      <div><label class="f">Recognition Number (optional)</label><input type="text" name="recognition" value="${esc(s.recognition)}"></div>
    </div>
    <div style="margin-top:16px"><button class="btn primary" type="submit">${ic('check')} Save School Profile</button></div>
  </div></form>`;
}

/* ====================== STUDENTS ====================== */
function pageStudents() {
  return `<div class="page-head"><h2>Students</h2><div class="btns">
    <button class="btn" data-act="exportStudents">${ic('download')} Export Excel/CSV</button>
    <button class="btn" data-act="nav" data-page="import">${ic('upload')} Import</button>
    <button class="btn primary" data-act="studentForm">${ic('plus')} Add Student</button></div></div>
  <div class="panel">
    <div class="filters">
      <input type="search" id="stSearch" placeholder="Search name, father, roll, scholar no., class…" value="${esc(ui.stSearch)}" data-input="stSearch">
      <select id="stClass" data-change="stClass">${clsOptions(ui.stClass, 'All classes')}</select>
      <span class="muted small" id="stCount"></span>
    </div>
    <div id="stBar"></div>
    <div id="stList"></div>
  </div>`;
}
function filteredStudents() {
  const q = norm(ui.stSearch);
  return DB.students.filter(s => (!ui.stClass || s.class === ui.stClass) &&
    (!q || [s.name, s.father, s.mother, s.roll, s.scholar, s.admission, s.class, s.section].some(v => norm(v).includes(q)))).sort(cmpStudents);
}
function renderStudentList() {
  const list = filteredStudents();
  const pages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  ui.stPage = Math.min(Math.max(1, ui.stPage), pages);
  const slice = list.slice((ui.stPage - 1) * PAGE_SIZE, ui.stPage * PAGE_SIZE);
  const allSel = list.length > 0 && list.every(s => ui.sel.has(s.id));
  $('#stCount').textContent = `${list.length} of ${DB.students.length} students`;
  $('#stBar').innerHTML = ui.sel.size ? `<div class="hint" style="margin-bottom:10px;display:flex;flex-wrap:wrap;gap:8px;align-items:center">
    <b>${ui.sel.size} selected</b>
    <button class="btn sm primary" data-act="admitForSelected">${ic('card', 14)} Create Admit Cards</button>
    <button class="btn sm outline-danger" data-act="deleteSelected">${ic('trash', 14)} Delete Selected</button>
    <button class="btn sm" data-act="clearSel">Clear selection</button></div>` : '';
  $('#stList').innerHTML = list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr>
    <th style="width:34px"><input type="checkbox" ${allSel ? 'checked' : ''} data-change="stSelAll" title="Select all ${list.length} shown students"></th>
    <th>Photo</th><th>Student</th><th>Father's Name</th><th>Roll</th><th>Scholar No.</th><th>Class</th><th></th></tr></thead><tbody>
    ${slice.map(s => `<tr><td><input type="checkbox" data-change="stSel" data-id="${s.id}" ${ui.sel.has(s.id) ? 'checked' : ''}></td>
      <td>${s.photo ? photoImg(s.photo, 'thumb') : `<span class="thumb ph">${ic('user', 16)}</span>`}</td>
      <td><b>${esc(s.name)}</b>${s.gender ? `<div class="small muted">${esc(s.gender)}</div>` : ''}</td>
      <td>${esc(s.father)}</td><td>${esc(s.roll)}</td><td>${esc(s.scholar)}</td><td class="nowrap">${esc(clsLabel(s))}</td>
      <td><div class="row-actions"><button class="icon-btn" title="Edit" data-act="studentForm" data-id="${s.id}">${ic('edit')}</button>
      <button class="icon-btn" title="Delete" style="color:var(--red)" data-act="studentDel" data-id="${s.id}">${ic('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div>
    ${pages > 1 ? `<div class="filters" style="margin:12px 0 0;justify-content:center"><button class="btn sm" data-act="stPg" data-d="-1" ${ui.stPage <= 1 ? 'disabled' : ''}>Previous</button><span>Page ${ui.stPage} of ${pages}</span><button class="btn sm" data-act="stPg" data-d="1" ${ui.stPage >= pages ? 'disabled' : ''}>Next</button></div>` : ''}`
    : `<div class="empty">${DB.students.length ? 'No students match your search.' : 'No students yet. Add a student or import an Excel/CSV file.'}</div>`;
}
function studentForm(id) {
  const s = id ? DB.students.find(x => x.id === id) : null;
  const v = k => esc(s ? s[k] : '');
  ui.modalPhoto = s ? (s.photo || '') : '';
  openModal({
    title: s ? 'Edit Student' : 'Add Student', size: 'lg',
    body: `<form id="mForm" data-form="student" data-id="${s ? s.id : ''}" novalidate><div class="grid g2">
      <div><label class="f">Student Name <span class="req">*</span></label><input type="text" name="name" value="${v('name')}"></div>
      <div><label class="f">Father's Name</label><input type="text" name="father" value="${v('father')}"></div>
      <div><label class="f">Mother's Name (optional)</label><input type="text" name="mother" value="${v('mother')}"></div>
      <div><label class="f">Class / Standard <span class="req">*</span></label><select name="class"><option value="">Select class</option>${clsOptions(s ? s.class : '')}</select></div>
      <div><label class="f">Section (optional)</label><input type="text" name="section" value="${v('section')}" maxlength="10"></div>
      <div><label class="f">Roll Number</label><input type="text" name="roll" value="${v('roll')}"></div>
      <div><label class="f">Scholar Number</label><input type="text" name="scholar" value="${v('scholar')}"></div>
      <div><label class="f">Admission Number (optional)</label><input type="text" name="admission" value="${v('admission')}"></div>
      <div><label class="f">Gender (optional)</label><select name="gender"><option value="">—</option>${['Male', 'Female', 'Other'].map(g => `<option ${s && s.gender === g ? 'selected' : ''}>${g}</option>`).join('')}</select></div>
      <div class="span2"><label class="f">Student Photo (optional)</label>
        <div class="uploader"><div class="pv" id="phPv" style="width:64px;height:76px">${ui.modalPhoto ? photoImg(ui.modalPhoto) : 'Photo'}</div>
        <div style="flex:1;min-width:240px"><input type="text" name="photoUrl" placeholder="Paste direct photo link: https://i.postimg.cc/…/photo.jpg" value="${isUrl(ui.modalPhoto) ? esc(ui.modalPhoto) : ''}" data-input="photoUrl">
        <div class="small muted" style="margin:6px 0 4px">…or upload from this computer (saved inside the app):</div>
        <input type="file" accept="image/*" data-change="photoFile"> <button type="button" class="btn sm outline-danger" style="margin-top:6px" data-act="photoRemove">Remove photo</button></div></div></div>
    </div></form>`,
    footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="mForm">${ic('check')} ${s ? 'Update' : 'Save'} Student</button>`
  });
}

/* ====================== BULK IMPORT ====================== */
const IMPORT_HEAD = ['Student Name', "Father's Name", "Mother's Name", 'Roll Number', 'Scholar Number', 'Admission Number', 'Class', 'Section', 'Photo URL'];
const HEAD_MAP = {
  studentname: 'name', name: 'name', fathersname: 'father', fathername: 'father', father: 'father',
  mothersname: 'mother', mothername: 'mother', mother: 'mother', rollnumber: 'roll', rollno: 'roll', roll: 'roll',
  scholarnumber: 'scholar', scholarno: 'scholar', scholar: 'scholar', admissionnumber: 'admission', admissionno: 'admission', admission: 'admission',
  class: 'class', standard: 'class', std: 'class', section: 'section', sec: 'section',
  photourl: 'photo', photo: 'photo', photolink: 'photo', studentphoto: 'photo', image: 'photo', imageurl: 'photo', imagelink: 'photo', photograph: 'photo'
};
function pageImport() {
  return `<div class="page-head"><h2>Bulk Student Import</h2><div class="btns"><button class="btn" data-act="downloadTemplate">${ic('download')} Download Sample Template</button></div></div>
  <div class="panel"><h3>1. Upload file</h3>
    <div class="dropzone" id="dropzone" data-act="pickImport">
      ${ic('upload', 30)}<div style="margin-top:8px"><b>Click to choose</b> or drag and drop an Excel (.xlsx, .xls) or CSV file here</div>
      <div class="small muted" style="margin-top:4px">Columns: ${IMPORT_HEAD.join(' | ')}</div>
      <input type="file" id="impFile" class="hide" accept=".xlsx,.xls,.csv,.txt" data-change="impFile"></div>
    ${hasXLSX() ? '' : `<div class="hint warn" style="margin-top:12px">${ic('alert')} Excel support is not loaded (no internet and <code>lib/xlsx.full.min.js</code> is missing). CSV files work fully; for Excel, save as CSV first or add the SheetJS file to the <code>lib</code> folder.</div>`}
  </div>
  <div id="impPreview"></div>`;
}
function mapImportRows(table) {
  if (!table.length) return [];
  const head = table[0].map(h => HEAD_MAP[String(h).toLowerCase().replace(/[^a-z0-9]/g, '')] || null);
  if (!head.includes('name') && !head.includes('class')) throw new Error('Could not find the header row. First row must contain: ' + IMPORT_HEAD.join(', '));
  return table.slice(1).filter(r => r.some(c => String(c ?? '').trim() !== '')).map((r, i) => {
    const o = { _line: i + 2, name: '', father: '', mother: '', roll: '', scholar: '', admission: '', class: '', section: '', photo: '', skip: false };
    head.forEach((k, ci) => { if (k) o[k] = String(r[ci] ?? '').trim(); });
    return o;
  });
}
function validateImport() {
  const existScholar = new Set(DB.students.filter(s => s.scholar).map(s => norm(s.scholar)));
  const existKey = new Set(DB.students.map(s => [norm(s.name), norm(s.father), s.class, norm(s.section)].join('|')));
  const seenScholar = new Set(), seenKey = new Set();
  ui.imp.rows.forEach(r => {
    const errs = [];
    if (!r.name) errs.push('Student name is missing');
    if (r.photo && !isUrl(r.photo)) errs.push('Photo URL must start with http:// or https://');
    if (!r.class) errs.push('Class is missing');
    else if (!normClass(r.class)) errs.push(`Class “${r.class}” is not recognised (use Nursery, LKG, UKG or 1–12)`);
    r.status = 'ok'; r.msg = '';
    if (errs.length) { r.status = 'error'; r.msg = errs.join('; '); return; }
    const cls = normClass(r.class);
    const key = [norm(r.name), norm(r.father), cls, norm(r.section)].join('|');
    const sc = norm(r.scholar);
    let dup = '';
    if (sc && existScholar.has(sc)) dup = 'Scholar number already exists in students';
    else if (existKey.has(key)) dup = 'Same student already exists';
    else if (sc && seenScholar.has(sc)) dup = 'Duplicate scholar number in this file';
    else if (seenKey.has(key)) dup = 'Duplicate row in this file';
    if (sc) seenScholar.add(sc);
    seenKey.add(key);
    if (dup) { r.status = 'dup'; r.msg = dup; }
  });
}
/* Full render happens only when a file is loaded / rows are removed.
   Editing a cell only refreshes statuses in place (never replaces the focused input). */
function renderImportPreview() {
  const box = $('#impPreview');
  if (!box) return;
  const rows = ui.imp.rows;
  if (!rows.length) { box.innerHTML = ''; return; }
  validateImport();
  box.innerHTML = `<div class="panel"><h3>2. Preview &amp; correct — ${esc(ui.imp.fileName)}</h3>
    <div class="chips" id="impChips"></div>
    <div class="small muted" style="margin-bottom:10px">Edit any cell to fix a problem — the row is checked again automatically. Rows with errors or duplicates are never imported.</div>
    <div class="tbl-wrap" style="max-height:460px"><table class="tbl"><thead><tr><th>Row</th><th>Status</th><th>Student Name</th><th>Father</th><th>Mother</th><th>Roll</th><th>Scholar</th><th>Admission</th><th>Class</th><th>Section</th><th>Photo URL</th><th>Skip</th></tr></thead><tbody>
    ${rows.map((r, i) => {
      const inp = f => `<td><input type="text" value="${esc(r[f])}" data-change="impEdit" data-i="${i}" data-f="${f}" style="min-width:${f === 'name' ? 140 : 80}px"></td>`;
      return `<tr id="ir${i}"><td>${r._line}</td><td class="st"></td>
      ${inp('name')}${inp('father')}${inp('mother')}${inp('roll')}${inp('scholar')}${inp('admission')}${inp('class')}${inp('section')}${inp('photo')}
      <td><input type="checkbox" class="sk" data-change="impSkip" data-i="${i}"></td></tr>`;
    }).join('')}</tbody></table></div>
    <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn success" id="impGo" data-act="doImport"></button>
      <button class="btn" data-act="skipInvalid">Remove invalid &amp; duplicate rows</button>
      <button class="btn" data-act="clearImport">Cancel</button></div></div>`;
  refreshImportStatus();
}
function refreshImportStatus() {
  const rows = ui.imp.rows;
  if (!$('#impChips')) return;
  validateImport();
  const cnt = { ok: 0, error: 0, dup: 0, skip: 0 };
  rows.forEach((r, i) => {
    if (r.status === 'ok') { r.skip ? cnt.skip++ : cnt.ok++; } else cnt[r.status]++;
    const tr = $('#ir' + i);
    tr.className = r.status === 'error' ? 'row-err' : r.status === 'dup' ? 'row-dup' : r.skip ? 'row-skip' : '';
    $('.st', tr).innerHTML = (r.status === 'ok' ? '<span class="badge green">OK</span>' : r.status === 'dup' ? '<span class="badge amber">Duplicate</span>' : '<span class="badge red">Error</span>') +
      (r.msg ? `<div class="small" style="max-width:220px">${esc(r.msg)}</div>` : '');
    const sk = $('.sk', tr); sk.checked = !!r.skip; sk.disabled = r.status !== 'ok';
  });
  $('#impChips').innerHTML = `<div class="chip">Total records <b>${rows.length}</b></div><div class="chip" style="background:#dcfce7">Ready to import <b>${cnt.ok}</b></div>
    <div class="chip" style="background:#fef3c7">Duplicates <b>${cnt.dup}</b></div><div class="chip" style="background:#fee2e2">Errors <b>${cnt.error}</b></div><div class="chip">Skipped by you <b>${cnt.skip}</b></div>`;
  const go = $('#impGo');
  go.disabled = !cnt.ok;
  go.innerHTML = `${ic('check')} Import ${cnt.ok} valid student${cnt.ok === 1 ? '' : 's'}`;
}
async function handleImportFile(file) {
  if (!file) return;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  try {
    let table;
    if (ext === 'csv' || ext === 'txt') {
      table = parseCSV(await file.text());
    } else if (ext === 'xlsx' || ext === 'xls') {
      if (!hasXLSX()) throw new Error('Excel reading is not available offline right now. Please save the file as CSV and upload it again (or add lib/xlsx.full.min.js).');
      const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      table = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: false });
    } else throw new Error('Unsupported file type. Please upload .xlsx, .xls or .csv');
    const rows = mapImportRows(table);
    if (!rows.length) throw new Error('The file has no student rows.');
    ui.imp = { rows, fileName: file.name, allowDupes: false };
    renderImportPreview();
    toast(`${rows.length} record(s) loaded. Review them below.`, 'info');
  } catch (e) { toast(e.message || 'Could not read the file.', 'error'); }
}

/* ====================== SUBJECTS ====================== */
function pageSubjects() {
  return `<div class="page-head"><h2>Subjects</h2><div class="btns"><button class="btn primary" data-act="subjectForm">${ic('plus')} Add Subject</button></div></div>
  <div class="panel"><div class="filters"><input type="search" id="sbSearch" placeholder="Search subjects…" value="${esc(ui.sbSearch)}" data-input="sbSearch"></div><div id="sbList"></div></div>`;
}
function renderSubjectList() {
  const q = norm(ui.sbSearch);
  const all = DB.subjects.slice().sort((a, b) => a.order - b.order);
  const list = all.filter(s => !q || norm(s.name).includes(q));
  $('#sbList').innerHTML = list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th style="width:70px">Order</th><th>Subject</th><th>Classes</th><th></th></tr></thead><tbody>
    ${list.map(s => `<tr><td>${s.order}</td><td><b>${esc(s.name)}</b></td>
      <td>${s.classes && s.classes.length ? s.classes.slice().sort((a, b) => classIdx(a) - classIdx(b)).map(c => `<span class="badge gray" style="margin:1px">${esc(c)}</span>`).join(' ') : '<span class="badge">All classes</span>'}</td>
      <td><div class="row-actions">
        <button class="icon-btn" title="Move up" data-act="subMove" data-id="${s.id}" data-d="-1" ${q ? 'disabled' : ''}>${ic('up')}</button>
        <button class="icon-btn" title="Move down" data-act="subMove" data-id="${s.id}" data-d="1" ${q ? 'disabled' : ''}>${ic('down')}</button>
        <button class="icon-btn" title="Edit" data-act="subjectForm" data-id="${s.id}">${ic('edit')}</button>
        <button class="icon-btn" title="Delete" style="color:var(--red)" data-act="subjectDel" data-id="${s.id}">${ic('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div>` : `<div class="empty">${all.length ? 'No subjects match your search.' : 'No subjects yet. Click “Add Subject”.'}</div>`;
}
function subjectForm(id) {
  const s = id ? DB.subjects.find(x => x.id === id) : null;
  const sel = new Set(s ? s.classes : []);
  openModal({
    title: s ? 'Edit Subject' : 'Add Subject',
    body: `<form id="mForm" data-form="subject" data-id="${s ? s.id : ''}" novalidate>
      <div class="grid g2"><div><label class="f">Subject Name <span class="req">*</span></label><input type="text" name="name" value="${esc(s ? s.name : '')}"></div>
      <div><label class="f">Order</label><input type="number" name="order" min="1" value="${s ? s.order : DB.subjects.length + 1}"></div></div>
      <label class="f" style="margin-top:14px">Applies to classes</label>
      <label class="check" style="margin-bottom:8px"><input type="checkbox" name="allc" ${sel.size === 0 ? 'checked' : ''} data-change="subAll"> <b>All classes</b></label>
      <div class="cls-pick">${CLASSES.map(c => `<label class="check"><input type="checkbox" name="cls" value="${c}" ${sel.has(c) ? 'checked' : ''} data-change="subCls"> ${c}</label>`).join('')}</div></form>`,
    footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="mForm">${ic('check')} Save Subject</button>`
  });
}

/* ====================== EXAMS ====================== */
function pageExams() {
  return `<div class="page-head"><h2>Examinations</h2><div class="btns"><button class="btn primary" data-act="examForm">${ic('plus')} Create Exam</button></div></div>
  <div class="panel">${DB.exams.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Examination</th><th>Session</th><th>Class</th><th>Dates</th><th>Subjects</th><th></th></tr></thead><tbody>
    ${DB.exams.map(e => `<tr><td><b>${esc(e.name)}</b>${e.reporting ? `<div class="small muted">Reporting: ${esc(fmtTime(e.reporting))}</div>` : ''}</td><td>${esc(e.session)}</td><td>${e.class === 'All' ? 'All classes' : esc(e.class)}</td>
      <td class="nowrap">${esc(fmtDate(e.start))} – ${esc(fmtDate(e.end))}</td><td><span class="badge ${e.timetable.length ? '' : 'amber'}">${e.timetable.length}</span></td>
      <td><div class="row-actions" style="flex-wrap:wrap">
        <button class="btn sm" data-act="examTT" data-id="${e.id}">${ic('clock', 14)} Timetable</button>
        <button class="btn sm" data-act="examAdmit" data-id="${e.id}">${ic('card', 14)} Admit Cards</button>
        <button class="btn sm" data-act="examPrint" data-id="${e.id}">${ic('printer', 14)} Print All</button>
        <button class="icon-btn" title="Edit" data-act="examForm" data-id="${e.id}">${ic('edit')}</button>
        <button class="icon-btn" title="Duplicate" data-act="examDup" data-id="${e.id}">${ic('copy')}</button>
        <button class="icon-btn" title="Delete" style="color:var(--red)" data-act="examDel" data-id="${e.id}">${ic('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">No examinations yet. Click “Create Exam”, then add its timetable.</div>'}</div>`;
}
function examForm(id) {
  const e = id ? getExam(id) : null;
  const v = (k, d = '') => esc(e ? (e[k] ?? d) : d);
  openModal({
    title: e ? 'Edit Examination' : 'Create Examination', size: 'lg',
    body: `<form id="mForm" data-form="exam" data-id="${e ? e.id : ''}" novalidate><div class="grid g2">
      <div class="span2"><label class="f">Exam Name / Type <span class="req">*</span></label><input type="text" name="name" value="${v('name')}" placeholder="e.g. Half Yearly Examination" list="examNames"><datalist id="examNames"><option>Half Yearly Examination</option><option>Annual Examination</option><option>Quarterly Examination</option><option>Unit Test 1</option><option>Unit Test 2</option><option>Pre-Board Examination</option></datalist></div>
      <div><label class="f">Academic Session <span class="req">*</span></label><input type="text" name="session" value="${v('session', DB.settings.session)}" placeholder="2026-27"></div>
      <div><label class="f">Class <span class="req">*</span></label><select name="class"><option value="All" ${e && e.class === 'All' ? 'selected' : ''}>All classes</option>${clsOptions(e ? e.class : '')}</select></div>
      <div><label class="f">Exam Start Date <span class="req">*</span></label><input type="date" name="start" value="${v('start')}"></div>
      <div><label class="f">Exam End Date <span class="req">*</span></label><input type="date" name="end" value="${v('end')}"></div>
      <div><label class="f">Examination Time – From</label><input type="time" name="tfrom" value="${v('tfrom', '10:00')}"></div>
      <div><label class="f">Examination Time – To</label><input type="time" name="tto" value="${v('tto', '12:30')}"></div>
      <div><label class="f">Reporting Time (optional)</label><input type="time" name="reporting" value="${v('reporting')}"></div>
      <div class="span2"><label class="f">Instructions (optional – leave blank to use default from Settings)</label><textarea name="instructions">${v('instructions')}</textarea></div>
    </div></form>`,
    footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="mForm">${ic('check')} ${e ? 'Update' : 'Create'} Exam</button>`
  });
}

/* ====================== TIMETABLE ====================== */
function pageTimetable() {
  if (!getExam(ui.ttExam)) ui.ttExam = DB.exams[0] ? DB.exams[0].id : '';
  const ex = getExam(ui.ttExam);
  const head = `<div class="page-head"><h2>Timetable Builder</h2></div>
  <div class="panel"><label class="f">Select examination</label>
    <select data-change="ttExam" style="max-width:520px">${DB.exams.length ? DB.exams.map(e => `<option value="${e.id}" ${e.id === ui.ttExam ? 'selected' : ''}>${esc(e.name)} – ${esc(e.session)} (${e.class === 'All' ? 'All classes' : esc(e.class)})</option>`).join('') : '<option value="">No exams created yet</option>'}</select></div>`;
  if (!ex) return head + `<div class="panel empty">Create an examination first in <a href="#exams">Exam Management</a>.</div>`;
  const tt = sortedTT(ex), auto = ex.autoSort !== false;
  const subs = DB.subjects.filter(s => !s.classes.length || ex.class === 'All' || s.classes.includes(ex.class)).sort((a, b) => a.order - b.order);
  return head + `
  <div class="panel"><h3>Add subject to timetable</h3>
    <form data-form="ttAdd" novalidate><div class="grid g4" style="align-items:end">
      <div><label class="f">Subject <span class="req">*</span></label><input type="text" name="subject" list="subList" placeholder="Select or type"><datalist id="subList">${subs.map(s => `<option value="${esc(s.name)}">`).join('')}</datalist></div>
      <div><label class="f">Exam Date <span class="req">*</span></label><input type="date" name="date" ${ex.start ? `min="${ex.start}"` : ''} ${ex.end ? `max="${ex.end}"` : ''} data-change="ttDatePreview"><div class="small muted" id="ttDay">&nbsp;</div></div>
      <div><label class="f">Start Time <span class="req">*</span></label><input type="time" name="start" value="${esc(ex.tfrom || '10:00')}"></div>
      <div><label class="f">End Time <span class="req">*</span></label><input type="time" name="end" value="${esc(ex.tto || '12:30')}"></div>
    </div><div style="margin-top:12px"><button class="btn primary" type="submit">${ic('plus')} Add to Timetable</button></div></form></div>
  <div class="panel"><div class="page-head" style="margin-bottom:10px"><h3 style="margin:0">Timetable – ${esc(ex.name)} ${esc(ex.session)}</h3>
    <div class="btns"><label class="check"><input type="checkbox" ${auto ? 'checked' : ''} data-change="ttAuto"> Auto-sort by date</label>
    <button class="btn sm" data-act="ttFillSubjects" title="Add every subject of this class with blank dates">${ic('plus', 14)} Add all class subjects</button></div></div>
    ${auto ? '' : '<div class="hint warn" style="margin-bottom:10px">Auto-sort is off – use the arrows to arrange the order manually.</div>'}
    ${tt.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Subject</th><th>Date</th><th>Day</th><th>Time</th><th></th></tr></thead><tbody>
    ${tt.map((r, i) => `<tr><td>${i + 1}</td><td><b>${esc(r.subject)}</b></td><td>${r.date ? esc(fmtDate(r.date)) : '<span class="badge amber">Set date</span>'}</td><td>${esc(dayName(r.date))}</td><td class="nowrap">${esc(timeRange(r.start, r.end))}</td>
      <td><div class="row-actions">${auto ? '' : `<button class="icon-btn" data-act="ttMove" data-id="${r.id}" data-d="-1" title="Up">${ic('up')}</button><button class="icon-btn" data-act="ttMove" data-id="${r.id}" data-d="1" title="Down">${ic('down')}</button>`}
      <button class="icon-btn" data-act="ttEdit" data-id="${r.id}" title="Edit">${ic('edit')}</button>
      <button class="icon-btn" style="color:var(--red)" data-act="ttDel" data-id="${r.id}" title="Delete">${ic('trash')}</button></div></td></tr>`).join('')}
    </tbody></table></div>` : '<div class="empty">No subjects in this timetable yet.</div>'}</div>`;
}
function ttEditForm(id) {
  const ex = getExam(ui.ttExam), r = ex.timetable.find(x => x.id === id);
  if (!r) return;
  openModal({
    title: 'Edit Timetable Entry',
    body: `<form id="mForm" data-form="ttEdit" data-id="${r.id}" novalidate><div class="grid g2">
      <div class="span2"><label class="f">Subject <span class="req">*</span></label><input type="text" name="subject" value="${esc(r.subject)}"></div>
      <div><label class="f">Exam Date <span class="req">*</span></label><input type="date" name="date" value="${esc(r.date)}"></div>
      <div><label class="f">Day</label><input type="text" value="${esc(dayName(r.date))}" disabled></div>
      <div><label class="f">Start Time</label><input type="time" name="start" value="${esc(r.start)}"></div>
      <div><label class="f">End Time</label><input type="time" name="end" value="${esc(r.end)}"></div></div></form>`,
    footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn primary" type="submit" form="mForm">${ic('check')} Update</button>`
  });
}

/* ====================== ADMIT CARD RENDERING ====================== */
const isUrl = v => /^https?:\/\/\S+$/i.test(String(v || '').trim());
/* student photo can be an uploaded image (data:) or a direct image link (https://...) */
const photoImg = (src, cls = '') => `<img ${cls ? `class="${cls}" ` : ''}src="${esc(src)}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span style=&quot;font-size:.7em;color:#b91c1c;text-align:center&quot;>Photo<br>not loaded</span>'">`;
const waitImages = (root, ms = 8000) => Promise.all($$('img', root).map(im => im.complete ? 0 : new Promise(r => { im.addEventListener('load', r, { once: true }); im.addEventListener('error', r, { once: true }); setTimeout(r, ms); })));
const clamp = (v, lo, hi, def) => { v = Number(v); return isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def; };
const hexOr = (v, def) => (/^#[0-9a-f]{6}$/i.test(v) ? v : def);
function designVars() {
  const d = { ...DESIGN_DEFAULTS, ...curDesign() }, D = DESIGN_DEFAULTS;
  return [
    `--cf:${(clamp(d.scale, 50, 150, 100) / 100).toFixed(3)}`, `--ff:${FONTS[d.fontFamily] || FONTS.Arial}`,
    `--bc:${hexOr(d.borderColor, D.borderColor)}`, `--bw:${clamp(d.borderWidth, .1, 1.5, D.borderWidth)}mm`, `--tc:${hexOr(d.textColor, D.textColor)}`,
    `--lg:${clamp(d.logoSize, 6, 30, D.logoSize)}mm`, `--sn:${clamp(d.schoolSize, 6, 30, D.schoolSize)}pt`, `--snc:${hexOr(d.schoolColor, D.schoolColor)}`,
    `--snw:${d.schoolBold ? 700 : 400}`, `--snt:${d.schoolUpper ? 'uppercase' : 'none'}`,
    `--ad:${clamp(d.addrSize, 4, 14, D.addrSize)}pt`, `--adc:${hexOr(d.addrColor, D.addrColor)}`,
    `--ti:${clamp(d.titleSize, 5, 20, D.titleSize)}pt`, `--tib:${hexOr(d.titleBg, D.titleBg)}`, `--tic:${hexOr(d.titleColor, D.titleColor)}`, `--se:${clamp(d.sessionSize, 5, 16, D.sessionSize)}pt`,
    `--de:${clamp(d.detailSize, 5, 16, D.detailSize)}pt`, `--pw:${clamp(d.photoW, 10, 40, D.photoW)}mm`, `--ph:${clamp(d.photoH, 10, 50, D.photoH)}mm`,
    `--ts:${clamp(d.tableSize, 4, 14, D.tableSize)}pt`, `--thb:${hexOr(d.thBg, D.thBg)}`, `--thc:${hexOr(d.thColor, D.thColor)}`, `--tbc:${hexOr(d.tableBorder, D.tableBorder)}`,
    `--rp:${clamp(d.rowPad, 0, 4, D.rowPad)}mm`, `--in:${clamp(d.instrSize, 4, 12, D.instrSize)}pt`, `--sgs:${clamp(d.sigSize, 5, 14, D.sigSize)}pt`, `--sgl:${clamp(d.sigLine, 3, 20, D.sigLine)}mm`
  ].join(';');
}
function cardHTML(s, ex) {
  const sc = DB.school, st = DB.settings, d = { ...DESIGN_DEFAULTS, ...curDesign() };
  const tt = sortedTT(ex);
  const addr = String(sc.address || '').replace(/\s*[\r\n]+\s*/g, ', ').trim();
  const cont1 = [sc.dise ? 'DISE/UDISE: ' + sc.dise : '', sc.recognition ? 'Recog. No.: ' + sc.recognition : ''].filter(Boolean).join('  |  ');
  const cont2 = [sc.phone ? 'Ph: ' + sc.phone : '', sc.email ? 'Email: ' + sc.email : '', sc.website || ''].filter(Boolean).join('  |  ');
  const instr = (ex.instructions || st.instructions || '').trim();
  const instrOne = instr.replace(/\s*[\r\n]+\s*/g, ' ');   // instructions flow in one paragraph right after “Instructions:”
  const detail = (l, v) => `<tr><td class="l">${l}</td><td class="v">${esc(v) || '&nbsp;'}</td></tr>`;
  return `<div class="acard" style="${designVars()}">
    <div class="hd ${sc.logo ? '' : 'nolg'}">${sc.logo ? `<div class="lg"><img src="${sc.logo}" alt=""></div>` : ''}
      <div class="nm"><div class="sn">${esc(sc.name || 'School Name')}</div>${addr ? `<div class="addr">${esc(addr)}</div>` : ''}
      ${d.showContact ? `${cont1 ? `<div class="cont">${esc(cont1)}</div>` : ''}${cont2 ? `<div class="cont">${esc(cont2)}</div>` : ''}` : ''}</div></div>
    <div class="tt">${esc(ex.name)} – ADMIT CARD</div>
    <div class="ss">Academic Session: ${esc(ex.session)}</div>
    <div class="dt"><table>
      ${detail("Student's Name", s.name)}${detail("Father's Name", s.father)}
      ${detail('Class / Section', s.class + (s.section ? ' / ' + s.section : ''))}
      ${detail('Roll No.', s.roll)}${detail('Scholar No.', s.scholar)}
      ${st.showAdmission ? detail('Admission No.', s.admission) : ''}</table>
      ${st.showPhoto ? `<div class="ph">${s.photo ? photoImg(s.photo) : 'Paste<br>Photo'}</div>` : ''}</div>
    <table class="tm"><thead><tr><th style="width:27%">Subject</th><th style="width:21%">Date</th><th style="width:19%">Day</th><th>Time</th></tr></thead><tbody>
      ${tt.length ? tt.map(r => `<tr><td class="sb">${esc(r.subject)}</td><td>${esc(fmtDate(r.date))}</td><td>${esc(dayName(r.date))}</td><td>${esc(timeRange(r.start, r.end))}</td></tr>`).join('') : '<tr><td colspan="4">Timetable not added</td></tr>'}</tbody></table>
    ${(st.showInstructions && instr) || ex.reporting ? `<div class="nt">${ex.reporting ? `<div class="rt"><b>Reporting Time: ${esc(fmtTime(ex.reporting))}</b></div>` : ''}${st.showInstructions && instr ? `<div class="ins"><b>Instructions:</b> ${esc(instrOne)}</div>` : ''}</div>` : ''}
    <div class="sg"><div><div class="ln ${d.sigLineStudent === false ? 'noline' : ''}"></div>${esc(st.studentLabel || "Student's Signature")}</div>
      <div><div class="ln ${d.sigLinePrincipal === false ? 'noline' : ''}">${st.showSignatureImage && st.principalSignature ? `<img src="${st.principalSignature}" alt="">` : ''}</div>${esc(st.principalLabel || 'Principal')}${st.principalName ? `<br>${esc(st.principalName)}` : ''}</div></div>
  </div>`;
}
function sheetsHTML(items, withTools) {
  const L = curLayout(), per = L.c * L.r, sheets = [];
  for (let i = 0; i < items.length; i += per) sheets.push(items.slice(i, i + per));
  return sheets.map(g => `<div class="sheet o-${L.o}" style="grid-template-columns:repeat(${L.c},minmax(0,1fr));grid-template-rows:repeat(${L.r},minmax(0,1fr))">${g.map(it => `<div class="slot">${withTools ? `<div class="slot-tools"><button class="btn sm primary" data-act="printOne" data-id="${it.s.id}">${ic('printer', 12)} Print this card</button></div>` : ''}${cardHTML(it.s, it.ex)}</div>`).join('')}</div>`).join('');
}
/* Auto-fit: school name -> ONE line, address -> max TWO lines, then shrink whole card text until nothing overflows.
   The header is identical on every card, so it is measured once (first card) and applied to all. */
function fitCards(root) {
  const cards = $$('.acard', root);
  if (!cards.length) return;
  const c0 = cards[0];
  const shrink = (card, prop, bad, min = .3, step = .025) => {
    let v = 1; card.style.setProperty(prop, '1');
    while (bad() && v > min) { v -= step; card.style.setProperty(prop, v.toFixed(3)); }
    return v;
  };
  const over = c => c.scrollHeight > c.clientHeight + 1;
  const sn = $('.sn', c0), ad = $('.addr', c0), cts = $$('.cont', c0);
  const f = { '--snf': sn ? shrink(c0, '--snf', () => sn.scrollWidth > sn.clientWidth + 1) : 1,
    '--adf': ad ? shrink(c0, '--adf', () => ad.scrollHeight > ad.clientHeight + 1) : 1,
    '--cof': cts.length ? shrink(c0, '--cof', () => cts.some(e => e.scrollWidth > e.clientWidth + 1)) : 1 };
  let cf = parseFloat(c0.style.getPropertyValue('--cf')) || 1;
  const cfBase = cf;
  while (over(c0) && cf > cfBase * .45) { cf -= .02; c0.style.setProperty('--cf', cf.toFixed(3)); }
  if (curDesign().autoFill !== false) {   // use leftover space: grow timetable row height while a small gap above the signatures remains
    const sg = $('.sg', c0), prev = sg && sg.previousElementSibling, cr = c0.getBoundingClientRect();
    if (prev) {
      let x = 1;
      while (x < 6) {
        const nx = x + .2; c0.style.setProperty('--rpx', nx.toFixed(2));
        const gap = sg.getBoundingClientRect().top - prev.getBoundingClientRect().bottom;
        if (over(c0) || gap < cr.height * .06) break;
        x = nx;
      }
      c0.style.setProperty('--rpx', x.toFixed(2)); f['--rpx'] = x;
    }
  }
  cards.forEach(c => { if (c !== c0) { for (const k in f) c.style.setProperty(k, f[k].toFixed(3)); c.style.setProperty('--cf', cf.toFixed(3)); } });
  // individual safety pass (e.g. a student with a very long name)
  cards.forEach(c => {
    let v = parseFloat(c.style.getPropertyValue('--cf')) || cf;
    while (over(c) && v > cfBase * .4) { v -= .02; c.style.setProperty('--cf', v.toFixed(3)); }
  });
}
function setPageStyle() {
  const L = curLayout();
  let st = $('#pageStyle');
  if (!st) { st = document.createElement('style'); st.id = 'pageStyle'; document.head.appendChild(st); }
  st.textContent = `@page{size:A4 ${L.o === 'l' ? 'landscape' : 'portrait'};margin:0}@media print{html,body{width:${L.o === 'l' ? 297 : 210}mm!important}}`;
}
function logCards(ex, ids) {
  const at = nowISO();
  ids.forEach(id => {
    const l = DB.cardsLog.find(x => x.examId === ex.id && x.studentId === id);
    if (l) l.at = at; else DB.cardsLog.push({ id: uid(), examId: ex.id, studentId: id, at });
  });
  save();
}
async function printItems(items, title) {
  if (!items.length) return toast('Nothing to print.', 'error');
  setPageStyle();
  const pa = $('#printArea');
  pa.innerHTML = sheetsHTML(items, false);
  if ($$('img[src^="http"]', pa).length) toast('Loading student photos from their links… printing will open in a moment.', 'info');
  await waitImages(pa);
  fitCards(pa);
  const old = document.title;
  if (title) document.title = title;
  const done = () => { document.title = old; pa.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 150);
}

/* ====================== ADMIT CARD PAGE ====================== */
function pageAdmit() {
  const A = ui.admit;
  if (A.examId && !getExam(A.examId)) { A.examId = ''; A.gen = null; }
  const ex = getExam(A.examId);
  const ss = sessions();
  const exList = DB.exams.filter(e => !A.session || e.session === A.session);
  const st = DB.settings;
  return `<div class="page-head"><h2>Admit Card Maker</h2></div>
  <div class="admit-layout"><div>
    <div class="panel"><h3>1. Choose examination</h3>
      <div class="grid"><div><label class="f">Academic Session</label><select data-change="adSession"><option value="">All sessions</option>${ss.map(s => `<option ${s === A.session ? 'selected' : ''}>${esc(s)}</option>`).join('')}</select></div>
      <div><label class="f">Examination <span class="req">*</span></label><select data-change="adExam"><option value="">Select examination</option>${exList.map(e => `<option value="${e.id}" ${e.id === A.examId ? 'selected' : ''}>${esc(e.name)} – ${esc(e.session)}${e.class === 'All' ? '' : ' (' + esc(e.class) + ')'}</option>`).join('')}</select></div>
      <div><label class="f">Class</label><select data-change="adClass" ${ex && ex.class !== 'All' ? 'disabled' : ''}>${ex && ex.class !== 'All' ? `<option>${esc(ex.class)}</option>` : clsOptions(A.cls, 'All classes')}</select></div></div>
      ${ex && !ex.timetable.length ? `<div class="hint warn" style="margin-top:10px">${ic('alert')} This exam has no timetable yet. <a href="#timetable" data-act="examTT" data-id="${ex.id}">Add timetable</a></div>` : ''}
      ${!DB.exams.length ? `<div class="hint warn" style="margin-top:10px">No exams yet. <a href="#exams">Create an examination</a> first.</div>` : ''}
    </div>
    <div class="panel"><h3>2. Select students</h3>
      <input type="search" placeholder="Search students…" value="${esc(A.search)}" data-input="adSearch" style="margin-bottom:8px">
      <div id="adList"></div>
      <div class="small muted" id="adCount" style="margin-top:6px"></div></div>
    <div class="panel"><h3>3. Card options</h3>
      <div class="grid"><label class="check"><input type="checkbox" data-change="opt" data-k="showPhoto" ${st.showPhoto ? 'checked' : ''}> Student photo box</label>
      <label class="check"><input type="checkbox" data-change="opt" data-k="showInstructions" ${st.showInstructions ? 'checked' : ''}> Examination instructions</label>
      <label class="check"><input type="checkbox" data-change="opt" data-k="showSignatureImage" ${st.showSignatureImage ? 'checked' : ''}> Principal signature image</label></div></div>
    <div class="panel"><h3>4. Generate &amp; print</h3>
      <div class="grid">
        <button class="btn primary" data-act="adGenerate">${ic('refresh')} Generate / Refresh Preview</button>
        <button class="btn" data-act="adPrintSelected">${ic('printer')} Print Selected Students</button>
        <button class="btn" data-act="adPrintAll">${ic('printer')} Print All Students in List ${A.cls || (ex && ex.class !== 'All') ? '(Class-wise)' : ''}</button>
        <button class="btn" data-act="adPdf">${ic('download')} Download as PDF</button>
      </div>
      <div class="small muted" style="margin-top:8px">PDF: in the print window choose <b>Save as PDF</b> as the destination, paper <b>A4</b>, margins <b>None</b>, and turn on <b>Background graphics</b>.</div></div>
  </div>
  <div><div class="panel"><h3>Preview <span class="small muted" id="pvInfo"></span></h3><div class="preview-wrap" id="adPreview"><div class="empty">Select an examination and students, then click “Generate / Refresh Preview”.</div></div></div></div></div>`;
}
function adList() {
  const A = ui.admit, ex = getExam(A.examId);
  const box = $('#adList');
  if (!box) return [];
  if (!ex) { box.innerHTML = '<div class="empty">Select an examination first.</div>'; $('#adCount').textContent = ''; return []; }
  const q = norm(A.search);
  const list = studentsForExam(ex, ex.class === 'All' ? A.cls : '').filter(s => !q || [s.name, s.father, s.roll, s.scholar].some(v => norm(v).includes(q)));
  const all = list.length && list.every(s => A.sel.has(s.id));
  box.innerHTML = list.length ? `<div class="stu-pick"><label class="head"><input type="checkbox" data-change="adSelAll" ${all ? 'checked' : ''}> Select all (${list.length})</label>
    ${list.map(s => `<label><input type="checkbox" data-change="adSel" data-id="${s.id}" ${A.sel.has(s.id) ? 'checked' : ''}> <span><b>${esc(s.name)}</b> <span class="muted">• ${esc(clsLabel(s))} • Roll ${esc(s.roll || '-')}</span></span></label>`).join('')}</div>`
    : '<div class="empty">No students found for this class. <a href="#students">Add students</a></div>';
  $('#adCount').textContent = `${A.sel.size} selected`;
  return list;
}
function afterAdmit() {
  adList();
  if (ui.admit.gen) renderPreview();
}
function chosenItems(ids) {
  const ex = getExam(ui.admit.examId);
  return ids.map(id => DB.students.find(s => s.id === id)).filter(Boolean).sort(cmpStudents).map(s => ({ s, ex }));
}
function renderPreview() {
  const A = ui.admit, wrap = $('#adPreview');
  if (!wrap) return;
  const ex = getExam(A.genExam);
  if (!ex || !A.gen || !A.gen.length) { wrap.innerHTML = '<div class="empty">Select an examination and students, then click “Generate / Refresh Preview”.</div>'; $('#pvInfo').textContent = ''; return; }
  const items = A.gen.map(id => DB.students.find(s => s.id === id)).filter(Boolean).sort(cmpStudents).map(s => ({ s, ex }));
  const per = curLayout().c * curLayout().r;
  setPageStyle();
  wrap.innerHTML = sheetsHTML(items, true);
  $('#pvInfo').textContent = `– ${items.length} card${items.length === 1 ? '' : 's'}, ${Math.ceil(items.length / per)} A4 page${items.length > per ? 's' : ''}`;
  fitPreview();
  fitCards(wrap);
}
function fitPreview() {
  const base = curLayout().o === 'l' ? 1123 : 794;
  $$('.preview-wrap').forEach(w => { w.style.setProperty('--z', Math.min(1, Math.max(.3, (w.clientWidth - 28) / base)).toFixed(3)); });
}
function admitCheck() {
  const ex = getExam(ui.admit.examId);
  if (!ex) { toast('Please select an examination first.', 'error'); return null; }
  if (!DB.school.name) toast('School name is empty – add it in School Profile so it appears on the cards.', 'warn');
  if (!ex.timetable.length) toast('This exam has no timetable yet – the cards will show “Timetable not added”.', 'warn');
  return ex;
}
// Returns the list of student ids that may be generated (all of them in offline mode), or null when nothing may be generated.
// In cloud mode the SERVER decides (authorize_admit_cards RPC) – the browser's idea of the subscription is never trusted.
async function adGenerate(ids) {
  const ex = admitCheck(); if (!ex) return null;
  if (!ids.length) { toast('Select at least one student.', 'error'); return null; }
  if (CLOUD.active) {
    const r = await CLOUD.authorize(ex, ids, DB);
    if (r.blocked && r.blocked.length) CLOUD.showBlocked(ex, r.blocked, r.allowed.length, ids.length);
    if (!r.allowed.length) return null;
    ids = r.allowed;
    if (r.cardsLog) DB.cardsLog = r.cardsLog;
  } else logCards(ex, ids);
  ui.admit.gen = ids.slice(); ui.admit.genExam = ex.id;
  renderPreview();
  return ids;
}

/* ====================== BACKUP ====================== */
function pageBackup() {
  const size = (() => { try { return CLOUD.active ? JSON.stringify(DB).length : (localStorage.getItem(KEY) || '').length; } catch (e) { return 0; } })();
  return `<div class="page-head"><h2>Backup &amp; Restore</h2></div>
  <div class="grid g2">
  <div class="panel"><h3>Download backup</h3><p class="muted">Saves school profile, students, subjects, exams, timetables, settings, logo and signature into one JSON file.</p>
    <p class="small">Students: <b>${DB.students.length}</b> • Subjects: <b>${DB.subjects.length}</b> • Exams: <b>${DB.exams.length}</b> • Data size: <b>${(size / 1024).toFixed(1)} KB</b><br>Last backup: <b>${DB.meta.lastBackup ? esc(fmtStamp(DB.meta.lastBackup)) : 'never'}</b></p>
    <button class="btn primary" data-act="backupDownload">${ic('download')} Download Backup (JSON)</button></div>
  <div class="panel"><h3>Restore from backup</h3><p class="muted">Choose a backup file made by this app. Your current data will be <b>replaced</b> (you will be asked to confirm).</p>
    <input type="file" accept=".json,application/json" data-change="restoreFile"></div>
  <div class="panel span2" style="border-color:#fecaca"><h3 style="color:var(--red)">Reset all data</h3><p class="muted">Permanently deletes everything stored in this browser. Download a backup first.</p>
    <button class="btn outline-danger" data-act="resetAll">${ic('trash')} Reset All Data…</button></div></div>`;
}
function backupDownload() {
  DB.meta.lastBackup = nowISO(); save();
  const stamp = new Date().toISOString().slice(0, 10);
  downloadBlob(new Blob([JSON.stringify({ app: 'SchoolAdmitCardMaker', exportedAt: nowISO(), data: DB }, null, 2)], { type: 'application/json' }), `admit-card-backup-${stamp}.json`);
  toast('Backup downloaded.');
  if (ui.page === 'backup') render();
}

/* ====================== SETTINGS ====================== */
function pageSettings() {
  const st = DB.settings;
  return `<form data-form="settings" novalidate>
  <div class="panel"><h3>Admit Card Settings</h3><div class="grid g2">
    <div><label class="f">Default Academic Session</label><input type="text" name="session" value="${esc(st.session)}" placeholder="2026-27"></div>
    <div><label class="f">Fonts, colours, layout</label><button type="button" class="btn" data-act="nav" data-page="designer">${ic('edit')} Open Card Designer</button></div>
    <div><label class="f">Student signature label</label><input type="text" name="studentLabel" value="${esc(st.studentLabel)}"></div>
    <div><label class="f">Principal label</label><input type="text" name="principalLabel" value="${esc(st.principalLabel)}"></div>
    <div><label class="f">Principal name (optional)</label><input type="text" name="principalName" value="${esc(st.principalName)}"></div>
    <div class="span2"><label class="f">Default examination instructions</label><textarea name="instructions" style="min-height:100px">${esc(st.instructions)}</textarea></div>
    <div class="span2 grid g2"><label class="check"><input type="checkbox" name="showPhoto" ${st.showPhoto ? 'checked' : ''}> Show student photo box</label>
      <label class="check"><input type="checkbox" name="showInstructions" ${st.showInstructions ? 'checked' : ''}> Show instructions on card</label>
      <label class="check"><input type="checkbox" name="showSignatureImage" ${st.showSignatureImage ? 'checked' : ''}> Show principal signature image</label>
      <label class="check"><input type="checkbox" name="showAdmission" ${st.showAdmission ? 'checked' : ''}> Show admission number</label></div>
  </div><div style="margin-top:16px"><button class="btn primary" type="submit">${ic('check')} Save Settings</button></div></div></form>
  <div class="panel"><h3>Principal Signature</h3><div class="uploader"><div class="pv wide" id="sigPv">${st.principalSignature ? `<img src="${st.principalSignature}" alt="">` : 'No signature'}</div>
    <div><input type="file" accept="image/*" data-change="sigFile"><div class="small muted" style="margin:6px 0">Sign on white paper, photograph/scan it and upload.</div>
    <button class="btn sm outline-danger ${st.principalSignature ? '' : 'hide'}" id="sigRm" data-act="sigRemove">${ic('trash', 14)} Remove signature</button></div></div></div>
  <div class="panel"><h3>Print Test</h3><p class="muted" style="margin-top:0">Prints one A4 page with 4 sample admit cards (2 × 2) so you can check your printer before printing real cards.</p>
    <button class="btn" data-act="printTest">${ic('printer')} Print Test Page</button></div>`;
}

/* ====================== CARD DESIGNER ====================== */
const DS_SECTIONS = [
  ['Page layout & general', [
    ['layout', 'select', 'Paper orientation & cards per page', Object.entries(LAYOUTS).map(([k, v]) => [k, v.label])],
    ['fontFamily', 'select', 'Font style', Object.keys(FONTS).map(k => [k, k])],
    ['scale', 'range', 'Overall text size (%)', { min: 60, max: 130, step: 1, unit: '%' }],
    ['rowPad', 'range', 'Timetable row height (mm)', { min: 0.2, max: 3, step: 0.1, unit: ' mm' }],
    ['autoFill', 'check', 'Auto-fill empty space (taller timetable rows)'],
    ['borderColor', 'color', 'Card border colour'],
    ['borderWidth', 'range', 'Border thickness (mm)', { min: 0.1, max: 1.2, step: 0.05, unit: ' mm' }],
    ['textColor', 'color', 'Main text colour']]],
  ['School header', [
    ['logoSize', 'range', 'Logo size', { min: 8, max: 26, step: 1, unit: ' mm' }],
    ['schoolSize', 'range', 'School name size (one line – shrinks to fit)', { min: 8, max: 24, step: 0.5, unit: ' pt' }],
    ['schoolColor', 'color', 'School name colour'],
    ['schoolBold', 'check', 'Bold school name'],
    ['schoolUpper', 'check', 'CAPITAL letters for school name'],
    ['addrSize', 'range', 'Address & contact text size (address max 2 lines)', { min: 5, max: 11, step: 0.5, unit: ' pt' }],
    ['addrColor', 'color', 'Address & contact colour'],
    ['showContact', 'check', 'Show DISE / phone / email lines']]],
  ['Exam title bar', [
    ['titleSize', 'range', 'Title text size', { min: 6, max: 16, step: 0.5, unit: ' pt' }],
    ['titleBg', 'color', 'Title bar background'],
    ['titleColor', 'color', 'Title bar text colour'],
    ['sessionSize', 'range', 'Academic session text size', { min: 6, max: 14, step: 0.5, unit: ' pt' }]]],
  ['Student details', [
    ['detailSize', 'range', 'Details text size', { min: 6, max: 14, step: 0.5, unit: ' pt' }],
    ['photoW', 'range', 'Photo box width', { min: 14, max: 34, step: 1, unit: ' mm' }],
    ['photoH', 'range', 'Photo box height', { min: 16, max: 42, step: 1, unit: ' mm' }]]],
  ['Timetable table', [
    ['tableSize', 'range', 'Table text size', { min: 5, max: 12, step: 0.5, unit: ' pt' }],
    ['thBg', 'color', 'Table heading background'],
    ['thColor', 'color', 'Table heading text colour'],
    ['tableBorder', 'color', 'Table line colour']]],
  ['Instructions & signatures', [
    ['instrSize', 'range', 'Instructions text size', { min: 5, max: 10, step: 0.5, unit: ' pt' }],
    ['sigSize', 'range', 'Signature label size', { min: 6, max: 12, step: 0.5, unit: ' pt' }],
    ['sigLine', 'range', 'Signature space height', { min: 4, max: 18, step: 1, unit: ' mm' }],
    ['sigLineStudent', 'check', 'Show line above Student / Parent signature'],
    ['sigLinePrincipal', 'check', 'Show line above Principal signature']]]
];
function dsControl([k, t, label, o]) {
  const v = curDesign()[k], at = `data-input="dsn" data-change="dsn" data-k="${k}"`;
  if (t === 'select') return `<div><label class="f">${label}</label><select ${at}>${o.map(([val, l]) => `<option value="${esc(val)}" ${val === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
  if (t === 'color') return `<div><label class="f">${label}</label><input type="color" value="${esc(v)}" ${at} style="height:36px;padding:2px"></div>`;
  if (t === 'check') return `<div style="align-self:end;padding-bottom:6px"><label class="check"><input type="checkbox" ${v ? 'checked' : ''} ${at}> ${label}</label></div>`;
  return `<div><label class="f">${label}: <output data-unit="${esc(o.unit)}">${v}${o.unit}</output></label><input type="range" min="${o.min}" max="${o.max}" step="${o.step}" value="${v}" ${at}></div>`;
}
function pageDesigner() {
  if (!getExam(ui.dsExam)) ui.dsExam = DB.exams[0] ? DB.exams[0].id : '';
  return `<div class="page-head"><h2>Admit Card Designer</h2><div class="btns">
      <button class="btn" data-act="dsReset">${ic('refresh')} Reset design</button>
      <button class="btn primary" data-act="printTest">${ic('printer')} Print Test Page</button></div></div>
  <div class="admit-layout"><div>
    <div class="panel"><h3>Quick colour themes</h3><div class="preset-row">${Object.entries(PRESETS).map(([k, p]) => `<button class="preset" data-act="dsPreset" data-p="${k}"><i style="background:${p.c}"></i>${p.label}</button>`).join('')}</div>
      <div class="small muted" style="margin-top:8px">Theme sirf colours badalta hai. Neeche har cheez apne hisaab se badal sakte ho. Changes turant save hote hain.</div></div>
    ${DS_SECTIONS.map(([title, ctrls]) => `<div class="panel"><h3>${title}</h3><div class="ds-grid">${ctrls.map(dsControl).join('')}</div></div>`).join('')}
  </div>
  <div class="sticky-pv"><div class="panel"><h3>Live preview <span class="small muted" id="dsInfo"></span></h3>
    ${DB.exams.length ? `<select data-change="dsExam" style="margin-bottom:10px">${DB.exams.map(e => `<option value="${e.id}" ${e.id === ui.dsExam ? 'selected' : ''}>Preview with: ${esc(e.name)} ${esc(e.session)}</option>`).join('')}</select>` : '<div class="hint" style="margin-bottom:10px">Sample data is shown. Create an exam to preview with your own timetable.</div>'}
    <div class="preview-wrap" id="dsPreview"></div>
    <div class="small muted" style="margin-top:8px">School name hamesha 1 line mein aur address max 2 line mein rahega. Agar text zyada ho to card ke andar apne aap chhota ho jata hai.</div></div></div></div>`;
}
function sampleExam() {
  return { id: 'sample', name: 'Half Yearly Examination', session: DB.settings.session || '2026-27', class: 'Class 5', reporting: '10:30', instructions: '', autoSort: true,
    timetable: [['Hindi', '2026-12-01'], ['Mathematics', '2026-12-02'], ['Social Science', '2026-12-04']].map(([subject, date]) => ({ id: uid(), subject, date, start: '11:00', end: '13:30' })) };
}
const sampleStudent = (i = 0) => ({ id: 'smp' + i, name: ['Abhishek Verma', 'Diya Verma', 'Kabir Singh', 'Ananya Patel', 'Rohan Gupta', 'Isha Jain'][i % 6], father: ['Ramavtar Verma', 'Anil Verma', 'Manoj Singh', 'Suresh Patel', 'Vikas Gupta', 'Sanjay Jain'][i % 6], roll: String(701 + i), scholar: 'S' + (1001 + i), admission: '', class: 'Class 7', section: '', photo: '' });
function renderDesignPreview() {
  const wrap = $('#dsPreview');
  if (!wrap) return;
  const L = curLayout(), n = L.c * L.r;
  let ex = getExam(ui.dsExam), s = ex && studentsForExam(ex)[0];
  if (!ex) ex = sampleExam();
  const items = Array.from({ length: n }, (_, i) => ({ s: s || sampleStudent(i), ex }));
  setPageStyle();
  wrap.innerHTML = sheetsHTML(items, false);
  const info = $('#dsInfo'); if (info) info.textContent = `– ${n} cards on one A4 ${L.o === 'l' ? 'landscape' : 'portrait'} page`;
  fitPreview();
  fitCards(wrap);
}
function dsApply(el, final) {
  const k = el.dataset.k;
  curDesign()[k] = el.type === 'checkbox' ? el.checked : (el.type === 'range' || el.type === 'number') ? Number(el.value) : el.value;
  const o = el.parentElement.querySelector('output'); if (o) o.textContent = el.value + (o.dataset.unit || '');
  if (final) save();
  renderDesignPreview();
}

/* ====================== ACTIONS (click) ====================== */
const actions = {
  nav: d => go(d.page),
  toggleSidebar: () => document.body.classList.toggle('side-open'),
  closeSidebar: () => document.body.classList.remove('side-open'),
  closeModal,
  addStudentGo: () => { go('students'); setTimeout(() => studentForm(), 30); },

  /* school */
  logoRemove: async () => { DB.school.logo = ''; save(); $('#logoPv').textContent = 'No logo'; $('#logoRm').classList.add('hide'); toast('Logo removed.'); },
  sigRemove: () => { DB.settings.principalSignature = ''; save(); $('#sigPv').textContent = 'No signature'; $('#sigRm').classList.add('hide'); toast('Signature removed.'); },

  /* students */
  studentForm: d => studentForm(d.id),
  studentDel: async d => {
    const s = DB.students.find(x => x.id === d.id); if (!s) return;
    if (!await confirmBox({ title: 'Delete student', message: `Delete <b>${esc(s.name)}</b> (${esc(clsLabel(s))})? This cannot be undone.` })) return;
    DB.students = DB.students.filter(x => x.id !== d.id); DB.cardsLog = DB.cardsLog.filter(l => l.studentId !== d.id);
    ui.sel.delete(d.id); ui.admit.sel.delete(d.id); save(); renderStudentList(); toast('Student deleted.');
  },
  deleteSelected: async () => {
    const n = ui.sel.size; if (!n) return;
    if (!await confirmBox({ title: 'Delete students', message: `Delete <b>${n}</b> selected student${n > 1 ? 's' : ''}? This cannot be undone.` })) return;
    DB.students = DB.students.filter(s => !ui.sel.has(s.id)); DB.cardsLog = DB.cardsLog.filter(l => !ui.sel.has(l.studentId));
    ui.sel.forEach(id => ui.admit.sel.delete(id)); ui.sel.clear(); save(); renderStudentList(); toast(`${n} student(s) deleted.`);
  },
  clearSel: () => { ui.sel.clear(); renderStudentList(); },
  photoRemove: () => { ui.modalPhoto = ''; $('#phPv').textContent = 'Photo'; const u = $('#mForm [name=photoUrl]'); if (u) u.value = ''; },
  stPg: d => { ui.stPage += Number(d.d); renderStudentList(); },
  exportStudents: () => {
    if (!DB.students.length) return toast('There are no students to export.', 'error');
    const rows = [IMPORT_HEAD.concat(['Gender'])].concat(DB.students.slice().sort(cmpStudents).map(s => [s.name, s.father, s.mother, s.roll, s.scholar, s.admission, s.class, s.section, isUrl(s.photo) ? s.photo : '', s.gender]));
    const t = saveTable(rows, 'students', 'Students');
    toast(`Exported ${DB.students.length} students as ${t.toUpperCase()}.${t === 'csv' ? ' (Excel library not loaded – CSV opens in Excel.)' : ''}`);
  },
  admitForSelected: () => { ui.admit.sel = new Set(ui.sel); ui.admit.examId = ''; ui.admit.gen = null; go('admit'); toast('Now choose an examination to create cards for the selected students.', 'info'); },

  /* import */
  pickImport: () => $('#impFile').click(),
  downloadTemplate: () => {
    const rows = [IMPORT_HEAD, ['Aarav Sharma', 'Rakesh Sharma', 'Sunita Sharma', '1', 'S1001', 'A-2201', 'Class 5', 'A', 'https://i.postimg.cc/Ls6n7qp8/Whats-App-Image-2026-11-30-at-9-51-49-PM.jpg'], ['Diya Verma', 'Anil Verma', 'Neha Verma', '2', 'S1002', 'A-2202', 'Class 5', 'A', '']];
    const t = saveTable(rows, 'student-import-template', 'Students');
    toast(`Sample template downloaded (${t.toUpperCase()}).`);
  },
  clearImport: () => { ui.imp = { rows: [], fileName: '' }; renderImportPreview(); },
  skipInvalid: () => { ui.imp.rows = ui.imp.rows.filter(r => r.status === 'ok'); renderImportPreview(); toast('Invalid and duplicate rows removed.', 'info'); },
  doImport: () => {
    validateImport();
    const good = ui.imp.rows.filter(r => r.status === 'ok' && !r.skip);
    if (!good.length) return toast('No valid records to import.', 'error');
    good.forEach(r => DB.students.push({ id: uid(), name: r.name, father: r.father, mother: r.mother, roll: r.roll, scholar: r.scholar, admission: r.admission, class: normClass(r.class), section: r.section, gender: '', photo: r.photo || '', createdAt: nowISO() }));
    if (!save()) { DB.students.splice(DB.students.length - good.length, good.length); return; }
    const left = ui.imp.rows.length - good.length;
    ui.imp = { rows: [], fileName: '' };
    toast(`${good.length} student(s) imported.${left ? ` ${left} row(s) were skipped.` : ''}`);
    go('students');
  },

  /* subjects */
  subjectForm: d => subjectForm(d.id),
  subjectDel: async d => {
    const s = DB.subjects.find(x => x.id === d.id); if (!s) return;
    if (!await confirmBox({ title: 'Delete subject', message: `Delete subject <b>${esc(s.name)}</b>? Existing timetables keep their entries.` })) return;
    DB.subjects = DB.subjects.filter(x => x.id !== d.id); save(); renderSubjectList(); toast('Subject deleted.');
  },
  subMove: d => {
    const arr = DB.subjects.slice().sort((a, b) => a.order - b.order);
    const i = arr.findIndex(s => s.id === d.id), j = i + Number(d.d);
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; arr.forEach((s, k) => s.order = k + 1);
    save(); renderSubjectList();
  },

  /* exams */
  examForm: d => examForm(d.id),
  examDel: async d => {
    const e = getExam(d.id); if (!e) return;
    if (!await confirmBox({ title: 'Delete examination', message: `Delete <b>${esc(e.name)} ${esc(e.session)}</b> along with its timetable? This cannot be undone.${CLOUD.active ? CLOUD.examDeleteWarning(e.id) : ''}` })) return;
    DB.exams = DB.exams.filter(x => x.id !== d.id); DB.cardsLog = DB.cardsLog.filter(l => l.examId !== d.id);
    if (ui.admit.examId === d.id) { ui.admit.examId = ''; ui.admit.gen = null; }
    save(); render(); toast('Examination deleted.');
  },
  examDup: d => {
    const e = getExam(d.id); if (!e) return;
    const c = JSON.parse(JSON.stringify(e)); c.id = uid(); c.name = e.name + ' (Copy)'; c.timetable.forEach(t => t.id = uid());
    DB.exams.push(c); save(); render(); toast('Examination duplicated with its timetable.');
  },
  examTT: d => { ui.ttExam = d.id; go('timetable'); },
  examAdmit: d => { const e = getExam(d.id); ui.admit = { examId: e.id, session: '', cls: '', search: '', sel: new Set(), gen: null, genExam: '' }; go('admit'); },
  examPrint: d => {
    const e = getExam(d.id); if (!e) return;
    const list = studentsForExam(e);
    if (!list.length) return toast('No students found for this examination’s class.', 'error');
    ui.admit.examId = e.id;
    if (!e.timetable.length) toast('This exam has no timetable yet.', 'warn');
    logCards(e, list.map(s => s.id));
    printItems(list.map(s => ({ s, ex: e })), `Admit Cards - ${e.name} ${e.session}`);
  },

  /* timetable */
  ttDel: async d => {
    const ex = getExam(ui.ttExam), r = ex.timetable.find(x => x.id === d.id); if (!r) return;
    if (!await confirmBox({ title: 'Delete entry', message: `Remove <b>${esc(r.subject)}</b> from the timetable?` })) return;
    ex.timetable = ex.timetable.filter(x => x.id !== d.id); save(); render(); toast('Entry removed.');
  },
  ttEdit: d => ttEditForm(d.id),
  ttMove: d => {
    const ex = getExam(ui.ttExam); const arr = ex.timetable;
    const i = arr.findIndex(t => t.id === d.id), j = i + Number(d.d);
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]]; save(); render();
  },
  ttFillSubjects: () => {
    const ex = getExam(ui.ttExam);
    const subs = DB.subjects.filter(s => !s.classes.length || ex.class === 'All' || s.classes.includes(ex.class)).sort((a, b) => a.order - b.order);
    const have = new Set(ex.timetable.map(t => norm(t.subject)));
    const add = subs.filter(s => !have.has(norm(s.name)));
    if (!add.length) return toast('All subjects are already in the timetable.', 'info');
    add.forEach(s => ex.timetable.push({ id: uid(), subject: s.name, date: '', start: ex.tfrom || '10:00', end: ex.tto || '12:30' }));
    save(); render(); toast(`${add.length} subject(s) added. Please set their dates with the edit button.`, 'info');
  },

  /* admit */
  adGenerate: async () => { if (await adGenerate(chosenIdsSelected())) toast('Preview generated.'); },
  adPrintSelected: async () => { const ok = await adGenerate(chosenIdsSelected()); if (ok) printItems(chosenItems(ok), titleFor()); },
  adPrintAll: async () => {
    const ex = admitCheck(); if (!ex) return;
    const list = studentsForExam(ex, ex.class === 'All' ? ui.admit.cls : '');
    if (!list.length) return toast('No students in this list.', 'error');
    const ids = list.map(s => s.id);
    ui.admit.sel = new Set(ids);
    const ok = await adGenerate(ids); if (ok) { adList(); printItems(chosenItems(ok), titleFor()); }
  },
  adPdf: async () => {
    const ok = await adGenerate(chosenIdsSelected());
    if (!ok) return;
    toast('In the print window, set Destination to “Save as PDF”.', 'info');
    setTimeout(() => printItems(chosenItems(ok), titleFor()), 600);
  },
  printOne: d => {
    const ex = getExam(ui.admit.genExam), s = DB.students.find(x => x.id === d.id);
    if (ex && s && (!CLOUD.active || (ui.admit.gen || []).includes(s.id))) printItems([{ s, ex }], `Admit Card - ${s.name}`);
  },

  /* designer */
  dsPreset: d => { Object.assign(curDesign(), PRESETS[d.p].v); save(); render(); toast(PRESETS[d.p].label + ' theme applied.'); },
  dsReset: async () => {
    if (!await confirmBox({ title: 'Reset design', okText: 'Reset', danger: false, message: 'Reset all card design settings (layout, fonts, colours, sizes) to the default?' })) return;
    DB.settings.design = { ...DESIGN_DEFAULTS }; save(); render(); toast('Design reset to default.');
  },

  /* backup / settings */
  backupDownload,
  resetAll: () => {
    openModal({
      title: 'Reset all data', size: 'sm',
      body: `<p style="margin-top:0">This permanently deletes <b>all</b> students, subjects, exams, timetables, logo and settings stored in this browser.</p>
      <button class="btn sm" data-act="backupDownload">${ic('download', 14)} Download a backup first</button>
      <label class="f" style="margin-top:14px">Type <b>RESET</b> to confirm</label><input type="text" id="resetTxt" autocomplete="off">`,
      footer: `<button class="btn" data-act="closeModal">Cancel</button><button class="btn danger" data-act="resetConfirm">Delete everything</button>`
    });
  },
  resetConfirm: () => {
    if ($('#resetTxt').value.trim() !== 'RESET') return toast('Type RESET exactly to confirm.', 'error');
    DB = defaults(); DB.subjects = CLOUD.active ? [] : DB.subjects; save(); closeModal();
    ui.sel = new Set(); ui.admit = { examId: '', session: '', cls: '', search: '', sel: new Set(), gen: null, genExam: '' }; ui.imp = { rows: [], fileName: '' };
    render(); toast('All data has been reset.');
  },
  printTest: () => {
    const L = curLayout(), n = L.c * L.r;
    printItems(Array.from({ length: n }, (_, i) => ({ s: sampleStudent(i), ex: sampleExam() })), 'Print Test');
  }
};
const chosenIdsSelected = () => Array.from(ui.admit.sel).filter(id => DB.students.some(s => s.id === id));
const titleFor = () => { const e = getExam(ui.admit.examId); return e ? `Admit Cards - ${e.name} ${e.session}` : 'Admit Cards'; };

/* ====================== CHANGE / INPUT handlers ====================== */
const changes = {
  stClass: el => { ui.stClass = el.value; ui.stPage = 1; renderStudentList(); },
  stSelAll: el => { const l = filteredStudents(); l.forEach(s => el.checked ? ui.sel.add(s.id) : ui.sel.delete(s.id)); renderStudentList(); },
  stSel: el => { el.checked ? ui.sel.add(el.dataset.id) : ui.sel.delete(el.dataset.id); renderStudentList(); },
  logoFile: async el => {
    try { DB.school.logo = await readImage(el.files[0], 400, 'image/png'); if (save()) { $('#logoPv').innerHTML = `<img src="${DB.school.logo}" alt="">`; $('#logoRm').classList.remove('hide'); toast('Logo saved.'); } }
    catch (e) { toast(e.message, 'error'); } el.value = '';
  },
  sigFile: async el => {
    try { DB.settings.principalSignature = await readImage(el.files[0], 500, 'image/png'); if (save()) { $('#sigPv').innerHTML = `<img src="${DB.settings.principalSignature}" alt="">`; $('#sigRm').classList.remove('hide'); toast('Signature saved.'); } }
    catch (e) { toast(e.message, 'error'); } el.value = '';
  },
  photoFile: async el => {
    try { ui.modalPhoto = await readImage(el.files[0], 320, 'image/jpeg'); $('#phPv').innerHTML = photoImg(ui.modalPhoto); const u = $('#mForm [name=photoUrl]'); if (u) u.value = ''; }
    catch (e) { toast(e.message, 'error'); } el.value = '';
  },
  impFile: el => { handleImportFile(el.files[0]); el.value = ''; },
  impEdit: el => { ui.imp.rows[Number(el.dataset.i)][el.dataset.f] = el.value.trim(); refreshImportStatus(); },
  impSkip: el => { ui.imp.rows[Number(el.dataset.i)].skip = el.checked; refreshImportStatus(); },
  subAll: el => { if (el.checked) $$('input[name=cls]', el.form).forEach(c => c.checked = false); },
  subCls: el => { const any = $$('input[name=cls]:checked', el.form).length > 0; el.form.elements.allc.checked = !any; },
  ttExam: el => { ui.ttExam = el.value; render(); },
  dsn: el => dsApply(el, true),
  dsExam: el => { ui.dsExam = el.value; renderDesignPreview(); },
  ttDatePreview: el => { $('#ttDay').textContent = el.value ? dayName(el.value) : ' '; },
  ttAuto: el => { const ex = getExam(ui.ttExam); ex.autoSort = el.checked; save(); render(); },
  adSession: el => { ui.admit.session = el.value; const ex = getExam(ui.admit.examId); if (ex && el.value && ex.session !== el.value) { ui.admit.examId = ''; ui.admit.gen = null; } render(); },
  adExam: el => {
    const A = ui.admit; A.examId = el.value; A.sel = new Set(); A.gen = null;
    const ex = getExam(A.examId); A.cls = ex && ex.class !== 'All' ? ex.class : '';
    if (ex) A.session = ex.session; render();
  },
  adClass: el => { ui.admit.cls = el.value; ui.admit.sel = new Set(); render(); },
  adSelAll: el => { const list = adListData(); list.forEach(s => el.checked ? ui.admit.sel.add(s.id) : ui.admit.sel.delete(s.id)); adList(); },
  adSel: el => { el.checked ? ui.admit.sel.add(el.dataset.id) : ui.admit.sel.delete(el.dataset.id); adList(); },
  opt: el => { DB.settings[el.dataset.k] = el.checked; save(); if (ui.admit.gen) renderPreview(); },
  restoreFile: async el => {
    const f = el.files[0]; el.value = ''; if (!f) return;
    try {
      const j = JSON.parse(await f.text());
      const data = j && j.data ? j.data : j;
      if (!data || !Array.isArray(data.students) || !Array.isArray(data.exams) || !data.school) throw new Error('This file is not a valid School Admit Card Maker backup.');
      if (!await confirmBox({ title: 'Restore backup', okText: 'Replace my data', danger: true, message: `Restore <b>${data.students.length}</b> students, <b>${(data.subjects || []).length}</b> subjects and <b>${data.exams.length}</b> exams from <b>${esc(f.name)}</b>?<br><br>Your current data will be replaced.` })) return;
      const old = DB; DB = mergeDefaults(CLOUD.active ? CLOUD.remapIds(data) : data);
      if (!save()) { DB = old; return; }
      ui.sel = new Set(); ui.admit = { examId: '', session: '', cls: '', search: '', sel: new Set(), gen: null, genExam: '' };
      render(); toast('Backup restored successfully.');
    } catch (e) { toast(e instanceof SyntaxError ? 'The file could not be read – it is not valid JSON.' : e.message, 'error'); }
  }
};
function adListData() {
  const A = ui.admit, ex = getExam(A.examId); if (!ex) return [];
  const q = norm(A.search);
  return studentsForExam(ex, ex.class === 'All' ? A.cls : '').filter(s => !q || [s.name, s.father, s.roll, s.scholar].some(v => norm(v).includes(q)));
}
const inputs = {
  stSearch: el => { ui.stSearch = el.value; ui.stPage = 1; renderStudentList(); },
  sbSearch: el => { ui.sbSearch = el.value; renderSubjectList(); },
  adSearch: el => { ui.admit.search = el.value; adList(); },
  dsn: el => dsApply(el, false),
  photoUrl: el => { const v = el.value.trim(); ui.modalPhoto = isUrl(v) ? v : (v ? ui.modalPhoto : ''); $('#phPv').innerHTML = isUrl(v) ? photoImg(v) : (ui.modalPhoto ? photoImg(ui.modalPhoto) : 'Photo'); }
};

/* ====================== FORM submit handlers ====================== */
const forms = {
  school: f => {
    clearErrs(f);
    const fd = new FormData(f), v = n => (fd.get(n) || '').toString().trim();
    if (!v('name')) return fieldErr(f, 'name', 'School name is required.');
    if (v('email') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return fieldErr(f, 'email', 'Enter a valid email address.');
    Object.assign(DB.school, { name: v('name'), address: v('address'), dise: v('dise'), phone: v('phone'), email: v('email'), website: v('website'), recognition: v('recognition') });
    if (save()) { toast('School profile saved. It will appear on every admit card.'); $('#topSchool').textContent = DB.school.name; }
  },
  student: f => {
    clearErrs(f);
    const fd = new FormData(f), v = n => (fd.get(n) || '').toString().trim(), id = f.dataset.id;
    if (!v('name')) return fieldErr(f, 'name', 'Student name is required.');
    if (!v('class')) return fieldErr(f, 'class', 'Please select a class.');
    if (v('photoUrl') && !isUrl(v('photoUrl'))) return fieldErr(f, 'photoUrl', 'Photo link must start with http:// or https:// and be a direct image link.');
    const others = DB.students.filter(s => s.id !== id);
    if (v('scholar') && others.some(s => norm(s.scholar) === norm(v('scholar')))) return fieldErr(f, 'scholar', 'This scholar number is already used by another student.');
    if (others.some(s => norm(s.name) === norm(v('name')) && norm(s.father) === norm(v('father')) && s.class === v('class') && norm(s.section) === norm(v('section')))) return fieldErr(f, 'name', 'A student with the same name, father and class already exists.');
    const rec = { name: v('name'), father: v('father'), mother: v('mother'), roll: v('roll'), scholar: v('scholar'), admission: v('admission'), class: v('class'), section: v('section'), gender: v('gender'), photo: v('photoUrl') || ui.modalPhoto || '' };
    if (id) Object.assign(DB.students.find(s => s.id === id), rec); else DB.students.push({ id: uid(), ...rec, createdAt: nowISO() });
    if (!save()) return;
    closeModal(); renderStudentList(); toast(id ? 'Student updated.' : 'Student added.');
  },
  subject: f => {
    clearErrs(f);
    const fd = new FormData(f), name = (fd.get('name') || '').toString().trim(), id = f.dataset.id;
    if (!name) return fieldErr(f, 'name', 'Subject name is required.');
    if (DB.subjects.some(s => s.id !== id && norm(s.name) === norm(name))) return fieldErr(f, 'name', 'This subject already exists.');
    const classes = fd.get('allc') ? [] : fd.getAll('cls');
    let order = parseInt(fd.get('order'), 10); if (!(order > 0)) order = DB.subjects.length + 1;
    if (id) Object.assign(DB.subjects.find(s => s.id === id), { name, classes, order }); else DB.subjects.push({ id: uid(), name, classes, order });
    DB.subjects.sort((a, b) => a.order - b.order || 0).forEach((s, i) => s.order = i + 1);
    if (!save()) return;
    closeModal(); renderSubjectList(); toast(id ? 'Subject updated.' : 'Subject added.');
  },
  exam: f => {
    clearErrs(f);
    const fd = new FormData(f), v = n => (fd.get(n) || '').toString().trim(), id = f.dataset.id;
    if (!v('name')) return fieldErr(f, 'name', 'Exam name is required.');
    if (!v('session')) return fieldErr(f, 'session', 'Academic session is required.');
    if (!v('start')) return fieldErr(f, 'start', 'Start date is required.');
    if (!v('end')) return fieldErr(f, 'end', 'End date is required.');
    if (v('end') < v('start')) return fieldErr(f, 'end', 'End date cannot be before the start date.');
    if (v('tfrom') && v('tto') && v('tto') <= v('tfrom')) return fieldErr(f, 'tto', 'End time must be after start time.');
    const rec = { name: v('name'), session: v('session'), class: v('class'), start: v('start'), end: v('end'), tfrom: v('tfrom'), tto: v('tto'), reporting: v('reporting'), instructions: v('instructions') };
    if (id) Object.assign(getExam(id), rec); else { DB.exams.push({ id: uid(), ...rec, autoSort: true, timetable: [] }); }
    if (!save()) return;
    closeModal(); render(); toast(id ? 'Examination updated.' : 'Examination created. Now add its timetable.');
  },
  ttAdd: f => {
    clearErrs(f);
    const ex = getExam(ui.ttExam), fd = new FormData(f), v = n => (fd.get(n) || '').toString().trim();
    if (!v('subject')) return fieldErr(f, 'subject', 'Subject is required.');
    if (!v('date')) return fieldErr(f, 'date', 'Date is required.');
    if (!v('start')) return fieldErr(f, 'start', 'Start time is required.');
    if (!v('end')) return fieldErr(f, 'end', 'End time is required.');
    if (v('end') <= v('start')) return fieldErr(f, 'end', 'End time must be after start time.');
    if (ex.timetable.some(t => norm(t.subject) === norm(v('subject')))) toast(`“${v('subject')}” is already in this timetable – added again.`, 'warn');
    ex.timetable.push({ id: uid(), subject: v('subject'), date: v('date'), start: v('start'), end: v('end') });
    if (save()) { render(); toast('Subject added to timetable.'); }
  },
  ttEdit: f => {
    clearErrs(f);
    const ex = getExam(ui.ttExam), r = ex.timetable.find(t => t.id === f.dataset.id), fd = new FormData(f), v = n => (fd.get(n) || '').toString().trim();
    if (!v('subject')) return fieldErr(f, 'subject', 'Subject is required.');
    if (!v('date')) return fieldErr(f, 'date', 'Date is required.');
    if (v('start') && v('end') && v('end') <= v('start')) return fieldErr(f, 'end', 'End time must be after start time.');
    Object.assign(r, { subject: v('subject'), date: v('date'), start: v('start'), end: v('end') });
    if (save()) { closeModal(); render(); toast('Timetable entry updated.'); }
  },
  settings: f => {
    const fd = new FormData(f), v = n => (fd.get(n) || '').toString();
    Object.assign(DB.settings, {
      session: v('session').trim(), studentLabel: v('studentLabel').trim(), principalLabel: v('principalLabel').trim(),
      principalName: v('principalName').trim(), instructions: v('instructions'),
      showPhoto: !!fd.get('showPhoto'), showInstructions: !!fd.get('showInstructions'), showSignatureImage: !!fd.get('showSignatureImage'), showAdmission: !!fd.get('showAdmission')
    });
    if (save()) toast('Settings saved.');
  }
};

/* ====================== wiring ====================== */
document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (fn) { if (el.tagName === 'A') e.preventDefault(); fn(el.dataset, el, e); }
});
document.addEventListener('change', e => { const el = e.target.closest('[data-change]'); if (el && changes[el.dataset.change]) changes[el.dataset.change](el, e); });
document.addEventListener('input', e => { const el = e.target.closest('[data-input]'); if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, e); });
document.addEventListener('submit', e => { const f = e.target; if (f.dataset && f.dataset.form) { e.preventDefault(); forms[f.dataset.form]?.(f); } });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#modalRoot').firstChild) closeModal(); });
window.addEventListener('hashchange', render);
window.addEventListener('resize', fitPreview);
// drag & drop for import
document.addEventListener('dragover', e => { const z = e.target.closest('#dropzone'); if (z) { e.preventDefault(); z.classList.add('drag'); } });
document.addEventListener('dragleave', e => { const z = e.target.closest('#dropzone'); if (z) z.classList.remove('drag'); });
document.addEventListener('drop', e => { const z = e.target.closest('#dropzone'); if (z) { e.preventDefault(); z.classList.remove('drag'); handleImportFile(e.dataTransfer.files[0]); } });

/* ====================== init ====================== */
async function init() {
  $('.menu-btn').innerHTML = ic('menu', 22);
  if (window.AdmitCloud && AdmitCloud.boot) await AdmitCloud.boot();   // login / hydrate (no-op in offline mode)
  $('.brand-logo').innerHTML = ic('card', 22);
  load();
  if (CLOUD.active && CLOUD.nav) CLOUD.nav.forEach(n => { if (!PAGES.some(x => x.id === n.id)) PAGES.push(n); });
  setPageStyle();
  // If Excel library is not available locally, try to get it online (optional – CSV works without it)
  if (!hasXLSX() && navigator.onLine) {
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = () => { if (ui.page === 'import') render(); };
    document.head.appendChild(s);
  }
  render();
}
init();
window.__app = { get DB() { return DB; }, set DB(v) { DB = v; }, ui, render, go, toast, openModal, closeModal, confirmBox, esc, ic, fmtStamp, fmtDate, $, $$, sheetsHTML, cardHTML, fitCards, normClass, parseCSV };
})();
