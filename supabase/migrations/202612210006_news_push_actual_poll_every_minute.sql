-- Reduce Actual News notification latency.
-- Supabase pg_cron is the primary scheduler (minimum supported cadence: one minute).
-- Remove the old five-minute job before installing the one-minute dispatcher.
do $$
declare
  old_job record;
begin
  for old_job in
    select jobid from cron.job
    where jobname in ('ritelai-news-push-every-5m', 'ritelai-news-push-every-1m')
  loop
    perform cron.unschedule(old_job.jobid);
  end loop;

  perform cron.schedule(
    'ritelai-news-push-every-1m',
    '* * * * *',
    $job$
      select net.http_post(
        url := 'https://brfssdpplapefjmxnpft.supabase.co/functions/v1/news-push',
        headers := jsonb_build_object(
          'Content-Type','application/json',
          'apikey','eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJyZnNzZHBwbGFwZWZqbXhucGZ0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3MDA1MjMsImV4cCI6MjExMDI3NjUyM30.jCDxltJMX2FK7gN9Lk2uya7FGs8hAA8m583RttV3gfk',
          'x-cron-secret',(select decrypted_secret from vault.decrypted_secrets where name='ritelai_news_push_cron_secret' limit 1)
        ),
        body := '{"action":"dispatch"}'::jsonb,
        timeout_milliseconds := 35000
      ) as request_id;
    $job$
  );
end $$;
