-- Rides sent in from outside the app (the driver's ChatGPT): a private key the driver makes in Settings, kept here
-- only as its SHA-256, and one function that adds a ride for the key's driver. The same key name twice adds one ride.
-- Applied with the owner's yes (Dec 15, 2026: "Build it").
create table if not exists public.fl2_ride_keys (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  key_hash text not null unique check (char_length(key_hash) = 64),
  created_at timestamptz not null default now()
);
alter table public.fl2_ride_keys enable row level security;
create policy owner_only on public.fl2_ride_keys
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.fl2_ride_keys to authenticated;

create or replace function public.fl2_add_ride_by_key(p_key text, p_ride jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid;
  ride_id uuid;
  day date := (p_ride->>'date')::date;
  first_stop text := nullif(p_ride->>'firstStop', '');
  stops jsonb := coalesce(p_ride->'stops', '[]'::jsonb);
begin
  select k.user_id into owner_id from public.fl2_ride_keys k
    where k.key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if owner_id is null then raise exception 'unknown key' using errcode = '28000'; end if;
  if jsonb_typeof(stops) <> 'array' then raise exception 'stops must be a list'; end if;
  if first_stop is not null and first_stop !~ '^\d{1,2}:\d{2}$' then raise exception 'firstStop must be HH:MM'; end if;
  insert into public.fl2_rides (user_id, ride_date, first_stop_at, start_place, stops, end_place, customer, fare, source, source_key)
  values (
    owner_id, day,
    case when first_stop is null then null else ((day::text || ' ' || first_stop)::timestamp at time zone 'America/New_York') end,
    left(p_ride->>'start', 200), stops, left(p_ride->>'end', 200),
    nullif(left(p_ride->>'customer', 120), ''), nullif(p_ride->>'fare', '')::numeric,
    'chatgpt', coalesce(nullif(left(p_ride->>'key', 120), ''), gen_random_uuid()::text)
  )
  on conflict (user_id, source, source_key) do nothing
  returning id into ride_id;
  return ride_id;
end;
$$;
revoke all on function public.fl2_add_ride_by_key(text, jsonb) from public;
grant execute on function public.fl2_add_ride_by_key(text, jsonb) to anon, authenticated;
