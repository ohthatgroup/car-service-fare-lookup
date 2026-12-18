-- The owner's pricing, set in Settings > Pricing: the formula's rates, rounding, round trip, late night by hour,
-- mini van bands, default waiting and stop prices, preset charges, toll pass and the drive out and back per mile.
-- One row. Everyone reads it, since every quote prices with it; only the owner writes it.
-- Applied with the owner's word (Dec 18, 2026: picked Pricing in "All four").
create table if not exists public.fl2_pricing (
  id smallint primary key default 1 check (id = 1),
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 8000),
  updated_at timestamptz not null default now()
);
alter table public.fl2_pricing enable row level security;
revoke all on public.fl2_pricing from anon, authenticated;
grant select on public.fl2_pricing to anon, authenticated;
grant insert, update (config, updated_at) on public.fl2_pricing to authenticated;
drop policy if exists read_all on public.fl2_pricing;
create policy read_all on public.fl2_pricing for select to anon, authenticated using (true);
drop policy if exists owner_writes on public.fl2_pricing;
create policy owner_writes on public.fl2_pricing for all to authenticated
  using ((select auth.uid()) = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid)
  with check ((select auth.uid()) = '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid);
insert into public.fl2_pricing (id) values (1) on conflict (id) do nothing;
