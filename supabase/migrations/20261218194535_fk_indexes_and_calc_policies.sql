-- Indexes under the foreign keys the database checks on every delete, and the calculator tables' own-row rule read
-- once per query instead of once per row. Nothing anyone sees changes.
-- Applied with the owner's word (Dec 18, 2026: "Do all in sequence").
create index if not exists fl2_expenses_user_job on public.fl2_expenses (user_id, job_id);
create index if not exists fl2_jobs_user_rental on public.fl2_jobs (user_id, rental_id);
create index if not exists fl2_legacy_trip_links_user_job on public.fl2_legacy_trip_links (user_id, job_id);
create index if not exists shares_fare_id on public.shares (fare_id);
create index if not exists fl2_delivery_links_user on public.fl2_delivery_links (user_id);
create index if not exists fl2_delivery_marks_user on public.fl2_delivery_marks (user_id);
create index if not exists owner_delivery_runs_owner on public.owner_delivery_runs (owner_id);

alter policy "calc_configs own" on public.calc_configs
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
alter policy "calc_trips own" on public.calc_trips
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
