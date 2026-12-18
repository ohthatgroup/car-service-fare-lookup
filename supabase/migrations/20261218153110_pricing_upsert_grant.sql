-- A save in Settings > Pricing is an upsert, which sets every column it sends, id included; without update on id
-- the database refused it. Only the owner can write the row (policy owner_writes), and id stays 1 (its check).
grant update (id) on public.fl2_pricing to authenticated;
