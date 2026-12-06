-- Report links: a driver shares a frozen copy of a report (the whole report, as the PDF shows it) with whoever they
-- choose, often the person they pay for the car. The copy is made on the phone and saved here under an unguessable
-- 32-character code. Only the driver who made it can list or remove it; anyone with the code can read that one copy,
-- through fl_get_report_share, and nothing else. A link works until its driver turns it off (the row is deleted).
-- Applied Dec 6, 2026 with the owner's yes, when report links went live.
create table if not exists public.fl2_report_shares (
  code text primary key check (code ~ '^[a-f0-9]{32}$'),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  title text not null check (char_length(title) between 1 and 120),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 1000000),
  created_at timestamptz not null default now()
);

create index if not exists fl2_report_shares_user_id on public.fl2_report_shares (user_id, created_at desc);

alter table public.fl2_report_shares enable row level security;

drop policy if exists owner_only on public.fl2_report_shares;
create policy owner_only on public.fl2_report_shares
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- A link is made and turned off, never changed.
revoke all on public.fl2_report_shares from anon, authenticated;
grant select, insert, delete on public.fl2_report_shares to authenticated;

create or replace function public.fl_get_report_share(p_code text)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select share.snapshot from public.fl2_report_shares as share
  where p_code ~ '^[a-f0-9]{32}$' and share.code = p_code;
$$;

revoke execute on function public.fl_get_report_share(text) from public;
grant execute on function public.fl_get_report_share(text) to anon, authenticated;
