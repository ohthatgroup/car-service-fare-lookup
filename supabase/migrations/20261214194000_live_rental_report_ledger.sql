-- Existing codes keep their original scope. This atomic lookup is for the server only: the public report
-- endpoint renders the same allowlisted DTO as before and never returns this ledger.
alter table public.fl2_report_shares add column if not exists live_customer_keys text[]
  check (cardinality(live_customer_keys) between 1 and 500 and octet_length(live_customer_keys::text) <= 32768);

create or replace function public.fl_get_live_rental_report_ledger(p_code text)
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with share as materialized (
    select s.user_id, s.snapshot, s.live_customer_keys
    from public.fl2_report_shares s
    where p_code ~ '^[a-f0-9]{32}$' and s.code = p_code
  ), candidates as materialized (
    select r.*
    from share s join public.fl2_rentals r on r.user_id = s.user_id
    where r.starts_on::text = s.snapshot->>'start'
      and (r.ends_before - 1)::text = s.snapshot->>'end'
      and s.snapshot->>'v' = '1' and s.snapshot->>'single' = 'false'
      -- The renderer validates the saved exact naming/scope before rebuilding any report.
  ), rental as materialized (
    select r.* from candidates r where (select count(*) from candidates) = 1
  ), jobs as materialized (
    select j.* from rental r join public.fl2_jobs j on j.user_id = r.user_id
    -- Early-morning trips on ends_before can still belong to the last workday (New York 4 AM).
    where j.business_date between r.starts_on and r.ends_before
      and j.status <> 'cancelled'
  ), drives as materialized (
    select d.* from rental r join public.fl2_segments d on d.user_id = r.user_id
    where d.category <> 'personal' and
      (d.business_date between r.starts_on and r.ends_before
        or exists(select 1 from jobs j where d.job_id = j.id or d.id = any(j.drive_ids)))
  )
  select jsonb_build_object(
    'snapshot', s.snapshot,
    'customer_keys', s.live_customer_keys,
    'ledger', (select jsonb_build_object(
      'settings', coalesce((select jsonb_build_object('carRecovery', c.config->'carRecovery')
        from public.calc_configs c where c.user_id = r.user_id), '{}'::jsonb),
      'rentals', jsonb_build_array(to_jsonb(r) - 'user_id'),
      'jobs', coalesce((select jsonb_agg(to_jsonb(j) - 'notes' - 'user_id'
        order by j.business_date desc, j.id) from jobs j), '[]'::jsonb),
      'drives', coalesce((select jsonb_agg(to_jsonb(d) - 'user_id'
        order by d.business_date desc, d.id) from drives d), '[]'::jsonb),
      'expenses', coalesce((select jsonb_agg(
        (to_jsonb(e) - 'user_id' - 'notes') || jsonb_build_object(
          'notes', case when e.source = 'rental_payment' then e.notes else null end)
        order by e.id)
        from public.fl2_expenses e where e.user_id = r.user_id and
          case when e.source = 'rental_payment' then e.notes = r.id::text
          else (e.business_date >= r.starts_on and e.business_date < r.ends_before
            or exists(select 1 from jobs j where j.id = e.job_id)) end), '[]'::jsonb),
      'purchases', coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' - 'notes' order by p.id)
        from public.fl2_fuel_purchases p where p.user_id = r.user_id
          and p.business_date between r.starts_on and r.ends_before), '[]'::jsonb),
      'allocations', coalesce((select jsonb_agg(to_jsonb(a) - 'user_id' order by a.segment_id)
        from public.fl2_fuel_allocations a join drives d on d.id = a.segment_id
        where a.user_id = r.user_id), '[]'::jsonb),
      'payments', coalesce((select jsonb_agg(to_jsonb(p) - 'user_id' order by p.id)
        from public.fl2_payments p where p.user_id = r.user_id and
         (p.received_on >= r.starts_on and p.received_on < r.ends_before
           or exists(select 1 from jobs j where j.id = p.job_id))), '[]'::jsonb)
    ) from rental r)
  ) from share s;
$$;

revoke all on function public.fl_get_live_rental_report_ledger(text) from public, anon, authenticated;
grant execute on function public.fl_get_live_rental_report_ledger(text) to service_role;

-- Only this one read gets a dedicated app credential, never the project's admin key.
create schema if not exists farelookup_private;
revoke all on schema farelookup_private from public, anon, authenticated;
create table if not exists farelookup_private.report_read_key (
  id boolean primary key default true check (id),
  key_digest bytea not null check (octet_length(key_digest) = 32)
);
alter table farelookup_private.report_read_key enable row level security;
revoke all on table farelookup_private.report_read_key from public, anon, authenticated;

create or replace function public.fl_read_live_rental_report(p_code text)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  presented text := nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-farelookup-report-key';
begin
  if presented is null or presented !~ '^[a-f0-9]{64}$' or not exists (
    select 1 from farelookup_private.report_read_key k
    where k.id and k.key_digest = sha256(convert_to(presented, 'UTF8'))
  ) then
    raise insufficient_privilege using message = 'Report read is not authorized';
  end if;
  return public.fl_get_live_rental_report_ledger(p_code);
end;
$$;

revoke all on function public.fl_read_live_rental_report(text) from public, anon, authenticated;
grant execute on function public.fl_read_live_rental_report(text) to anon;
