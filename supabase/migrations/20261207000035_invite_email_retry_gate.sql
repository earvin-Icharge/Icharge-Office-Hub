-- 1.0.6 follow-up: the database only called the app's delivery route for invite emails that had never failed
-- (error is null), so the route's "try a failed invite email again every hour for 14 days" never ran by itself.
-- The gate now uses the same rule as the route (src/app/api/cron/deliver/route.ts): not sent, under 336 tries,
-- and never tried or last tried more than one hour ago.
create or replace function public.call_app_delivery()
returns void language plpgsql security definer set search_path = '' as $$
declare v_secret text; v_url text;
begin
  select value into v_secret from public.app_secrets where key = 'cron_secret';
  v_url := public.setting('app_url') #>> '{}';
  if v_secret is null or v_url is null then return; end if;
  if not exists (select 1 from public.notifications where delivered_at is null)
     and not exists (select 1 from public.outbound_emails
                     where sent_at is null and tries < 336
                       and (last_try_at is null or last_try_at < now() - interval '1 hour')) then return; end if;
  perform net.http_post(url := v_url || '/api/cron/deliver', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret), body := '{}'::jsonb);
end;
$$;
