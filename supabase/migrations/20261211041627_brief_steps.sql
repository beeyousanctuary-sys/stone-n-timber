-- Anonymous brief-step reach. One row per session per step. No answers or contact details.
-- Apply on project khxlznvrdtrntyrxgxde before redeploying lead-workflow.
-- session_id is the same anonymous id ad_visits stores for the browser tab.
-- Anon may insert only. An admin (app_metadata.role = admin) may select.

create table if not exists public.brief_steps (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  session_id uuid not null,
  source text not null,
  campaign text,
  step_key text not null,
  step_index integer not null,
  constraint brief_steps_source_ok check (source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint brief_steps_campaign_ok check (campaign is null or campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$'),
  constraint brief_steps_key_ok check (
    (step_key = 'photo' and step_index = 0)
    or (step_key = 'project' and step_index = 1)
    or (step_key = 'colour' and step_index = 2)
    or (step_key = 'send' and step_index = 3)
    or (step_key = 'design' and step_index = 4)
  )
);

create unique index if not exists brief_steps_session_step_uidx on public.brief_steps (session_id, step_key);
create index if not exists brief_steps_created_idx on public.brief_steps (created_at desc);

alter table public.brief_steps enable row level security;
alter table public.brief_steps force row level security;

revoke all on table public.brief_steps from public, anon, authenticated;
grant insert on table public.brief_steps to anon;

drop policy if exists brief_steps_insert_anon on public.brief_steps;
create policy brief_steps_insert_anon
  on public.brief_steps
  for insert
  to anon
  with check (
    source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'
    and (campaign is null or campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$')
    and (
      (step_key = 'photo' and step_index = 0)
      or (step_key = 'project' and step_index = 1)
      or (step_key = 'colour' and step_index = 2)
      or (step_key = 'send' and step_index = 3)
      or (step_key = 'design' and step_index = 4)
    )
    and created_at > now() - interval '5 minutes'
    and created_at < now() + interval '5 minutes'
  );

drop policy if exists brief_steps_admin_read on public.brief_steps;
create policy brief_steps_admin_read
  on public.brief_steps
  for select
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');

comment on table public.brief_steps is
  'Which brief step an anonymous session reached. No names, emails, phones, or answers.';
