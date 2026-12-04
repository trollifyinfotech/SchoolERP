-- =====================================================================
-- 0002: access helpers, Row Level Security, grants
-- Security model
--   * profiles.role / profiles.school_id are NEVER writable by clients (no UPDATE grant on those columns).
--   * super_admin is granted only via public.make_super_admin() run by the project owner in the SQL editor.
--   * every school-owned table is filtered by school_id = current_school_id() (active schools only).
--   * billing tables are read-only to clients; all writes happen inside SECURITY DEFINER functions or Edge Functions.
-- =====================================================================

create or replace function public.is_super_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'super_admin')
$$;

-- school of the signed-in user, only while the school is active (suspended schools lose access to everything)
create or replace function public.current_school_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.school_id from public.profiles p join public.schools s on s.id = p.school_id
  where p.id = auth.uid() and s.status = 'active'
$$;

-- school of the signed-in user regardless of status (lets the app show a "suspended" screen)
create or replace function public.my_school_id_any_status() returns uuid
language sql stable security definer set search_path = public as $$
  select school_id from public.profiles where id = auth.uid()
$$;

-- start from zero privileges, then grant exactly what is needed
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated;
alter default privileges revoke execute on functions from public;

grant execute on function public.is_super_admin(), public.current_school_id(), public.my_school_id_any_status() to authenticated;

alter table public.classes                 enable row level security;
alter table public.schools                 enable row level security;
alter table public.profiles                enable row level security;
alter table public.school_settings         enable row level security;
alter table public.students                enable row level security;
alter table public.subjects                enable row level security;
alter table public.examinations            enable row level security;
alter table public.examination_timetables  enable row level security;
alter table public.pricing_settings        enable row level security;
alter table public.super_admin_settings    enable row level security;
alter table public.subscriptions           enable row level security;
alter table public.subscription_classes    enable row level security;
alter table public.payments                enable row level security;
alter table public.payment_invoices        enable row level security;
alter table public.razorpay_webhook_events enable row level security;
alter table public.admit_card_log          enable row level security;
alter table public.activity_logs           enable row level security;

-- ---------- classes / pricing: readable by signed-in users ----------
grant select on public.classes, public.pricing_settings to authenticated;
create policy classes_read on public.classes for select to authenticated using (true);
create policy pricing_read on public.pricing_settings for select to authenticated using (true);
-- pricing is written only through public.admin_update_pricing() (super admin check + audit log)

-- ---------- profiles ----------
grant select on public.profiles to authenticated;
grant update (full_name, mobile) on public.profiles to authenticated;     -- role & school_id are NOT updatable
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_super_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------- schools ----------
grant select on public.schools to authenticated;
grant update (name, address, dise_code, principal_name, mobile, email, phone, website, recognition_no, logo_path, signature_path)
  on public.schools to authenticated;                                     -- status is NOT updatable by clients
create policy schools_select on public.schools for select to authenticated
  using (id = public.my_school_id_any_status() or public.is_super_admin());
create policy schools_update_own on public.schools for update to authenticated
  using (id = public.current_school_id()) with check (id = public.current_school_id());

-- ---------- school-owned data: full CRUD inside own (active) school only ----------
do $$
declare t text;
begin
  foreach t in array array['school_settings','students','subjects','examinations','examination_timetables'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format($p$create policy %I on public.%I for all to authenticated
                      using (school_id = (select public.current_school_id()))
                      with check (school_id = (select public.current_school_id()))$p$, t || '_own', t);
  end loop;
end $$;
-- super admin may see which examinations a school defined (needed for manual activation); never students.
create policy examinations_admin_read on public.examinations for select to authenticated using (public.is_super_admin());

-- ---------- billing: read-only for school users, everything visible to super admin ----------
grant select on public.subscriptions, public.subscription_classes, public.payments, public.payment_invoices,
                public.admit_card_log, public.activity_logs to authenticated;
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (school_id = (select public.current_school_id()) or public.is_super_admin());
create policy subscription_classes_read on public.subscription_classes for select to authenticated
  using (school_id = (select public.current_school_id()) or public.is_super_admin());
create policy payments_read on public.payments for select to authenticated
  using (school_id = (select public.current_school_id()) or public.is_super_admin());
create policy invoices_read on public.payment_invoices for select to authenticated
  using (school_id = (select public.current_school_id()) or public.is_super_admin());
create policy admit_card_log_read on public.admit_card_log for select to authenticated
  using (school_id = (select public.current_school_id()) or public.is_super_admin());
create policy activity_logs_read on public.activity_logs for select to authenticated
  using (public.is_super_admin() or school_id = (select public.current_school_id()));

-- ---------- super admin only ----------
grant select on public.super_admin_settings, public.razorpay_webhook_events to authenticated;
create policy sa_settings_read on public.super_admin_settings for select to authenticated using (public.is_super_admin());
create policy webhook_events_read on public.razorpay_webhook_events for select to authenticated using (public.is_super_admin());
-- (writes to these tables: service role / SECURITY DEFINER functions only)
