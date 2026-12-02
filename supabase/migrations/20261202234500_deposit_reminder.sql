-- One reminder per approved quote whose deposit is still unpaid after 48 hours.
-- Idempotent. No new table. The edge function deposit-reminder sends the email
-- and sets this column. A failed send clears it so the next run can try once.

alter table public.leads add column if not exists deposit_reminder_sent_at timestamptz;

comment on column public.leads.deposit_reminder_sent_at is
  'When the single client reminder for an unpaid approved quote was sent.';

-- The hourly job is scheduled by 20261203010000_deposit_reminder_cron.sql.
-- Do not use alter database for the URL or secret: Bolt's postgres role is
-- not a superuser and that statement fails with 42501.

do $cron$
declare
  job_name text := 'deposit-reminder-hourly';
  target text;
  secret text;
  command text;
begin
  begin
    create extension if not exists pg_cron with schema extensions;
    create extension if not exists pg_net with schema extensions;
  exception when others then
    raise notice 'deposit reminder cron skipped: %', sqlerrm;
    return;
  end;

  begin
    target := nullif(current_setting('app.deposit_reminder_url', true), '');
    secret := nullif(current_setting('app.deposit_reminder_secret', true), '');
  exception when others then
    target := null;
    secret := null;
  end;

  if target is null or secret is null then
    raise notice 'deposit reminder cron is waiting for app.deposit_reminder_url and app.deposit_reminder_secret';
    return;
  end if;

  if exists (select 1 from cron.job where jobname = job_name) then
    perform cron.unschedule(job_name);
  end if;

  command := format(
    $job$select net.http_post(url := %L, headers := jsonb_build_object('Content-Type', 'application/json', 'x-reminder-secret', %L), body := '{}'::jsonb);$job$,
    target,
    secret
  );
  perform cron.schedule(job_name, '15 * * * *', command);
exception when others then
  raise notice 'deposit reminder cron was not scheduled: %', sqlerrm;
end
$cron$;
