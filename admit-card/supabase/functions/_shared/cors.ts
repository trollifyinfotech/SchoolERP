// CORS + JSON helpers. Set ALLOWED_ORIGIN (comma separated) in production.
const allowed = (Deno.env.get('ALLOWED_ORIGIN') || '*').split(',').map((s) => s.trim());
export function corsHeaders(req: Request) {
  const o = req.headers.get('origin') || '';
  const origin = allowed.includes('*') ? '*' : (allowed.includes(o) ? o : allowed[0]);
  return { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS' };
}
export function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders(req), 'Content-Type': 'application/json' } });
}
export class HttpError extends Error { constructor(public status: number, public code: string, msg?: string) { super(msg || code); } }
