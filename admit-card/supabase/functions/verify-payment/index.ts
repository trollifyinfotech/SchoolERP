// POST { razorpay_order_id, razorpay_payment_id, razorpay_signature }
// Subscription unlocks ONLY after: (1) HMAC signature verified, (2) payment re-fetched from Razorpay API and
// confirmed captured with the exact expected amount/order, (3) finalize_payment() (idempotent, row-locked).
import { corsHeaders, json, HttpError } from '../_shared/cors.ts';
import { requireActiveSchool, loadRazorpay } from '../_shared/clients.ts';
import { verifyCheckoutSignature, fetchPayment, capturePayment } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED');
    const { schoolId, db } = await requireActiveSchool(req);
    const b = await req.json().catch(() => ({}));
    const orderId = String(b.razorpay_order_id || ''), payId = String(b.razorpay_payment_id || ''), sig = String(b.razorpay_signature || '');
    if (!orderId || !payId || !sig) throw new HttpError(400, 'BAD_REQUEST');

    const { data: pay } = await db.from('payments').select('id, school_id, status, amount_paise, mode').eq('razorpay_order_id', orderId).maybeSingle();
    if (!pay || pay.school_id !== schoolId) throw new HttpError(404, 'ORDER_NOT_FOUND');         // also blocks cross-school verification
    if (pay.status === 'successful') return json(req, { status: 'successful', already: true });

    const rz = await loadRazorpay(db, pay.mode);
    if (!await verifyCheckoutSignature(orderId, payId, sig, rz.keySecret)) {
      await db.rpc('log_activity', { p_actor: null, p_school: schoolId, p_action: 'payment.bad_signature', p_entity: 'payment', p_entity_id: pay.id, p_details: { order_id: orderId, payment_id: payId } });
      throw new HttpError(400, 'INVALID_SIGNATURE', 'Payment signature could not be verified.');
    }
    let p = await fetchPayment(rz, payId);
    if (p.order_id !== orderId) throw new HttpError(400, 'ORDER_MISMATCH');
    if (p.status === 'authorized') p = await capturePayment(rz, payId, pay.amount_paise);
    if (p.status !== 'captured') {
      if (p.status === 'failed') await db.rpc('mark_payment_failed', { p_order_id: orderId, p_payment_id: payId, p_code: p.error_code || 'failed', p_desc: p.error_description || '' });
      else await db.rpc('mark_payment_pending', { p_order_id: orderId, p_payment_id: payId, p_method: p.method || null });
      return json(req, { status: p.status === 'failed' ? 'failed' : 'pending' });
    }
    const { data, error } = await db.rpc('finalize_payment', { p_order_id: orderId, p_payment_id: payId, p_signature: sig, p_amount_paise: p.amount, p_method: p.method || null, p_via: 'checkout', p_raw: { status: p.status, method: p.method } });
    if (error) throw new HttpError(500, 'FINALIZE_FAILED', error.message);
    if (data.status === 'amount_mismatch') throw new HttpError(409, 'AMOUNT_MISMATCH', 'Paid amount does not match the order. Contact support.');
    return json(req, { status: 'successful', subscription_id: data.subscription_id, invoice_id: data.invoice_id, expires_at: data.expires_at });
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.code, message: e.message }, e.status);
    console.error('verify-payment', e); return json(req, { error: 'SERVER_ERROR', message: (e as any)?.message || 'Unexpected error' }, 500);
  }
});
