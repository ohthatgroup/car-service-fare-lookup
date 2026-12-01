-- Each driver's own Aximote key, so drives sync for every account and not only the owner's.
-- One row per driver; only that driver can read, add, change or remove it. The app never reads the key back:
-- api/aximote.js reads it as the signed-in driver to fetch their drives.
-- Applied Dec 1, 2026 with the owner's yes, when driver accounts went live.
create table if not exists public.fl2_aximote_keys (
  user_id uuid primary key references auth.users (id) on delete cascade default auth.uid(),
  api_key text not null check (char_length(api_key) between 16 and 512),
  created_at timestamptz not null default now()
);

alter table public.fl2_aximote_keys enable row level security;

drop policy if exists owner_only on public.fl2_aximote_keys;
create policy owner_only on public.fl2_aximote_keys
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.fl2_aximote_keys from anon, authenticated;
grant select, insert, update, delete on public.fl2_aximote_keys to authenticated;
