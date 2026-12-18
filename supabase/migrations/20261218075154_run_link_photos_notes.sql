-- A run link shows each stop's photo and note unless the run's driver switched them off in Settings > Sharing
-- (runLinkPhotos / runLinkNotes false in their calc_configs). Phones are never shown, as before.
-- Applied with the owner's word (Dec 18, 2026: picked Sharing in "All four").
create or replace function public.fl_get_delivery_link(p_code text)
 returns jsonb
 language sql
 stable security definer
 set search_path to ''
as $function$
  select jsonb_build_object(
    'name', run.name,
    'runDate', run.run_date,
    'finishedAt', run.finished_at,
    'stops', coalesce((
      select jsonb_agg(
        jsonb_build_object('n', stop->'n', 'label', stop->'label', 'packages', coalesce((
          select jsonb_agg(item - 'phone') from jsonb_array_elements(stop->'packages') as item
        ), '[]'::jsonb))
        order by (stop->>'n')::int)
      from jsonb_array_elements(run.plan->'stops') as stop
    ), '[]'::jsonb),
    'marks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'packageId', mark.package_id, 'status', mark.status, 'reason', mark.reason,
        'note', case when coalesce((cfg.config->>'runLinkNotes')::boolean, true) then mark.note end,
        'markedAt', mark.marked_at,
        'photo', case when coalesce((cfg.config->>'runLinkPhotos')::boolean, true) then mark.photo end))
      from public.fl2_delivery_marks as mark where mark.run_id = run.id
    ), '[]'::jsonb)
  )
  from public.fl2_delivery_links as link
  join public.fl2_delivery_runs as run on run.id = link.run_id
  left join public.calc_configs as cfg on cfg.user_id = run.user_id
  where p_code ~ '^[a-f0-9]{32}$' and link.code = p_code;
$function$;
