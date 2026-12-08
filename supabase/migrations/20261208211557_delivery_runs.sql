-- Delivery runs: a day's packages, grouped into stops in driving order, and what happened to each package.
-- A run's plan (stops, packages, the drawn route) is written once when the run is made. Marks are one row per package,
-- written from the phone as each package is marked, so a lost or cleared phone loses nothing. A run belongs to the
-- driver who made it; no one else can read or change it or its marks.
-- Applied with the owner's yes (Dec 8, 2026), when deliveries moved into the app.
create table if not exists public.fl2_delivery_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  run_date date not null,
  source text not null default 'manual' check (char_length(source) between 1 and 40),
  source_key text check (char_length(source_key) <= 120),
  plan jsonb not null check (jsonb_typeof(plan) = 'object' and octet_length(plan::text) <= 2000000),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, source, source_key)
);

create index if not exists fl2_delivery_runs_user_date on public.fl2_delivery_runs (user_id, run_date desc);

create table if not exists public.fl2_delivery_marks (
  run_id uuid not null references public.fl2_delivery_runs (id) on delete cascade,
  package_id integer not null check (package_id > 0),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  status text not null check (status in ('delivered', 'missed')),
  reason text check (char_length(reason) <= 60),
  note text check (char_length(note) <= 600),
  retry boolean not null default false,
  photo text check (photo is null or (photo like 'data:image/jpeg;base64,%' and octet_length(photo) <= 800000)),
  has_photo boolean generated always as (photo is not null) stored,
  marked_at timestamptz not null,
  primary key (run_id, package_id)
);

alter table public.fl2_delivery_runs enable row level security;
alter table public.fl2_delivery_marks enable row level security;

drop policy if exists owner_only on public.fl2_delivery_runs;
create policy owner_only on public.fl2_delivery_runs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- A mark goes only on a run of the same driver.
drop policy if exists owner_only on public.fl2_delivery_marks;
create policy owner_only on public.fl2_delivery_marks
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (select 1 from public.fl2_delivery_runs as run where run.id = run_id and run.user_id = (select auth.uid()))
  );

revoke all on public.fl2_delivery_runs from anon, authenticated;
revoke all on public.fl2_delivery_marks from anon, authenticated;
grant select, insert, update, delete on public.fl2_delivery_runs to authenticated;
grant select, insert, update, delete on public.fl2_delivery_marks to authenticated;
