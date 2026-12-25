-- Records sign-outs in the activity log, and lets an admin choose how long someone can
-- be inactive before the app signs them out.
--
-- Run 007 first. Run in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- The timer starts switched off, so nobody is signed out until an admin sets a time
-- under Admin > Users.

begin;

-- ---------------------------------------------------------------------------
-- 1. Settings for the whole app. Always exactly one row.
-- ---------------------------------------------------------------------------
create table if not exists public.app_settings (
    id                   boolean primary key default true check (id),
    -- Empty means nobody is signed out for being inactive.
    idle_timeout_minutes int check (idle_timeout_minutes between 5 and 1440),
    updated_at           timestamptz not null default now()
);
insert into public.app_settings default values on conflict do nothing;

alter table public.app_settings enable row level security;
revoke all on public.app_settings from public, anon, authenticated;
grant select, update on public.app_settings to authenticated;
grant all on public.app_settings to service_role;

-- Everyone who is signed in needs the time, because their own screen does the counting.
drop policy if exists "app_settings: signed-in read" on public.app_settings;
create policy "app_settings: signed-in read"
    on public.app_settings for select to authenticated using (true);

drop policy if exists "app_settings: admin changes" on public.app_settings;
create policy "app_settings: admin changes"
    on public.app_settings for update to authenticated
    using ((select public.app_active_role()) = 'admin')
    with check ((select public.app_active_role()) = 'admin');

create or replace trigger audit_row
    after insert or update or delete on public.app_settings
    for each row execute function public.audit_row();

-- ---------------------------------------------------------------------------
-- 2. Sign-outs. The app calls this just before it ends the session. It can only
--    ever record the person calling it.
--    sign_out:      pressed Sign Out
--    sign_out_idle: signed out by the timer
--    exit_login_as: an admin left an account opened with "Log in as"
-- ---------------------------------------------------------------------------
create or replace function public.audit_sign_out(p_action text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user public.users%rowtype;
begin
    if p_action not in ('sign_out', 'sign_out_idle', 'exit_login_as') then
        raise exception 'Unknown action: %', p_action;
    end if;
    if auth.uid() is null then
        raise exception 'Not signed in.' using errcode = '42501';
    end if;

    select * into v_user from public.users where id = auth.uid();
    perform public.audit_write(p_action, 'users', auth.uid()::text, null, v_user.company_id,
        coalesce(nullif(v_user.full_name, ''), v_user.username), '{}');
end;
$$;

revoke all on function public.audit_sign_out(text) from public, anon, authenticated, service_role;
grant execute on function public.audit_sign_out(text) to authenticated;

commit;

-- Lets the API see the new table and function straight away.
notify pgrst, 'reload schema';

-- Should show one row. An empty time means the timer is off.
select idle_timeout_minutes as sign_out_after_minutes from public.app_settings;

-- To undo:
--   drop function public.audit_sign_out(text);
--   drop table public.app_settings;
