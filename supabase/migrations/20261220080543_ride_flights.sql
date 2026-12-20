-- Airport pickups can carry the flight: its number ("DL 402") and when it's due out. The ride-alerts function follows
-- it on free data (adsb.lol, the FAA's airport status) from half an hour before it's due out, keeps where it stands in
-- flight_state, and moves the leave time when it lands late. Changing the flight starts its tracking over.
alter table public.fl2_rides
  add column if not exists flight text,
  add column if not exists flight_departs_at timestamptz,
  add column if not exists flight_state jsonb,
  add column if not exists flight_checked_at timestamptz;

alter table public.fl2_rides drop constraint if exists fl2_rides_flight_format;
alter table public.fl2_rides add constraint fl2_rides_flight_format
  check (flight is null or flight ~ '^[A-Z0-9]{2,3} [0-9]{1,4}[A-Z]?$');

create or replace function public.fl2_rides_retime() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.start_place is distinct from old.start_place or new.end_place is distinct from old.end_place
     or new.stops is distinct from old.stops or new.first_stop_at is distinct from old.first_stop_at then
    new.timed_at := null;
    new.alerted_at := null;
  end if;
  if new.flight is distinct from old.flight or new.flight_departs_at is distinct from old.flight_departs_at then
    new.flight_state := null;
    new.flight_checked_at := null;
  end if;
  return new;
end $$;

comment on column public.fl2_rides.flight is 'Flight to meet at the airport stop, airline code, a space, then the number: "DL 402". Null when none.';
comment on column public.fl2_rides.flight_departs_at is 'When the flight is due out, with its offset, e.g. 2026-12-19T22:30:00-05:00. Tracking starts half an hour before.';
comment on column public.fl2_rides.flight_state is 'Where the flight stands, kept by the ride-alerts function. Do not set it.';
comment on column public.fl2_rides.flight_checked_at is 'When the ride-alerts function last looked for the flight. Do not set it.';
