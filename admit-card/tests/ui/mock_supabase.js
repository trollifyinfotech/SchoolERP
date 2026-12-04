/* In-browser fake of supabase-js + Razorpay checkout, used ONLY by Playwright tests (never shipped to production pages).
   It re-implements just enough server behaviour to exercise the client wiring; the real database logic is covered by tests/10_sql_tests.sql. */
(() => {
  const uuid = () => crypto.randomUUID();
  const M = window.__mock = {
    writes: [], calls: [], rzMode: 'success', rzOpened: 0, fnBodies: [],
    users: {}, tables: { schools: [], profiles: [], school_settings: [], students: [], subjects: [], examinations: [], examination_timetables: [], admit_card_log: [], subscriptions: [], subscription_classes: [], payments: [], payment_invoices: [], classes: [], pricing_settings: [{ id: 1, price_per_class: 10, validity_days: 365, tax_percent: 0, tax_label: 'GST', purchases_enabled: true, allow_repurchase: false, class_prices: {} }], activity_logs: [], super_admin_settings: [{ key: 'invoice', value: { company_name: 'Acme', footer: 'thanks' } }] },
    storage: {}
  };
  Object.assign(M, JSON.parse(localStorage.getItem('__mockstate') || '{}'));
  const CL = ['Nursery', 'LKG', 'UKG', ...Array.from({ length: 12 }, (_, i) => 'Class ' + (i + 1))];
  if (!M.tables.classes.length) M.tables.classes = CL.map((name, i) => ({ name, sort_order: i }));
  let sess = null; try { sess = JSON.parse(localStorage.getItem('__mocksess') || 'null'); } catch (e) { /* */ }
  const me = () => sess && M.users[sess.email];
  const mySchool = () => me() && me().school_id;
  const err = m => ({ data: null, error: { message: m } });
  const ok = d => ({ data: d, error: null });

  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select'; this.one = null; this.rng = null; this.pay = null; this.conf = 'id'; }
    select() { return this; } eq(c, v) { this.f.push(r => r[c] === v); return this; } in(c, v) { this.f.push(r => v.includes(r[c])); return this; }
    order() { return this; } range(a, b) { this.rng = [a, b]; return this; } single() { this.one = 'single'; return this; } maybeSingle() { this.one = 'maybe'; return this; }
    upsert(rows, o) { this.op = 'upsert'; this.pay = Array.isArray(rows) ? rows : [rows]; this.conf = (o && o.onConflict) || 'id'; return this; }
    update(p) { this.op = 'update'; this.pay = p; return this; } delete() { this.op = 'delete'; return this; }
    then(res, rej) { return Promise.resolve(this.run()).then(res, rej); }
    run() {
      const tab = M.tables[this.t]; if (!tab) return err('no table ' + this.t);
      const rows = tab.filter(r => this.f.every(f => f(r)));
      if (this.op === 'upsert') {
        M.writes.push({ op: 'upsert', table: this.t, n: this.pay.length, ids: this.pay.map(r => r.id) });
        for (const r of this.pay) { const k = this.conf; const i = tab.findIndex(x => x[k] === r[k]); if (i >= 0) tab[i] = { ...tab[i], ...r }; else tab.push({ created_at: new Date().toISOString(), ...r }); }
        if (this.t === 'examinations') { /* ok */ }
        return ok(null);
      }
      if (this.op === 'update') { M.writes.push({ op: 'update', table: this.t, patch: this.pay }); rows.forEach(r => Object.assign(r, this.pay)); return ok(null); }
      if (this.op === 'delete') { M.writes.push({ op: 'delete', table: this.t, n: rows.length }); M.tables[this.t] = tab.filter(r => !rows.includes(r));
        if (this.t === 'examinations') { const ids = rows.map(r => r.id); M.tables.examination_timetables = M.tables.examination_timetables.filter(t => !ids.includes(t.examination_id)); } return ok(null); }
      let out = rows; if (this.rng) out = out.slice(this.rng[0], this.rng[1] + 1);
      if (this.one === 'single') return out.length === 1 ? ok(out[0]) : err('single row expected');
      if (this.one === 'maybe') return ok(out[0] || null);
      return ok(out);
    }
  }
  const price = (c) => { const p = M.tables.pricing_settings[0]; return Number((p.class_prices || {})[c] ?? p.price_per_class); };
  const owned = (school, exam) => M.tables.subscription_classes.filter(e => e.school_id === school && e.examination_id === exam && e.status === 'active' && new Date(e.expires_at) > new Date()).map(e => e.class_name);
  function quote(school, exam, classes) {
    const p = M.tables.pricing_settings[0]; if (!p.purchases_enabled) throw 'PURCHASES_DISABLED';
    const ex = M.tables.examinations.find(e => e.id === exam && e.school_id === school); if (!ex) throw 'EXAM_NOT_FOUND';
    const req = CL.filter(c => classes.includes(c)); if (!req.length) throw 'NO_CLASSES';
    const have = owned(school, exam); const buy = p.allow_repurchase ? req : req.filter(c => !have.includes(c)); if (!buy.length) throw 'ALREADY_PURCHASED';
    const lines = buy.map(c => ({ class: c, price: price(c) })); const sub = lines.reduce((a, l) => a + l.price, 0); const tax = Math.round(sub * p.tax_percent) / 100;
    return { school_id: school, examination_id: exam, examination_name: ex.name, session: ex.session, classes: buy, already_owned: req.filter(c => have.includes(c)), lines, price_per_class: p.price_per_class, subtotal: sub, tax_percent: p.tax_percent, tax_label: p.tax_label, tax_amount: tax, total: sub + tax, amount_paise: Math.round((sub + tax) * 100), currency: 'INR', validity_days: p.validity_days };
  }
  const rpcs = {
    quote_subscription: a => quote(mySchool(), a.p_exam, a.p_classes),
    authorize_admit_cards: a => {
      const school = mySchool(); const ex = M.tables.examinations.find(e => e.id === a.p_exam && e.school_id === school); if (!ex) throw 'EXAM_NOT_FOUND';
      const have = owned(school, a.p_exam); const st = M.tables.students.filter(s => s.school_id === school && a.p_student_ids.includes(s.id));
      const allowed = st.filter(s => have.includes(s.class_name)).map(s => s.id); const bl = {}; st.filter(s => !allowed.includes(s.id)).forEach(s => { bl[s.class_name] = (bl[s.class_name] || 0) + 1; });
      allowed.forEach(id => { if (!M.tables.admit_card_log.some(l => l.student_id === id && l.examination_id === a.p_exam)) M.tables.admit_card_log.push({ id: uuid(), school_id: school, examination_id: a.p_exam, student_id: id, updated_at: new Date().toISOString() }); });
      return { allowed_ids: allowed, blocked: Object.entries(bl).map(([class_name, count]) => ({ class_name, count })), missing: a.p_student_ids.length - st.length };
    },
    admin_dashboard_stats: () => ({ total_schools: 2, active_schools: 1, suspended_schools: 1, total_revenue: 120, revenue_today: 10, revenue_month: 50, successful_payments: 3, pending_payments: 0, failed_payments: 1, refunded_payments: 0, total_subscriptions: 3, active_subscriptions: 2, expired_subscriptions: 1, series: Array.from({ length: 30 }, (_, i) => ({ day: '2026-11-' + String(i + 1).padStart(2, '0'), amount: i % 5 * 10 })) }),
    admin_schools: () => M.tables.schools.map(s => ({ ...s, students: 3, examinations: 1, active_classes: 2, total_paid: 20, latest_expiry: null })),
    admin_subscriptions: () => ({ total: 0, rows: [] }), admin_payments: () => ({ total: 0, rows: [] }), admin_logs: () => ({ total: 1, rows: [{ id: 1, created_at: new Date().toISOString(), action: 'school.registered', details: { a: 1 }, school_name: 'X', actor_email: 'a@x.com' }] }),
    admin_report: a => [{ period: '2026-11', payments: 2, gross: 20, refunded: 0, net: 20, note: '=HYPERLINK("http://evil")' }],
    admin_school_detail: a => ({ school: M.tables.schools[0], counts: { students: 3, examinations: 1 }, subscriptions: [], payments: [], active_entitlements: [] })
  };
  const adminOnly = k => k.startsWith('admin_');
  const client = {
    auth: {
      getSession: async () => ({ data: { session: sess } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
      signInWithPassword: async ({ email, password }) => { const u = M.users[email]; if (!u || u.password !== password) return err('Invalid login credentials'); sess = { email, user: { id: u.id, email } }; localStorage.setItem('__mocksess', JSON.stringify(sess)); return ok({ session: sess }); },
      signUp: async ({ email, password, options }) => { M.signUps = (M.signUps || []).concat([{ email, options }]); return ok({ session: null }); },
      signOut: async () => { sess = null; localStorage.removeItem('__mocksess'); return ok(null); },
      updateUser: async p => { M.pwUpdates = (M.pwUpdates || 0) + 1; return ok({}); }, resetPasswordForEmail: async () => ok({})
    },
    from: t => new Q(t),
    rpc: async (fn, args) => {
      M.calls.push({ fn, args });
      try { if (adminOnly(fn) && (!me() || me().role !== 'super_admin')) return err('FORBIDDEN'); const f = rpcs[fn]; if (!f) return err('no rpc ' + fn); return ok(f(args)); } catch (e) { return err(String(e)); }
    },
    storage: { from: b => ({
      upload: async (p, blob) => { M.storage[p] = blob.size; M.writes.push({ op: 'upload', path: p }); return ok({ path: p }); },
      remove: async ps => { ps.forEach(p => delete M.storage[p]); M.writes.push({ op: 'remove', paths: ps }); return ok([]); },
      download: async p => { if (!(p in M.storage)) return err('not found'); return ok(new Blob([new Uint8Array(4)], { type: 'image/png' })); } }) },
    functions: { invoke: async (name, { body }) => {
      M.fnBodies.push({ name, body }); const school = mySchool();
      try {
        if (name === 'create-order') {
          if (M.tables.schools.find(s => s.id === school).status !== 'active') return err('SCHOOL_SUSPENDED');
          const q = quote(school, body.examination_id, body.classes); const order = 'order_' + uuid().slice(0, 8);
          M.tables.payments.push({ id: uuid(), school_id: school, school_name: 'S', razorpay_order_id: order, amount: q.total, amount_paise: q.amount_paise, refunded_amount: 0, status: 'created', mode: 'test', payload: q, created_at: new Date().toISOString() });
          return ok({ order_id: order, amount: q.amount_paise, currency: 'INR', key_id: 'rzp_test_mock', mode: 'test', quote: q });
        }
        if (name === 'verify-payment') {
          const pay = M.tables.payments.find(p => p.razorpay_order_id === body.razorpay_order_id && p.school_id === school);
          if (!pay) return { data: null, error: { message: 'ORDER_NOT_FOUND', context: { json: async () => ({ message: 'ORDER_NOT_FOUND' }) } } };
          if (body.razorpay_signature === 'BAD') return { data: null, error: { message: 'bad', context: { json: async () => ({ message: 'Payment signature could not be verified.' }) } } };
          if (pay.status !== 'successful') {
            const q = pay.payload, exp = new Date(Date.now() + 365 * 864e5).toISOString(), sid = uuid();
            M.tables.subscriptions.push({ id: sid, school_id: school, session: q.session, examination_name: q.examination_name, status: 'active', price_per_class: q.price_per_class, total_amount: q.total, expires_at: exp, created_at: new Date().toISOString() });
            q.classes.forEach(c => M.tables.subscription_classes.push({ id: uuid(), school_id: school, examination_id: q.examination_id, subscription_id: sid, class_name: c, status: 'active', expires_at: exp, session: q.session, price: price(c), created_at: new Date().toISOString() }));
            Object.assign(pay, { status: 'successful', razorpay_payment_id: body.razorpay_payment_id, subscription_id: sid, method: 'upi' });
            M.tables.payment_invoices.push({ id: uuid(), payment_id: pay.id, school_id: school, invoice_no: 'INV-2026-000001', issued_at: new Date().toISOString(), issuer: { company_name: 'Acme', footer: 'thanks' }, billed_to: { name: 'S' }, line_items: q.lines.map(l => ({ description: l.class, amount: l.price })), subtotal: q.subtotal, tax_percent: q.tax_percent, tax_label: 'GST', tax_amount: q.tax_amount, total_amount: q.total });
          }
          return ok({ status: 'successful' });
        }
        if (name === 'admin-razorpay') return ok({ mode: 'test', enabled: false, key_id_test: '', key_id_live: '', secret_set: { test: false, live: false }, webhook_secret_set: { test: false, live: false }, webhook_url: 'https://x.supabase.co/functions/v1/razorpay-webhook' });
      } catch (e) { return { data: null, error: { message: String(e), context: { json: async () => ({ message: String(e) }) } } }; }
      return err('no fn');
    } }
  };
  window.supabase = { createClient: () => client };
  window.Razorpay = class { constructor(o) { this.o = o; this.h = {}; } on(e, f) { this.h[e] = f; } open() { M.rzOpened++; M.lastRz = { ...this.o, handler: undefined, modal: undefined }; setTimeout(() => {
    if (M.rzMode === 'dismiss') this.o.modal.ondismiss();
    else if (M.rzMode === 'fail') this.h['payment.failed']({ error: { description: 'Card declined' } });
    else this.o.handler({ razorpay_order_id: this.o.order_id, razorpay_payment_id: 'pay_' + uuid().slice(0, 8), razorpay_signature: M.rzMode === 'badsig' ? 'BAD' : 'sig' }); }, 50); } };
  // persist mock DB between reloads (so "reload" behaves like a real server)
  window.addEventListener('pagehide', () => { try { localStorage.setItem('__mockstate', JSON.stringify({ tables: M.tables, users: M.users, storage: M.storage })); } catch (e) { /* */ } });
})();
