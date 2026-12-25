-- Hides entries about admin accounts (sign-ins, sign-outs, password and profile changes)
-- from managers. They still see what an admin changes on their company's vehicles and
-- staff. Admins still see everything.
--
-- Run 008 first. Run in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- It covers entries already recorded too. Nothing is deleted from the log.

begin;

-- Looks past the caller's own access, because a manager cannot see admins of other companies.
create or replace function public.audit_is_admin_account(p_account text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
    select coalesce(
        (select u.role::text = 'admin' from public.users u where u.id = public.audit_uuid(p_account)),
        -- The account has been deleted: use the role recorded when that happened.
        (select a.changes -> 'role' ->> 'old' = 'admin' from public.audit_log a
         where a.table_name = 'users' and a.action = 'delete' and a.record_id = p_account
         order by a.id desc limit 1),
        false
    )
$$;

revoke all on function public.audit_is_admin_account(text) from public, anon, authenticated, service_role;
grant execute on function public.audit_is_admin_account(text) to authenticated;

create index if not exists audit_log_deleted_accounts
    on public.audit_log (record_id) where table_name = 'users' and action = 'delete';

drop policy if exists "audit_log: manager reads own company" on public.audit_log;
create policy "audit_log: manager reads own company"
    on public.audit_log for select to authenticated
    using (
        (select public.app_active_role()) = 'manager'
        and company_id = (select public.app_current_company_id())
        and (table_name <> 'users' or not public.audit_is_admin_account(record_id))
    );

commit;

-- Should show one row that says "true".
select qual like '%audit_is_admin_account%' as admin_accounts_hidden from pg_policies
where schemaname = 'public' and tablename = 'audit_log' and policyname = 'audit_log: manager reads own company';

-- To undo, run 008_manager_activity.sql again.
