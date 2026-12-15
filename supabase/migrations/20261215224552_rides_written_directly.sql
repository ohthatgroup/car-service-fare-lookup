-- Rides can be written straight into fl2_rides (the owner's ChatGPT has Supabase access), so the key and the
-- by-key function are no longer needed. A row inserted without a signed-in user belongs to the owner; stops must be
-- plain text; and changing a ride's places or first stop time has it worked out again within a minute.
-- Applied with the owner's word (Dec 15, 2026: "You dont need a chatgpt key it has access to supabase").
drop function if exists public.fl2_add_ride_by_key(text, jsonb);
drop table if exists public.fl2_ride_keys;

alter table public.fl2_rides
  alter column user_id set default coalesce(auth.uid(), '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid);

alter table public.fl2_rides drop constraint if exists fl2_rides_stops_text;
alter table public.fl2_rides add constraint fl2_rides_stops_text
  check (not jsonb_path_exists(stops, '$[*] ? (@.type() != "string")'));

create or replace function public.fl2_rides_retime() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.start_place is distinct from old.start_place or new.end_place is distinct from old.end_place
     or new.stops is distinct from old.stops or new.first_stop_at is distinct from old.first_stop_at then
    new.timed_at := null;
    new.alerted_at := null;
  end if;
  return new;
end $$;

drop trigger if exists fl2_rides_retime on public.fl2_rides;
create trigger fl2_rides_retime before update on public.fl2_rides
  for each row execute function public.fl2_rides_retime();

comment on table public.fl2_rides is 'Rides planned ahead, shown in Routes. To add one: insert ride_date, first_stop_at, start_place, stops, end_place, and optionally customer and fare. user_id fills itself in. Leave time, legs and tolls are worked out within a minute; do not set them.';
comment on column public.fl2_rides.ride_date is 'Day of the ride, YYYY-MM-DD, New York time.';
comment on column public.fl2_rides.first_stop_at is 'When the driver must reach the first stop (or the end if there are no stops). Give it with the New York offset, e.g. 2026-12-17T14:55:00-05:00.';
comment on column public.fl2_rides.start_place is 'Where the driver sets out from: a full street address.';
comment on column public.fl2_rides.stops is 'JSON array of full street addresses in order, e.g. ["12 Lee Ave, Brooklyn, NY"]. Text only. [] for none.';
comment on column public.fl2_rides.end_place is 'Where the ride ends; for a return trip, where it returns to.';
comment on column public.fl2_rides.fare is 'Fare in dollars, if known.';
comment on column public.fl2_rides.source is 'Who added it: manual from the app, chatgpt when ChatGPT adds it.';
comment on column public.fl2_rides.source_key is 'Optional id of the message the ride came from, so the same ride is not added twice (unique per user and source).';
comment on column public.fl2_rides.status is 'upcoming until finished in the app (done) or deleted (cancelled).';
