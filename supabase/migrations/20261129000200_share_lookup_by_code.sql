-- Share rows from the old app (6-character codes, public_fare null) can be read by anyone who lists the table, and
-- some hold a month's revenue and take-home. After this, a row is read only by its exact code, through
-- fl_get_share, the same way fl_get_public_fare already serves the new 32-character fare cards.
-- NOT APPLIED. Apply together with the switch to the new app: the old index.html reads shares directly.
-- api/quote.js already tries fl_get_share first and falls back to the direct read while this isn't applied.

create or replace function public.fl_get_share(p_code text)
returns setof public.shares
language sql stable security definer set search_path = '' as $$
  select * from public.shares as share
  where p_code ~ '^[a-z0-9]{4,12}$' and share.code = p_code and share.public_fare is null;
$$;

revoke execute on function public.fl_get_share(text) from public;
grant execute on function public.fl_get_share(text) to anon, authenticated;

drop policy if exists "shares read" on public.shares;
