-- Schedule the hourly deposit reminder without superuser database settings.
-- The function URL is this project. The shared secret is read from Vault
-- when the job runs, so it is not stored in cron.job.
--
-- Store the same value as the REMINDER_SECRET function secret, once:
--   select vault.create_secret('<REMINDER_SECRET>', 'deposit_reminder_secret');
-- Then run this migration. If that Vault secret is missing, this file does nothing.
-- Confirm the job:
--   select jobid, jobname, schedule, command from cron.job where jobname = 'deposit-reminder-hourly';

do $cron$
declare
  existing bigint;
  secret text;
begin
  begin
    select decrypted_secret into secret
    from vault.decrypted_secrets
    where name = 'deposit_reminder_secret'
    order by created_at desc
    limit 1;
  exception when others then
    raise notice 'deposit reminder cron skipped: %', sqlerrm;
    return;
  end;

  if secret is null or btrim(secret) = '' then
    raise notice 'deposit reminder cron skipped: vault secret deposit_reminder_secret is missing';
    return;
  end if;

  for existing in select jobid from cron.job where jobname = 'deposit-reminder-hourly'
  loop
    perform cron.unschedule(existing);
  end loop;

  perform cron.schedule(
    'deposit-reminder-hourly',
    '15 * * * *',
    $job$
    select net.http_post(
      url := 'https://khxlznvrdtrntyrxgxde.supabase.co/functions/v1/deposit-reminder',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-reminder-secret', (
          select decrypted_secret
          from vault.decrypted_secrets
          where name = 'deposit_reminder_secret'
          order by created_at desc
          limit 1
        )
      ),
      body := '{}'::jsonb
    );
    $job$
  );
end
$cron$;
