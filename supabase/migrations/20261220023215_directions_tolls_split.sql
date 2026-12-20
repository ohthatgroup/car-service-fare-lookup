-- A kept drive's tolls split into the trip's own (out) and the drive back's, so Your rate counts each where it
-- belongs. tolls stays the two together, as the price list counts them. Drives kept before this have neither and
-- are asked again on the next Get price. Applied for the owner's ask (Dec 20, 2026: Your rate tolls $30.96 vs ~$7.46).
alter table public.fl2_directions
  add column if not exists tolls_out numeric(8,2) check (tolls_out is null or tolls_out >= 0),
  add column if not exists tolls_back numeric(8,2) check (tolls_back is null or tolls_back >= 0);
