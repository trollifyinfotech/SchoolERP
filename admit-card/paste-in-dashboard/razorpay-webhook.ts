// razorpay-webhook  –  self-contained file: paste this whole file into Supabase Dashboard > Edge Functions > Deploy a new function > Via Editor (function name: razorpay-webhook)
// Function settings: set 'Verify JWT' = OFF (this function validates the user's token itself).
import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

// CORS + JSON helpers. Set ALLOWED_ORIGIN (comma separated) in production.
const allowed = (Deno.env.get('ALLOWED_ORIGIN') || '*').split(',').map((s) => s.trim());
function corsHeaders(req: Request) {
  const o = req.headers.get('origin') || '';
  const origin = allowed.includes('*') ? '*' : (allowed.includes(o) ? o : allowed[0]);
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS' };
}
function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } });
}
class HttpError extends Error { constructor(public status: number, public code: string, msg?: string) { super(msg || code); } }
// Razorpay helpers - pure functions (unit-tested in tests/razorpay_logic.test.mjs)
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
/** constant-time string compare */
function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
/** Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
async function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  return safeEqual(await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`), signature);
}
/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret) */
async function verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string) {
  if (!rawBody || !signature || !webhookSecret) return false;
  return safeEqual(await hmacSha256Hex(webhookSecret, rawBody), signature);
}
const toPaise = (rupees: number) => Math.round(rupees * 100);

interface RzpCreds { mode: 'test' | 'live'; keyId: string; keySecret: string; webhookSecret: string }
const basic = (c: RzpCreds) => 'Basic ' + btoa(`${c.keyId}:${c.keySecret}`);

async function rzp(c: RzpCreds, path: string, init: RequestInit = {}) {
  const r = await fetch('https://api.razorpay.com/v1' + path, { ...init, headers: { Authorization: basic(c), 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const text = await r.text(); let data: any = {}; try { data = JSON.parse(text); } catch { /* ignore */ }
  if (!r.ok) { const e: any = new Error(data?.error?.description || `Razorpay HTTP ${r.status}`); e.status = r.status; e.rzp = data?.error; throw e; }
  return data;
}
const createOrder = (c: RzpCreds, amountPaise: number, receipt: string, notes: Record<string, string>) =>
  rzp(c, '/orders', { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes, payment_capture: 1 }) });
const fetchPayment = (c: RzpCreds, id: string) => rzp(c, `/payments/${encodeURIComponent(id)}`);
const capturePayment = (c: RzpCreds, id: string, amountPaise: number) =>
  rzp(c, `/payments/${encodeURIComponent(id)}/capture`, { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR' }) });
const fetchOrder = (c: RzpCreds, id: string) => rzp(c, `/orders/${encodeURIComponent(id)}`);
const pingRazorpay = (c: RzpCreds) => rzp(c, '/orders?count=1');

const URL_ = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;   // available only inside Edge Functions - NEVER in the frontend
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;

const adminClient = (): SupabaseClient => createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

/** Validates the caller's JWT and returns { user, db } where db acts with SERVICE role. */
async function requireUser(req: Request) {
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) throw new HttpError(401, 'UNAUTHENTICATED');
  const userClient = createClient(URL_, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) throw new HttpError(401, 'UNAUTHENTICATED');
  const db = adminClient();
  // Read the caller's own profile with THEIR token first (RLS lets a user read exactly their own row) - this does not
  // depend on the service key. Fall back to the service client. A failed lookup is reported, never silently "no role".
  let prof: any = null, perr: any = null;
  const own = await userClient.from('profiles').select('role, school_id').eq('id', data.user.id).maybeSingle();
  if (!own.error && own.data) prof = own.data;
  else {
    const svc = await db.from('profiles').select('role, school_id').eq('id', data.user.id).maybeSingle();
    prof = svc.data; perr = svc.error || own.error;
  }
  if (!prof && perr) throw new HttpError(500, 'PROFILE_LOOKUP_FAILED', 'Could not read your profile: ' + (perr.message || perr.code));
  if (!prof) throw new HttpError(403, 'NO_PROFILE', 'Your login has no profile row (user ' + data.user.email + ').');
  return { user: data.user, role: prof?.role as string | undefined, schoolId: prof?.school_id as string | null | undefined, db };
}
async function requireSuperAdmin(req: Request) {
  const c = await requireUser(req);
  if (c.role !== 'super_admin') throw new HttpError(403, 'FORBIDDEN', `Signed in as ${c.user.email} with role "${c.role}" - not a super admin. Run: select public.make_super_admin('${c.user.email}');`);
  return c;
}
/** Active school admin only (suspended schools cannot buy/verify). */
async function requireActiveSchool(req: Request) {
  const c = await requireUser(req);
  if (!c.schoolId) throw new HttpError(403, 'NO_SCHOOL');
  const { data: s, error: se } = await c.db.from('schools').select('status').eq('id', c.schoolId).maybeSingle();
  // a failed lookup is a server/config problem, NOT a suspension - report the real reason
  if (se) throw new HttpError(500, 'DB_ACCESS_FAILED', 'Could not read the school record: ' + (se.message || se.code) + ' (check that migration 0005 was run and the service key is valid)');
  if (!s) throw new HttpError(404, 'NO_SCHOOL', 'School record not found for your account.');
  if (s.status !== 'active') throw new HttpError(403, 'SCHOOL_SUSPENDED', 'This school account is suspended. Contact support.');
  return { ...c, schoolId: c.schoolId as string };
}

/** Razorpay credentials: Vault secret (set from Super Admin) first, then env var fallback. Never sent to a client. */
async function loadRazorpay(db: SupabaseClient, forceMode?: 'test' | 'live'): Promise<RzpCreds & { enabled: boolean }> {
  const { data: row } = await db.from('super_admin_settings').select('value').eq('key', 'razorpay').maybeSingle();
  const cfg: any = row?.value || {};
  const mode: 'test' | 'live' = forceMode || (cfg.mode === 'live' ? 'live' : 'test');
  const get = async (n: string): Promise<string> => {
    const { data } = await db.rpc('rzp_get_secret', { p_name: n });
    return (data as string) || '';
  };
  const M = mode.toUpperCase();
  const keyId = cfg[`key_id_${mode}`] || Deno.env.get(`RAZORPAY_KEY_ID_${M}`) || '';
  const keySecret = (await get(`rzp_secret_${mode}`)) || Deno.env.get(`RAZORPAY_KEY_SECRET_${M}`) || '';
  const webhookSecret = (await get(`rzp_webhook_${mode}`)) || Deno.env.get(`RAZORPAY_WEBHOOK_SECRET_${M}`) || '';
  return { mode, keyId, keySecret, webhookSecret, enabled: !!cfg.enabled };
}

// Razorpay webhook. verify_jwt = false (Razorpay has no Supabase JWT) - authenticity = HMAC of the RAW body.
// Idempotent through x-razorpay-event-id (razorpay_webhook_events) + idempotent DB functions.
// Subscribe to: payment.captured, payment.failed, order.paid, refund.created, refund.processed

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
