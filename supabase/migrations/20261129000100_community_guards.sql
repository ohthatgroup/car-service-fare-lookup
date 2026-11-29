-- Light guards for community prices and votes. The owner's decision: keep voting with no sign-in,
-- with one vote per phone, a rate limit, and the owner able to undo a change.
-- NOT APPLIED. Changing the live database waits for the owner's yes.

-- An applied change keeps the price it replaced, so the owner can put it back.
alter table public.proposals
  add column if not exists old_price text,
  add column if not exists old_round_trip text,
  add column if not exists applied_at timestamptz,
  add column if not exists undone_at timestamptz;

-- At most 10 new community prices and suggestions an hour, across everyone.
create or replace function public.fl_community_rate_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'fares' and new.origin is distinct from 'community' then
    return new;
  end if;
  if (select count(*) from public.fares where origin = 'community' and created_at > now() - interval '1 hour')
     + (select count(*) from public.proposals where created_at > now() - interval '1 hour') >= 10 then
    raise exception 'too many community changes; try again later';
  end if;
  return new;
end;
$$;

drop trigger if exists fl_fares_rate_limit on public.fares;
create trigger fl_fares_rate_limit before insert on public.fares
  for each row execute function public.fl_community_rate_limit();
drop trigger if exists fl_proposals_rate_limit on public.proposals;
create trigger fl_proposals_rate_limit before insert on public.proposals
  for each row execute function public.fl_community_rate_limit();

-- cast_vote as before (one vote per phone per change, net 10 applies), plus: the phone id must look like
-- the app's, a phone casts at most 30 votes an hour, and the replaced price is kept.
create or replace function public.cast_vote(p_proposal_id bigint, p_voter_id text, p_value integer)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_net int;
  v_status text;
  v_fare bigint;
  v_price text;
  v_rt text;
begin
  if p_voter_id is null or p_voter_id !~ '^v-[a-z0-9]{8,40}$' then
    raise exception 'invalid voter';
  end if;
  select status, fare_id, new_price, new_round_trip into v_status, v_fare, v_price, v_rt
    from public.proposals where id = p_proposal_id;
  if v_status is null then raise exception 'proposal not found'; end if;
  if v_status <> 'open' then
    select votes into v_net from public.proposals where id = p_proposal_id;
    return v_net;
  end if;
  if p_value <> 0 and (select count(*) from public.votes
      where voter_id = p_voter_id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'too many votes from this phone; try again later';
  end if;
  if p_value = 0 then
    delete from public.votes where proposal_id = p_proposal_id and voter_id = p_voter_id;
  elsif p_value in (1, -1) then
    insert into public.votes (proposal_id, voter_id, value) values (p_proposal_id, p_voter_id, p_value)
      on conflict (proposal_id, voter_id) do update set value = excluded.value, created_at = now();
  else
    raise exception 'invalid vote value';
  end if;
  select coalesce(sum(value), 0) into v_net from public.votes where proposal_id = p_proposal_id;
  update public.proposals set votes = v_net where id = p_proposal_id;
  if v_net >= 10 then
    update public.proposals p set old_price = f.price, old_round_trip = f.round_trip, status = 'applied', applied_at = now()
      from public.fares f where p.id = p_proposal_id and f.id = v_fare;
    update public.fares set price = v_price, round_trip = coalesce(v_rt, round_trip) where id = v_fare;
  end if;
  return v_net;
end;
$$;

-- The owner undoes a community change: removes a community price, closes an open vote, or puts back the
-- price an applied change replaced.
create or replace function public.fl_undo_community(p_kind text, p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is distinct from '5ef9a6f2-14c6-4325-a934-e98e20110fa7'::uuid then
    raise exception 'owner only';
  end if;
  if p_kind = 'fare' then
    delete from public.fares where id = p_id and origin = 'community';
  elsif p_kind = 'proposal' then
    update public.fares f set price = p.old_price, round_trip = p.old_round_trip
      from public.proposals p
      where p.id = p_id and p.status = 'applied' and p.old_price is not null and f.id = p.fare_id;
    update public.proposals
      set status = case when status = 'applied' then 'undone' else 'rejected' end, undone_at = now()
      where id = p_id and status in ('open', 'applied');
  else
    raise exception 'unknown change';
  end if;
end;
$$;

revoke execute on function public.fl_undo_community(text, bigint) from public, anon;
grant execute on function public.fl_undo_community(text, bigint) to authenticated;
