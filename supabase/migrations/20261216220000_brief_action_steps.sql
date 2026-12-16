-- Real homeowner actions on the same brief_steps table.
-- Apply on project khxlznvrdtrntyrxgxde before the app that sends the new step keys.
-- photo stays the upload box on screen. Older scroll keys stay valid so existing rows remain.
-- Does not call Stripe. Safe to run again.

alter table public.brief_steps drop constraint if exists brief_steps_key_ok;
alter table public.brief_steps add constraint brief_steps_key_ok check (
  (step_key = 'photo' and step_index = 0)
  or (step_key = 'project' and step_index = 1)
  or (step_key = 'colour' and step_index = 2)
  or (step_key = 'send' and step_index = 3)
  or (step_key = 'design' and step_index = 4)
  or (step_key = 'saved_for_later' and step_index = 5)
  or (step_key = 'photo_uploaded' and step_index = 6)
  or (step_key = 'project_picked' and step_index = 7)
  or (step_key = 'colour_picked' and step_index = 8)
  or (step_key = 'design_created' and step_index = 9)
  or (step_key = 'quote_requested' and step_index = 10)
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
      or (step_key = 'photo_uploaded' and step_index = 6)
      or (step_key = 'project_picked' and step_index = 7)
      or (step_key = 'colour_picked' and step_index = 8)
      or (step_key = 'design_created' and step_index = 9)
      or (step_key = 'quote_requested' and step_index = 10)
    )
    and created_at > now() - interval '5 minutes'
    and created_at < now() + interval '5 minutes'
  );
