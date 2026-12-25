-- Adds the ownership transfer details, and lets a vehicle end as Scrapped.
--
-- Run 005 first. Run in Supabase: SQL Editor > New query > paste > Run.
-- Safe to run again. No existing vehicle or file is changed.
--
-- The access rules from 005 cover the new columns too: admins, and managers and
-- front desk for their own company's vehicles.

begin;

alter table public.vehicle_ber_details
    add column if not exists insurer_papers_date date,
    add column if not exists transfer_date       date,
    add column if not exists new_owner_name      text;

-- If the database only accepts a fixed list of statuses or document types, add the
-- new ones to that list. Databases without such a list are left as they are.
do $$
declare
    wanted record;
    rule   record;
    kind   record;
    value  text;
begin
    for wanted in
        select *
        from (values
            ('public.vehicles'::regclass, 'status', 'road_ready', array['scrapped']),
            ('public.vehicle_media'::regclass, 'category', 'grant', array['k3a', 'k1c', 'destruction'])
        ) as w (tbl, col, known, added)
    loop
        for rule in
            select conname, pg_get_expr(conbin, conrelid) as expression
            from pg_constraint
            where conrelid = wanted.tbl
              and contype = 'c'
              and pg_get_expr(conbin, conrelid) like '%' || quote_literal(wanted.known) || '%'
              and pg_get_expr(conbin, conrelid) not like '%' || wanted.added[1] || '%'
        loop
            execute format('alter table %s drop constraint %I', wanted.tbl, rule.conname);
            execute format(
                'alter table %s add constraint %I check (%I::text = any (%L::text[]) or (%s))',
                wanted.tbl, rule.conname, wanted.col, wanted.added, rule.expression
            );
        end loop;

        for kind in
            select t.oid::regtype as name
            from pg_attribute a
            join pg_type t on t.oid = a.atttypid
            where a.attrelid = wanted.tbl and a.attname = wanted.col and t.typtype = 'e'
        loop
            foreach value in array wanted.added loop
                execute format('alter type %s add value if not exists %L', kind.name, value);
            end loop;
        end loop;
    end loop;
end $$;

commit;

-- Lets the API see the new columns straight away.
notify pgrst, 'reload schema';

-- To undo the transfer details (this deletes the ones entered so far):
--   alter table public.vehicle_ber_details
--       drop column insurer_papers_date, drop column transfer_date, drop column new_owner_name;
