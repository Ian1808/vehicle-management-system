-- Adds the Claim and Inspection details that front desk fills in for each vehicle.
--
-- Run 003 and 004 first: the rules below use their helper functions.
-- Run in Supabase: SQL Editor > New query > paste > Run. Safe to run again.
-- It only adds a new, empty table, so existing vehicles are not changed.
--
-- The details sit in their own table, not on vehicles, because technicians can
-- read vehicles and these include the previous owner's name.
--
--   admin                  everything
--   manager, front desk    their own company's vehicles
--   technicians, suspended nothing

begin;

create table if not exists public.vehicle_ber_details (
    vehicle_id        uuid primary key references public.vehicles (id) on delete cascade,
    claim_number      text,
    policy_number     text,
    owner_name        text,
    accident_date     date,
    adjuster_name     text,
    loss_type         text check (loss_type in ('ber', 'atl')),
    inspection_centre text,
    inspection_date   date,
    inspection_result text check (inspection_result in ('passed', 'failed')),
    updated_at        timestamptz not null default now(),
    updated_by        uuid
);

alter table public.vehicle_ber_details enable row level security;

revoke all on public.vehicle_ber_details from anon, authenticated;
grant select, insert, update on public.vehicle_ber_details to authenticated;
grant all on public.vehicle_ber_details to service_role;

drop policy if exists "vehicle_ber_details: office staff read" on public.vehicle_ber_details;
create policy "vehicle_ber_details: office staff read"
    on public.vehicle_ber_details for select to authenticated
    using (
        (select public.app_active_role()) = 'admin'
        or ((select public.app_active_role()) in ('manager', 'front_desk') and public.app_in_my_company(vehicle_id))
    );

drop policy if exists "vehicle_ber_details: office staff add" on public.vehicle_ber_details;
create policy "vehicle_ber_details: office staff add"
    on public.vehicle_ber_details for insert to authenticated
    with check (
        (select public.app_active_role()) = 'admin'
        or ((select public.app_active_role()) in ('manager', 'front_desk') and public.app_in_my_company(vehicle_id))
    );

drop policy if exists "vehicle_ber_details: office staff change" on public.vehicle_ber_details;
create policy "vehicle_ber_details: office staff change"
    on public.vehicle_ber_details for update to authenticated
    using (
        (select public.app_active_role()) = 'admin'
        or ((select public.app_active_role()) in ('manager', 'front_desk') and public.app_in_my_company(vehicle_id))
    )
    with check (
        (select public.app_active_role()) = 'admin'
        or ((select public.app_active_role()) in ('manager', 'front_desk') and public.app_in_my_company(vehicle_id))
    );

commit;

-- Lets the API see the new table straight away.
notify pgrst, 'reload schema';

-- To undo (this deletes every claim and inspection detail entered so far):
--   drop table public.vehicle_ber_details;
