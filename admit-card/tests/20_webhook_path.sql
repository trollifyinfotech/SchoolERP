-- webhook path calls finalize_payment with a NULL signature (no checkout signature exists there)
insert into auth.users (id,email,raw_user_meta_data) values (gen_random_uuid(),'z@z.test','{"school_name":"Z"}');
do $$ declare s uuid; u uuid; e uuid := gen_random_uuid(); r jsonb; begin
  select id, owner_id into s, u from public.schools where name = 'Z';
  insert into public.examinations(id, school_id, name, session) values (e, s, 'T', '2026-27');
  set local role service_role;
  perform public._record_order(s, u, e, array['Class 1'], 'o_n', 1000, 'test');
  r := public.finalize_payment('o_n', 'p_n', null, 1000, null, 'webhook');
  raise notice 'webhook-path null signature: %  (expected successful)', r->>'status';
  reset role;
end $$;
