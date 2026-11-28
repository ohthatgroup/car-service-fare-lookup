create extension if not exists btree_gist with schema extensions;

alter table public.fl2_rentals
  add column vehicle_name text check (char_length(btrim(vehicle_name)) between 1 and 80),
  add column repayment_required boolean not null default true,
  add constraint fl2_rentals_no_overlapping_periods exclude using gist (
    user_id extensions.gist_uuid_ops with =,
    daterange(starts_on, ends_before, '[)') with &&
  );

alter table public.fl2_rentals alter column repayment_required set default false;

create function public.fl2_preserve_rental_recovery()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.starts_on, new.ends_before, new.fixed_cost, new.planned_hours)
    is distinct from (old.starts_on, old.ends_before, old.fixed_cost, old.planned_hours)
  then
    update public.fl2_jobs
    set rental_hourly_snapshot = round(old.fixed_cost / old.planned_hours, 2)
    where user_id = old.user_id
      and status = 'completed'
      and rental_hourly_snapshot is null
      and business_date >= old.starts_on
      and business_date < old.ends_before;
  end if;
  return new;
end;
$$;

create trigger fl2_preserve_rental_recovery
before update of starts_on, ends_before, fixed_cost, planned_hours on public.fl2_rentals
for each row execute function public.fl2_preserve_rental_recovery();

create function public.fl2_check_rental_payment()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform 1
  from public.fl2_rentals
  where user_id = new.user_id
    and id::text = new.notes
    and repayment_required
  for share;
  if not found then
    raise exception 'This rental does not accept repayments.' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger fl2_check_rental_payment
before insert or update of user_id, source, notes on public.fl2_expenses
for each row when (new.source = 'rental_payment')
execute function public.fl2_check_rental_payment();
