-- Assertion helpers -------------------------------------------------------------------------
create schema t; grant usage on schema t to public;
create function t.ok(c boolean, name text) returns void language plpgsql as $$ begin
  if c is true then raise notice 'PASS  %', name; else raise notice 'FAIL  %', name; end if; end $$;
create function t.raises(q text, pat text, name text) returns void language plpgsql as $$ begin
  begin execute q; raise notice 'FAIL  % (no error raised)', name;
  exception when others then
    if sqlerrm ilike '%' || pat || '%' then raise notice 'PASS  %', name; else raise notice 'FAIL  % (got: %)', name, sqlerrm; end if;
  end; end $$;
grant execute on all functions in schema t to public;

create function t.as_user(u uuid) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claim.sub', u::text, true); execute 'set local role authenticated'; end $$;
create function t.as_service() returns void language plpgsql as $$ begin perform set_config('request.jwt.claim.sub', '', true); execute 'set local role service_role'; end $$;
grant execute on all functions in schema t to public;

-- Fixtures: A, B schools, one super admin ---------------------------------------------------------
insert into auth.users (id, email, raw_user_meta_data) values
 ('aaaaaaaa-0000-0000-0000-000000000001','a@school.test','{"school_name":"Alpha Public School","school_address":"Addr A","dise_code":"111","principal_name":"P A","mobile":"9000000001","role":"super_admin"}'),
 ('bbbbbbbb-0000-0000-0000-000000000002','b@school.test','{"school_name":"Beta Public School","school_address":"Addr B","dise_code":"222","principal_name":"P B","mobile":"9000000002"}'),
 ('cccccccc-0000-0000-0000-000000000003','root@saas.test','{}');
select public.make_super_admin('root@saas.test');

do $$ declare v_a uuid; v_b uuid; begin
  -- 1 registration
  perform t.ok((select count(*) from schools) = 2, 'registration created 2 schools');
  perform t.ok((select role from profiles where id='aaaaaaaa-0000-0000-0000-000000000001') = 'school_admin', 'metadata role=super_admin is IGNORED at signup');
  perform t.ok((select role from profiles where id='cccccccc-0000-0000-0000-000000000003') = 'super_admin', 'make_super_admin() grants role');
end $$;

-- School A data (as A) ----------------------------------------------------------------------------
do $$ declare a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; sa uuid; begin
  perform t.as_user(a);
  sa := public.current_school_id();
  perform t.ok(sa is not null, 'A resolves own school id');
  insert into examinations (id, school_id, name, session, class_name) values
    ('e0000000-0000-0000-0000-00000000000a', sa, 'Half Yearly Examination', '2026-27', 'All'),
    ('e0000000-0000-0000-0000-00000000000b', sa, 'Annual Examination',      '2026-27', 'All'),
    ('e0000000-0000-0000-0000-00000000000c', sa, 'Half Yearly Examination', '2027-28', 'All'),
    ('e0000000-0000-0000-0000-00000000000d', sa, 'Unit Test 1',             '2026-27', 'Class 5');
  insert into students (id, school_id, name, class_name, scholar_no) select ('51000000-0000-0000-0000-0000000000' || lpad(g::text,2,'0'))::uuid, sa, 'Student ' || g, (array['Class 1','Class 2','Class 3','Class 4','Class 5'])[(g-1)%5+1], 'S' || g from generate_series(1,10) g;
  insert into examination_timetables (school_id, examination_id, subject, exam_date) values (sa, 'e0000000-0000-0000-0000-00000000000a', 'Hindi', '2026-12-01');
  perform t.ok((select count(*) from students) = 10, 'A sees its 10 students');
end $$;
-- School B data (as B)
do $$ declare b uuid := 'bbbbbbbb-0000-0000-0000-000000000002'; sb uuid; begin
  perform t.as_user(b); sb := public.current_school_id();
  insert into examinations (id, school_id, name, session, class_name) values ('e0000000-0000-0000-0000-0000000000b1', sb, 'Half Yearly Examination', '2026-27', 'All');
  insert into students (school_id, name, class_name) values (sb, 'B Student', 'Class 1');
end $$;

-- 2/3 Isolation & privilege escalation ------------------------------------------------------------
do $$ declare a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; sa uuid; sb uuid; begin
  reset role; select id into sa from schools where name like 'Alpha%'; select id into sb from schools where name like 'Beta%';
  perform t.as_user(a);
  perform t.ok((select count(*) from students where school_id = sb) = 0, 'A cannot read B students');
  perform t.ok((select count(*) from examinations) = 4, 'A sees only its own 4 exams');
  perform t.ok((select count(*) from schools) = 1, 'A sees only its own school row');
  perform t.ok((select count(*) from profiles) = 1, 'A sees only own profile');
  perform t.raises(format('insert into students (school_id,name,class_name) values (%L,%L,%L)', sb, 'Injected', 'Class 1'), 'row-level security', 'A cannot insert student into B');
  perform t.raises(format('insert into examination_timetables (school_id, examination_id, subject) values (%L, %L, %L)', sa, 'e0000000-0000-0000-0000-0000000000b1', 'X'), 'foreign key', 'A cannot attach timetable to B exam (composite FK)');
  update students set name = 'hacked' where school_id = sb; perform t.ok(not found, 'A cannot update B students (0 rows)');
  delete from students where school_id = sb;               perform t.ok(not found, 'A cannot delete B students (0 rows)');
  perform t.raises(format('update profiles set role = %L where id = %L', 'super_admin', a), 'permission denied', 'A cannot promote self to super_admin');
  perform t.raises(format('update profiles set school_id = %L where id = %L', sb, a), 'permission denied', 'A cannot move self into school B');
  perform t.raises(format('update schools set status = %L where id = %L', 'active', sa), 'permission denied', 'A cannot edit school status');
  perform t.raises('insert into payments (school_name, razorpay_order_id, amount, amount_paise) values (''x'',''o'',1,100)', 'permission denied', 'A cannot insert payments');
  perform t.raises('update subscription_classes set status=''active''', 'permission denied', 'A cannot update entitlements');
  perform t.raises('insert into pricing_settings (id) values (2)', 'permission denied', 'A cannot write pricing');
  perform t.raises('update pricing_settings set price_per_class = 0', 'permission denied', 'A cannot change price');
  perform t.ok((select count(*) from super_admin_settings) = 0, 'A cannot read super_admin_settings');
  perform t.ok((select count(*) from razorpay_webhook_events) = 0, 'A cannot read webhook events');
  perform t.raises('select public.admin_dashboard_stats()', 'FORBIDDEN', 'A cannot call admin RPCs');
  perform t.raises('select public.finalize_payment(''o'',''p'',''s'',1,''m'',''checkout'')', 'permission denied', 'A cannot call finalize_payment');
  perform t.raises('select public._quote(gen_random_uuid(), gen_random_uuid(), ''{"Class 1"}'')', 'permission denied', 'A cannot call _quote directly');
  perform t.raises('select public.rzp_get_secret(''rzp_secret_test'')', 'permission denied', 'A cannot read Razorpay secrets');
  perform t.raises('select public.make_super_admin(''a@school.test'')', 'permission denied', 'A cannot call make_super_admin');
  update profiles set full_name = 'New Name' where id = a; perform t.ok(found, 'A can edit own full_name');
end $$;

-- Pricing + quote -------------------------------------------------------------------------------
do $$ declare a uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; q jsonb; begin
  perform t.as_user(a);
  q := public.quote_subscription('e0000000-0000-0000-0000-00000000000a', array['Class 1','Class 2','Class 3','Class 4','Class 5']);
  perform t.ok((q->>'total')::numeric = 50 and (q->>'amount_paise')::bigint = 5000, 'Class 1-5 x Rs10 = Rs50 (5000 paise)');
  perform t.ok(q->>'session' = '2026-27' and q->>'examination_name' = 'Half Yearly Examination', 'quote carries session + exam name');
  perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-00000000000a','{}')$q$, 'NO_CLASSES', 'empty class list rejected');
  perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-00000000000a','{"Class 99"}')$q$, 'NO_CLASSES', 'unknown class rejected');
  perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-0000000000b1','{"Class 1"}')$q$, 'EXAM_NOT_FOUND', 'A cannot quote B exam');
  perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-00000000000d','{"Class 6"}')$q$, 'CLASS_NOT_IN_EXAM', 'class-specific exam rejects other classes');
  perform t.ok((public.quote_subscription('e0000000-0000-0000-0000-00000000000d','{"Class 5"}')->>'total')::numeric = 10, 'class-specific exam allows its class');
end $$;

-- Purchase: class 1,2,3 for Half Yearly 2026-27 via service-role flow --------------------------------
do $$ declare sa uuid; q jsonb; r jsonb; r2 jsonb; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; pid uuid; begin
  reset role; select id into sa from schools where name like 'Alpha%';
  perform t.as_service();
  r := public._record_order(sa, ua, 'e0000000-0000-0000-0000-00000000000a', array['Class 1','Class 2','Class 3'], 'order_T1', 3000, 'test');
  perform t.ok((select status from payments where razorpay_order_id='order_T1') = 'created', 'order recorded as created');
  perform t.ok((select count(*) from subscription_classes where school_id = sa) = 0, 'NOTHING unlocked before verified payment');
  perform t.raises(format('select public._record_order(%L,%L,%L,%L,%L,%s,%L)', sa, ua, 'e0000000-0000-0000-0000-00000000000a', '{"Class 4"}', 'order_BAD', 9999, 'test'), 'PRICE_CHANGED', 'tampered amount rejected at order record');
  r := public.finalize_payment('order_T1','pay_T1','sig',3000,'upi','checkout');
  perform t.ok(r->>'status' = 'successful', 'finalize -> successful');
  r2 := public.finalize_payment('order_T1','pay_T1','sig',3000,'upi','webhook');
  perform t.ok(r2->>'status' = 'already_processed', 'second finalize (webhook duplicate) is a no-op');
  perform t.ok((select count(*) from subscription_classes where school_id = sa and status='active') = 3, 'exactly 3 classes unlocked after duplicate finalize');
  perform t.ok((select count(*) from payment_invoices) = 1, 'exactly one invoice');
  perform t.ok((select invoice_no from payment_invoices) like 'INV-%', 'invoice number format');
  perform t.ok((select status from subscriptions where school_id=sa and examination_name='Half Yearly Examination') = 'active', 'subscription active');
  perform t.ok((select price_per_class from subscriptions where school_id=sa and status='active') = 10, 'price snapshot stored');
  perform t.ok((select expires_at from subscriptions where school_id = sa and status = 'active') > now() + interval '364 days', 'default validity ~365 days');
  r := public.finalize_payment('order_UNKNOWN','p','s',1,'m','checkout'); perform t.ok(r->>'status' = 'unknown_order', 'unknown order id handled');
end $$;

-- Entitlement enforcement ------------------------------------------------------------------------
do $$ declare ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; r jsonb; ids uuid[]; begin
  perform t.as_user(ua);
  select array_agg(id) into ids from students;
  r := public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000a', ids);
  perform t.ok(jsonb_array_length(r->'allowed_ids') = 6, 'Half Yearly 2026-27: classes 1,2,3 allowed (6 of 10 students)');
  perform t.ok((select count(*) from jsonb_array_elements(r->'blocked') b where b->>'class_name' in ('Class 4','Class 5')) = 2, 'classes 4 and 5 blocked');
  r := public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000b', ids);
  perform t.ok(jsonb_array_length(r->'allowed_ids') = 0, 'Annual 2026-27 blocked for every class');
  r := public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000c', ids);
  perform t.ok(jsonb_array_length(r->'allowed_ids') = 0, 'Half Yearly 2027-28 blocked');
  perform t.raises(format('select public.authorize_admit_cards(%L, %L)', 'e0000000-0000-0000-0000-0000000000b1', ids), 'EXAM_NOT_FOUND', 'cannot authorize against another school exam');
  perform t.ok((select count(*) from admit_card_log) = 6, 'only authorized cards are logged server-side');
  perform t.ok(jsonb_array_length(public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000a', (select array_agg(id) from students where class_name='Class 4'))->'allowed_ids') = 0, 'Class 4 alone blocked');
end $$;

-- No double charging --------------------------------------------------------------------------------
do $$ declare ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; q jsonb; begin
  perform t.as_user(ua);
  q := public.quote_subscription('e0000000-0000-0000-0000-00000000000a', array['Class 1','Class 2','Class 3','Class 4']);
  perform t.ok((q->>'total')::numeric = 10 and q->'classes' = '["Class 4"]'::jsonb, 'selecting 1-4 after owning 1-3 charges only Class 4 (Rs10)');
  perform t.ok(q->'already_owned' = '["Class 1","Class 2","Class 3"]'::jsonb, 'already-owned classes reported');
  perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-00000000000a','{"Class 1","Class 2"}')$q$, 'ALREADY_PURCHASED', 'fully owned selection cannot be bought again');
end $$;

-- Price change must not touch history; class-wise override ----------------------------------------------
do $$ declare uc uuid := 'cccccccc-0000-0000-0000-000000000003'; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; q jsonb; begin
  perform t.as_user(uc);
  perform public.admin_update_pricing(25, '{"Class 4": 40}', true, 365, 18, 'GST', false);
  perform t.as_user(ua);
  q := public.quote_subscription('e0000000-0000-0000-0000-00000000000a', array['Class 4','Class 5']);
  perform t.ok((q->>'subtotal')::numeric = 65 and (q->>'tax_amount')::numeric = 11.70 and (q->>'total')::numeric = 76.70 and (q->>'amount_paise')::bigint = 7670, 'new price Rs25 + Class4 override Rs40 + 18% GST = Rs76.70');
  perform t.ok((select price from subscription_classes where class_name='Class 1' and status='active') = 10, 'existing purchase keeps old price snapshot (Rs10)');
  perform t.ok((select total_amount from subscriptions where status='active' limit 1) = 30, 'existing subscription total unchanged');
  perform t.raises($q$select public.admin_update_pricing(-1,'{}',true,365,0,'GST',false)$q$, 'FORBIDDEN', 'school user cannot update pricing');
  perform t.as_user(uc);
  perform t.raises($q$select public.admin_update_pricing(10,'{"Class 77": 5}',true,365,0,'GST',false)$q$, 'BAD_CLASS_PRICES', 'invalid class in override rejected');
  perform t.raises($q$select public.admin_update_pricing(10,'{"Class 1": "abc"}',true,365,0,'GST',false)$q$, 'BAD_CLASS_PRICES', 'non-numeric override rejected');
  perform public.admin_update_pricing(10, '{}', true, 365, 0, 'GST', false);
end $$;

-- Amount mismatch / failed / pending -------------------------------------------------------------------
do $$ declare sa uuid; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; r jsonb; begin
  reset role; select id into sa from schools where name like 'Alpha%'; perform t.as_service();
  perform public._record_order(sa, ua, 'e0000000-0000-0000-0000-00000000000a', array['Class 4'], 'order_T2', 1000, 'test');
  perform public.mark_payment_failed('order_T2','pay_F1','BAD_REQUEST_ERROR','card declined');
  perform t.ok((select status from payments where razorpay_order_id='order_T2') = 'failed', 'payment.failed recorded');
  perform t.ok((select count(*) from subscription_classes where class_name='Class 4') = 0, 'failed payment unlocks nothing');
  perform public.mark_payment_pending('order_T2','pay_P1','upi');
  perform t.ok((select status from payments where razorpay_order_id='order_T2') = 'pending', 'pending state recorded (retry after failure allowed)');
  r := public.finalize_payment('order_T2','pay_P1','sig', 999, 'upi', 'checkout');
  perform t.ok(r->>'status' = 'amount_mismatch', 'wrong gateway amount is NOT accepted');
  perform t.ok((select count(*) from subscription_classes where class_name='Class 4') = 0, 'amount mismatch unlocks nothing');
  -- fresh order paid correctly
  perform public._record_order(sa, ua, 'e0000000-0000-0000-0000-00000000000a', array['Class 4'], 'order_T3', 1000, 'test');
  r := public.finalize_payment('order_T3','pay_T3','sig',1000,'card','webhook');
  perform t.ok(r->>'status' = 'successful' and (select count(*) from subscription_classes where class_name='Class 4' and status='active') = 1, 'class 4 unlocked after verified payment (webhook path)');
end $$;

-- Duplicate payment race: two orders for the same class ---------------------------------------------------
do $$ declare sa uuid; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; ex1 timestamptz; ex2 timestamptz; begin
  reset role; select id into sa from schools where name like 'Alpha%'; perform t.as_service();
  perform public._record_order(sa, ua, 'e0000000-0000-0000-0000-00000000000a', array['Class 5'], 'order_R1', 1000, 'test');
  perform public._record_order(sa, ua, 'e0000000-0000-0000-0000-00000000000a', array['Class 5'], 'order_R2', 1000, 'test');   -- second tab, before first is paid
  perform public.finalize_payment('order_R1','pay_R1','s',1000,'upi','checkout');
  select expires_at into ex1 from subscription_classes where class_name='Class 5' and status='active';
  perform public.finalize_payment('order_R2','pay_R2','s',1000,'upi','checkout');
  select expires_at into ex2 from subscription_classes where class_name='Class 5' and status='active';
  perform t.ok((select count(*) from subscription_classes where class_name='Class 5' and status='active' and school_id=sa and examination_id='e0000000-0000-0000-0000-00000000000a') = 1, 'race: still exactly ONE active entitlement per class');
  perform t.ok(ex2 > ex1 + interval '360 days', 'race: second payment extends validity instead of failing');
end $$;

-- Webhook idempotency --------------------------------------------------------------------------------------
do $$ begin
  perform t.as_service();
  perform t.ok(public.begin_webhook_event('evt_1','payment.captured','{}'::jsonb,true) = 'new', 'webhook first delivery = new');
  perform t.ok(public.begin_webhook_event('evt_1','payment.captured','{}'::jsonb,true) = 'retry', 'unfinished event delivered again = retry');
  perform public.finish_webhook_event('evt_1', null);
  perform t.ok(public.begin_webhook_event('evt_1','payment.captured','{}'::jsonb,true) = 'duplicate', 'processed event delivered again = duplicate (ignored)');
  perform t.ok((select count(*) from razorpay_webhook_events where event_id='evt_1') = 1, 'one stored row per event id');
end $$;

-- Expiry -----------------------------------------------------------------------------------------------------
do $$ declare ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; r jsonb; sa uuid; q jsonb; begin
  reset role; select id into sa from schools where name like 'Alpha%';
  update subscription_classes set expires_at = now() - interval '1 minute' where class_name = 'Class 1' and school_id = sa and status = 'active';
  perform t.as_user(ua);
  r := public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000a', (select array_agg(id) from students where class_name='Class 1'));
  perform t.ok(jsonb_array_length(r->'allowed_ids') = 0, 'expired class is blocked immediately (time-checked, not just status)');
  q := public.quote_subscription('e0000000-0000-0000-0000-00000000000a', array['Class 1']);
  perform t.ok((q->>'total')::numeric = 10, 'expired class can be purchased again');
  reset role;
  perform t.ok((select status from subscription_classes where class_name='Class 1' and school_id=sa order by created_at limit 1) = 'expired', 'housekeeping marked it expired');
end $$;

-- Refund ----------------------------------------------------------------------------------------------------
do $$ declare ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; r jsonb; begin
  perform t.as_service();
  r := public.apply_refund('pay_T3','rfnd_1',500,'{}');
  perform t.ok(r->>'status' = 'partially_refunded', 'partial refund keeps entitlement');
  r := public.apply_refund('pay_T3','rfnd_1',500,'{}');
  perform t.ok((select refunded_amount from payments where razorpay_payment_id='pay_T3') = 5, 'same refund id delivered twice is not double counted');
  r := public.apply_refund('pay_T3','rfnd_2',500,'{}');
  perform t.ok(r->>'status' = 'refunded' and (select status from payments where razorpay_payment_id='pay_T3') = 'refunded', 'full refund -> refunded');
  perform t.ok((select count(*) from subscription_classes where class_name='Class 4' and status='active') = 0, 'full refund revokes entitlement');
end $$;

-- Super admin management ----------------------------------------------------------------------------------------
do $$ declare uc uuid := 'cccccccc-0000-0000-0000-000000000003'; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; sa uuid; sub uuid; r jsonb; n int; begin
  reset role; select id into sa from schools where name like 'Alpha%';
  perform t.as_user(uc);
  r := public.admin_dashboard_stats();
  perform t.ok((r->>'total_schools')::int = 2 and (r->>'successful_payments')::int >= 2, 'dashboard stats work for super admin');
  perform t.ok((r->>'total_revenue')::numeric > 0, 'revenue computed net of refunds');
  perform t.ok(jsonb_array_length(public.admin_schools()) = 2, 'super admin lists all schools');
  perform t.ok((select count(*) from students) = 0, 'super admin has NO direct access to student rows');
  perform t.ok((select count(*) from payments) >= 3, 'super admin reads all payments');
  -- manual grant
  r := public.admin_grant_subscription(sa, 'e0000000-0000-0000-0000-00000000000b', array['Class 1','Class 2'], 30, 'cash received');
  sub := (r->>'subscription_id')::uuid;
  perform t.ok((select count(*) from subscription_classes where subscription_id = sub and status='active') = 2, 'manual grant activates classes');
  r := public.admin_extend_subscription(sub, 10);
  perform t.ok((r->>'expires_at')::timestamptz > now() + interval '39 days', 'extend adds days');
  perform public.admin_set_subscription_status(sub, 'suspended', 'test');
  perform t.as_user(ua);
  perform t.ok(jsonb_array_length(public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000b', (select array_agg(id) from students where class_name='Class 1'))->'allowed_ids') = 0, 'suspended subscription blocks generation');
  perform t.as_user(uc);
  perform public.admin_set_subscription_status(sub, 'active');
  perform t.as_user(ua);
  perform t.ok(jsonb_array_length(public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000b', (select array_agg(id) from students where class_name='Class 1'))->'allowed_ids') = 2, 'resumed subscription allows generation again');
  perform t.as_user(uc);
  perform public.admin_set_subscription_status(sub, 'cancelled', 'admin');
  perform t.ok((select count(*) from subscription_classes where subscription_id=sub and status='active') = 0, 'cancel revokes classes');
  perform t.raises(format('select public.admin_extend_subscription(%L, 5)', sub), 'SUBSCRIPTION_CANCELLED', 'cancelled subscription cannot be extended');
  r := public.admin_subscriptions('cancelled', null, 10, 0); perform t.ok((r->>'total')::int >= 1 and not exists (select 1 from jsonb_array_elements(r->'rows') x where x->>'status' <> 'cancelled'), 'admin_subscriptions filter by status');
  r := public.admin_payments('successful', 'alpha', null, null, 10, 0); perform t.ok((r->>'total')::int >= 2, 'admin_payments search by school name');
  r := public.admin_school_detail(sa); perform t.ok(jsonb_array_length(r->'subscriptions') >= 3 and (r->'counts'->>'students')::int = 10, 'school detail aggregates');
  n := 0;
  for r in select public.admin_report(k, null, null) from unnest(array['daily_revenue','monthly_revenue','yearly_revenue','school_revenue','session_revenue','exam_revenue','class_sales','successful_payments','failed_payments','refunds']) k loop n := n + 1; end loop;
  perform t.ok(n = 10, 'all 10 report kinds execute');
  perform t.ok((select sum((x->>'net')::numeric) from jsonb_array_elements(public.admin_report('school_revenue')) x) = (public.admin_dashboard_stats()->>'total_revenue')::numeric, 'school-wise revenue total equals dashboard revenue');
  perform t.raises($q$select public.admin_report('nope')$q$, 'UNKNOWN_REPORT', 'unknown report rejected');
end $$;

-- Suspension -------------------------------------------------------------------------------------------------------
do $$ declare uc uuid := 'cccccccc-0000-0000-0000-000000000003'; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; sa uuid; begin
  reset role; select id into sa from schools where name like 'Alpha%';
  perform t.as_user(uc); perform public.admin_set_school_status(sa, 'suspended');
  perform t.as_user(ua);
  perform t.ok((select count(*) from students) = 0, 'suspended school cannot read its data');
  perform t.ok((select count(*) from schools) = 1 and (select status from schools) = 'suspended', 'suspended school can still read its own status row (to show the notice)');
  perform t.raises($q$select public.authorize_admit_cards('e0000000-0000-0000-0000-00000000000a','{}')$q$, 'NO_ACTIVE_SCHOOL', 'suspended school cannot authorize cards');
  perform t.raises(format('insert into students (school_id,name,class_name) values (%L,%L,%L)', sa, 'x', 'Class 1'), 'row-level security', 'suspended school cannot write');
  perform t.as_user(uc); perform public.admin_set_school_status(sa, 'active');
  perform t.as_user(ua); perform t.ok((select count(*) from students) = 10, 'reactivated school sees data again');
end $$;

-- Vault secrets & disabled purchases -----------------------------------------------------------------------------------
do $$ declare uc uuid := 'cccccccc-0000-0000-0000-000000000003'; ua uuid := 'aaaaaaaa-0000-0000-0000-000000000001'; begin
  perform t.as_service();
  perform public.rzp_save_secret('rzp_secret_test', 'sekret1'); perform public.rzp_save_secret('rzp_secret_test', 'sekret2');
  perform t.ok(public.rzp_get_secret('rzp_secret_test') = 'sekret2', 'secret stored and updated in vault');
  perform t.ok((public.rzp_secret_status()->>'rzp_secret_test')::boolean, 'status reports configured without revealing value');
  perform t.raises($q$select public.rzp_save_secret('evil','x')$q$, 'BAD_SECRET_NAME', 'only whitelisted secret names');
  perform t.as_user(uc); perform public.admin_update_pricing(10,'{}',false,365,0,'GST',false);
  perform t.as_user(ua); perform t.raises($q$select public.quote_subscription('e0000000-0000-0000-0000-00000000000b','{"Class 3"}')$q$, 'PURCHASES_DISABLED', 'purchases can be disabled globally');
  perform t.as_user(uc); perform public.admin_update_pricing(10,'{}',true,365,0,'GST',false);
end $$;

-- School deletion keeps accounting ----------------------------------------------------------------------------------------
do $$ declare sa uuid; n_before int; begin
  reset role; select id into sa from schools where name like 'Alpha%';
  select count(*) into n_before from payments;
  delete from schools where id = sa;
  perform t.ok((select count(*) from payments) = n_before, 'payments survive school deletion');
  perform t.ok((select count(*) from payments where school_id is null and school_name = 'Alpha Public School') = n_before, 'payments keep school_name snapshot');
  perform t.ok((select count(*) from students where school_id = sa) = 0 and (select count(*) from subscriptions where school_id = sa) = 0, 'school-owned rows cascade-deleted');
  perform t.ok((select count(*) from payment_invoices) >= 2, 'invoices survive');
end $$;
