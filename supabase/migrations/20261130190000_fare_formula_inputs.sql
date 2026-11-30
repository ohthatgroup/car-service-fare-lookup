-- A price worked out by the formula keeps what it was worked out from, so a rider's breakdown can show the sum:
-- Google Maps miles and 11 AM minutes, and tolls out and back. Sheet prices leave them empty.
-- Applied with the owner's yes, when the share-screen breakdown goes live.
alter table public.fares
  add column if not exists miles numeric check (miles is null or miles > 0),
  add column if not exists minutes numeric check (minutes is null or minutes > 0),
  add column if not exists tolls numeric check (tolls is null or tolls >= 0);
