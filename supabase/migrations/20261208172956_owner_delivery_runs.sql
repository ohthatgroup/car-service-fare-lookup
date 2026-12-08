-- Owner-only run assets. Provision content privately; never commit route data.
create table public.owner_delivery_runs (
  slug text primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  frame_gzip_base64 text not null
);
alter table public.owner_delivery_runs enable row level security;
revoke all on table public.owner_delivery_runs from public, anon, authenticated;
grant select on table public.owner_delivery_runs to authenticated;
create policy "Read own delivery run" on public.owner_delivery_runs
  for select to authenticated using ((select auth.uid()) = owner_id);
