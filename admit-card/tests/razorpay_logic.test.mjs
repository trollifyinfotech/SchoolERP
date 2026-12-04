// node --experimental-strip-types tests/razorpay_logic.test.mjs
import crypto from 'node:crypto';
import { hmacSha256Hex, safeEqual, verifyCheckoutSignature, verifyWebhookSignature, toPaise, createOrder } from '../supabase/functions/_shared/razorpay.ts';
let pass = 0, fail = 0;
const ok = (c, n) => { c ? pass++ : fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + n); };
const nodeHmac = (k, m) => crypto.createHmac('sha256', k).update(m).digest('hex');

ok(await hmacSha256Hex('secret', 'order_1|pay_1') === nodeHmac('secret', 'order_1|pay_1'), 'HMAC matches Node reference implementation');
const sig = nodeHmac('KEYSECRET', 'order_ABC|pay_XYZ');
ok(await verifyCheckoutSignature('order_ABC', 'pay_XYZ', sig, 'KEYSECRET'), 'valid checkout signature accepted');
ok(!await verifyCheckoutSignature('order_ABC', 'pay_XYZ', sig, 'WRONG'), 'wrong secret rejected');
ok(!await verifyCheckoutSignature('order_ABC', 'pay_OTHER', sig, 'KEYSECRET'), 'different payment id rejected');
ok(!await verifyCheckoutSignature('order_OTHER', 'pay_XYZ', sig, 'KEYSECRET'), 'different order id rejected');
ok(!await verifyCheckoutSignature('order_ABC', 'pay_XYZ', sig.slice(0, -1) + (sig.endsWith('0') ? '1' : '0'), 'KEYSECRET'), 'tampered signature rejected');
ok(!await verifyCheckoutSignature('order_ABC', 'pay_XYZ', '', 'KEYSECRET'), 'empty signature rejected');
ok(!await verifyCheckoutSignature('order_ABC', 'pay_XYZ', sig, ''), 'missing secret rejected (never matches HMAC of empty key)');
const body = JSON.stringify({ event: 'payment.captured', payload: { x: 1 } });
const wsig = nodeHmac('WHSEC', body);
ok(await verifyWebhookSignature(body, wsig, 'WHSEC'), 'valid webhook signature accepted');
ok(!await verifyWebhookSignature(body + ' ', wsig, 'WHSEC'), 'webhook body modified by one byte rejected');
ok(!await verifyWebhookSignature(body, wsig, 'OTHER'), 'webhook wrong secret rejected');
ok(safeEqual('abc', 'abc') && !safeEqual('abc', 'abd') && !safeEqual('abc', 'abcd'), 'safeEqual semantics');
ok(toPaise(76.7) === 7670 && toPaise(10) === 1000 && toPaise(0.29) === 29 && toPaise(1.005 * 100 / 100) >= 100, 'rupees -> paise rounding');

// createOrder sends correct payload + Basic auth, and never leaks the secret in the body
let captured;
globalThis.fetch = async (url, init) => { captured = { url, init }; return new Response(JSON.stringify({ id: 'order_X', amount: 5000 }), { status: 200 }); };
const o = await createOrder({ mode: 'test', keyId: 'rzp_test_abc', keySecret: 'sss', webhookSecret: '' }, 5000, 'rcpt_1', { school_id: 's' });
const sent = JSON.parse(captured.init.body);
ok(captured.url === 'https://api.razorpay.com/v1/orders' && sent.amount === 5000 && sent.currency === 'INR' && sent.payment_capture === 1, 'createOrder request shape');
ok(captured.init.headers.Authorization === 'Basic ' + Buffer.from('rzp_test_abc:sss').toString('base64'), 'Basic auth header uses key id:secret');
ok(!captured.init.body.includes('sss'), 'secret not in request body');
globalThis.fetch = async () => new Response(JSON.stringify({ error: { description: 'Authentication failed' } }), { status: 401 });
let err; try { await createOrder({ mode: 'test', keyId: 'a', keySecret: 'b', webhookSecret: '' }, 100, 'r', {}); } catch (e) { err = e; }
ok(err && err.message === 'Authentication failed' && err.status === 401, 'Razorpay API error surfaced');
console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
