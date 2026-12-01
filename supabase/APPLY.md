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
