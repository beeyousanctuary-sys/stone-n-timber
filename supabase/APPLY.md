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

## Redeploy after indoor fireplaces and the trade split

Redeploy both `submit-lead` and `gemini-transform`. Indoor fireplaces are a separate project from the backyard, with their own prompt, and the lead email now lists stone work and timber work. Those subtotals live on the stored brief and in the material preferences. No new migration.
