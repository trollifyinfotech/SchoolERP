-- service_role (Edge Functions) must be able to read what requireUser/requireSuperAdmin/loadRazorpay read
do $$ declare n int; begin
  set local role service_role;
  select count(*) into n from public.profiles;                 raise notice 'service_role profiles ok (%)', n;
  select count(*) into n from public.schools;                  raise notice 'service_role schools ok (%)', n;
  select count(*) into n from public.payments;                 raise notice 'service_role payments ok (%)', n;
  select count(*) into n from public.super_admin_settings;     raise notice 'service_role super_admin_settings ok (%)', n;
  update public.super_admin_settings set value = value where key = 'razorpay'; raise notice 'service_role can write settings';
  reset role;
end $$;
