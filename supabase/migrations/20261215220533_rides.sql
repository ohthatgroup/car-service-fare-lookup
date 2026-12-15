-- Rides planned ahead: a start, stops in order and an end, with the time to reach the first stop.
-- A ride waits in Routes until it's done; then it becomes a completed job (job_id) on Dashboard.
-- Delivery routes stay in fl2_delivery_runs. A ride belongs to the driver who made it; no one else can read or change it.
-- Applied with the owner's yes (Dec 15, 2026: "Build it"), when rides came into Routes.
create table if not exists public.fl2_rides (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ride_date date not null,
  first_stop_at timestamptz,
  start_place text not null check (char_length(start_place) between 1 and 200),
  stops jsonb not null default '[]'::jsonb check (jsonb_typeof(stops) = 'array' and jsonb_array_length(stops) <= 60 and octet_length(stops::text) <= 20000),
  end_place text not null check (char_length(end_place) between 1 and 200),
  customer text check (char_length(customer) <= 120),
  fare numeric(12,2) check (fare >= 0),
  status text not null default 'upcoming' check (status in ('upcoming', 'done', 'cancelled')),
  job_id uuid,
  source text not null default 'manual' check (char_length(source) between 1 and 40),
  source_key text check (char_length(source_key) <= 120),
  created_at timestamptz not null default now(),
  unique (user_id, source, source_key)
);

create index if not exists fl2_rides_user_date on public.fl2_rides (user_id, ride_date);

alter table public.fl2_rides enable row level security;

drop policy if exists owner_only on public.fl2_rides;
create policy owner_only on public.fl2_rides
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.fl2_rides from anon, authenticated;
grant select, insert, update, delete on public.fl2_rides to authenticated;
