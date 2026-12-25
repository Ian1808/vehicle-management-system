-- Lets managers read the activity log for their own company. Admins still see everything,
-- and every other account still sees nothing. Entries stay locked for everyone.
--
-- Run 007 first. Run in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- It covers entries already recorded too. No records are changed.
--
-- Entries without a company, such as a staff account that was never given one, are
-- only shown to admins.

drop policy if exists "audit_log: manager reads own company" on public.audit_log;
create policy "audit_log: manager reads own company"
    on public.audit_log for select to authenticated
    using (
        (select public.app_active_role()) = 'manager'
        and company_id = (select public.app_current_company_id())
    );

create index if not exists audit_log_company on public.audit_log (company_id, id desc);

-- Should list two rules: "admin reads" and "manager reads own company".
select policyname as rule, cmd as action from pg_policies
where schemaname = 'public' and tablename = 'audit_log' order by policyname;

-- To undo:
--   drop policy "audit_log: manager reads own company" on public.audit_log;
