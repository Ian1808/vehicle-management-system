-- Records every change to vehicles, photos, documents, third-party jobs, staff
-- accounts, companies, banks and insurance panels: who, when, and the old and new
-- values. Admins read it under Admin > Activity.
--
-- Run 003 to 006 first. Run in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again: entries already recorded are kept. No existing record is changed.
-- If you add a table later, add it to the list in part 5 and run this file again.
--
-- The database writes the log itself, so a change is recorded even if someone goes
-- around the app's screens. If an entry cannot be written, the change is refused.
-- Nobody can edit or delete entries through the app, admins included. Someone with
-- access to this Supabase project could still switch the log off, so keep that
-- access to people you trust.

begin;

-- ---------------------------------------------------------------------------
-- 1. The log. Names are copied in, so an entry still reads properly after the
--    vehicle or staff account it is about has been deleted.
-- ---------------------------------------------------------------------------
create table if not exists public.audit_log (
    id                   bigint generated always as identity primary key,
    happened_at          timestamptz not null default now(),
    -- app:          a signed-in person, straight from the browser
    -- server:       the app's own server, on behalf of the actor
    -- login_system: Supabase's sign-in service
    -- signed_out:   someone without a session
    -- supabase:     typed directly into the Supabase dashboard or another database tool
    source               text not null,
    actor_id             uuid,
    actor_name           text,
    actor_role           text,
    -- The admin behind the keyboard when the change was made through "Log in as".
    impersonator_id      uuid,
    impersonator_name    text,
    action               text not null,
    table_name           text not null,
    record_id            text,
    vehicle_id           uuid,
    company_id           uuid,
    label                text,
    -- {"status": {"old": "intake", "new": "in_repair"}}
    changes              jsonb not null default '{}'
);

create index if not exists audit_log_vehicle on public.audit_log (vehicle_id, id desc);
create index if not exists audit_log_actor on public.audit_log (actor_id, id desc);

-- Which login sessions were started by an admin through "Log in as".
create table if not exists public.audit_impersonations (
    session_id uuid primary key,
    admin_id   uuid not null,
    target_id  uuid not null,
    started_at timestamptz not null default now()
);

alter table public.audit_log enable row level security;
alter table public.audit_impersonations enable row level security;
revoke all on public.audit_log, public.audit_impersonations from public, anon, authenticated, service_role;
grant select on public.audit_log to authenticated, service_role;

drop policy if exists "audit_log: admin reads" on public.audit_log;
create policy "audit_log: admin reads"
    on public.audit_log for select to authenticated
    using ((select public.app_active_role()) = 'admin');

create or replace function public.audit_no_changes()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    raise exception 'The activity log cannot be changed or deleted.' using errcode = '42501';
end;
$$;

drop trigger if exists audit_log_locked on public.audit_log;
create trigger audit_log_locked
    before update or delete or truncate on public.audit_log
    for each statement execute function public.audit_no_changes();

-- ---------------------------------------------------------------------------
-- 2. Writing an entry.
-- ---------------------------------------------------------------------------
create or replace function public.audit_uuid(value text)
returns uuid
language sql
immutable
set search_path = ''
as $$
    select case
        when value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then value::uuid
    end
$$;

-- Keeps one very long value from filling the log.
create or replace function public.audit_shorten(value jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
    select case
        when jsonb_typeof(value) = 'string' and length(value #>> '{}') > 1000
            then to_jsonb(left(value #>> '{}', 1000) || '…')
        else value
    end
$$;

create or replace function public.audit_write(
    p_action text, p_table text, p_record text, p_vehicle uuid, p_company uuid, p_label text, p_changes jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_role    text  := coalesce(current_setting('role', true), '');
    v_claims  jsonb := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    v_headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
    v_source  text;
    v_actor   uuid;
    v_session uuid;
    v_admin   uuid;
begin
    if v_role = 'authenticated' then
        v_source  := 'app';
        v_actor   := public.audit_uuid(v_claims ->> 'sub');
        v_session := public.audit_uuid(v_claims ->> 'session_id');
    elsif v_role = 'service_role' then
        -- Only the app's server holds this role, so only it can name the person.
        -- The same headers sent from a browser are ignored by the branch above.
        v_source  := 'server';
        v_actor   := public.audit_uuid(v_headers ->> 'x-audit-actor');
        v_session := public.audit_uuid(v_headers ->> 'x-audit-session');
    elsif v_role = 'anon' then
        v_source := 'signed_out';
    elsif session_user = 'supabase_auth_admin' then
        v_source := 'login_system';
    else
        v_source := 'supabase';
    end if;

    select i.admin_id into v_admin from public.audit_impersonations i where i.session_id = v_session;

    insert into public.audit_log (
        source, actor_id, actor_name, actor_role, impersonator_id, impersonator_name,
        action, table_name, record_id, vehicle_id, company_id, label, changes
    )
    values (
        v_source,
        v_actor,
        (select coalesce(nullif(u.full_name, ''), u.username) from public.users u where u.id = v_actor),
        (select u.role::text from public.users u where u.id = v_actor),
        v_admin,
        (select coalesce(nullif(u.full_name, ''), u.username) from public.users u where u.id = v_admin),
        p_action, p_table, p_record, p_vehicle, p_company, p_label, coalesce(p_changes, '{}')
    );
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. One entry per added, changed or deleted row.
-- ---------------------------------------------------------------------------
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_old     jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
    v_new     jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
    v_row     jsonb := coalesce(v_new, v_old);
    v_action  text  := lower(tg_op);
    v_changes jsonb;
    v_vehicle uuid;
    v_company uuid  := public.audit_uuid(v_row ->> 'company_id');
    v_label   text;
begin
    if tg_op = 'UPDATE' then
        select jsonb_object_agg(n.key, jsonb_build_object(
            'old', public.audit_shorten(v_old -> n.key), 'new', public.audit_shorten(n.value)))
        into v_changes
        from jsonb_each(v_new) n
        where n.value is distinct from v_old -> n.key
          and n.key not in ('updated_at', 'updated_by');

        if v_changes is null then
            return null; -- saved without changing anything
        end if;
    else
        select jsonb_object_agg(r.key, jsonb_build_object(
            case when tg_op = 'INSERT' then 'new' else 'old' end, public.audit_shorten(r.value)))
        into v_changes
        from jsonb_each(v_row) r
        where r.value <> 'null'::jsonb;
    end if;

    if tg_table_name = 'vehicles' then
        v_vehicle := public.audit_uuid(v_row ->> 'id');
        v_label   := v_row ->> 'plate_number';
    elsif v_row ? 'vehicle_id' then
        v_vehicle := public.audit_uuid(v_row ->> 'vehicle_id');
        select v.plate_number, v.company_id into v_label, v_company
        from public.vehicles v where v.id = v_vehicle;
        if not found then
            -- Removed together with its vehicle: use what was last recorded for it.
            select a.label, a.company_id into v_label, v_company
            from public.audit_log a where a.vehicle_id = v_vehicle order by a.id desc limit 1;
        end if;
    elsif tg_table_name = 'users' then
        v_label := coalesce(nullif(v_row ->> 'full_name', ''), v_row ->> 'username');
        if tg_op = 'UPDATE' and v_changes - 'last_login' = '{}'::jsonb then
            v_action := 'sign_in';
        end if;
    else
        v_label := coalesce(v_row ->> 'name', v_row ->> 'bank_name');
        if tg_table_name = 'companies' then
            v_company := public.audit_uuid(v_row ->> 'id');
        end if;
    end if;

    perform public.audit_write(
        v_action, tg_table_name, coalesce(v_row ->> 'id', v_row ->> 'vehicle_id'),
        v_vehicle, v_company, v_label, v_changes
    );
    return null;
end;
$$;

-- Password and email changes. The password itself is never recorded.
create or replace function public.audit_login_details()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_user public.users%rowtype;
begin
    select * into v_user from public.users where id = new.id;
    if new.encrypted_password is distinct from old.encrypted_password then
        perform public.audit_write('password', 'users', new.id::text, null, v_user.company_id,
            coalesce(nullif(v_user.full_name, ''), v_user.username, new.email), '{}');
    end if;
    if new.email is distinct from old.email then
        perform public.audit_write('update', 'users', new.id::text, null, v_user.company_id,
            coalesce(nullif(v_user.full_name, ''), v_user.username, new.email),
            jsonb_build_object('login_email', jsonb_build_object('old', old.email, 'new', new.email)));
    end if;
    return null;
end;
$$;

-- Stored files that are replaced or deleted. Uploads are not repeated here,
-- because each one also adds a photo or document record.
create or replace function public.audit_stored_file()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_vehicle uuid := public.audit_uuid(split_part(old.name, '/', 1));
    v_changes jsonb := jsonb_build_object('file', jsonb_build_object('old', old.name));
    v_plate   text;
    v_company uuid;
begin
    if old.bucket_id <> 'vehicle-files' then
        return null;
    end if;
    if tg_op = 'UPDATE' then
        if new.name = old.name and new.bucket_id = old.bucket_id and new.metadata is not distinct from old.metadata then
            return null;
        end if;
        v_changes := jsonb_build_object('file', jsonb_build_object('old', old.name, 'new', new.name));
    end if;

    select v.plate_number, v.company_id into v_plate, v_company from public.vehicles v where v.id = v_vehicle;
    perform public.audit_write(lower(tg_op), 'stored_files', old.id::text, v_vehicle, v_company, v_plate, v_changes);
    return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Actions only the app's server can report. Called before the server acts.
--    impersonate:    an admin opened p_target's account; p_session is the new login
--    remove_account: removing a login can also remove the profile, and the sign-in
--                    service does that without knowing who asked
-- ---------------------------------------------------------------------------
create or replace function public.audit_server_action(p_action text, p_target uuid, p_session uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
    v_target  public.users%rowtype;
    v_headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
    v_actor   uuid  := public.audit_uuid(v_headers ->> 'x-audit-actor');
    v_admin   uuid;
begin
    if p_action not in ('impersonate', 'remove_account') then
        raise exception 'Unknown action: %', p_action;
    end if;
    if v_actor is null then
        raise exception 'The server did not say who is acting.';
    end if;

    select * into v_target from public.users where id = p_target;
    perform public.audit_write(p_action, 'users', p_target::text, null, v_target.company_id,
        coalesce(nullif(v_target.full_name, ''), v_target.username), '{}');

    if p_action = 'impersonate' then
        -- An admin already inside another admin's account is still the one to name.
        select i.admin_id into v_admin from public.audit_impersonations i
        where i.session_id = public.audit_uuid(v_headers ->> 'x-audit-session');

        insert into public.audit_impersonations (session_id, admin_id, target_id)
        values (p_session, coalesce(v_admin, v_actor), p_target);
    end if;
end;
$$;

revoke all on function
    public.audit_no_changes(), public.audit_uuid(text), public.audit_shorten(jsonb),
    public.audit_write(text, text, text, uuid, uuid, text, jsonb),
    public.audit_row(), public.audit_login_details(), public.audit_stored_file(),
    public.audit_server_action(text, uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.audit_server_action(text, uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------
-- 5. Switch it on.
-- ---------------------------------------------------------------------------
do $$
declare
    t text;
begin
    foreach t in array array[
        'vehicles', 'vehicle_media', 'vehicle_assignments', 'vehicle_ber_details',
        'users', 'companies', 'banks', 'insurance_panels', 'repair_logs'
    ] loop
        if to_regclass('public.' || t) is not null then
            execute format(
                'create or replace trigger audit_row after insert or update or delete on public.%I '
                'for each row execute function public.audit_row()', t);
        end if;
    end loop;
end $$;

-- "or replace", because these two tables belong to Supabase and dropping needs their owner.
create or replace trigger audit_login_details
    after update on auth.users
    for each row
    when (old.encrypted_password is distinct from new.encrypted_password or old.email is distinct from new.email)
    execute function public.audit_login_details();

create or replace trigger audit_stored_file
    after update or delete on storage.objects
    for each row execute function public.audit_stored_file();

commit;

-- Lets the API see the log straight away.
notify pgrst, 'reload schema';

-- Every table should say "recorded", except the two audit tables themselves.
select n.nspname || '.' || c.relname as table_name,
       case when exists (
           select 1 from pg_trigger t
           where t.tgrelid = c.oid and t.tgname in ('audit_row', 'audit_login_details', 'audit_stored_file')
             and t.tgenabled <> 'D'
       ) then 'recorded' else 'NOT recorded' end as activity_log
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where c.relkind in ('r', 'p')
  and (n.nspname = 'public' or (n.nspname, c.relname) in (('auth', 'users'), ('storage', 'objects')))
order by 2, 1;

-- To stop recording (entries already made are kept):
--   drop trigger audit_row on public.vehicles;   -- and the same for each table in part 5
--   drop trigger audit_login_details on auth.users;
--   drop trigger audit_stored_file on storage.objects;
