-- Quotes for any two places: the directions function keeps each route's miles, minutes and tolls here, so a route
-- asked again costs nothing, and counts new routes per phone (hashed address only) to cap Google use.
-- Only the service role (the function) reads or writes these. Applied with the owner's word (Dec 15, 2026: "Start it").
create table if not exists public.fl2_directions (
  route text primary key check (char_length(route) <= 520),
  miles numeric(8,1) not null check (miles >= 0),
  minutes integer not null check (minutes >= 0),
  tolls numeric(8,2) check (tolls is null or tolls >= 0),
  source text not null check (source in ('google', 'free')),
  made_at timestamptz not null default now()
);
alter table public.fl2_directions enable row level security;
revoke all on public.fl2_directions from anon, authenticated;

create table if not exists public.fl2_direction_asks (
  asker text not null check (char_length(asker) = 64),
  asked_at timestamptz not null default now()
);
create index if not exists fl2_direction_asks_by_asker on public.fl2_direction_asks (asker, asked_at);
alter table public.fl2_direction_asks enable row level security;
revoke all on public.fl2_direction_asks from anon, authenticated;
