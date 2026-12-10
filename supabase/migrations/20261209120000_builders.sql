-- Builder profiles. Additive only: two new tables and one new column on leads.
-- public.builders holds the fields a client may see.
-- public.builder_private holds phone and email. Nothing in the browser can read it.
-- RLS is enabled and forced on both tables, with no policies and no grants to anon
-- or authenticated. The lead-workflow edge function reads them with the service role.
--
-- This file does NOT contain any builder phone number or email. The repo is public.
-- Add the private contact with a one-time insert in the SQL editor (see supabase/APPLY.md).

create table if not exists public.builders (
  id text primary key,
  business_name text not null,
  contact_first_name text not null,
  experience_label text not null default '',
  logo_path text not null default '',
  photo_paths text[] not null default '{}',
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.builder_private (
  builder_id text primary key references public.builders(id) on delete cascade,
  phone text not null default '',
  email text not null default '',
  updated_at timestamptz not null default now()
);

alter table public.builders enable row level security;
alter table public.builders force row level security;
alter table public.builder_private enable row level security;
alter table public.builder_private force row level security;

revoke all on public.builders from anon, authenticated;
revoke all on public.builder_private from anon, authenticated;

alter table public.leads add column if not exists builder_id text references public.builders(id);

-- First builder. Public fields only. Image files ship with the app in /public/builders/.
insert into public.builders (id, business_name, contact_first_name, experience_label, logo_path, photo_paths, sort_order)
values (
  'rockstar-masonry',
  'Rockstar Masonry',
  'Brian',
  '30+ years of experience',
  '/builders/rockstar-masonry/logo.webp',
  array[
    '/builders/rockstar-masonry/patio.webp',
    '/builders/rockstar-masonry/fireplace.webp',
    '/builders/rockstar-masonry/outdoor-kitchen.webp',
    '/builders/rockstar-masonry/stone-steps.webp'
  ],
  1
)
on conflict (id) do nothing;

comment on table public.builder_private is
  'Builder phone and email. Admin only. Read by the lead-workflow edge function with the service role. Never sent to a client.';
comment on column public.leads.builder_id is
  'The builder the admin assigned when entering the estimate. The client page shows that builder''s public profile.';
