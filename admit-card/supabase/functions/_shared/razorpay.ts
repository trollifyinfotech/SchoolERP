// Razorpay helpers - pure functions (unit-tested in tests/razorpay_logic.test.mjs)
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join('');

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
}
/** constant-time string compare */
export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
/** Checkout signature: HMAC_SHA256(order_id + "|" + payment_id, key_secret) */
export async function verifyCheckoutSignature(orderId: string, paymentId: string, signature: string, keySecret: string) {
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  return safeEqual(await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`), signature);
}
/** Webhook signature: HMAC_SHA256(raw request body, webhook_secret) */
export async function verifyWebhookSignature(rawBody: string, signature: string, webhookSecret: string) {
  if (!rawBody || !signature || !webhookSecret) return false;
  return safeEqual(await hmacSha256Hex(webhookSecret, rawBody), signature);
}
export const toPaise = (rupees: number) => Math.round(rupees * 100);

export interface RzpCreds { mode: 'test' | 'live'; keyId: string; keySecret: string; webhookSecret: string }
const basic = (c: RzpCreds) => 'Basic ' + btoa(`${c.keyId}:${c.keySecret}`);

async function rzp(c: RzpCreds, path: string, init: RequestInit = {}) {
  const r = await fetch('https://api.razorpay.com/v1' + path, { ...init, headers: { Authorization: basic(c), 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const text = await r.text(); let data: any = {}; try { data = JSON.parse(text); } catch { /* ignore */ }
  if (!r.ok) { const e: any = new Error(data?.error?.description || `Razorpay HTTP ${r.status}`); e.status = r.status; e.rzp = data?.error; throw e; }
  return data;
}
export const createOrder = (c: RzpCreds, amountPaise: number, receipt: string, notes: Record<string, string>) =>
  rzp(c, '/orders', { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt, notes, payment_capture: 1 }) });
export const fetchPayment = (c: RzpCreds, id: string) => rzp(c, `/payments/${encodeURIComponent(id)}`);
export const capturePayment = (c: RzpCreds, id: string, amountPaise: number) =>
  rzp(c, `/payments/${encodeURIComponent(id)}/capture`, { method: 'POST', body: JSON.stringify({ amount: amountPaise, currency: 'INR' }) });
export const fetchOrder = (c: RzpCreds, id: string) => rzp(c, `/orders/${encodeURIComponent(id)}`);
export const pingRazorpay = (c: RzpCreds) => rzp(c, '/orders?count=1');
