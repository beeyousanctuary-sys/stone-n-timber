-- Mason company contact collected on the quote, and a link the admin
-- forwards after the deposit. Idempotent. No new table.
-- The connect token is not the client project link.

alter table public.leads add column if not exists tradesperson_company text;
alter table public.leads add column if not exists tradesperson_email text;
alter table public.leads add column if not exists tradesperson_address text;
alter table public.leads add column if not exists mason_connect_token uuid default gen_random_uuid();

update public.leads set mason_connect_token = gen_random_uuid() where mason_connect_token is null;

create unique index if not exists leads_mason_connect_token_uidx on public.leads (mason_connect_token);
