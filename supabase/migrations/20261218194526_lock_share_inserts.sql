-- Fare links: anyone can still save one, but only in the app's own shape: a 32-letter code and the fare as the app
-- shares it, with the old app's columns left empty. Old links already saved keep working; they are read, not written.
-- (Community prices are already closed to new rows: fares has no insert policy since prices moved to My price.)
-- Applied with the owner's word (Dec 18, 2026: "Do all in sequence").
drop policy if exists "shares add" on public.shares;
create policy "shares add" on public.shares
  for insert to anon, authenticated
  with check (
    code ~ '^[0-9a-f]{32}$'
    and public_fare is not null and jsonb_typeof(public_fare) = 'object'
    and fare_id is null and grid is null and trip is null and minivan = false and airport = false
    and wait_amount is null and wait_unit is null and wait_hours is null and addons = '[]'::jsonb
    and custom_price is null and calc_fare is null and calc_route is null and calc_roundtrip = false
    and snap_month is null and snap_revenue is null and snap_expenses is null and snap_takehome is null
    and snap_hours is null and snap_recovered is null and calc_miles is null and calc_hours is null
    and calc_wait_hours is null and calc_tolls is null and calc_parking is null and calc_adjusted is null
    and calc_return_miles is null and calc_return_hours is null and calc_return_tolls is null
  );
