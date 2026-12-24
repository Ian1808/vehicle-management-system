-- Makes vehicle photos and documents private.
--
-- RUN THIS ONLY AFTER the new version of the app is live. The old version shows
-- files through public links, so its photos stop loading once this has run.
-- Run in Supabase: SQL Editor > New query > paste > Run. No files are changed.

begin;

update storage.buckets set public = false where id = 'vehicle-files';

-- Signed-out visitors get no access to this bucket, whatever other policies allow.
drop policy if exists "vehicle-files: no signed-out access" on storage.objects;
create policy "vehicle-files: no signed-out access"
    on storage.objects
    as restrictive
    for all
    to anon
    using (bucket_id <> 'vehicle-files')
    with check (bucket_id <> 'vehicle-files');

commit;

-- Should show: vehicle-files | false
select id, public from storage.buckets where id = 'vehicle-files';

-- To undo:
--   update storage.buckets set public = true where id = 'vehicle-files';
--   drop policy "vehicle-files: no signed-out access" on storage.objects;
