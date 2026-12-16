-- Price layers. A saved price for a route: the owner's is the public fare everyone sees (signed in or not);
-- any other signed-in driver's is theirs alone. Voting is replaced (owner's choice, Dec 15, 2026:
-- "Replace voting"): nobody adds community fares, suggests prices or casts votes any more, which also closes
-- the gap where made-up voter ids could change public prices. Earlier community fares stay on the sheet.
create table if not exists public.fl2_route_prices (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  from_key text not null check (char_length(from_key) between 1 and 250),
  to_key text not null check (char_length(to_key) between 1 and 250),
  from_place text not null check (char_length(from_place) between 1 and 250),
  to_place text not null check (char_length(to_place) between 1 and 250),
  one_way numeric(10,2) check (one_way is null or one_way > 0),
  round_trip numeric(10,2) check (round_trip is null or round_trip > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, from_key, to_key),
  check (one_way is not null or round_trip is not null)
);

alter table public.fl2_route_prices enable row level security;

drop policy if exists read_public_and_own on public.fl2_route_prices;
create policy read_public_and_own on public.fl2_route_prices
  for select to anon, authenticated
  using (user_id = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid or user_id = (select auth.uid()));

drop policy if exists write_own on public.fl2_route_prices;
create policy write_own on public.fl2_route_prices
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.fl2_route_prices from anon, authenticated;
grant select on public.fl2_route_prices to anon;
grant select, insert, update, delete on public.fl2_route_prices to authenticated;

-- Voting off.
drop policy if exists "fares add" on public.fares;
drop policy if exists "proposals add" on public.proposals;
revoke execute on function public.cast_vote from anon, authenticated, public;
