-- One reminder per approved quote whose deposit is still unpaid after 48 hours.
-- Idempotent. No new table. The edge function deposit-reminder sends the email
-- and sets this column. A failed send clears it so the next run can try once.

alter table public.leads add column if not exists deposit_reminder_sent_at timestamptz;

comment on column public.leads.deposit_reminder_sent_at is
  'When the single client reminder for an unpaid approved quote was sent.';

-- Hourly schedule, only when pg_cron and pg_net are available and the owner
-- has set the two database settings. Re-running this migration replaces the job.
--
--   alter database postgres set app.deposit_reminder_url = 'https://<project>.supabase.co/functions/v1/deposit-reminder';
--   alter database postgres set app.deposit_reminder_secret = '<REMINDER_SECRET>';
--
-- The function checks x-reminder-secret and does not email the mason.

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
