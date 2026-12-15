-- A ride's drive, worked out from its places: when to leave to reach the first stop on time, each leg's minutes and miles,
-- the tolls when known, and when this was worked out. Applied with the owner's yes (Dec 15, 2026: "Build it").
alter table public.fl2_rides
  add column if not exists leave_at timestamptz,
  add column if not exists legs jsonb check (legs is null or (jsonb_typeof(legs) = 'array' and octet_length(legs::text) <= 20000)),
  add column if not exists tolls numeric(10,2) check (tolls is null or tolls >= 0),
  add column if not exists traffic boolean not null default false,
  add column if not exists timed_at timestamptz;
