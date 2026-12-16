-- Saved prices come in two kinds (owner, Dec 16, 2026): "My price" is a driver's own, seen only by them;
-- "Base price" is the owner's public fare, what everyone not signed in sees. Only the owner saves a base price.
alter table public.fl2_route_prices add column if not exists kind text not null default 'mine' check (kind in ('mine', 'base'));
-- Before this, the owner's saved prices were the public fare.
update public.fl2_route_prices set kind = 'base' where user_id = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid;
alter table public.fl2_route_prices drop constraint if exists fl2_route_prices_pkey;
alter table public.fl2_route_prices add primary key (user_id, kind, from_key, to_key);

drop policy if exists read_public_and_own on public.fl2_route_prices;
create policy read_public_and_own on public.fl2_route_prices
  for select to anon, authenticated
  using ((user_id = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid and kind = 'base') or user_id = (select auth.uid()));

drop policy if exists write_own on public.fl2_route_prices;
create policy write_own on public.fl2_route_prices
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (kind = 'mine' or user_id = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid));
