// create-order  –  self-contained file: paste this whole file into Supabase Dashboard > Edge Functions > Deploy a new function > Via Editor (function name: create-order)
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

// POST { examination_id, classes[] } -> creates a Razorpay order for the SERVER-computed price.
// The browser never sends an amount; the price comes from pricing_settings via _quote().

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
