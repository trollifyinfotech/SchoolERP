// POST { examination_id, classes[] } -> creates a Razorpay order for the SERVER-computed price.
// The browser never sends an amount; the price comes from pricing_settings via _quote().
import { corsHeaders, json, HttpError } from '../_shared/cors.ts';
import { requireActiveSchool, loadRazorpay } from '../_shared/clients.ts';
import { createOrder } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED');
    const { user, schoolId, db } = await requireActiveSchool(req);
    const body = await req.json().catch(() => ({}));
    const exam = String(body.examination_id || ''); const classes: string[] = Array.isArray(body.classes) ? body.classes.map(String) : [];
    if (!/^[0-9a-f-]{36}$/i.test(exam) || !classes.length || classes.length > 20) throw new HttpError(400, 'BAD_REQUEST');

    const rz = await loadRazorpay(db);
    if (!rz.enabled) throw new HttpError(503, 'PAYMENTS_DISABLED', 'Online payments are currently disabled by the administrator.');
    if (!rz.keyId || !rz.keySecret) throw new HttpError(503, 'RAZORPAY_NOT_CONFIGURED', 'Razorpay keys are not configured for ' + rz.mode + ' mode.');

    const { data: q, error: qe } = await db.rpc('_quote', { p_school: schoolId, p_exam: exam, p_classes: classes });
    if (qe) throw new HttpError(400, (qe.message || 'QUOTE_FAILED').replace(/^.*?([A-Z_]{4,}).*$/s, '$1'), qe.message);
    if (!q.amount_paise || q.amount_paise < 100) throw new HttpError(400, 'AMOUNT_TOO_LOW', 'Amount must be at least INR 1.');

    const receipt = 'rcpt_' + crypto.randomUUID().replace(/-/g, '').slice(0, 24);
    const order = await createOrder(rz, q.amount_paise, receipt, { school_id: schoolId, examination_id: exam, classes: classes.join(',').slice(0, 250) });
    if (order.amount !== q.amount_paise) throw new HttpError(502, 'ORDER_AMOUNT_MISMATCH');

    const { error: re } = await db.rpc('_record_order', { p_school: schoolId, p_user: user.id, p_exam: exam, p_classes: classes, p_order_id: order.id, p_amount_paise: q.amount_paise, p_mode: rz.mode });
    if (re) throw new HttpError(400, 'RECORD_FAILED', re.message);
    return json(req, { order_id: order.id, amount: q.amount_paise, currency: 'INR', key_id: rz.keyId, mode: rz.mode, quote: q });
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.code, message: e.message }, e.status);
    console.error('create-order', e); return json(req, { error: 'SERVER_ERROR', message: (e as any)?.message || 'Unexpected error' }, 500);
  }
});
