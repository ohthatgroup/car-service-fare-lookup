-- Head-out alerts: each phone a driver turns alerts on for, the app's own push keys (service role only),
-- and when a ride's alert went out. Applied with the owner's yes (Dec 15, 2026: "Build it", "Try again").
create table if not exists public.fl2_push_subscriptions (
  endpoint text primary key check (char_length(endpoint) between 10 and 1000 and endpoint like 'https://%'),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  p256dh text not null check (char_length(p256dh) <= 200),
  auth text not null check (char_length(auth) <= 100),
  created_at timestamptz not null default now()
);
create index if not exists fl2_push_subscriptions_user on public.fl2_push_subscriptions (user_id);
alter table public.fl2_push_subscriptions enable row level security;
drop policy if exists owner_only on public.fl2_push_subscriptions;
create policy owner_only on public.fl2_push_subscriptions
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
revoke all on public.fl2_push_subscriptions from anon, authenticated;
grant select, insert, update, delete on public.fl2_push_subscriptions to authenticated;

-- Read and written by the alert function alone (service role); no one signed in can see it.
create table if not exists public.fl2_push_keys (
  id smallint primary key check (id = 1),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
alter table public.fl2_push_keys enable row level security;
revoke all on public.fl2_push_keys from anon, authenticated;

alter table public.fl2_rides add column if not exists alerted_at timestamptz;
create index if not exists fl2_rides_due on public.fl2_rides (leave_at) where status = 'upcoming' and alerted_at is null;
