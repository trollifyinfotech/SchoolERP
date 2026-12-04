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
