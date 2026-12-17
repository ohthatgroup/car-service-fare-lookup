-- Places picked once: a fare-sheet name or an address picked from Google's suggestions, kept with Google's place id,
-- so the drive goes to the right spot and not to a place Google guessed from the words. Only the service role (the
-- places and directions functions) reads or writes these. Google lets place ids be kept; coordinates aren't kept.
-- Applied with the owner's word (Dec 17, 2026: "Build it").
create table if not exists public.fl2_places (
  key text primary key check (char_length(key) between 1 and 260),
  label text not null check (char_length(label) between 1 and 260),
  place_id text not null check (char_length(place_id) between 1 and 300),
  address text check (address is null or char_length(address) <= 300),
  kind text not null check (kind in ('sheet', 'picked')),
  made_at timestamptz not null default now()
);
alter table public.fl2_places enable row level security;
revoke all on public.fl2_places from anon, authenticated;

-- Drives were kept by the words of each place; they are kept by place id now, so the old ones (some from places
-- Google guessed in another state) are never read again.
delete from public.fl2_directions where route not like 'pid:%';

-- Each driver's own Google Maps key, for their own Get price and address suggestions. Kept like the Aximote key:
-- the places function checks it with Google and saves it; the app can only see that one is there, or remove it.
create table if not exists public.fl2_google_keys (
  user_id uuid primary key references auth.users (id) on delete cascade,
  api_key text not null check (char_length(api_key) between 20 and 200),
  created_at timestamptz not null default now()
);
alter table public.fl2_google_keys enable row level security;
drop policy if exists owner_only on public.fl2_google_keys;
create policy owner_only on public.fl2_google_keys
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.fl2_google_keys from anon, authenticated;
grant select (user_id, created_at), delete on public.fl2_google_keys to authenticated;
