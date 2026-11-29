-- The live public schema of Supabase project axmamofelrnewhbtkwlu, read from its catalog on Nov 29, 2026.
-- Reference only, not a migration: it records what the database is, including columns and functions the older SQL
-- files never had (shares' calc_* and snap_* columns, public_fare, fl2_* tables, the RPCs). Migrations after
-- this date start from it. Extensions: plpgsql, pg_stat_statements, uuid-ossp, pgcrypto, supabase_vault, btree_gist.

-- Public price list --------------------------------------------------------------------------------------------

create table public.fares (
  id bigint not null generated always as identity,
  from_place text not null,
  category text not null default ''::text,
  to_place text not null,
  price text not null,
  round_trip text,
  note text,
  origin text not null default 'sheet'::text,
  created_at timestamp with time zone not null default now()
);
alter table public.fares add constraint fares_from_place_to_place_key UNIQUE (from_place, to_place);
alter table public.fares add constraint fares_pkey PRIMARY KEY (id);
alter table public.fares enable row level security;
create policy "fares add" on public.fares as PERMISSIVE for INSERT to public with check ((origin = 'community'::text));
create policy "fares read" on public.fares as PERMISSIVE for SELECT to public using (true);

create table public.base_rules (
  base text not null,
  airport_pickup_fee numeric,
  minivan_brackets jsonb,
  grid_label text
);
alter table public.base_rules add constraint base_rules_pkey PRIMARY KEY (base);
alter table public.base_rules enable row level security;
create policy "rules read" on public.base_rules as PERMISSIVE for SELECT to public using (true);

create table public.grid_cells (
  base text not null,
  row_index integer not null,
  row_label text not null,
  col_index integer not null,
  col_label text not null,
  price text not null
);
alter table public.grid_cells add constraint grid_cells_pkey PRIMARY KEY (base, row_index, col_index);
alter table public.grid_cells enable row level security;
create policy "grid read" on public.grid_cells as PERMISSIVE for SELECT to public using (true);

create table public.proposals (
  id bigint not null generated always as identity,
  fare_id bigint not null,
  new_price text not null,
  new_round_trip text,
  votes integer not null default 0,
  status text not null default 'open'::text,
  created_at timestamp with time zone not null default now()
);
alter table public.proposals add constraint proposals_pkey PRIMARY KEY (id);
alter table public.proposals add constraint proposals_fare_id_fkey FOREIGN KEY (fare_id) REFERENCES fares(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX proposals_one_open_per_fare ON public.proposals USING btree (fare_id) WHERE (status = 'open'::text);
alter table public.proposals enable row level security;
create policy "proposals add" on public.proposals as PERMISSIVE for INSERT to public with check (((status = 'open'::text) AND (votes = 0)));
create policy "proposals read" on public.proposals as PERMISSIVE for SELECT to public using (true);

create table public.votes (
  proposal_id bigint not null,
  voter_id text not null,
  created_at timestamp with time zone not null default now(),
  value integer not null default 1
);
alter table public.votes add constraint votes_pkey PRIMARY KEY (proposal_id, voter_id);
alter table public.votes add constraint votes_proposal_id_fkey FOREIGN KEY (proposal_id) REFERENCES proposals(id) ON DELETE CASCADE;
alter table public.votes enable row level security;
create policy "votes none" on public.votes as PERMISSIVE for SELECT to public using (false);

create table public.shares (
  code text not null,
  fare_id bigint,
  grid jsonb,
  trip text,
  minivan boolean not null default false,
  airport boolean not null default false,
  wait_amount numeric,
  wait_unit text,
  wait_hours numeric,
  addons jsonb not null default '[]'::jsonb,
  created_at timestamp with time zone not null default now(),
  custom_price numeric,
  calc_fare numeric,
  calc_route text,
  calc_roundtrip boolean not null default false,
  snap_month text,
  snap_revenue numeric,
  snap_expenses numeric,
  snap_takehome numeric,
  snap_hours numeric,
  snap_recovered numeric,
  calc_miles numeric,
  calc_hours numeric,
  calc_wait_hours numeric,
  calc_tolls numeric,
  calc_parking numeric,
  calc_adjusted numeric,
  calc_return_miles numeric,
  calc_return_hours numeric,
  calc_return_tolls numeric,
  public_fare jsonb
);
alter table public.shares add constraint shares_pkey PRIMARY KEY (code);
alter table public.shares add constraint shares_fare_id_fkey FOREIGN KEY (fare_id) REFERENCES fares(id) ON DELETE CASCADE;
alter table public.shares add constraint shares_public_fare_check CHECK (((public_fare IS NULL) OR ((jsonb_typeof(public_fare) = 'object'::text) AND (octet_length((public_fare)::text) <= 135000) AND (public_fare ? 'amount'::text) AND (jsonb_typeof((public_fare -> 'amount'::text)) = 'string'::text))));
alter table public.shares enable row level security;
create policy "shares add" on public.shares as PERMISSIVE for INSERT to public with check (true);
create policy "shares read" on public.shares as PERMISSIVE for SELECT to public using ((public_fare IS NULL));

-- The owner's old calculator data ------------------------------------------------------------------------------

create table public.calc_configs (
  user_id uuid not null,
  config jsonb not null default '{}'::jsonb,
  updated_at timestamp with time zone not null default now()
);
alter table public.calc_configs add constraint calc_configs_pkey PRIMARY KEY (user_id);
alter table public.calc_configs add constraint calc_configs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.calc_configs enable row level security;
create policy "calc_configs own" on public.calc_configs as PERMISSIVE for ALL to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));

create table public.calc_trips (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  trip_id text not null,
  trip jsonb not null,
  created_at timestamp with time zone not null default now()
);
alter table public.calc_trips add constraint calc_trips_user_id_trip_id_key UNIQUE (user_id, trip_id);
alter table public.calc_trips add constraint calc_trips_pkey PRIMARY KEY (id);
alter table public.calc_trips add constraint calc_trips_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
CREATE INDEX calc_trips_user_created_idx ON public.calc_trips USING btree (user_id, created_at);
alter table public.calc_trips enable row level security;
create policy "calc_trips own" on public.calc_trips as PERMISSIVE for ALL to public using ((auth.uid() = user_id)) with check ((auth.uid() = user_id));

-- The owner's ledger -------------------------------------------------------------------------------------------

create table public.fl2_rentals (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  starts_on date not null,
  ends_before date not null,
  fixed_cost numeric(12,2) not null,
  planned_hours numeric(10,3) not null,
  hourly_goal numeric(10,2) not null,
  created_at timestamp with time zone not null default now(),
  vehicle_name text,
  repayment_required boolean not null default false
);
alter table public.fl2_rentals add constraint fl2_rentals_no_overlapping_periods EXCLUDE USING gist (user_id WITH =, daterange(starts_on, ends_before, '[)'::text) WITH &&);
alter table public.fl2_rentals add constraint fl2_rentals_user_id_id_key UNIQUE (user_id, id);
alter table public.fl2_rentals add constraint fl2_rentals_user_id_starts_on_key UNIQUE (user_id, starts_on);
alter table public.fl2_rentals add constraint fl2_rentals_pkey PRIMARY KEY (id);
alter table public.fl2_rentals add constraint fl2_rentals_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_rentals add constraint fl2_rentals_check CHECK ((ends_before > starts_on));
alter table public.fl2_rentals add constraint fl2_rentals_fixed_cost_check CHECK ((fixed_cost >= (0)::numeric));
alter table public.fl2_rentals add constraint fl2_rentals_hourly_goal_check CHECK ((hourly_goal >= (0)::numeric));
alter table public.fl2_rentals add constraint fl2_rentals_planned_hours_check CHECK ((planned_hours > (0)::numeric));
alter table public.fl2_rentals add constraint fl2_rentals_vehicle_name_check CHECK (((char_length(btrim(vehicle_name)) >= 1) AND (char_length(btrim(vehicle_name)) <= 80)));
alter table public.fl2_rentals enable row level security;
create policy owner_only on public.fl2_rentals as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_jobs (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  rental_id uuid,
  business_date date not null,
  started_at timestamp with time zone,
  ended_at timestamp with time zone,
  pickup text,
  destination text,
  customer text,
  status text not null default 'quoted'::text,
  fare numeric(12,2),
  working_minutes numeric(10,3),
  rental_hourly_snapshot numeric(10,4),
  review_state text not null default 'unverified'::text,
  source text not null default 'manual'::text,
  source_key text,
  notes text,
  created_at timestamp with time zone not null default now(),
  return_pending boolean not null default false,
  waiting_minutes numeric(10,3),
  driving_minutes numeric(10,3),
  drive_ids uuid[]
);
alter table public.fl2_jobs add constraint fl2_jobs_user_id_id_key UNIQUE (user_id, id);
alter table public.fl2_jobs add constraint fl2_jobs_user_id_source_source_key_key UNIQUE (user_id, source, source_key);
alter table public.fl2_jobs add constraint fl2_jobs_pkey PRIMARY KEY (id);
alter table public.fl2_jobs add constraint fl2_jobs_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_jobs add constraint fl2_jobs_user_id_rental_id_fkey FOREIGN KEY (user_id, rental_id) REFERENCES fl2_rentals(user_id, id);
alter table public.fl2_jobs add constraint fl2_jobs_check CHECK (((ended_at IS NULL) OR ((started_at IS NOT NULL) AND (ended_at >= started_at))));
alter table public.fl2_jobs add constraint fl2_jobs_check1 CHECK (((started_at IS NULL) OR (business_date = ((started_at AT TIME ZONE 'America/New_York'::text))::date)));
alter table public.fl2_jobs add constraint fl2_jobs_driving_minutes_check CHECK ((driving_minutes >= (0)::numeric));
alter table public.fl2_jobs add constraint fl2_jobs_fare_check CHECK ((fare >= (0)::numeric));
alter table public.fl2_jobs add constraint fl2_jobs_rental_hourly_snapshot_check CHECK ((rental_hourly_snapshot >= (0)::numeric));
alter table public.fl2_jobs add constraint fl2_jobs_review_state_check CHECK ((review_state = ANY (ARRAY['unverified'::text, 'estimated'::text, 'confirmed'::text])));
alter table public.fl2_jobs add constraint fl2_jobs_status_check CHECK ((status = ANY (ARRAY['quoted'::text, 'scheduled'::text, 'completed'::text, 'cancelled'::text])));
alter table public.fl2_jobs add constraint fl2_jobs_waiting_minutes_check CHECK ((waiting_minutes >= (0)::numeric));
alter table public.fl2_jobs add constraint fl2_jobs_working_minutes_check CHECK ((working_minutes >= (0)::numeric));
CREATE INDEX fl2_jobs_day_idx ON public.fl2_jobs USING btree (user_id, business_date);
alter table public.fl2_jobs enable row level security;
create policy owner_only on public.fl2_jobs as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_segments (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  job_id uuid,
  started_at timestamp with time zone,
  ended_at timestamp with time zone,
  business_date date not null,
  distance_mi numeric(12,3),
  duration_minutes numeric(10,3),
  category text not null default 'unclassified'::text,
  origin text,
  destination text,
  source text not null default 'manual'::text,
  source_key text,
  created_at timestamp with time zone not null default now(),
  fuel_gallons numeric(12,4),
  fuel_rate_gal_per_100_mi numeric(12,4),
  reported_fuel_cost numeric(12,2)
);
alter table public.fl2_segments add constraint fl2_segments_user_id_id_key UNIQUE (user_id, id);
alter table public.fl2_segments add constraint fl2_segments_user_id_source_source_key_key UNIQUE (user_id, source, source_key);
alter table public.fl2_segments add constraint fl2_segments_pkey PRIMARY KEY (id);
alter table public.fl2_segments add constraint fl2_segments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_segments add constraint fl2_segments_user_id_job_id_fkey FOREIGN KEY (user_id, job_id) REFERENCES fl2_jobs(user_id, id);
alter table public.fl2_segments add constraint fl2_segments_category_check CHECK ((category = ANY (ARRAY['unclassified'::text, 'pickup'::text, 'passenger'::text, 'waiting'::text, 'empty_return'::text, 'business_other'::text, 'personal'::text])));
alter table public.fl2_segments add constraint fl2_segments_check CHECK (((ended_at IS NULL) OR ((started_at IS NOT NULL) AND (ended_at >= started_at))));
alter table public.fl2_segments add constraint fl2_segments_check1 CHECK (((started_at IS NULL) OR (business_date = ((started_at AT TIME ZONE 'America/New_York'::text))::date)));
alter table public.fl2_segments add constraint fl2_segments_distance_mi_check CHECK ((distance_mi >= (0)::numeric));
alter table public.fl2_segments add constraint fl2_segments_duration_minutes_check CHECK ((duration_minutes >= (0)::numeric));
alter table public.fl2_segments add constraint fl2_segments_fuel_gallons_check CHECK ((fuel_gallons >= (0)::numeric));
alter table public.fl2_segments add constraint fl2_segments_fuel_rate_gal_per_100_mi_check CHECK ((fuel_rate_gal_per_100_mi >= (0)::numeric));
alter table public.fl2_segments add constraint fl2_segments_reported_fuel_cost_check CHECK ((reported_fuel_cost >= (0)::numeric));
CREATE INDEX fl2_segments_day_idx ON public.fl2_segments USING btree (user_id, business_date);
CREATE INDEX fl2_segments_job_idx ON public.fl2_segments USING btree (user_id, job_id);
alter table public.fl2_segments enable row level security;
create policy owner_only on public.fl2_segments as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_expenses (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  job_id uuid,
  business_date date not null,
  category text not null,
  amount numeric(12,2) not null,
  review_state text not null default 'unverified'::text,
  source text not null default 'manual'::text,
  source_key text,
  notes text,
  created_at timestamp with time zone not null default now(),
  job_ids uuid[] not null default '{}'::uuid[]
);
alter table public.fl2_expenses add constraint fl2_expenses_user_id_id_key UNIQUE (user_id, id);
alter table public.fl2_expenses add constraint fl2_expenses_user_id_source_source_key_key UNIQUE (user_id, source, source_key);
alter table public.fl2_expenses add constraint fl2_expenses_pkey PRIMARY KEY (id);
alter table public.fl2_expenses add constraint fl2_expenses_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_expenses add constraint fl2_expenses_user_id_job_id_fkey FOREIGN KEY (user_id, job_id) REFERENCES fl2_jobs(user_id, id);
alter table public.fl2_expenses add constraint fl2_expenses_amount_check CHECK ((amount >= (0)::numeric));
alter table public.fl2_expenses add constraint fl2_expenses_category_check CHECK ((category = ANY (ARRAY['toll'::text, 'parking'::text, 'other'::text])));
alter table public.fl2_expenses add constraint fl2_expenses_review_state_check CHECK ((review_state = ANY (ARRAY['unverified'::text, 'estimated'::text, 'confirmed'::text])));
CREATE INDEX fl2_expenses_day_idx ON public.fl2_expenses USING btree (user_id, business_date);
alter table public.fl2_expenses enable row level security;
create policy owner_only on public.fl2_expenses as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_payments (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  job_id uuid not null,
  received_at timestamp with time zone,
  received_on date,
  amount numeric(12,2) not null,
  method text,
  source text not null default 'manual'::text,
  source_key text,
  created_at timestamp with time zone not null default now()
);
alter table public.fl2_payments add constraint fl2_payments_user_id_source_source_key_key UNIQUE (user_id, source, source_key);
alter table public.fl2_payments add constraint fl2_payments_pkey PRIMARY KEY (id);
alter table public.fl2_payments add constraint fl2_payments_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_payments add constraint fl2_payments_user_id_job_id_fkey FOREIGN KEY (user_id, job_id) REFERENCES fl2_jobs(user_id, id);
alter table public.fl2_payments add constraint fl2_payments_amount_check CHECK ((amount > (0)::numeric));
CREATE INDEX fl2_payments_job_idx ON public.fl2_payments USING btree (user_id, job_id);
alter table public.fl2_payments enable row level security;
create policy owner_only on public.fl2_payments as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_fuel_purchases (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  purchased_at timestamp with time zone,
  business_date date not null,
  amount numeric(12,2) not null,
  gallons numeric(12,4),
  odometer_mi numeric(12,3),
  full_tank boolean,
  source text not null default 'manual'::text,
  source_key text,
  notes text,
  created_at timestamp with time zone not null default now()
);
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_user_id_id_key UNIQUE (user_id, id);
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_user_id_source_source_key_key UNIQUE (user_id, source, source_key);
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_pkey PRIMARY KEY (id);
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_amount_check CHECK ((amount >= (0)::numeric));
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_check CHECK (((purchased_at IS NULL) OR (business_date = ((purchased_at AT TIME ZONE 'America/New_York'::text))::date)));
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_gallons_check CHECK ((gallons > (0)::numeric));
alter table public.fl2_fuel_purchases add constraint fl2_fuel_purchases_odometer_mi_check CHECK ((odometer_mi >= (0)::numeric));
CREATE INDEX fl2_fuel_day_idx ON public.fl2_fuel_purchases USING btree (user_id, business_date);
alter table public.fl2_fuel_purchases enable row level security;
create policy owner_only on public.fl2_fuel_purchases as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_fuel_allocations (
  id uuid not null default gen_random_uuid(),
  user_id uuid not null,
  purchase_id uuid not null,
  segment_id uuid not null,
  allocated_cost numeric(12,2) not null,
  method text not null,
  created_at timestamp with time zone not null default now()
);
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_user_id_purchase_id_segment_id_key UNIQUE (user_id, purchase_id, segment_id);
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_pkey PRIMARY KEY (id);
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_user_id_purchase_id_fkey FOREIGN KEY (user_id, purchase_id) REFERENCES fl2_fuel_purchases(user_id, id);
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_user_id_segment_id_fkey FOREIGN KEY (user_id, segment_id) REFERENCES fl2_segments(user_id, id);
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_allocated_cost_check CHECK ((allocated_cost >= (0)::numeric));
alter table public.fl2_fuel_allocations add constraint fl2_fuel_allocations_method_check CHECK ((method = ANY (ARRAY['estimated'::text, 'fill_to_fill'::text, 'manual_confirmed'::text])));
CREATE INDEX fl2_fuel_segment_idx ON public.fl2_fuel_allocations USING btree (user_id, segment_id);
alter table public.fl2_fuel_allocations enable row level security;
create policy owner_only on public.fl2_fuel_allocations as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_reconciliations (
  user_id uuid not null,
  business_date date not null,
  state text not null default 'open'::text,
  reviewed_at timestamp with time zone,
  notes text
);
alter table public.fl2_reconciliations add constraint fl2_reconciliations_pkey PRIMARY KEY (user_id, business_date);
alter table public.fl2_reconciliations add constraint fl2_reconciliations_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_reconciliations add constraint fl2_reconciliations_check CHECK (((state <> 'reviewed'::text) OR (reviewed_at IS NOT NULL)));
alter table public.fl2_reconciliations add constraint fl2_reconciliations_state_check CHECK ((state = ANY (ARRAY['open'::text, 'reviewed'::text])));
alter table public.fl2_reconciliations enable row level security;
create policy owner_only on public.fl2_reconciliations as PERMISSIVE for ALL to authenticated using ((( SELECT auth.uid() AS uid) = user_id)) with check ((( SELECT auth.uid() AS uid) = user_id));

create table public.fl2_legacy_trip_links (
  user_id uuid not null,
  trip_id text not null,
  job_id uuid not null
);
alter table public.fl2_legacy_trip_links add constraint fl2_legacy_trip_links_pkey PRIMARY KEY (user_id, trip_id);
alter table public.fl2_legacy_trip_links add constraint fl2_legacy_trip_links_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
alter table public.fl2_legacy_trip_links add constraint fl2_legacy_trip_links_user_id_job_id_fkey FOREIGN KEY (user_id, job_id) REFERENCES fl2_jobs(user_id, id) ON DELETE CASCADE;
alter table public.fl2_legacy_trip_links add constraint fl2_legacy_trip_links_user_id_trip_id_fkey FOREIGN KEY (user_id, trip_id) REFERENCES calc_trips(user_id, trip_id) ON DELETE CASCADE;
alter table public.fl2_legacy_trip_links enable row level security;
create policy owner_insert on public.fl2_legacy_trip_links as PERMISSIVE for INSERT to authenticated with check ((( SELECT auth.uid() AS uid) = user_id));
create policy owner_read on public.fl2_legacy_trip_links as PERMISSIVE for SELECT to authenticated using ((( SELECT auth.uid() AS uid) = user_id));

-- Functions and triggers ---------------------------------------------------------------------------------------
-- Bodies as the catalog holds them on Nov 29, 2026. Executable by: cast_vote (anon, authenticated),
-- fl_get_public_fare (anon, authenticated), fl2_merge_saved_trip and fl2_save_actuals (authenticated).

CREATE OR REPLACE FUNCTION public.cast_vote(p_proposal_id bigint, p_voter_id text, p_value integer)
 RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
declare
  v_net int;
  v_status text;
  v_fare bigint;
  v_price text;
  v_rt text;
begin
  select status, fare_id, new_price, new_round_trip
    into v_status, v_fare, v_price, v_rt
    from proposals where id = p_proposal_id;
  if v_status is null then raise exception 'proposal not found'; end if;
  if v_status <> 'open' then
    select votes into v_net from proposals where id = p_proposal_id;
    return v_net;
  end if;
  if p_value = 0 then
    delete from votes where proposal_id = p_proposal_id and voter_id = p_voter_id;
  elsif p_value in (1, -1) then
    insert into votes (proposal_id, voter_id, value) values (p_proposal_id, p_voter_id, p_value)
      on conflict (proposal_id, voter_id) do update set value = excluded.value;
  else
    raise exception 'invalid vote value';
  end if;
  select coalesce(sum(value), 0) into v_net from votes where proposal_id = p_proposal_id;
  update proposals set votes = v_net where id = p_proposal_id;
  if v_net >= 10 then
    update fares set price = v_price,
                     round_trip = coalesce(v_rt, round_trip)
      where id = v_fare;
    update proposals set status = 'applied' where id = p_proposal_id;
  end if;
  return v_net;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fl_get_public_fare(p_code text)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  select share.public_fare
  from public.shares as share
  where p_code ~ '^[a-f0-9]{32}$' and share.code = p_code;
$function$;

CREATE OR REPLACE FUNCTION public.fl2_check_rental_payment()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
begin
  perform 1
  from public.fl2_rentals
  where user_id = new.user_id
    and id::text = new.notes
    and repayment_required
  for share;
  if not found then
    raise exception 'This rental does not accept repayments.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fl2_preserve_rental_recovery()
 RETURNS trigger LANGUAGE plpgsql SET search_path TO ''
AS $function$
begin
  if (new.starts_on, new.ends_before, new.fixed_cost, new.planned_hours)
    is distinct from (old.starts_on, old.ends_before, old.fixed_cost, old.planned_hours)
  then
    update public.fl2_jobs
    set rental_hourly_snapshot = round(old.fixed_cost / old.planned_hours, 2)
    where user_id = old.user_id
      and status = 'completed'
      and rental_hourly_snapshot is null
      and business_date >= old.starts_on
      and business_date < old.ends_before;
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.fl2_merge_saved_trip(p_trip_id text, p_job_id uuid, p_fare numeric, p_working_minutes numeric)
 RETURNS uuid LANGUAGE plpgsql SET search_path TO ''
AS $function$
declare
  owner_id uuid := auth.uid();
  payload jsonb;
  day date;
  target_id uuid;
begin
  select trip into strict payload from public.calc_trips
    where user_id = owner_id and trip_id = p_trip_id for update;

  select job_id into target_id from public.fl2_legacy_trip_links
    where user_id = owner_id and trip_id = p_trip_id;
  if target_id is not null then return target_id; end if;

  day := (payload->>'date')::date;
  if p_job_id is not null then
    select id into strict target_id from public.fl2_jobs
      where user_id = owner_id and id = p_job_id and business_date = day and status = 'completed';
  else
    if p_fare is null or p_fare < 0 or p_working_minutes < 0 then
      raise exception 'Enter the actual fare and any known working time';
    end if;
    insert into public.fl2_jobs (
      user_id, business_date, pickup, destination, status, fare, working_minutes, review_state, source, source_key
    ) values (
      owner_id, day, nullif(payload->>'from',''), nullif(payload->>'to',''), 'completed', p_fare,
      p_working_minutes, case when p_working_minutes is null then 'unverified' else 'confirmed' end,
      'legacy_calculator', p_trip_id
    ) returning id into target_id;
  end if;

  insert into public.fl2_legacy_trip_links(user_id, trip_id, job_id)
    values (owner_id, p_trip_id, target_id);
  return target_id;
end
$function$;

CREATE OR REPLACE FUNCTION public.fl2_save_actuals(p_job uuid, p_fare numeric, p_driving numeric, p_waiting numeric, p_drives uuid[], p_paid_on date, p_rate numeric, p_rental uuid, p_expected_status text)
 RETURNS void LANGUAGE plpgsql SET search_path TO ''
AS $function$
declare
  driver uuid := auth.uid();
  job public.fl2_jobs%rowtype;
begin
  select * into job from public.fl2_jobs
    where id = p_job and user_id = driver for update;
  if not found or job.status is distinct from p_expected_status
    or job.status not in ('quoted', 'scheduled', 'completed') then
    raise exception 'Refresh the job and try again.';
  end if;
  if p_fare is null or p_fare < 0 or p_driving is null or p_driving < 0
    or p_waiting is null or p_waiting < 0 or p_drives is null then
    raise exception 'Enter a valid fare and working time.';
  end if;
  if exists (
    select 1 from unnest(p_drives) as selected(id)
    where not exists (
      select 1 from public.fl2_segments as drive
      where drive.id = selected.id and drive.user_id = driver
        and drive.category <> 'personal' and drive.source in ('aximote', 'manual_car_trip')
    )
  ) then
    raise exception 'One or more selected drives are unavailable.';
  end if;

  update public.fl2_jobs set
    status = 'completed', fare = p_fare, driving_minutes = p_driving,
    waiting_minutes = p_waiting, working_minutes = p_driving + p_waiting,
    drive_ids = p_drives, review_state = 'confirmed',
    rental_hourly_snapshot = coalesce(job.rental_hourly_snapshot, p_rate),
    rental_id = coalesce(job.rental_id, p_rental)
    where id = p_job and user_id = driver;

  if p_paid_on is not null and p_fare > 0 and not exists (
    select 1 from public.fl2_payments where user_id = driver and job_id = p_job
  ) then
    insert into public.fl2_payments (user_id, job_id, received_on, amount, source, source_key)
      values (driver, p_job, p_paid_on, p_fare, 'job_actuals', p_job::text)
      on conflict (user_id, source, source_key) do nothing;
  end if;
end;
$function$;

CREATE TRIGGER fl2_check_rental_payment BEFORE INSERT OR UPDATE OF user_id, source, notes ON public.fl2_expenses FOR EACH ROW WHEN ((new.source = 'rental_payment'::text)) EXECUTE FUNCTION fl2_check_rental_payment();
CREATE TRIGGER fl2_preserve_rental_recovery BEFORE UPDATE OF starts_on, ends_before, fixed_cost, planned_hours ON public.fl2_rentals FOR EACH ROW EXECUTE FUNCTION fl2_preserve_rental_recovery();
