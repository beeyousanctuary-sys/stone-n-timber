# Owner setup (project `hrysmscsnkfqekyotlja`)

These files are ready to apply. This MCP cannot reach the Bolt database, so do this in the Supabase / Bolt dashboard.

1. **Rotate the Gemini key** that was previously hardcoded in the image function, then set the Edge Function secret `GEMINI_API_KEY` to the new value (or the working key from Bolt `.env` if it was never the leaked one).
2. Create a free [Resend](https://resend.com) account, verify the account, and set Edge Function secret `RESEND_API_KEY`. Until a domain is verified, mail sends from `onboarding@resend.dev` (Resend may only deliver to the Resend account’s own inbox).
3. Optional secret: `LEAD_NOTIFY_EMAIL` — defaults to `rockstarmasonryltd@gmail.com`.
4. Apply `supabase/migrations/20261130233000_leads.sql` in the SQL editor.
5. Deploy functions `gemini-transform` and `submit-lead` (`verify_jwt` is on for both).
6. Auth URL configuration: Site URL = the published app origin. Redirect URLs should include that origin and `https://<origin>/trades`.
7. Sign in once at `/trades` with `rockstarmasonryltd@gmail.com`. If the trades desk still says you are not staff, run:
   `select public.grant_staff_role('rockstarmasonryltd@gmail.com', 'admin');`
   then sign out and back in so the JWT picks up `app_metadata.role`.
8. Keep `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Bolt’s `.env`. Do not put Gemini or Resend keys in `VITE_` variables.

## Redeploy after the pricing and scope update

Redeploy the `gemini-transform` edge function. It now builds the design prompt from the square footage, timber accents, estimate range, and the homeowner's notes. Until that function is redeployed, a design can still be prepared from the prompt the app sends, but the live function is the one that should own the wording. No database migration is required for this change. The 6% client and 6% partner fees are unchanged.

## Redeploy after the palette update

Redeploy `gemini-transform` again. The prompt now lists every stone project with its size and colour, and it asks for a pergola or gazebo to stand on the new stone. Palette, comfortable budget, and per-project sizes are stored on the lead brief. No new migration.

## Redeploy after the lead-email and lawn update

Redeploy both `submit-lead` and `gemini-transform`. `submit-lead` now stores and emails only the material fields for the jobs the homeowner chose. `gemini-transform` now tidies bare dirt into a mown lawn without moving the stone. No new migration.

## Redeploy after the brief filter

Redeploy `submit-lead` again. The stored brief now matches the craft the homeowner chose, keeps the selected timber accent with its wood, and drops lengths and counts for accents they did not pick. The notification email is built only from those filtered labels. No new migration. `gemini-transform` does not need another deploy for this change.

## Quote, deposit, and indoor fireplace detail

Apply `supabase/migrations/20261202161500_quote_flow.sql` in the SQL editor. It adds quote and project tokens, assignment, quote, and deposit columns. Row level security stays closed: the edge functions use the service role, and there is no public read of `leads`.

Redeploy `submit-lead`, and deploy `lead-workflow` and `stripe-webhook`. `stripe-webhook` must be deployed with JWT verification off (`verify_jwt = false` in `supabase/config.toml`) because Stripe calls it directly. Redeploy `gemini-transform` so the indoor coverage prompt and the darker colour lock are live.

Secrets:

- `ADMIN_EMAILS` — comma-separated admin addresses. If it is empty, a signed-in user with `app_metadata.role = admin` is accepted.
- `APP_ORIGIN` — set this Supabase secret to `https://stoneandtimbermarketplace.bolt.host`. If it is empty, email links use the browser's Origin header when that header is a real site, and otherwise `https://stoneandtimbermarketplace.bolt.host`. If `APP_ORIGIN` or `SITE_URL` is still `https://beeyousanctuary-sys-m4h6.bolt.host`, the functions ignore it and use the new host. Optional matching client variable: `VITE_APP_ORIGIN` with the same published URL. Stripe success and cancel URLs, client project links, admin links, and mason-connect links are built from that origin. Also set the Supabase Auth Site URL and redirect allow list to `https://stoneandtimbermarketplace.bolt.host`. Client questions go to `stoneandtimbermarketplace@gmail.com`.
- `MAIL_FROM` — leave empty until a domain is verified. Client emails then go to `ADMIN_EMAILS` as a ready-to-forward copy (`Forward to client: …`). Set it to `Stone & Timber <hello@yourdomain>` once Resend has verified the domain, and those emails go straight to the client. Admin notices still send from `onboarding@resend.dev` when this is empty.
- `MAIL_REPLY_TO` — optional reply address, for a future Stone & Timber mailbox.
- `RESEND_API_KEY` and `LEAD_NOTIFY_EMAIL` — already used for lead mail.
- `STRIPE_SECRET_KEY` — Stripe secret key for Checkout. If it is missing, the client sees “Deposit payments opening soon, we'll contact you”.
- `STRIPE_WEBHOOK_SECRET` — signing secret for the Stripe webhook endpoint `stripe-webhook`.

Stripe setup: create a Stripe account, add a CAD Checkout webhook for `checkout.session.completed` pointing at the `stripe-webhook` function, and set the two secrets. The partner 6% is recorded on the lead and billed outside the app.

No other migration.

## Client project mail and the 48-hour deposit reminder

Apply `supabase/migrations/20261202234500_deposit_reminder.sql`. It adds `deposit_reminder_sent_at`.

`pg_cron` and `pg_net` are already enabled. Deploy `deposit-reminder` with JWT verification off and set its function secret `REMINDER_SECRET`. Do not run `alter database postgres set app.deposit_reminder_url`: Bolt's database role is not a superuser, and that statement fails with `42501`.

Store the same secret in Vault, then apply `supabase/migrations/20261203010000_deposit_reminder_cron.sql`. The migration calls `https://khxlznvrdtrntyrxgxde.supabase.co/functions/v1/deposit-reminder` hourly with header `x-reminder-secret`. The job reads the secret from Vault when it runs. If that Vault secret is missing, the migration does nothing.

```sql
select vault.create_secret('<REMINDER_SECRET>', 'deposit_reminder_secret');
```

Confirm the job after the migration:

```sql
select jobid, jobname, schedule, command from cron.job where jobname = 'deposit-reminder-hourly';
```

Redeploy `submit-lead`, `lead-workflow`, and `stripe-webhook`. Republish the client. `gemini-transform` is unchanged. `APP_ORIGIN` must be the published site so the reminder link is right.

## Redeploy after indoor fireplaces and the trade split

Redeploy both `submit-lead` and `gemini-transform`. Indoor fireplaces are a separate project from the backyard, with their own prompt, and the lead email now lists stone work and timber work. Those subtotals live on the stored brief and in the material preferences. No new migration.

## Split masonry and timber bids, and the project deposit wording

Apply this in the SQL editor. It only adds columns and indexes. It does not drop anything, and it does not change the 6% client deposit or the 6% partner fee (3% partner fee when the mason referred the client). There is still no stored referral flag, so Checkout keeps charging 6% of the trade quotes. That charge is the same number the client sees as the project deposit: project total minus the quotes.

```sql
alter table public.leads add column if not exists carpenter_quote_token uuid default gen_random_uuid();
alter table public.leads add column if not exists carpenter_connect_token uuid default gen_random_uuid();
alter table public.leads add column if not exists mason_covers_timber boolean;
alter table public.leads add column if not exists carpenter_quote_cents integer;
alter table public.leads add column if not exists carpenter_company text;
alter table public.leads add column if not exists carpenter_contact_email text;
alter table public.leads add column if not exists carpenter_phone text;
alter table public.leads add column if not exists carpenter_address text;
alter table public.leads add column if not exists carpenter_notes text;
alter table public.leads add column if not exists carpenter_start_date date;
alter table public.leads add column if not exists carpenter_quoted_at timestamptz;
alter table public.leads add column if not exists carpenter_terms_accepted_at timestamptz;

update public.leads set carpenter_quote_token = gen_random_uuid() where carpenter_quote_token is null;
update public.leads set carpenter_connect_token = gen_random_uuid() where carpenter_connect_token is null;

create unique index if not exists leads_carpenter_quote_token_uidx on public.leads (carpenter_quote_token);
create unique index if not exists leads_carpenter_connect_token_uidx on public.leads (carpenter_connect_token);

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'leads_carpenter_quote_cents_nonneg'
      and conrelid = 'public.leads'::regclass
  ) then
    alter table public.leads
      add constraint leads_carpenter_quote_cents_nonneg
      check (carpenter_quote_cents is null or carpenter_quote_cents >= 0);
  end if;
end $$;
```

The full file is `supabase/migrations/20261203193000_split_trade_bids.sql`. Row level security on `leads` stays enabled and forced. No new policies and no grants to `anon` or `authenticated`.

Redeploy `lead-workflow`, `stripe-webhook`, `submit-lead`, and `deposit-reminder`. Republish the client. `gemini-transform` is unchanged.

Stone-only jobs stay one mason quote. On a harmonized job, the mason says whether they can build the timber. If not, copy the carpenter quote link from the admin page. Bids can arrive in either order. The client sees no prices until you approve the package, and the project deposit is charged once on the full package. After it is paid, forward each connected link to that tradesperson. Those links are not the client project link.

## Redeploy after the pathway layout and the design check

Redeploy `gemini-transform` only. The function now draws a pathway as its own walk, checks that every scoped piece is present, and redraws up to twice when the check names what is wrong. No new migration. `submit-lead`, `lead-workflow`, and `stripe-webhook` do not need another deploy.

## Walkthrough requests without a photo

Apply `supabase/migrations/20270101220000_optional_lead_photo.sql` in the SQL editor. It drops the before-photo requirement so a homeowner can request a site walkthrough after picking a project and colour. Then redeploy `submit-lead`. Design briefs that include a photo still store that photo. `gemini-transform` does not need another deploy.

## Builder profiles (Rockstar Masonry)

Apply `supabase/migrations/20261209120000_builders.sql` in the SQL editor first. It adds `public.builders` (public profile fields), `public.builder_private` (phone and email, admin only) and `leads.builder_id`. Both tables have RLS forced, no policies and no grants to `anon` or `authenticated`. Only the `lead-workflow` edge function reads them, with the service role. The migration seeds only the public fields of the first builder.

**Private contact is not in this repo.** The repo is public, so the migration holds no phone or email. Add them once in the SQL editor:

```sql
insert into public.builder_private (builder_id, phone, email)
values ('rockstar-masonry', '<phone>', '<email>')
on conflict (builder_id) do update set phone = excluded.phone, email = excluded.email, updated_at = now();
```

Then redeploy `lead-workflow` with JWT verification ON. No other function changes. To add another builder later, insert a row into `public.builders` (and its contact into `public.builder_private`), and add its image files under `public/builders/<id>/`.

Phone and email reach only a signed-in admin: the Assigned builder box on the quote page and the admin lead page. The client project page gets the public fields only.
