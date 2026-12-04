// Razorpay webhook. verify_jwt = false (Razorpay has no Supabase JWT) - authenticity = HMAC of the RAW body.
// Idempotent through x-razorpay-event-id (razorpay_webhook_events) + idempotent DB functions.
// Subscribe to: payment.captured, payment.failed, order.paid, refund.created, refund.processed
import { adminClient, loadRazorpay } from '../_shared/clients.ts';
import { verifyWebhookSignature } from '../_shared/razorpay.ts';

const ok = (b: unknown = { ok: true }, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method !== 'POST') return ok({ error: 'METHOD_NOT_ALLOWED' }, 405);
  const raw = await req.text();
  const sig = req.headers.get('x-razorpay-signature') || '';
  const eventId = req.headers.get('x-razorpay-event-id') || '';
  const db = adminClient();
  let evt: any; try { evt = JSON.parse(raw); } catch { return ok({ error: 'BAD_JSON' }, 400); }

  // the webhook may be for test or live mode: accept if the signature matches either configured secret
  let valid = false;
  for (const m of ['live', 'test'] as const) {
    const rz = await loadRazorpay(db, m);
    if (rz.webhookSecret && await verifyWebhookSignature(raw, sig, rz.webhookSecret)) { valid = true; break; }
  }
  if (!valid) { console.warn('webhook: invalid signature'); return ok({ error: 'INVALID_SIGNATURE' }, 400); }
  if (!eventId) return ok({ error: 'NO_EVENT_ID' }, 400);

  const { data: state } = await db.rpc('begin_webhook_event', { p_event_id: eventId, p_type: String(evt.event || ''), p_payload: evt, p_valid: true });
  if (state === 'duplicate') return ok({ ok: true, duplicate: true });

  try {
    const type: string = evt.event;
    const pay = evt.payload?.payment?.entity;
    if ((type === 'payment.captured' || type === 'order.paid') && (pay || evt.payload?.order)) {
      const p = pay || {};
      const orderId = p.order_id || evt.payload?.order?.entity?.id;
      const { data, error } = await db.rpc('finalize_payment', { p_order_id: orderId, p_payment_id: p.id, p_signature: null, p_amount_paise: p.amount ?? evt.payload?.order?.entity?.amount_paid, p_method: p.method || null, p_via: 'webhook', p_raw: { event: type } });
      if (error) throw new Error(error.message);
      if (data?.status === 'amount_mismatch') throw new Error('amount_mismatch');
    } else if (type === 'payment.failed' && pay) {
      await db.rpc('mark_payment_failed', { p_order_id: pay.order_id, p_payment_id: pay.id, p_code: pay.error_code || 'failed', p_desc: pay.error_description || '' });
    } else if ((type === 'refund.created' || type === 'refund.processed') && evt.payload?.refund?.entity) {
      const r = evt.payload.refund.entity;
      await db.rpc('apply_refund', { p_razorpay_payment_id: r.payment_id, p_refund_id: r.id, p_refund_paise: r.amount, p_raw: { event: type } });
    }
    await db.rpc('finish_webhook_event', { p_event_id: eventId, p_error: null });
    return ok();
  } catch (e) {
    console.error('webhook processing', e);
    await db.rpc('finish_webhook_event', { p_event_id: eventId, p_error: String((e as any)?.message || e).slice(0, 500) });
    return ok({ error: 'PROCESSING_FAILED' }, 500);   // non-2xx => Razorpay retries; handler is idempotent
  }
});
