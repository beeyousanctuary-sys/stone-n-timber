-- When the mason agrees to the partner terms on the quote form.
-- Idempotent. No new table.

alter table public.leads add column if not exists quote_terms_accepted_at timestamptz;
