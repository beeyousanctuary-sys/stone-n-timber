-- Stone & Timber leads, private photo bucket, and staff RPCs.
-- Apply in the Bolt/Supabase SQL editor for project hrysmscsnkfqekyotlja.
-- After applying, deploy edge functions and set GEMINI_API_KEY + RESEND_API_KEY.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  email text not null,
  phone text,
  location text,
  craft text,
  jobs text[] not null default '{}',
  budget_tier text,
  notes text,
  material_prefs jsonb not null default '{}'::jsonb,
  -- photo_paths always includes the homeowner's original "before" reference photo.
  photo_paths text[] not null default '{}',
  concept_image_path text,
  estimate_low_cents integer,
  estimate_high_cents integer,
  status text not null default 'new',
  access_token uuid not null default gen_random_uuid(),
  brief jsonb not null default '{}'::jsonb,
  constraint leads_name_len check (char_length(trim(name)) between 2 and 120),
  constraint leads_email_format check (email ~* '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$'),
  constraint leads_phone_len check (phone is null or char_length(btrim(phone)) <= 40),
  constraint leads_status_ok check (status in (
    'new', 'pending_mason', 'approved_by_mason', 'accepted_by_client', 'deposit_paid', 'closed'
  )),
  constraint leads_before_photo_required check (coalesce(array_length(photo_paths, 1), 0) >= 1)
);

create unique index if not exists leads_access_token_uidx on public.leads (access_token);
create index if not exists leads_email_created_idx on public.leads (lower(email), created_at desc);
create index if not exists leads_created_idx on public.leads (created_at desc);

alter table public.leads enable row level security;
alter table public.leads force row level security;

-- No anon/authenticated table policies: no direct select, insert, update, or delete.
revoke all on table public.leads from anon, authenticated, public;

create table if not exists public.lead_submit_rate (
  email_norm text primary key,
  window_start timestamptz not null,
  hit_count integer not null default 0
);

alter table public.lead_submit_rate enable row level security;
alter table public.lead_submit_rate force row level security;
revoke all on table public.lead_submit_rate from anon, authenticated, public;

create table if not exists public.staff_allowlist (
  email text primary key,
  role text not null check (role in ('partner', 'admin'))
);

alter table public.staff_allowlist enable row level security;
alter table public.staff_allowlist force row level security;
revoke all on table public.staff_allowlist from anon, authenticated, public;

insert into public.staff_allowlist (email, role)
values ('rockstarmasonryltd@gmail.com', 'admin')
on conflict (email) do update set role = excluded.role;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((auth.jwt() -> 'app_metadata' ->> 'role') in ('partner', 'admin'), false);
$$;

revoke all on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated, service_role;

create or replace function public.submit_lead(
  p_name text,
  p_email text,
  p_phone text,
  p_location text,
  p_craft text,
  p_jobs text[],
  p_budget_tier text,
  p_notes text,
  p_material_prefs jsonb,
  p_photo_paths text[],
  p_concept_image_path text,
  p_estimate_low_cents integer,
  p_estimate_high_cents integer,
  p_brief jsonb
,
  p_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text;
  v_name text;
  v_phone text;
  v_rate public.lead_submit_rate%rowtype;
  v_row public.leads%rowtype;
  v_limit constant integer := 3;
  v_window interval := interval '24 hours';
begin
  v_name := btrim(coalesce(p_name, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_phone := nullif(btrim(coalesce(p_phone, '')), '');

  if char_length(v_name) < 2 or char_length(v_name) > 120 then
    raise exception 'Please enter your full name.' using errcode = '22023';
  end if;
  if v_email !~ '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$' then
    raise exception 'Please enter a valid email address.' using errcode = '22023';
  end if;
  if coalesce(array_length(p_photo_paths, 1), 0) < 1 then
    raise exception 'A photo of your space is required.' using errcode = '22023';
  end if;
  if p_jobs is null or coalesce(array_length(p_jobs, 1), 0) < 1 then
    raise exception 'Select at least one job.' using errcode = '22023';
  end if;

  select * into v_rate from public.lead_submit_rate where email_norm = v_email;
  if found then
    if now() - v_rate.window_start < v_window and v_rate.hit_count >= v_limit then
      raise exception 'Too many requests from this email. Please try again tomorrow.' using errcode = 'P0001';
    end if;
    if now() - v_rate.window_start >= v_window then
      update public.lead_submit_rate
         set window_start = now(), hit_count = 1
       where email_norm = v_email;
    else
      update public.lead_submit_rate
         set hit_count = hit_count + 1
       where email_norm = v_email;
    end if;
  else
    insert into public.lead_submit_rate (email_norm, window_start, hit_count)
    values (v_email, now(), 1);
  end if;

  insert into public.leads (
    id, name, email, phone, location, craft, jobs, budget_tier, notes,
    material_prefs, photo_paths, concept_image_path,
    estimate_low_cents, estimate_high_cents, status, brief
  ) values (
    coalesce(p_id, gen_random_uuid()),
    v_name, v_email, v_phone, nullif(btrim(coalesce(p_location, '')), ''),
    p_craft, p_jobs, p_budget_tier, p_notes,
    coalesce(p_material_prefs, '{}'::jsonb), p_photo_paths, p_concept_image_path,
    p_estimate_low_cents, p_estimate_high_cents, 'pending_mason',
    coalesce(p_brief, '{}'::jsonb)
  )
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'accessToken', v_row.access_token,
    'status', v_row.status,
    'createdAt', v_row.created_at
  );
end;
$$;

-- Only the submit-lead edge function (service role) may insert leads.
revoke all on function public.submit_lead(
  text, text, text, text, text, text[], text, text, jsonb, text[], text, integer, integer, jsonb, uuid
) from public, anon, authenticated;
grant execute on function public.submit_lead(
  text, text, text, text, text, text[], text, text, jsonb, text[], text, integer, integer, jsonb, uuid
) to service_role;

create or replace function public.partner_list_leads()
returns setof public.leads
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
    select * from public.leads
    order by created_at desc;
end;
$$;

revoke all on function public.partner_list_leads() from public, anon;
grant execute on function public.partner_list_leads() to authenticated, service_role;

create or replace function public.partner_update_lead(
  p_id uuid,
  p_status text,
  p_brief jsonb default null
)
returns public.leads
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.leads;
begin
  if not public.is_staff() then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  if p_status is not null and p_status not in (
    'new', 'pending_mason', 'approved_by_mason', 'accepted_by_client', 'deposit_paid', 'closed'
  ) then
    raise exception 'Invalid status' using errcode = '22023';
  end if;

  update public.leads
     set status = coalesce(p_status, status),
         brief = case when p_brief is null then brief else brief || p_brief end
   where id = p_id
  returning * into v_row;

  if v_row.id is null then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  return v_row;
end;
$$;

revoke all on function public.partner_update_lead(uuid, text, jsonb) from public, anon;
grant execute on function public.partner_update_lead(uuid, text, jsonb) to authenticated, service_role;

-- Stamp app_metadata.role for allowlisted staff on signup or email change.
create or replace function public.handle_staff_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
begin
  select role into v_role
    from public.staff_allowlist
   where lower(email) = lower(new.email);
  if v_role is not null then
    new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', v_role);
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_staff on auth.users;
create trigger on_auth_user_staff
before insert or update of email on auth.users
for each row execute function public.handle_staff_role();

-- Run in the SQL editor after a first sign-in if the role is missing:
--   select public.grant_staff_role('rockstarmasonryltd@gmail.com', 'admin');
create or replace function public.grant_staff_role(p_email text, p_role text default 'admin')
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_role not in ('partner', 'admin') then
    raise exception 'Role must be partner or admin';
  end if;
  insert into public.staff_allowlist (email, role)
  values (lower(btrim(p_email)), p_role)
  on conflict (email) do update set role = excluded.role;

  update auth.users
     set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', p_role)
   where lower(email) = lower(btrim(p_email));
end;
$$;

revoke all on function public.grant_staff_role(text, text) from public, anon, authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'lead-photos',
  'lead-photos',
  false,
  10485760,
  array['image/jpeg', 'image/png', 'image/webp', 'image/jpg']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Staff may read stored before/after photos. Uploads are service-role only.
drop policy if exists "staff read lead-photos" on storage.objects;
create policy "staff read lead-photos"
on storage.objects
for select
to authenticated
using (bucket_id = 'lead-photos' and public.is_staff());
