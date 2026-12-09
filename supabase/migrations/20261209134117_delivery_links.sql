-- Run links: a driver shares one link to a delivery run with whoever they deliver for. While the run is under way the
-- page shows what's coming up; once it's finished, the report. The page reads the run as it is now, through
-- fl_get_delivery_link: names, addresses, results, reasons, notes and photos; never phone numbers, the drawn lines or
-- where the driver started. Only the driver who made a link can list or remove it. Applied Dec 9, 2026 with the
-- owner's yes.
create table if not exists public.fl2_delivery_links (
  code text primary key check (code ~ '^[a-f0-9]{32}$'),
  run_id uuid not null unique references public.fl2_delivery_runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.fl2_delivery_links enable row level security;

drop policy if exists owner_only on public.fl2_delivery_links;
create policy owner_only on public.fl2_delivery_links
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.fl2_delivery_runs run where run.id = run_id and run.user_id = (select auth.uid()))
  );

revoke all on public.fl2_delivery_links from anon, authenticated;
grant select, insert, delete on public.fl2_delivery_links to authenticated;

create or replace function public.fl_get_delivery_link(p_code text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'name', run.name,
    'runDate', run.run_date,
    'finishedAt', run.finished_at,
    'stops', coalesce((
      select jsonb_agg(
        jsonb_build_object('n', stop->'n', 'label', stop->'label', 'packages', coalesce((
          select jsonb_agg(item - 'phone') from jsonb_array_elements(stop->'packages') as item
        ), '[]'::jsonb))
        order by (stop->>'n')::int)
      from jsonb_array_elements(run.plan->'stops') as stop
    ), '[]'::jsonb),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'packageId', mark.package_id, 'status', mark.status, 'reason', mark.reason, 'note', mark.note,
        'markedAt', mark.marked_at, 'photo', mark.photo))
      from public.fl2_delivery_marks as mark where mark.run_id = run.id
    ), '[]'::jsonb)
  )
  from public.fl2_delivery_links as link
  join public.fl2_delivery_runs as run on run.id = link.run_id
  where p_code ~ '^[a-f0-9]{32}$' and link.code = p_code;
$$;

revoke execute on function public.fl_get_delivery_link(text) from public;
grant execute on function public.fl_get_delivery_link(text) to anon, authenticated;
