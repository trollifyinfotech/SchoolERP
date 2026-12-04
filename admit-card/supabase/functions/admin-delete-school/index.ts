// Super-admin only: permanently delete a school, its auth users and storage files. Payments/invoices are kept (school_id -> null).
import { corsHeaders, json, HttpError } from '../_shared/cors.ts';
import { requireSuperAdmin } from '../_shared/clients.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(req) });
  try {
    if (req.method !== 'POST') throw new HttpError(405, 'METHOD_NOT_ALLOWED');
    const { user, db } = await requireSuperAdmin(req);
    const b = await req.json().catch(() => ({}));
    const id = String(b.school_id || ''); if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'BAD_REQUEST');
    const { data: s } = await db.from('schools').select('id, name').eq('id', id).maybeSingle();
    if (!s) throw new HttpError(404, 'NOT_FOUND');
    if (String(b.confirm_name || '').trim() !== s.name.trim()) throw new HttpError(400, 'CONFIRM_MISMATCH', 'Type the exact school name to confirm.');
    const { data: profs } = await db.from('profiles').select('id, role').eq('school_id', id);
    const { data: files } = await db.storage.from('school-assets').list(id);
    if (files?.length) await db.storage.from('school-assets').remove(files.map((f: { name: string }) => `${id}/${f.name}`));
    await db.rpc('log_activity', { p_actor: user.id, p_school: null, p_action: 'school.deleted', p_entity: 'school', p_entity_id: id, p_details: { name: s.name } });
    const { error } = await db.from('schools').delete().eq('id', id);
    if (error) throw new HttpError(500, 'DELETE_FAILED', error.message);
    for (const p of profs || []) if (p.role !== 'super_admin') await db.auth.admin.deleteUser(p.id);
    return json(req, { ok: true });
  } catch (e) {
    if (e instanceof HttpError) return json(req, { error: e.code, message: e.message }, e.status);
    console.error('admin-delete-school', e); return json(req, { error: 'SERVER_ERROR', message: (e as any)?.message || 'Unexpected error' }, 500);
  }
});
