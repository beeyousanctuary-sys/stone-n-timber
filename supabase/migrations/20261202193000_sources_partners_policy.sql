-- Source attribution, builder referral partners, and deposit-policy acceptances.
-- Idempotent. Service role writes. Anon and authenticated cannot read these tables.

alter table public.leads add column if not exists source jsonb not null default '{}'::jsonb;
alter table public.leads add column if not exists referred_by_partner_id uuid;
alter table public.leads add column if not exists assigned_partner_id uuid;

create table if not exists public.partners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  phone text,
  referral_slug text not null,
  referral_rate_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  constraint partners_name_len check (char_length(btrim(name)) between 2 and 120),
  constraint partners_slug_format check (referral_slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  constraint partners_email_format check (email ~* '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$'),
  constraint partners_phone_len check (phone is null or char_length(btrim(phone)) <= 40)
);

create unique index if not exists partners_referral_slug_uidx on public.partners (referral_slug);
create unique index if not exists partners_email_uidx on public.partners (lower(email));

alter table public.partners enable row level security;
alter table public.partners force row level security;
revoke all on table public.partners from anon, authenticated, public;

create table if not exists public.policy_acceptances (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id) on delete cascade,
  policy_version text not null,
  accepted_at timestamptz not null default now(),
  ip_hash text not null,
  user_agent text,
  constraint policy_acceptances_version_len check (char_length(policy_version) between 4 and 40),
  constraint policy_acceptances_ip_hash_len check (char_length(ip_hash) = 64)
);

create index if not exists policy_acceptances_lead_idx on public.policy_acceptances (lead_id, accepted_at desc);

alter table public.policy_acceptances enable row level security;
alter table public.policy_acceptances force row level security;
revoke all on table public.policy_acceptances from anon, authenticated, public;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'leads_referred_partner_fk') then
    alter table public.leads
      add constraint leads_referred_partner_fk
      foreign key (referred_by_partner_id) references public.partners (id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'leads_assigned_partner_fk') then
    alter table public.leads
      add constraint leads_assigned_partner_fk
      foreign key (assigned_partner_id) references public.partners (id);
  end if;
end $$;

create index if not exists leads_referred_partner_idx on public.leads (referred_by_partner_id);
create index if not exists leads_assigned_partner_idx on public.leads (assigned_partner_id);
