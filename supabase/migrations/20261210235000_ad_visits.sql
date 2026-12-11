-- Anonymous ad visits. Anon may insert one row and cannot read any.
-- Apply on project khxlznvrdtrntyrxgxde before redeploying submit-lead and lead-workflow.

create table if not exists public.ad_visits (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  session_id uuid not null,
  event text not null default 'visit',
  utm_source text not null,
  utm_medium text,
  utm_campaign text,
  landing_path text not null,
  constraint ad_visits_event_ok check (event in ('visit', 'brief_started')),
  constraint ad_visits_source_ok check (utm_source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint ad_visits_medium_ok check (utm_medium is null or utm_medium ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint ad_visits_campaign_ok check (utm_campaign is null or utm_campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint ad_visits_path_ok check (landing_path ~ '^/[a-zA-Z0-9/_.-]{0,199}$')
);

create unique index if not exists ad_visits_session_event_uidx on public.ad_visits (session_id, event);
create index if not exists ad_visits_created_idx on public.ad_visits (created_at desc);

alter table public.ad_visits enable row level security;
alter table public.ad_visits force row level security;

revoke all on table public.ad_visits from public, anon, authenticated;
grant insert on table public.ad_visits to anon;

drop policy if exists ad_visits_insert_anon on public.ad_visits;
create policy ad_visits_insert_anon
  on public.ad_visits
  for insert
  to anon
  with check (
    event in ('visit', 'brief_started')
    and utm_source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'
    and (utm_medium is null or utm_medium ~ '^[a-z0-9][a-z0-9._-]{0,79}$')
    and (utm_campaign is null or utm_campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$')
    and landing_path ~ '^/[a-zA-Z0-9/_.-]{0,199}$'
    and created_at > now() - interval '5 minutes'
    and created_at < now() + interval '5 minutes'
  );

alter table public.leads
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text;

alter table public.leads drop constraint if exists leads_utm_source_ok;
alter table public.leads add constraint leads_utm_source_ok
  check (utm_source is null or utm_source ~ '^[a-z0-9][a-z0-9._-]{0,79}$');
alter table public.leads drop constraint if exists leads_utm_medium_ok;
alter table public.leads add constraint leads_utm_medium_ok
  check (utm_medium is null or utm_medium ~ '^[a-z0-9][a-z0-9._-]{0,79}$');
alter table public.leads drop constraint if exists leads_utm_campaign_ok;
alter table public.leads add constraint leads_utm_campaign_ok
  check (utm_campaign is null or utm_campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$');

-- Replace submit_lead so new briefs store the source. Extra args default, so the current function call still works.
drop function if exists public.submit_lead(
  text, text, text, text, text, text[], text, text, jsonb, text[], text, integer, integer, jsonb, uuid
);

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
  p_brief jsonb,
  p_id uuid default null,
  p_utm_source text default null,
  p_utm_medium text default null,
  p_utm_campaign text default null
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
  v_source text;
  v_medium text;
  v_campaign text;
  v_rate public.lead_submit_rate%rowtype;
  v_row public.leads%rowtype;
  v_limit constant integer := 3;
  v_window interval := interval '24 hours';
begin
  v_name := btrim(coalesce(p_name, ''));
  v_email := lower(btrim(coalesce(p_email, '')));
  v_phone := nullif(btrim(coalesce(p_phone, '')), '');
  v_source := lower(btrim(coalesce(p_utm_source, '')));
  if v_source !~ '^[a-z0-9][a-z0-9._-]{0,79}$' then
    v_source := 'direct';
  end if;
  v_medium := nullif(lower(btrim(coalesce(p_utm_medium, ''))), '');
  if v_medium is not null and v_medium !~ '^[a-z0-9][a-z0-9._-]{0,79}$' then
    v_medium := null;
  end if;
  v_campaign := nullif(lower(btrim(coalesce(p_utm_campaign, ''))), '');
  if v_campaign is not null and v_campaign !~ '^[a-z0-9][a-z0-9._-]{0,79}$' then
    v_campaign := null;
  end if;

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
    estimate_low_cents, estimate_high_cents, status, brief,
    utm_source, utm_medium, utm_campaign
  ) values (
    coalesce(p_id, gen_random_uuid()),
    v_name, v_email, v_phone, nullif(btrim(coalesce(p_location, '')), ''),
    p_craft, p_jobs, p_budget_tier, p_notes,
    coalesce(p_material_prefs, '{}'::jsonb), p_photo_paths, p_concept_image_path,
    p_estimate_low_cents, p_estimate_high_cents, 'pending_mason',
    coalesce(p_brief, '{}'::jsonb),
    v_source, v_medium, v_campaign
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

revoke all on function public.submit_lead(
  text, text, text, text, text, text[], text, text, jsonb, text[], text, integer, integer, jsonb, uuid, text, text, text
) from public, anon, authenticated;
grant execute on function public.submit_lead(
  text, text, text, text, text, text[], text, text, jsonb, text[], text, integer, integer, jsonb, uuid, text, text, text
) to service_role;
