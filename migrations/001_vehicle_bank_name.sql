-- Adds the Bank text field used by the Add Vehicle and Edit Vehicle forms.
-- Run once in Supabase: SQL Editor > New query > paste > Run.
-- It only adds an empty column, so existing vehicles are not changed.
alter table public.vehicles add column if not exists bank_name text;

-- Lets the API see the new column straight away.
notify pgrst, 'reload schema';
