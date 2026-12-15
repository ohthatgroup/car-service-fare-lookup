-- Head-out alerts go out from the ride-alerts function, which this asks once a minute.
-- The key in the header is the public anon key the app ships with. Applied with the owner's yes (Dec 15, 2026: "Build it").
create extension if not exists pg_net;
create extension if not exists pg_cron;
select cron.schedule(
  'ride-alerts',
  '* * * * *',
  $$ select net.http_post(
       url := 'https://axmamofelrnewhbtkwlu.supabase.co/functions/v1/ride-alerts',
       headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF4bWFtb2ZlbHJuZXdoYnRrd2x1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQzNjY3MzIsImV4cCI6MjEwOTk0MjczMn0.k7eq_pGtEsC9I7nv5AWQ9lk1AhsfmbxH4jrAMXXdsH4'),
       body := '{}'::jsonb,
       timeout_milliseconds := 20000
     ) $$
);
