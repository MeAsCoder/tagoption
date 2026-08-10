
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- Remove old job if present
do $$ begin
  perform cron.unschedule('telegram-bot-poll');
exception when others then null;
end $$;

select cron.schedule(
  'telegram-bot-poll',
  '* * * * *',
  $$
  select net.http_post(
    url := 'https://tagoptions.lovable.app/api/public/telegram-poll',
    headers := '{"Content-Type": "application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 28000
  );
  $$
);
