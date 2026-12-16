-- The route's line as Google draws it (encoded polyline), so a quote can show its route on a map.
-- Applied with the owner's ask (Dec 16, 2026: "Add a view map button").
alter table public.fl2_directions add column if not exists polyline text check (polyline is null or char_length(polyline) <= 200000);
