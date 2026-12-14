-- Let a visitor save an email from the photo step to finish later.
-- Apply on project khxlznvrdtrntyrxgxde before deploying the app and lead-workflow.
-- Does not call Stripe. Safe to run again.

alter table public.brief_steps drop constraint if exists brief_steps_key_ok;
alter table public.brief_steps add constraint brief_steps_key_ok check (
  (step_key = 'photo' and step_index = 0)
  or (step_key = 'project' and step_index = 1)
  or (step_key = 'colour' and step_index = 2)
  or (step_key = 'send' and step_index = 3)
  or (step_key = 'design' and step_index = 4)
  or (step_key = 'saved_for_later' and step_index = 5)
);

drop policy if exists brief_steps_insert_anon on public.brief_steps;
create policy brief_steps_insert_anon
  on public.brief_steps
  for insert
  to anon, authenticated
  with check (
    source ~ '^[a-z0-9][a-z0-9._-]{0,79}$'
    and (campaign is null or campaign ~ '^[a-z0-9][a-z0-9._-]{0,79}$')
    and (
      (step_key = 'photo' and step_index = 0)
      or (step_key = 'project' and step_index = 1)
      or (step_key = 'colour' and step_index = 2)
      or (step_key = 'send' and step_index = 3)
      or (step_key = 'design' and step_index = 4)
      or (step_key = 'saved_for_later' and step_index = 5)
    )
    and created_at > now() - interval '5 minutes'
    and created_at < now() + interval '5 minutes'
  );

alter table public.brief_drafts drop constraint if exists brief_drafts_step_ok;
alter table public.brief_drafts add constraint brief_drafts_step_ok
  check (last_step_key in ('photo', 'project', 'colour', 'send', 'design', 'saved_for_later'));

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
  if v_step not in ('photo', 'project', 'colour', 'send', 'design', 'saved_for_later') then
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
      when excluded.last_step_key = 'saved_for_later'
           and public.brief_drafts.last_step_key in ('photo', 'saved_for_later')
        then 'saved_for_later'
      when (case public.brief_drafts.last_step_key
              when 'photo' then 0 when 'saved_for_later' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
           >= (case excluded.last_step_key
              when 'photo' then 0 when 'saved_for_later' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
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
  if p_session_id is null or v_step not in ('photo', 'project', 'colour', 'send', 'design', 'saved_for_later') then
    return;
  end if;
  update public.brief_drafts
     set last_step_key = v_step,
         updated_at = now()
   where session_id = p_session_id
     and submitted = false
     and (case last_step_key
            when 'photo' then 0 when 'saved_for_later' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end)
         < (case v_step
            when 'photo' then 0 when 'saved_for_later' then 0 when 'project' then 1 when 'colour' then 2 when 'send' then 3 else 4 end);
end;
$$;
