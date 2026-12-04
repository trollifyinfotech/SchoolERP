-- School Admit Card Maker: complete database setup. Paste ALL of this in Supabase > SQL Editor > Run (once).

-- ===================== 0001_schema.sql =====================
-- =====================================================================
-- School Admit Card Maker SaaS – 0001: core schema
-- Run in Supabase SQL editor (or `supabase db push`). Safe to run once.
-- =====================================================================

-- ---------- shared helpers ----------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------- reference: classes ----------
create table public.classes (
  name       text primary key,
  sort_order smallint not null unique
);
insert into public.classes (name, sort_order) values
  ('Nursery',1),('LKG',2),('UKG',3),('Class 1',4),('Class 2',5),('Class 3',6),('Class 4',7),('Class 5',8),
  ('Class 6',9),('Class 7',10),('Class 8',11),('Class 9',12),('Class 10',13),('Class 11',14),('Class 12',15);

-- ---------- schools & profiles ----------
create table public.schools (
  id             uuid primary key default gen_random_uuid(),
  owner_id       uuid references auth.users(id) on delete set null,
  name           text not null check (length(btrim(name)) > 0),
  address        text not null default '',
  dise_code      text not null default '',
  principal_name text not null default '',
  mobile         text not null default '',
  email          text not null default '',
  phone          text not null default '',
  website        text not null default '',
  recognition_no text not null default '',
  logo_path      text,
  signature_path text,
  status         text not null default 'active' check (status in ('active','suspended')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index schools_status_idx on public.schools (status);
create index schools_name_idx   on public.schools (lower(name));
create trigger schools_updated before update on public.schools for each row execute function public.set_updated_at();

create table public.profiles (
  id         uuid primary key references auth.users(id) on delete cascade,
  role       text not null default 'school_admin' check (role in ('super_admin','school_admin')),
  school_id  uuid references public.schools(id) on delete cascade,
  full_name  text not null default '',
  mobile     text not null default '',
  email      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index profiles_school_idx on public.profiles (school_id);
create trigger profiles_updated before update on public.profiles for each row execute function public.set_updated_at();

create table public.school_settings (
  school_id  uuid primary key references public.schools(id) on delete cascade,
  settings   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger school_settings_updated before update on public.school_settings for each row execute function public.set_updated_at();

-- ---------- school-owned academic data ----------
create table public.students (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  name         text not null check (length(btrim(name)) > 0),
  father_name  text not null default '',
  mother_name  text not null default '',
  roll_no      text not null default '',
  scholar_no   text not null default '',
  admission_no text not null default '',
  class_name   text not null references public.classes(name),
  section      text not null default '',
  gender       text not null default '',
  photo        text not null default '',          -- data: URL (uploaded) or https:// link
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index students_school_class_idx on public.students (school_id, class_name);
create unique index students_scholar_uq on public.students (school_id, lower(btrim(scholar_no))) where btrim(scholar_no) <> '';
create trigger students_updated before update on public.students for each row execute function public.set_updated_at();

create table public.subjects (
  id         uuid primary key default gen_random_uuid(),
  school_id  uuid not null references public.schools(id) on delete cascade,
  name       text not null check (length(btrim(name)) > 0),
  classes    text[] not null default '{}',        -- empty = all classes
  sort_order integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index subjects_name_uq on public.subjects (school_id, lower(btrim(name)));
create trigger subjects_updated before update on public.subjects for each row execute function public.set_updated_at();

create table public.examinations (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  name           text not null check (length(btrim(name)) > 0),
  session        text not null check (length(btrim(session)) > 0),
  class_name     text not null default 'All',      -- 'All' or one class name
  start_date     date,
  end_date       date,
  time_from      time,
  time_to        time,
  reporting_time time,
  instructions   text not null default '',
  auto_sort      boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (school_id, id)                           -- target for composite FKs (cross-school safety)
);
create index examinations_school_session_idx on public.examinations (school_id, session);
create trigger examinations_updated before update on public.examinations for each row execute function public.set_updated_at();

create table public.examination_timetables (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  examination_id uuid not null,
  subject        text not null check (length(btrim(subject)) > 0),
  exam_date      date,
  start_time     time,
  end_time       time,
  sort_order     integer not null default 0,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  foreign key (school_id, examination_id) references public.examinations (school_id, id) on delete cascade
);
create index timetables_exam_idx on public.examination_timetables (examination_id);
create trigger timetables_updated before update on public.examination_timetables for each row execute function public.set_updated_at();

-- ---------- pricing & admin settings ----------
create table public.pricing_settings (
  id                smallint primary key default 1 check (id = 1),
  price_per_class   numeric(10,2) not null default 10 check (price_per_class >= 0),
  class_prices      jsonb not null default '{}'::jsonb,       -- optional per-class overrides {"Class 10": 25}
  currency          text not null default 'INR' check (currency = 'INR'),
  purchases_enabled boolean not null default true,
  validity_days     integer not null default 365 check (validity_days between 1 and 3650),
  tax_percent       numeric(5,2) not null default 0 check (tax_percent between 0 and 100),
  tax_label         text not null default 'GST',
  allow_repurchase  boolean not null default false,
  updated_by        uuid,
  updated_at        timestamptz not null default now()
);
insert into public.pricing_settings default values;

create table public.super_admin_settings (
  key        text primary key,
  value      jsonb not null default '{}'::jsonb,
  updated_by uuid,
  updated_at timestamptz not null default now()
);
-- NOTE: Razorpay *secrets* are never stored here. Only non-secret config (mode, key id, enabled flag).
insert into public.super_admin_settings (key, value) values
  ('razorpay', '{"mode":"test","enabled":false,"key_id_test":"","key_id_live":""}'),
  ('invoice',  '{"company_name":"","address":"","gstin":"","email":"","footer":"This is a computer generated receipt."}');

-- ---------- billing ----------
create table public.subscriptions (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  examination_id   uuid,
  session          text not null,
  examination_name text not null,
  status           text not null default 'pending' check (status in ('pending','active','expired','cancelled','suspended')),
  payment_status   text not null default 'created' check (payment_status in ('created','pending','successful','failed','refunded','manual')),
  source           text not null default 'razorpay' check (source in ('razorpay','manual')),
  total_classes    integer not null default 0,
  price_per_class  numeric(10,2) not null default 0,   -- price snapshot at time of purchase
  subtotal         numeric(12,2) not null default 0,
  tax_percent      numeric(5,2)  not null default 0,
  tax_amount       numeric(12,2) not null default 0,
  total_amount     numeric(12,2) not null default 0,
  currency         text not null default 'INR',
  validity_days    integer,
  cancel_reason    text,
  note             text,
  purchased_at     timestamptz,
  starts_at        timestamptz,
  expires_at       timestamptz,
  created_by       uuid,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (school_id, examination_id) references public.examinations (school_id, id) on delete set null (examination_id)
);
create index subscriptions_school_idx on public.subscriptions (school_id, status);
create index subscriptions_status_idx on public.subscriptions (status, expires_at);
create trigger subscriptions_updated before update on public.subscriptions for each row execute function public.set_updated_at();

create table public.subscription_classes (
  id               uuid primary key default gen_random_uuid(),
  subscription_id  uuid not null references public.subscriptions(id) on delete cascade,
  school_id        uuid not null references public.schools(id) on delete cascade,
  examination_id   uuid,
  session          text not null,
  class_name       text not null references public.classes(name),
  price            numeric(10,2) not null default 0,     -- price snapshot per class
  status           text not null default 'active' check (status in ('active','expired','cancelled','suspended')),
  starts_at        timestamptz not null default now(),
  expires_at       timestamptz not null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  foreign key (school_id, examination_id) references public.examinations (school_id, id) on delete set null (examination_id)
);
-- one live entitlement per (school, exam, class): the hard guarantee behind "never pay twice"
create unique index subscription_classes_active_uq on public.subscription_classes (school_id, examination_id, class_name) where status = 'active';
create index subscription_classes_sub_idx on public.subscription_classes (subscription_id);
create index subscription_classes_lookup_idx on public.subscription_classes (school_id, examination_id, class_name, status, expires_at);
create trigger subscription_classes_updated before update on public.subscription_classes for each row execute function public.set_updated_at();

create table public.payments (
  id                   uuid primary key default gen_random_uuid(),
  school_id            uuid references public.schools(id) on delete set null,   -- kept for accounting if school is deleted
  school_name          text not null default '',
  subscription_id      uuid references public.subscriptions(id) on delete set null,
  razorpay_order_id    text not null unique,
  razorpay_payment_id  text unique,
  razorpay_signature   text,
  amount               numeric(12,2) not null check (amount >= 0),
  amount_paise         bigint not null check (amount_paise >= 0),
  refunded_amount      numeric(12,2) not null default 0,
  currency             text not null default 'INR',
  status               text not null default 'created' check (status in ('created','pending','successful','failed','refunded')),
  method               text,
  mode                 text not null default 'test' check (mode in ('test','live')),
  verified_via         text check (verified_via in ('checkout','webhook','api')),
  error_code           text,
  error_description    text,
  payload              jsonb not null default '{}'::jsonb,          -- server quote snapshot (classes, prices, tax)
  created_by           uuid,
  paid_at              timestamptz,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index payments_school_idx on public.payments (school_id, created_at desc);
create index payments_status_idx on public.payments (status, created_at desc);
create trigger payments_updated before update on public.payments for each row execute function public.set_updated_at();

create sequence public.invoice_seq start 1;
create table public.payment_invoices (
  id            uuid primary key default gen_random_uuid(),
  payment_id    uuid not null unique references public.payments(id) on delete cascade,
  school_id     uuid references public.schools(id) on delete set null,
  invoice_no    text not null unique,
  issued_at     timestamptz not null default now(),
  issuer        jsonb not null default '{}'::jsonb,       -- snapshot of invoice issuer details
  billed_to     jsonb not null default '{}'::jsonb,       -- snapshot of school details
  line_items    jsonb not null default '[]'::jsonb,
  subtotal      numeric(12,2) not null,
  tax_percent   numeric(5,2) not null default 0,
  tax_label     text not null default 'GST',
  tax_amount    numeric(12,2) not null default 0,
  total_amount  numeric(12,2) not null,
  currency      text not null default 'INR',
  created_at    timestamptz not null default now()
);

create table public.razorpay_webhook_events (
  id            uuid primary key default gen_random_uuid(),
  event_id      text not null unique,                      -- x-razorpay-event-id (idempotency key)
  event_type    text not null,
  payload       jsonb not null default '{}'::jsonb,
  signature_valid boolean not null default false,
  processed     boolean not null default false,
  processed_at  timestamptz,
  error         text,
  attempts      integer not null default 1,
  received_at   timestamptz not null default now()
);

create table public.admit_card_log (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  examination_id uuid not null,
  student_id     uuid not null references public.students(id) on delete cascade,
  class_name     text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (examination_id, student_id),
  foreign key (school_id, examination_id) references public.examinations (school_id, id) on delete cascade
);
create index admit_card_log_school_idx on public.admit_card_log (school_id, updated_at desc);

create table public.activity_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  school_id  uuid references public.schools(id) on delete set null,
  action     text not null,
  entity     text,
  entity_id  text,
  details    jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index activity_logs_created_idx on public.activity_logs (created_at desc);
create index activity_logs_school_idx on public.activity_logs (school_id, created_at desc);

-- ===================== 0002_rls.sql =====================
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

-- ===================== 0003_functions.sql =====================
-- =====================================================================
-- 0003: business logic (all money / entitlement logic lives in the database, inside transactions)
-- =====================================================================

-- ---------- logging ----------
create or replace function public.log_activity(p_actor uuid, p_school uuid, p_action text, p_entity text default null, p_entity_id text default null, p_details jsonb default '{}'::jsonb)
returns void language sql security definer set search_path = public as $$
  insert into public.activity_logs (actor_id, school_id, action, entity, entity_id, details) values (p_actor, p_school, p_action, p_entity, p_entity_id, coalesce(p_details,'{}'::jsonb))
$$;

create or replace function public._require_admin() returns void
language plpgsql stable security definer set search_path = public as $$
begin if not public.is_super_admin() then raise exception 'FORBIDDEN' using errcode = '42501'; end if; end $$;

-- ---------- sign-up: create school + profile. Role is ALWAYS school_admin; metadata can never set it ----------
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb); v_school uuid; v_name text := btrim(coalesce(m->>'school_name',''));
begin
  if v_name <> '' then
    insert into public.schools (owner_id, name, address, dise_code, principal_name, mobile, email, phone)
    values (new.id, left(v_name,200), left(coalesce(m->>'school_address',''),500), left(coalesce(m->>'dise_code',''),50),
            left(coalesce(m->>'principal_name',''),120), left(coalesce(m->>'mobile',''),20), left(coalesce(new.email,''),200), left(coalesce(m->>'mobile',''),20))
    returning id into v_school;
    insert into public.school_settings (school_id, settings) values (v_school, '{}'::jsonb);
  end if;
  insert into public.profiles (id, role, school_id, full_name, mobile, email)
  values (new.id, 'school_admin', v_school, left(coalesce(m->>'principal_name',''),120), left(coalesce(m->>'mobile',''),20), left(coalesce(new.email,''),200));
  perform public.log_activity(new.id, v_school, 'school.registered', 'school', v_school::text, jsonb_build_object('email', new.email));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- run ONCE by the project owner in the SQL editor:  select public.make_super_admin('you@example.com');
create or replace function public.make_super_admin(p_email text) returns text
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  select id into v_id from auth.users where lower(email) = lower(p_email);
  if v_id is null then raise exception 'No auth user with that email. Create the user first (Authentication > Users).'; end if;
  update public.profiles set role = 'super_admin' where id = v_id;
  if not found then insert into public.profiles (id, role, email) values (v_id, 'super_admin', p_email); end if;
  perform public.log_activity(null, null, 'admin.super_admin_granted', 'profile', v_id::text, jsonb_build_object('email', p_email));
  return 'OK: ' || p_email || ' is now super_admin';
end $$;

-- ---------- expiry housekeeping (also safe to schedule with pg_cron) ----------
create or replace function public.expire_due_subscriptions() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.subscription_classes set status = 'expired' where status = 'active' and expires_at <= now();
  update public.subscriptions s set status = 'expired'
    where s.status = 'active' and not exists (select 1 from public.subscription_classes c where c.subscription_id = s.id and c.status in ('active','suspended'));
  update public.subscriptions set status = 'cancelled', cancel_reason = 'stale' where status = 'pending' and created_at < now() - interval '2 days';
  update public.payments set status = 'failed', error_code = coalesce(error_code, 'ABANDONED') where status = 'created' and created_at < now() - interval '2 days';
end $$;

-- ---------- pricing quote (server-side; the browser never decides the amount) ----------
create or replace function public._quote(p_school uuid, p_exam uuid, p_classes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  ex public.examinations%rowtype; pr public.pricing_settings%rowtype;
  req text[]; owned text[]; buy text[]; lines jsonb := '[]'::jsonb; c text; v_price numeric; v_sub numeric := 0; v_tax numeric; v_total numeric;
begin
  select * into pr from public.pricing_settings where id = 1;
  if not pr.purchases_enabled then raise exception 'PURCHASES_DISABLED'; end if;
  select * into ex from public.examinations where id = p_exam and school_id = p_school;
  if not found then raise exception 'EXAM_NOT_FOUND'; end if;
  perform public.expire_due_subscriptions();

  select array_agg(cl.name order by cl.sort_order) into req from public.classes cl where cl.name = any (coalesce(p_classes, '{}'));
  if req is null then raise exception 'NO_CLASSES'; end if;
  if (select count(distinct x) from unnest(p_classes) x) <> cardinality(req) then raise exception 'INVALID_CLASS'; end if;
  if ex.class_name <> 'All' and exists (select 1 from unnest(req) x where x <> ex.class_name) then raise exception 'CLASS_NOT_IN_EXAM'; end if;

  select coalesce(array_agg(sc.class_name), '{}') into owned from public.subscription_classes sc
   where sc.school_id = p_school and sc.examination_id = p_exam and sc.status = 'active' and sc.expires_at > now() and sc.class_name = any (req);
  if pr.allow_repurchase then buy := req;
  else select array_agg(cl.name order by cl.sort_order) into buy from public.classes cl where cl.name = any (req) and cl.name <> all (owned);
  end if;
  if buy is null or cardinality(buy) = 0 then raise exception 'ALREADY_PURCHASED'; end if;

  foreach c in array buy loop
    v_price := coalesce((pr.class_prices ->> c)::numeric, pr.price_per_class);
    lines := lines || jsonb_build_array(jsonb_build_object('class', c, 'price', v_price));
    v_sub := v_sub + v_price;
  end loop;
  v_tax := round(v_sub * pr.tax_percent / 100, 2);
  v_total := v_sub + v_tax;
  return jsonb_build_object(
    'school_id', p_school, 'examination_id', p_exam, 'examination_name', ex.name, 'session', ex.session,
    'classes', to_jsonb(buy), 'already_owned', to_jsonb(owned), 'lines', lines,
    'price_per_class', pr.price_per_class, 'subtotal', v_sub, 'tax_percent', pr.tax_percent, 'tax_label', pr.tax_label,
    'tax_amount', v_tax, 'total', v_total, 'amount_paise', round(v_total * 100)::bigint, 'currency', pr.currency,
    'validity_days', pr.validity_days, 'allow_repurchase', pr.allow_repurchase);
end $$;

create or replace function public.quote_subscription(p_exam uuid, p_classes text[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_school uuid := public.current_school_id();
begin
  if v_school is null then raise exception 'NO_ACTIVE_SCHOOL'; end if;
  return public._quote(v_school, p_exam, p_classes);
end $$;

-- called by the create-order Edge Function (service role) AFTER the Razorpay order exists
create or replace function public._record_order(p_school uuid, p_user uuid, p_exam uuid, p_classes text[], p_order_id text, p_amount_paise bigint, p_mode text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare q jsonb; sch public.schools%rowtype; v_sub uuid; v_pay uuid;
begin
  select * into sch from public.schools where id = p_school and status = 'active';
  if not found then raise exception 'SCHOOL_INACTIVE'; end if;
  q := public._quote(p_school, p_exam, p_classes);
  if (q ->> 'amount_paise')::bigint <> p_amount_paise then raise exception 'PRICE_CHANGED'; end if;
  insert into public.subscriptions (school_id, examination_id, session, examination_name, status, payment_status, source, total_classes, price_per_class,
                                    subtotal, tax_percent, tax_amount, total_amount, currency, validity_days, created_by)
  values (p_school, p_exam, q ->> 'session', q ->> 'examination_name', 'pending', 'created', 'razorpay', jsonb_array_length(q -> 'lines'),
          (q ->> 'price_per_class')::numeric, (q ->> 'subtotal')::numeric, (q ->> 'tax_percent')::numeric, (q ->> 'tax_amount')::numeric,
          (q ->> 'total')::numeric, 'INR', (q ->> 'validity_days')::int, p_user)
  returning id into v_sub;
  insert into public.payments (school_id, school_name, subscription_id, razorpay_order_id, amount, amount_paise, currency, status, mode, payload, created_by)
  values (p_school, sch.name, v_sub, p_order_id, (q ->> 'total')::numeric, p_amount_paise, 'INR', 'created', p_mode, q, p_user)
  returning id into v_pay;
  perform public.log_activity(p_user, p_school, 'payment.order_created', 'payment', v_pay::text, jsonb_build_object('order_id', p_order_id, 'amount', q -> 'total', 'classes', q -> 'classes'));
  return jsonb_build_object('payment_id', v_pay, 'subscription_id', v_sub, 'quote', q);
end $$;

-- ---------- payment state machine (idempotent; one transaction; row-locked) ----------
create or replace function public.finalize_payment(p_order_id text, p_payment_id text, p_signature text, p_amount_paise bigint, p_method text, p_via text, p_raw jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  pay public.payments%rowtype; sb public.subscriptions%rowtype; sch public.schools%rowtype;
  line jsonb; v_days int; v_start timestamptz := now(); v_exp timestamptz; v_old timestamptz; v_inv uuid; iss jsonb;
begin
  select * into pay from public.payments where razorpay_order_id = p_order_id for update;
  if not found then return jsonb_build_object('status', 'unknown_order'); end if;
  if pay.status = 'successful' then return jsonb_build_object('status', 'already_processed', 'payment_id', pay.id, 'subscription_id', pay.subscription_id); end if;
  if pay.status = 'refunded'   then return jsonb_build_object('status', 'refunded', 'payment_id', pay.id); end if;

  if p_amount_paise is distinct from pay.amount_paise then
    update public.payments set status = 'failed', error_code = 'AMOUNT_MISMATCH',
           error_description = format('expected %s paise, gateway reported %s', pay.amount_paise, p_amount_paise) where id = pay.id;
    perform public.log_activity(null, pay.school_id, 'payment.amount_mismatch', 'payment', pay.id::text, jsonb_build_object('order_id', p_order_id, 'payment_id', p_payment_id, 'expected', pay.amount_paise, 'got', p_amount_paise));
    return jsonb_build_object('status', 'amount_mismatch', 'payment_id', pay.id);
  end if;

  perform public.expire_due_subscriptions();
  select * into sb from public.subscriptions where id = pay.subscription_id for update;
  v_days := coalesce(sb.validity_days, (pay.payload ->> 'validity_days')::int, 365);

  for line in select * from jsonb_array_elements(pay.payload -> 'lines') loop
    -- a still-live entitlement for the same class (duplicate payment race / repurchase policy) is superseded and its remaining time carried over
    select max(expires_at) into v_old from public.subscription_classes
     where school_id = pay.school_id and examination_id is not distinct from sb.examination_id and class_name = line ->> 'class' and status = 'active' and expires_at > now();
    if v_old is not null then
      update public.subscription_classes set status = 'expired'
       where school_id = pay.school_id and examination_id is not distinct from sb.examination_id and class_name = line ->> 'class' and status = 'active';
    end if;
    insert into public.subscription_classes (subscription_id, school_id, examination_id, session, class_name, price, status, starts_at, expires_at)
    values (sb.id, pay.school_id, sb.examination_id, sb.session, line ->> 'class', (line ->> 'price')::numeric, 'active', v_start,
            greatest(v_old, v_start) + make_interval(days => v_days));
  end loop;
  select max(expires_at) into v_exp from public.subscription_classes where subscription_id = sb.id;

  update public.payments set status = 'successful', razorpay_payment_id = p_payment_id, razorpay_signature = p_signature, method = p_method,
         verified_via = p_via, paid_at = now(), error_code = null, error_description = null where id = pay.id;
  update public.subscriptions set status = 'active', payment_status = 'successful', purchased_at = now(), starts_at = v_start, expires_at = v_exp,
         cancel_reason = null where id = sb.id;

  select * into sch from public.schools where id = pay.school_id;
  select value into iss from public.super_admin_settings where key = 'invoice';
  insert into public.payment_invoices (payment_id, school_id, invoice_no, issuer, billed_to, line_items, subtotal, tax_percent, tax_label, tax_amount, total_amount, currency)
  values (pay.id, pay.school_id,
          'INV-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY') || '-' || lpad(nextval('public.invoice_seq')::text, 6, '0'),
          coalesce(iss, '{}'::jsonb),
          jsonb_build_object('name', sch.name, 'address', sch.address, 'dise_code', sch.dise_code, 'email', sch.email, 'mobile', sch.mobile),
          (select jsonb_agg(jsonb_build_object('description', sb.examination_name || ' ' || sb.session || ' – ' || (l ->> 'class'), 'class', l ->> 'class', 'amount', (l ->> 'price')::numeric))
             from jsonb_array_elements(pay.payload -> 'lines') l),
          sb.subtotal, sb.tax_percent, coalesce(pay.payload ->> 'tax_label', 'GST'), sb.tax_amount, sb.total_amount, sb.currency)
  on conflict (payment_id) do nothing
  returning id into v_inv;

  perform public.log_activity(pay.created_by, pay.school_id, 'payment.successful', 'payment', pay.id::text,
          jsonb_build_object('order_id', p_order_id, 'payment_id', p_payment_id, 'via', p_via, 'amount', pay.amount, 'classes', pay.payload -> 'classes'));
  return jsonb_build_object('status', 'successful', 'payment_id', pay.id, 'subscription_id', sb.id, 'invoice_id', v_inv, 'expires_at', v_exp);
end $$;

create or replace function public.mark_payment_pending(p_order_id text, p_payment_id text, p_method text) returns void
language plpgsql security definer set search_path = public as $$
declare v_sub uuid;
begin
  update public.payments set status = 'pending', razorpay_payment_id = coalesce(p_payment_id, razorpay_payment_id), method = coalesce(p_method, method)
   where razorpay_order_id = p_order_id and status in ('created', 'pending', 'failed') returning subscription_id into v_sub;
  if v_sub is not null then update public.subscriptions set payment_status = 'pending' where id = v_sub and status = 'pending'; end if;
end $$;

create or replace function public.mark_payment_failed(p_order_id text, p_payment_id text, p_code text, p_desc text) returns void
language plpgsql security definer set search_path = public as $$
declare v_sub uuid;
begin
  update public.payments set status = 'failed', razorpay_payment_id = coalesce(razorpay_payment_id, p_payment_id),
         error_code = left(p_code, 100), error_description = left(p_desc, 500)
   where razorpay_order_id = p_order_id and status in ('created', 'pending', 'failed') returning subscription_id into v_sub;
  if v_sub is not null then update public.subscriptions set payment_status = 'failed' where id = v_sub and status = 'pending'; end if;
end $$;

create or replace function public.apply_refund(p_razorpay_payment_id text, p_refund_id text, p_refund_paise bigint, p_raw jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare pay public.payments%rowtype; v_refs jsonb; v_total numeric;
begin
  select * into pay from public.payments where razorpay_payment_id = p_razorpay_payment_id for update;
  if not found then return jsonb_build_object('status', 'unknown_payment'); end if;
  v_refs := coalesce(pay.payload -> 'refunds', '{}'::jsonb) || jsonb_build_object(p_refund_id, p_refund_paise);   -- keyed by refund id => created+processed events are not double counted
  select coalesce(sum(value::numeric), 0) / 100 into v_total from jsonb_each_text(v_refs);
  update public.payments set payload = jsonb_set(payload, '{refunds}', v_refs), refunded_amount = least(amount, v_total),
         status = case when least(amount, v_total) >= amount then 'refunded' else status end where id = pay.id;
  if v_total >= pay.amount and pay.subscription_id is not null then
    update public.subscriptions set status = 'cancelled', payment_status = 'refunded', cancel_reason = 'refunded' where id = pay.subscription_id;
    update public.subscription_classes set status = 'cancelled' where subscription_id = pay.subscription_id and status in ('active', 'suspended');
  end if;
  perform public.log_activity(null, pay.school_id, 'payment.refund', 'payment', pay.id::text, jsonb_build_object('refund_id', p_refund_id, 'refund_paise', p_refund_paise, 'total_refunded', v_total));
  return jsonb_build_object('status', case when v_total >= pay.amount then 'refunded' else 'partially_refunded' end, 'payment_id', pay.id);
end $$;

-- ---------- webhook idempotency ----------
create or replace function public.begin_webhook_event(p_event_id text, p_type text, p_payload jsonb, p_valid boolean) returns text
language plpgsql security definer set search_path = public as $$
declare v_done boolean;
begin
  insert into public.razorpay_webhook_events (event_id, event_type, payload, signature_valid) values (p_event_id, p_type, p_payload, p_valid)
  on conflict (event_id) do nothing;
  if found then return 'new'; end if;
  select processed into v_done from public.razorpay_webhook_events where event_id = p_event_id;
  if v_done then return 'duplicate'; end if;
  update public.razorpay_webhook_events set attempts = attempts + 1 where event_id = p_event_id;
  return 'retry';
end $$;

create or replace function public.finish_webhook_event(p_event_id text, p_error text) returns void
language sql security definer set search_path = public as $$
  update public.razorpay_webhook_events set processed = (p_error is null), processed_at = now(), error = p_error where event_id = p_event_id
$$;

-- ---------- entitlement check used by the Admit Card Maker (enforced server-side, never trusts the browser) ----------
create or replace function public.authorize_admit_cards(p_exam uuid, p_student_ids uuid[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  v_school uuid := public.current_school_id(); ex public.examinations%rowtype; v_allowed uuid[]; v_blocked jsonb; v_found int;
begin
  if v_school is null then raise exception 'NO_ACTIVE_SCHOOL'; end if;
  select * into ex from public.examinations where id = p_exam and school_id = v_school;
  if not found then raise exception 'EXAM_NOT_FOUND'; end if;
  perform public.expire_due_subscriptions();

  with s as (
    select st.id, st.class_name,
           (ex.class_name in ('All', st.class_name)
            and exists (select 1 from public.subscription_classes sc
                         where sc.school_id = v_school and sc.examination_id = p_exam and sc.class_name = st.class_name
                           and sc.status = 'active' and sc.expires_at > now())) as ok
      from public.students st where st.school_id = v_school and st.id = any (coalesce(p_student_ids, '{}'))
  )
  select coalesce(array_agg(id) filter (where ok), '{}'), count(*) into v_allowed, v_found from s;

  select coalesce(jsonb_agg(jsonb_build_object('class_name', class_name, 'count', cnt) order by class_name), '[]') into v_blocked from (
    select st.class_name, count(*) cnt from public.students st
     where st.school_id = v_school and st.id = any (coalesce(p_student_ids, '{}')) and st.id <> all (v_allowed) group by st.class_name) b;

  insert into public.admit_card_log (school_id, examination_id, student_id, class_name)
  select v_school, p_exam, st.id, st.class_name from public.students st where st.school_id = v_school and st.id = any (v_allowed)
  on conflict (examination_id, student_id) do update set updated_at = now(), class_name = excluded.class_name;

  return jsonb_build_object('allowed_ids', to_jsonb(v_allowed), 'blocked', v_blocked,
                            'missing', cardinality(coalesce(p_student_ids, '{}')) - v_found);
end $$;

-- ---------- Razorpay secrets in Supabase Vault (service role only; never returned to any client) ----------
create or replace function public.rzp_save_secret(p_name text, p_value text) returns void
language plpgsql security definer set search_path = public, vault as $$
declare v_id uuid;
begin
  if p_name !~ '^rzp_(secret|webhook)_(test|live)$' then raise exception 'BAD_SECRET_NAME'; end if;
  select id into v_id from vault.secrets where name = p_name;
  if v_id is null then perform vault.create_secret(p_value, p_name, 'Razorpay credential'); else perform vault.update_secret(v_id, p_value); end if;
end $$;
create or replace function public.rzp_get_secret(p_name text) returns text
language sql security definer set search_path = public, vault as $$ select decrypted_secret from vault.decrypted_secrets where name = p_name $$;
create or replace function public.rzp_secret_status() returns jsonb
language sql security definer set search_path = public, vault as $$
  select coalesce(jsonb_object_agg(name, true), '{}'::jsonb) from vault.secrets where name ~ '^rzp_(secret|webhook)_(test|live)$' $$;

-- =====================================================================
-- SUPER ADMIN RPCs (every one starts with _require_admin())
-- =====================================================================
create or replace function public.admin_dashboard_stats() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb; v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  perform public._require_admin();
  perform public.expire_due_subscriptions();
  select jsonb_build_object(
    'total_schools', (select count(*) from public.schools),
    'active_schools', (select count(*) from public.schools where status = 'active'),
    'suspended_schools', (select count(*) from public.schools where status = 'suspended'),
    'total_revenue', coalesce((select sum(amount - refunded_amount) from public.payments where status in ('successful','refunded')), 0),
    'revenue_today', coalesce((select sum(amount - refunded_amount) from public.payments where status in ('successful','refunded') and (paid_at at time zone 'Asia/Kolkata')::date = v_today), 0),
    'revenue_month', coalesce((select sum(amount - refunded_amount) from public.payments where status in ('successful','refunded') and date_trunc('month', paid_at at time zone 'Asia/Kolkata') = date_trunc('month', v_today::timestamp)), 0),
    'successful_payments', (select count(*) from public.payments where status = 'successful'),
    'pending_payments', (select count(*) from public.payments where status in ('created','pending') and created_at > now() - interval '2 days'),
    'failed_payments', (select count(*) from public.payments where status = 'failed'),
    'refunded_payments', (select count(*) from public.payments where status = 'refunded'),
    'total_subscriptions', (select count(*) from public.subscriptions where status <> 'pending'),
    'active_subscriptions', (select count(*) from public.subscriptions where status = 'active'),
    'expired_subscriptions', (select count(*) from public.subscriptions where status = 'expired'),
    'series', (select jsonb_agg(jsonb_build_object('day', d::date, 'amount', coalesce(x.amt, 0)) order by d)
                 from generate_series(v_today - 29, v_today, interval '1 day') d
                 left join (select (paid_at at time zone 'Asia/Kolkata')::date as day, sum(amount - refunded_amount) amt from public.payments
                             where status in ('successful','refunded') group by 1) x on x.day = d::date)
  ) into r;
  return r;
end $$;

create or replace function public.admin_schools() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (
    select s.id, s.name, s.address, s.dise_code, s.principal_name, s.mobile, s.email, s.status, s.created_at,
           (select count(*) from public.students x where x.school_id = s.id) students,
           (select count(*) from public.examinations x where x.school_id = s.id) examinations,
           (select count(*) from public.subscription_classes c where c.school_id = s.id and c.status = 'active' and c.expires_at > now()) active_classes,
           coalesce((select sum(p.amount - p.refunded_amount) from public.payments p where p.school_id = s.id and p.status in ('successful','refunded')), 0) total_paid,
           (select max(c.expires_at) from public.subscription_classes c where c.school_id = s.id and c.status = 'active') latest_expiry
      from public.schools s) t), '[]'::jsonb);
end $$;

create or replace function public.admin_school_detail(p_school uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'school', (select to_jsonb(s) from public.schools s where s.id = p_school),
    'counts', jsonb_build_object('students', (select count(*) from public.students where school_id = p_school),
                                 'subjects', (select count(*) from public.subjects where school_id = p_school),
                                 'examinations', (select count(*) from public.examinations where school_id = p_school),
                                 'admit_cards', (select count(*) from public.admit_card_log where school_id = p_school)),
    'examinations', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'session', session, 'class_name', class_name) order by session, name) from public.examinations where school_id = p_school), '[]'),
    'subscriptions', coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
        select sb.id, sb.session, sb.examination_name, sb.status, sb.payment_status, sb.source, sb.total_classes, sb.total_amount, sb.purchased_at, sb.expires_at, sb.created_at,
               coalesce((select jsonb_agg(c.class_name order by cl.sort_order) from public.subscription_classes c join public.classes cl on cl.name = c.class_name where c.subscription_id = sb.id), '[]') classes
          from public.subscriptions sb where sb.school_id = p_school) x), '[]'),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at desc) from (
        select id, razorpay_order_id, razorpay_payment_id, amount, status, method, mode, paid_at, created_at from public.payments where school_id = p_school) p), '[]'),
    'active_entitlements', coalesce((select jsonb_agg(jsonb_build_object('session', session, 'examination_id', examination_id, 'class_name', class_name, 'expires_at', expires_at) order by session, class_name)
        from public.subscription_classes where school_id = p_school and status = 'active' and expires_at > now()), '[]')
  ) into r;
  return r;
end $$;

create or replace function public.admin_school_exams(p_school uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'session', session, 'class_name', class_name) order by session, name) from public.examinations where school_id = p_school), '[]');
end $$;

create or replace function public.admin_set_school_status(p_school uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  if p_status not in ('active','suspended') then raise exception 'BAD_STATUS'; end if;
  update public.schools set status = p_status where id = p_school;
  if not found then raise exception 'SCHOOL_NOT_FOUND'; end if;
  perform public.log_activity(auth.uid(), p_school, case when p_status = 'active' then 'school.activated' else 'school.suspended' end, 'school', p_school::text);
end $$;

create or replace function public.admin_subscriptions(p_status text default null, p_search text default null, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_total bigint; v_rows jsonb; v_q text := '%' || lower(coalesce(btrim(p_search), '')) || '%';
begin
  perform public._require_admin();
  perform public.expire_due_subscriptions();
  with f as (
    select sb.*, s.name school_name from public.subscriptions sb left join public.schools s on s.id = sb.school_id
     where (p_status is null or p_status = '' or sb.status = p_status)
       and (coalesce(p_search, '') = '' or lower(s.name) like v_q or lower(sb.examination_name) like v_q or lower(sb.session) like v_q))
  select (select count(*) from f), coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (
      select f.id, f.school_id, f.school_name, f.session, f.examination_name, f.status, f.payment_status, f.source, f.total_classes, f.price_per_class, f.total_amount,
             f.purchased_at, f.expires_at, f.created_at, f.note,
             coalesce((select jsonb_agg(c.class_name order by cl.sort_order) from public.subscription_classes c join public.classes cl on cl.name = c.class_name where c.subscription_id = f.id), '[]') classes,
             (select p.razorpay_payment_id from public.payments p where p.subscription_id = f.id order by p.created_at desc limit 1) razorpay_payment_id
        from f order by f.created_at desc limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) t), '[]')
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

create or replace function public.admin_payments(p_status text default null, p_search text default null, p_from date default null, p_to date default null, p_limit int default 25, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_total bigint; v_rows jsonb; v_q text := '%' || lower(coalesce(btrim(p_search), '')) || '%';
begin
  perform public._require_admin();
  with f as (
    select p.*, sb.session, sb.examination_name from public.payments p left join public.subscriptions sb on sb.id = p.subscription_id
     where (p_status is null or p_status = '' or p.status = p_status)
       and (p_from is null or (p.created_at at time zone 'Asia/Kolkata')::date >= p_from)
       and (p_to is null or (p.created_at at time zone 'Asia/Kolkata')::date <= p_to)
       and (coalesce(p_search, '') = '' or lower(p.school_name) like v_q or lower(p.razorpay_order_id) like v_q or lower(coalesce(p.razorpay_payment_id, '')) like v_q))
  select (select count(*) from f), coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc) from (
      select f.id, f.school_id, f.school_name, f.subscription_id, f.razorpay_order_id, f.razorpay_payment_id, f.amount, f.refunded_amount, f.status, f.method, f.mode,
             f.verified_via, f.error_code, f.error_description, f.paid_at, f.created_at, f.session, f.examination_name, f.payload -> 'classes' classes,
             (select i.invoice_no from public.payment_invoices i where i.payment_id = f.id) invoice_no
        from f order by f.created_at desc limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) t), '[]')
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

create or replace function public.admin_logs(p_search text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_total bigint; v_rows jsonb; v_q text := '%' || lower(coalesce(btrim(p_search), '')) || '%';
begin
  perform public._require_admin();
  with f as (select l.*, s.name school_name, u.email actor_email from public.activity_logs l left join public.schools s on s.id = l.school_id left join public.profiles u on u.id = l.actor_id
              where coalesce(p_search, '') = '' or lower(l.action) like v_q or lower(coalesce(s.name, '')) like v_q or lower(coalesce(u.email, '')) like v_q)
  select (select count(*) from f), coalesce((select jsonb_agg(to_jsonb(t) order by t.created_at desc, t.id desc) from (
      select id, created_at, action, entity, entity_id, details, school_name, actor_email from f order by created_at desc, id desc limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0)) t), '[]')
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'rows', v_rows);
end $$;

-- manual activation (free grant, e.g. offline payment). Superseding/extension rules identical to paid purchases.
create or replace function public.admin_grant_subscription(p_school uuid, p_exam uuid, p_classes text[], p_days int default null, p_note text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ex public.examinations%rowtype; pr public.pricing_settings%rowtype; req text[]; c text; v_days int; v_sub uuid; v_old timestamptz; v_exp timestamptz;
begin
  perform public._require_admin();
  select * into pr from public.pricing_settings where id = 1;
  select * into ex from public.examinations where id = p_exam and school_id = p_school;
  if not found then raise exception 'EXAM_NOT_FOUND'; end if;
  select array_agg(cl.name order by cl.sort_order) into req from public.classes cl where cl.name = any (coalesce(p_classes, '{}'));
  if req is null then raise exception 'NO_CLASSES'; end if;
  if ex.class_name <> 'All' and exists (select 1 from unnest(req) x where x <> ex.class_name) then raise exception 'CLASS_NOT_IN_EXAM'; end if;
  v_days := coalesce(p_days, pr.validity_days);
  if v_days < 1 or v_days > 3650 then raise exception 'BAD_DAYS'; end if;
  perform public.expire_due_subscriptions();
  insert into public.subscriptions (school_id, examination_id, session, examination_name, status, payment_status, source, total_classes, validity_days, note, purchased_at, starts_at, created_by)
  values (p_school, p_exam, ex.session, ex.name, 'active', 'manual', 'manual', cardinality(req), v_days, p_note, now(), now(), auth.uid()) returning id into v_sub;
  foreach c in array req loop
    select max(expires_at) into v_old from public.subscription_classes where school_id = p_school and examination_id = p_exam and class_name = c and status = 'active' and expires_at > now();
    if v_old is not null then update public.subscription_classes set status = 'expired' where school_id = p_school and examination_id = p_exam and class_name = c and status = 'active'; end if;
    insert into public.subscription_classes (subscription_id, school_id, examination_id, session, class_name, price, status, starts_at, expires_at)
    values (v_sub, p_school, p_exam, ex.session, c, 0, 'active', now(), greatest(v_old, now()) + make_interval(days => v_days));
  end loop;
  select max(expires_at) into v_exp from public.subscription_classes where subscription_id = v_sub;
  update public.subscriptions set expires_at = v_exp where id = v_sub;
  perform public.log_activity(auth.uid(), p_school, 'subscription.manual_grant', 'subscription', v_sub::text, jsonb_build_object('classes', req, 'days', v_days, 'note', p_note));
  return jsonb_build_object('subscription_id', v_sub, 'expires_at', v_exp);
end $$;

create or replace function public.admin_extend_subscription(p_subscription uuid, p_days int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare sb public.subscriptions%rowtype; r public.subscription_classes%rowtype; v_exp timestamptz;
begin
  perform public._require_admin();
  if p_days is null or p_days < 1 or p_days > 3650 then raise exception 'BAD_DAYS'; end if;
  select * into sb from public.subscriptions where id = p_subscription for update;
  if not found then raise exception 'SUBSCRIPTION_NOT_FOUND'; end if;
  if sb.status in ('cancelled') then raise exception 'SUBSCRIPTION_CANCELLED'; end if;
  for r in select * from public.subscription_classes where subscription_id = p_subscription and status in ('active','expired','suspended') for update loop
    if r.status = 'expired' and exists (select 1 from public.subscription_classes o where o.school_id = r.school_id and o.examination_id is not distinct from r.examination_id
                                          and o.class_name = r.class_name and o.status = 'active' and o.id <> r.id) then
      continue;    -- already replaced by a newer live entitlement
    end if;
    update public.subscription_classes set expires_at = greatest(expires_at, now()) + make_interval(days => p_days),
           status = case when status = 'suspended' then 'suspended' else 'active' end where id = r.id;
  end loop;
  select max(expires_at) into v_exp from public.subscription_classes where subscription_id = p_subscription and status in ('active','suspended');
  update public.subscriptions set expires_at = v_exp, status = case when status = 'suspended' then 'suspended' else 'active' end where id = p_subscription;
  perform public.log_activity(auth.uid(), sb.school_id, 'subscription.extended', 'subscription', p_subscription::text, jsonb_build_object('days', p_days));
  return jsonb_build_object('expires_at', v_exp);
end $$;

create or replace function public.admin_set_subscription_status(p_subscription uuid, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare sb public.subscriptions%rowtype;
begin
  perform public._require_admin();
  if p_status not in ('cancelled','suspended','active') then raise exception 'BAD_STATUS'; end if;
  select * into sb from public.subscriptions where id = p_subscription for update;
  if not found then raise exception 'SUBSCRIPTION_NOT_FOUND'; end if;
  if p_status = 'cancelled' then
    update public.subscription_classes set status = 'cancelled' where subscription_id = p_subscription and status in ('active','suspended');
    update public.subscriptions set status = 'cancelled', cancel_reason = coalesce(p_reason, 'admin') where id = p_subscription;
  elsif p_status = 'suspended' then
    update public.subscription_classes set status = 'suspended' where subscription_id = p_subscription and status = 'active';
    update public.subscriptions set status = 'suspended', cancel_reason = p_reason where id = p_subscription;
  else
    if sb.status <> 'suspended' then raise exception 'ONLY_SUSPENDED_CAN_RESUME'; end if;
    update public.subscription_classes set status = 'active' where subscription_id = p_subscription and status = 'suspended';
    update public.subscriptions set status = 'active', cancel_reason = null where id = p_subscription;
  end if;
  perform public.log_activity(auth.uid(), sb.school_id, 'subscription.' || p_status, 'subscription', p_subscription::text, jsonb_build_object('reason', p_reason));
end $$;

create or replace function public.admin_update_pricing(p_price numeric, p_class_prices jsonb, p_purchases_enabled boolean, p_validity_days int, p_tax_percent numeric, p_tax_label text, p_allow_repurchase boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare k text; v text; old public.pricing_settings%rowtype;
begin
  perform public._require_admin();
  if p_price is null or p_price < 0 or p_price > 100000 then raise exception 'BAD_PRICE'; end if;
  if jsonb_typeof(coalesce(p_class_prices, '{}'::jsonb)) <> 'object' then raise exception 'BAD_CLASS_PRICES'; end if;
  for k, v in select key, value from jsonb_each_text(coalesce(p_class_prices, '{}'::jsonb)) loop
    if not exists (select 1 from public.classes where name = k) then raise exception 'BAD_CLASS_PRICES'; end if;
    if v !~ '^[0-9]+(\.[0-9]{1,2})?$' or v::numeric > 100000 then raise exception 'BAD_CLASS_PRICES'; end if;
  end loop;
  select * into old from public.pricing_settings where id = 1;
  update public.pricing_settings set price_per_class = p_price, class_prices = coalesce(p_class_prices, '{}'::jsonb), purchases_enabled = coalesce(p_purchases_enabled, true),
         validity_days = p_validity_days, tax_percent = p_tax_percent, tax_label = coalesce(nullif(btrim(p_tax_label), ''), 'GST'),
         allow_repurchase = coalesce(p_allow_repurchase, false), updated_by = auth.uid(), updated_at = now() where id = 1;
  perform public.log_activity(auth.uid(), null, 'pricing.updated', 'pricing', '1', jsonb_build_object('old_price', old.price_per_class, 'new_price', p_price, 'old_validity', old.validity_days, 'new_validity', p_validity_days));
  return (select to_jsonb(p) from public.pricing_settings p where id = 1);
end $$;

create or replace function public.admin_save_invoice_settings(p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public._require_admin();
  insert into public.super_admin_settings (key, value, updated_by) values ('invoice', coalesce(p_value, '{}'::jsonb), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  perform public.log_activity(auth.uid(), null, 'settings.invoice_updated', 'settings', 'invoice');
end $$;

create or replace function public.admin_report(p_kind text, p_from date default null, p_to date default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_today date := (now() at time zone 'Asia/Kolkata')::date; v_from date; v_to date; r jsonb;
begin
  perform public._require_admin();
  v_from := coalesce(p_from, v_today - 365); v_to := coalesce(p_to, v_today);
  case p_kind
    when 'daily_revenue', 'monthly_revenue', 'yearly_revenue' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.period), '[]') into r from (
        select to_char((paid_at at time zone 'Asia/Kolkata'), case p_kind when 'daily_revenue' then 'YYYY-MM-DD' when 'monthly_revenue' then 'YYYY-MM' else 'YYYY' end) as period,
               count(*) as payments, sum(amount) as gross, sum(refunded_amount) as refunded, sum(amount - refunded_amount) as net
          from public.payments where status in ('successful','refunded') and (paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to group by 1) t;
    when 'school_revenue' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.net desc), '[]') into r from (
        select school_name as school, count(*) as payments, sum(amount) as gross, sum(refunded_amount) as refunded, sum(amount - refunded_amount) as net
          from public.payments where status in ('successful','refunded') and (paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to group by school_name) t;
    when 'session_revenue' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.session), '[]') into r from (
        select sb.session, count(*) as payments, sum(p.amount - p.refunded_amount) as net
          from public.payments p join public.subscriptions sb on sb.id = p.subscription_id
         where p.status in ('successful','refunded') and (p.paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to group by sb.session) t;
    when 'exam_revenue' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.net desc), '[]') into r from (
        select sb.examination_name as examination, sb.session, count(*) as payments, sum(p.amount - p.refunded_amount) as net
          from public.payments p join public.subscriptions sb on sb.id = p.subscription_id
         where p.status in ('successful','refunded') and (p.paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to group by sb.examination_name, sb.session) t;
    when 'class_sales' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.sort_order), '[]') into r from (
        select cl.name as class, cl.sort_order, count(*) as units_sold, sum(sc.price) as amount_excl_tax
          from public.subscription_classes sc join public.subscriptions sb on sb.id = sc.subscription_id join public.classes cl on cl.name = sc.class_name
          join public.payments p on p.subscription_id = sb.id
         where p.status in ('successful','refunded') and sb.source = 'razorpay' and (p.paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to group by cl.name, cl.sort_order) t;
    when 'successful_payments' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.paid_at desc), '[]') into r from (
        select to_char(paid_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as paid_at, school_name as school, razorpay_order_id as order_id, razorpay_payment_id as payment_id, method, amount, mode
          from public.payments where status = 'successful' and (paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to) t;
    when 'failed_payments' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.created_at desc), '[]') into r from (
        select to_char(created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as created_at, school_name as school, razorpay_order_id as order_id, amount, error_code, error_description
          from public.payments where status = 'failed' and (created_at at time zone 'Asia/Kolkata')::date between v_from and v_to) t;
    when 'refunds' then
      select coalesce(jsonb_agg(to_jsonb(t) order by t.paid_at desc), '[]') into r from (
        select to_char(paid_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI') as paid_at, school_name as school, razorpay_payment_id as payment_id, amount, refunded_amount, status
          from public.payments where refunded_amount > 0 and (paid_at at time zone 'Asia/Kolkata')::date between v_from and v_to) t;
    else raise exception 'UNKNOWN_REPORT';
  end case;
  return r;
end $$;

-- =====================================================================
-- Function privileges: nothing is executable by default (see 0002); grant explicitly.
-- =====================================================================
revoke all on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_super_admin(), public.current_school_id(), public.my_school_id_any_status() to authenticated;

-- school users
grant execute on function public.quote_subscription(uuid, text[]), public.authorize_admit_cards(uuid, uuid[]) to authenticated;
-- super admin RPCs (each re-checks is_super_admin() internally)
grant execute on function public.admin_dashboard_stats(), public.admin_schools(), public.admin_school_detail(uuid), public.admin_school_exams(uuid),
  public.admin_set_school_status(uuid, text), public.admin_subscriptions(text, text, int, int), public.admin_payments(text, text, date, date, int, int),
  public.admin_logs(text, int, int), public.admin_grant_subscription(uuid, uuid, text[], int, text), public.admin_extend_subscription(uuid, int),
  public.admin_set_subscription_status(uuid, text, text), public.admin_update_pricing(numeric, jsonb, boolean, int, numeric, text, boolean),
  public.admin_save_invoice_settings(jsonb), public.admin_report(text, date, date) to authenticated;
-- server-only (Edge Functions with the service role key)
grant execute on function public._quote(uuid, uuid, text[]), public._record_order(uuid, uuid, uuid, text[], text, bigint, text),
  public.finalize_payment(text, text, text, bigint, text, text, jsonb), public.mark_payment_pending(text, text, text), public.mark_payment_failed(text, text, text, text),
  public.apply_refund(text, text, bigint, jsonb), public.begin_webhook_event(text, text, jsonb, boolean), public.finish_webhook_event(text, text),
  public.rzp_save_secret(text, text), public.rzp_get_secret(text), public.rzp_secret_status(), public.expire_due_subscriptions(),
  public.log_activity(uuid, uuid, text, text, text, jsonb) to service_role;
-- make_super_admin(), handle_new_user(), _require_admin(): no grants (owner / trigger only)

-- ===================== 0004_storage_and_seed.sql =====================
-- 0004: Storage bucket for school logo / principal signature + Vault extension.
-- Files live under  school-assets/<school_id>/logo.png  and  <school_id>/signature.png
do $$ begin
  create extension if not exists supabase_vault cascade;
exception when others then raise notice 'supabase_vault not enabled automatically (%): enable it in Dashboard > Database > Extensions', sqlerrm;
end $$;

do $$ begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not found - skipping bucket (not running on Supabase?)'; return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('school-assets', 'school-assets', false, 1048576, array['image/png','image/jpeg','image/webp'])
  on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/png','image/jpeg','image/webp'];

  drop policy if exists "school assets read"   on storage.objects;
  drop policy if exists "school assets insert" on storage.objects;
  drop policy if exists "school assets update" on storage.objects;
  drop policy if exists "school assets delete" on storage.objects;
  create policy "school assets read"   on storage.objects for select to authenticated
    using (bucket_id = 'school-assets' and (storage.foldername(name))[1] = (select public.my_school_id_any_status())::text);
  create policy "school assets insert" on storage.objects for insert to authenticated
    with check (bucket_id = 'school-assets' and (storage.foldername(name))[1] = (select public.current_school_id())::text);
  create policy "school assets update" on storage.objects for update to authenticated
    using (bucket_id = 'school-assets' and (storage.foldername(name))[1] = (select public.current_school_id())::text);
  create policy "school assets delete" on storage.objects for delete to authenticated
    using (bucket_id = 'school-assets' and (storage.foldername(name))[1] = (select public.current_school_id())::text);
end $$;

-- ===================== 0005_service_role_grants.sql =====================
-- 0005: make sure the service_role (used only by Edge Functions, never by browsers) can read/write the app tables.
-- Safe to run more than once. service_role bypasses RLS on Supabase; this only restores table-level privileges.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;
do $$ begin
  if to_regclass('storage.objects') is not null then
    grant usage on schema storage to service_role;
    grant select, insert, update, delete on storage.objects, storage.buckets to service_role;
  end if;
exception when others then raise notice 'storage grants skipped: %', sqlerrm; end $$;
