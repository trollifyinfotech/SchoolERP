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
