// Super-admin only. actions: get | save | test.  Secrets are WRITE-ONLY: stored in Vault, never returned.
import { corsHeaders, json, HttpError } from '../_shared/cors.ts';
import { requireSuperAdmin, loadRazorpay } from '../_shared/clients.ts';
import { pingRazorpay } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED');
    const { user, db } = await requireSuperAdmin(req);
    const b = await req.json().catch(() => ({}));
    const status = async () => {
      const { data: row } = await db.from('super_admin_settings').select('value').eq('key', 'razorpay').maybeSingle();
      const { data: st } = await db.rpc('rzp_secret_status');
      const cfg: any = row?.value || {};
      return { mode: cfg.mode === 'live' ? 'live' : 'test', enabled: !!cfg.enabled, key_id_test: cfg.key_id_test || '', key_id_live: cfg.key_id_live || '',
        secret_set: { test: !!st?.rzp_secret_test, live: !!st?.rzp_secret_live }, webhook_secret_set: { test: !!st?.rzp_webhook_test, live: !!st?.rzp_webhook_live },
        webhook_url: `${Deno.env.get('SUPABASE_URL')}/functions/v1/razorpay-webhook` };
    };
    if (b.action === 'get') return json(req, await status());
    if (b.action === 'save') {
      const { data: row } = await db.from('super_admin_settings').select('value').eq('key', 'razorpay').maybeSingle();
      const cfg: any = { ...(row?.value || {}) };
      if (b.mode === 'live' || b.mode === 'test') cfg.mode = b.mode;
      if (typeof b.enabled === 'boolean') cfg.enabled = b.enabled;
      for (const m of ['test', 'live']) {
        const kid = b[`key_id_${m}`];
        if (typeof kid === 'string') { if (kid && !new RegExp(`^rzp_${m}_[A-Za-z0-9]+$`).test(kid)) throw new HttpError(400, 'BAD_KEY_ID', `Key ID for ${m} mode must start with rzp_${m}_`); cfg[`key_id_${m}`] = kid.trim(); }
        const sec = b[`key_secret_${m}`]; if (typeof sec === 'string' && sec.trim()) await db.rpc('rzp_save_secret', { p_name: `rzp_secret_${m}`, p_value: sec.trim() });
        const wh = b[`webhook_secret_${m}`]; if (typeof wh === 'string' && wh.trim()) await db.rpc('rzp_save_secret', { p_name: `rzp_webhook_${m}`, p_value: wh.trim() });
      }
      if (cfg.enabled) { const rz = await loadRazorpay(db, cfg.mode); if (!rz.keyId || !rz.keySecret) throw new HttpError(400, 'KEYS_MISSING', `Cannot enable payments: ${cfg.mode} key id / secret not set.`); }
      await db.from('super_admin_settings').upsert({ key: 'razorpay', value: cfg, updated_by: user.id });
      await db.rpc('log_activity', { p_actor: user.id, p_school: null, p_action: 'razorpay.settings_updated', p_entity: 'settings', p_entity_id: 'razorpay', p_details: { mode: cfg.mode, enabled: cfg.enabled } });
      return json(req, await status());
    }
    if (b.action === 'test') {
      const rz = await loadRazorpay(db, b.mode === 'live' ? 'live' : 'test');
      if (!rz.keyId || !rz.keySecret) throw new HttpError(400, 'KEYS_MISSING', 'Key ID / secret not saved for this mode.');
      try { await pingRazorpay(rz); } catch (e: any) { throw new HttpError(400, 'RAZORPAY_REJECTED', e.message || 'Razorpay rejected the credentials'); }
      return json(req, { ok: true, mode: rz.mode });
    }
    throw new HttpError(400, 'BAD_ACTION');
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.code, message: e.message }, e.status);
    console.error('admin-razorpay', e); return json(req, { error: 'SERVER_ERROR', message: (e as any)?.message || 'Unexpected error' }, 500);
  }
});
