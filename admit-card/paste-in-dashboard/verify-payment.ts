// verify-payment  –  self-contained file: paste this whole file into Supabase Dashboard > Edge Functions > Deploy a new function > Via Editor (function name: verify-payment)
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

// POST { razorpay_order_id, razorpay_payment_id, razorpay_signature }
// Subscription unlocks ONLY after: (1) HMAC signature verified, (2) payment re-fetched from Razorpay API and
// confirmed captured with the exact expected amount/order, (3) finalize_payment() (idempotent, row-locked).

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
