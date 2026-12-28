-- Alerts by device (picked by the owner, Dec 28, 2026): each phone or tablet has its own name, its own switch and its
-- own kinds of alert, and a ride can have its own head-out alert. A device signed up before this stays signed up, with
-- every kind that was sent before still on.
alter table public.fl2_push_subscriptions
  add column if not exists name text,
  add column if not exists model text,
  add column if not exists alerts_on boolean not null default true,
  add column if not exists alerts jsonb not null default '{}'::jsonb,
  add column if not exists seen_at timestamptz not null default now(),
  add column if not exists not_paid_on date;
alter table public.fl2_push_subscriptions
  add constraint fl2_push_subscriptions_name_length check (char_length(name) between 1 and 40),
  add constraint fl2_push_subscriptions_model_length check (char_length(model) <= 20),
  add constraint fl2_push_subscriptions_alerts_object check (jsonb_typeof(alerts) = 'object');
update public.fl2_push_subscriptions set seen_at = created_at;

alter table public.fl2_rides
  add column if not exists alert_minutes smallint,
  add column if not exists no_leave_told_at timestamptz;
alter table public.fl2_rides
  add constraint fl2_rides_alert_minutes_range check (alert_minutes between -1 and 60);

-- A ride whose places or time changed is timed again, so a leave time still missing is worth a new alert.
create or replace function public.fl2_rides_retime() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.start_place is distinct from old.start_place or new.end_place is distinct from old.end_place
     or new.stops is distinct from old.stops or new.first_stop_at is distinct from old.first_stop_at then
    new.timed_at := null;
    new.alerted_at := null;
    new.no_leave_told_at := null;
  end if;
  if new.flight is distinct from old.flight or new.flight_departs_at is distinct from old.flight_departs_at then
    new.flight_state := null;
    new.flight_checked_at := null;
  end if;
  return new;
end $$;

comment on column public.fl2_push_subscriptions.name is 'What the driver calls the device. Null shows its model.';
comment on column public.fl2_push_subscriptions.model is 'iPhone, iPad, Android, Mac or PC, as the app sees it.';
comment on column public.fl2_push_subscriptions.alerts is 'Kinds of alert the driver switched, such as {"notPaid": true}. A kind left out keeps its default (kinds.ts in ride-alerts).';
comment on column public.fl2_push_subscriptions.not_paid_on is 'The day this device last got its Not paid alert.';
comment on column public.fl2_rides.alert_minutes is 'Head-out alert for this ride alone: minutes before leaving (0 to 60), or -1 for none. Null follows Settings > Alerts.';
comment on column public.fl2_rides.no_leave_told_at is 'When the No leave time alert went out, kept by the ride-alerts function. Do not set it.';
