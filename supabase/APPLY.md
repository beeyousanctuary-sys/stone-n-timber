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
- `APP_ORIGIN` — set this to the published site URL after launch. If it is empty, or still a Bolt / webcontainer preview, email links use the browser's Origin header instead. The admin copy buttons use that same published origin when the server sends it, and `window.location.origin` otherwise. Optional matching client variable: `VITE_APP_ORIGIN`. Stripe webhook mail has no browser origin, so set `APP_ORIGIN` to the published URL before relying on those links. Client questions go to `stoneandtimbermarketplace@gmail.com`.
- `MAIL_FROM` — optional. Defaults to `Stone & Timber <onboarding@resend.dev>`.
- `MAIL_REPLY_TO` — optional reply address, for a future Stone & Timber mailbox.
- `RESEND_API_KEY` and `LEAD_NOTIFY_EMAIL` — already used for lead mail.
- `STRIPE_SECRET_KEY` — Stripe secret key for Checkout. If it is missing, the client sees “Deposit payments opening soon, we'll contact you”.
- `STRIPE_WEBHOOK_SECRET` — signing secret for the Stripe webhook endpoint `stripe-webhook`.

Stripe setup: create a Stripe account, add a CAD Checkout webhook for `checkout.session.completed` pointing at the `stripe-webhook` function, and set the two secrets. The partner 6% is recorded on the lead and billed outside the app.

No other migration.

## Fees, deposit policy, sources, and referrals

Apply `supabase/migrations/20261202193000_sources_partners_policy.sql`. It adds `leads.source`, referral partner columns, a `partners` table, and `policy_acceptances`. Row level security is on and forced. `anon` and `authenticated` have no grants, so they cannot read partners or policy acceptances. The edge functions write with the service role.

Redeploy `lead-workflow` and `submit-lead`. `lead-workflow` now prices the deposit and partner fee, records policy acceptance before checkout, and serves admin sources, partners, and referral links. `submit-lead` stores the landing source and the referring mason. `gemini-transform` and `stripe-webhook` do not need a redeploy for this change.

New secret: `IP_HASH_SALT`. Checkout stores a salted SHA-256 of the client IP, never the raw address. Set a long random value before taking deposits. Optional client `VITE_APP_ORIGIN` is already used for magic-link return URLs.

Credits are not applied yet. Every charge passes `availableCreditCents: 0`. The client fee stays 6%. A referred lead uses a 3% partner fee only when that lead's referring mason is the assigned mason and that mason's referral rate is on.

## Redeploy after indoor fireplaces and the trade split

Redeploy both `submit-lead` and `gemini-transform`. Indoor fireplaces are a separate project from the backyard, with their own prompt, and the lead email now lists stone work and timber work. Those subtotals live on the stored brief and in the material preferences. No new migration.
