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
