-- Split masonry and carpenter quotes for harmonized jobs with timber.
-- Additive only: new columns, defaults, and unique token indexes.
-- No drops. Existing stone-only quotes are unchanged (mason_covers_timber stays null).
-- RLS on public.leads stays enabled and forced. No new policies and no grants
-- to anon or authenticated. Edge functions read these tokens with the service role.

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

comment on column public.leads.mason_covers_timber is
  'Null until the mason answers. True: one quote covers the timber. False: the mason prices stone only and a carpenter quote is required.';
comment on column public.leads.carpenter_quote_token is
  'Token for the timber-only carpenter quote page. Not the client project link.';
comment on column public.leads.carpenter_connect_token is
  'Token the admin forwards to the carpenter after the project deposit. Not the client project link.';
