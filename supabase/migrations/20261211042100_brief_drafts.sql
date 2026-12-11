-- Unfinished brief contacts. One row per anonymous session.
-- Apply on project khxlznvrdtrntyrxgxde before redeploying lead-workflow.
-- Visitors cannot read the table. Writes go through the functions below, which do not return row data.
-- An admin (app_metadata.role = admin) may select.

create table if not exists public.brief_drafts (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  session_id uuid not null unique,
  source text not null,
  campaign text,
  name text,
  email text not null,
  last_step_key text not null,
  design_summary text,
  submitted boolean not null default false,
  constraint brief_drafts_email_ok check (email ~* '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$'),
  constraint brief_drafts_name_ok check (name is null or char_length(name) between 1 and 120),
  constraint brief_drafts_source_ok check (source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint brief_drafts_campaign_ok check (campaign is null or campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint brief_drafts_step_ok check (last_step_key in ('photo', 'project', 'colour', 'send', 'design')),
  constraint brief_drafts_summary_ok check (design_summary is null or char_length(design_summary) <= 500)
);

create index if not exists brief_drafts_updated_idx on public.brief_drafts (updated_at desc);
create index if not exists brief_drafts_open_idx on public.brief_drafts (updated_at desc) where submitted = false;

alter table public.brief_drafts enable row level security;
alter table public.brief_drafts force row level security;

revoke all on table public.brief_drafts from public, anon, authenticated;
grant select on table public.brief_drafts to authenticated;

drop policy if exists brief_drafts_admin_read on public.brief_drafts;
create policy brief_drafts_admin_read
  on public.brief_drafts
  for select
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

create or replace function public.save_brief_draft(
  p_session_id uuid,
  p_source text,
  p_campaign text,
  p_name text,
  p_email text,
  p_last_step_key text,
  p_summary text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_source text := lower(btrim(coalesce(p_source, '')));
  v_campaign text := nullif(lower(btrim(coalesce(p_campaign, ''))), '');
  v_step text := lower(btrim(coalesce(p_last_step_key, '')));
  v_summary text := nullif(left(btrim(coalesce(p_summary, '')), 500), '');
begin
  if p_session_id is null then
    return;
  end if;
  if v_email !~ '^[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}$' then
    return;
  end if;
  if v_source !~ '^[a-z0-9][a-z0-9._-]{0,79}$' then
    v_source := 'direct';
  end if;
  if v_campaign is not null and v_campaign !~ '^[a-z0-9][a-z0-9._-]{0,79}$' then
    v_campaign := null;
  end if;
  if v_step not in ('photo', 'project', 'colour', 'send', 'design') then
    v_step := 'send';
  end if;
  if v_name is not null and char_length(v_name) > 120 then
    v_name := left(v_name, 120);
  end if;

  insert into public.brief_drafts (
    session_id, source, campaign, name, email, last_step_key, design_summary, submitted, updated_at
  ) values (
    p_session_id, v_source, v_campaign, v_name, v_email, v_step, v_summary, false, now()
  )
  on conflict (session_id) do update set
    source = excluded.source,
    campaign = excluded.campaign,
    name = excluded.name,
    email = excluded.email,
    last_step_key = case
      when (case public.brief_drafts.last_step_key
              when 'photo' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
           >= (case excluded.last_step_key
              when 'photo' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
      then public.brief_drafts.last_step_key
      else excluded.last_step_key
    end,
    design_summary = excluded.design_summary,
    updated_at = now()
  where public.brief_drafts.submitted = false;
end;
$$;

create or replace function public.touch_brief_draft_step(
  p_session_id uuid,
  p_step_key text
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_step text := lower(btrim(coalesce(p_step_key, '')));
begin
  if p_session_id is null or v_step not in ('photo', 'project', 'colour', 'send', 'design') then
    return;
  end if;
  update public.brief_drafts
     set last_step_key = v_step,
         updated_at = now()
   where session_id = p_session_id
     and submitted = false
     and (case last_step_key
            when 'photo' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
         < (case v_step
            when 'photo' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end);
end;
$$;

create or replace function public.mark_brief_draft_submitted(
  p_session_id uuid
) returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_session_id is null then
    return;
  end if;
  update public.brief_drafts
     set submitted = true,
         updated_at = now()
   where session_id = p_session_id;
end;
$$;

revoke all on function public.save_brief_draft(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.save_brief_draft(uuid, text, text, text, text, text, text) to anon, service_role;

revoke all on function public.touch_brief_draft_step(uuid, text) from public, anon, authenticated;
grant execute on function public.touch_brief_draft_step(uuid, text) to anon, service_role;

revoke all on function public.mark_brief_draft_submitted(uuid) from public, anon, authenticated;
grant execute on function public.mark_brief_draft_submitted(uuid) to anon, service_role;

comment on table public.brief_drafts is
  'Name and email typed into an unfinished brief, so the desk can follow up. No photos. Visitors cannot read these rows.';
