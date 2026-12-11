-- Visitors can insert a brief step, and cannot read the table.
-- Apply on project khxlznvrdtrntyrxgxde.
--
-- A plain INSERT needs only INSERT. Posting ON CONFLICT also needs SELECT, which
-- these roles do not have. Postgres reports that as
-- 42501 permission denied for table brief_steps, so the browser must not upsert.

revoke select, update, delete, truncate, references, trigger on table public.brief_steps from anon;
grant insert on table public.brief_steps to anon, authenticated;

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
    )
    and created_at > now() - interval '5 minutes'
    and created_at < now() + interval '5 minutes'
  );

-- brief_steps.id is gen_random_uuid(), so the table has no sequence.
-- Cover an identity sequence if one is attached.
do $$
declare
  seq name;
begin
  for seq in
    select s.relname
    from pg_class s
    join pg_depend d on d.objid = s.oid and d.deptype in ('a', 'i')
    join pg_class t on t.oid = d.refobjid
    join pg_namespace n on n.oid = t.relnamespace
    where s.relkind = 'S'
      and n.nspname = 'public'
      and t.relname = 'brief_steps'
  loop
    execute format('grant usage, select on sequence public.%I to anon, authenticated', seq);
  end loop;
end $$;

-- Draft writes go through these functions. The browser calls them with the anon key.
-- Anon still has no privileges on the brief_drafts table itself.
revoke all on function public.save_brief_draft(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.save_brief_draft(uuid, text, text, text, text, text, text) to anon, authenticated, service_role;

revoke all on function public.touch_brief_draft_step(uuid, text) from public, anon, authenticated;
grant execute on function public.touch_brief_draft_step(uuid, text) to anon, authenticated, service_role;

revoke all on function public.mark_brief_draft_submitted(uuid) from public, anon, authenticated;
grant execute on function public.mark_brief_draft_submitted(uuid) to anon, authenticated, service_role;

revoke insert, update, delete, truncate, references, trigger on table public.brief_drafts from anon, authenticated;
revoke select on table public.brief_drafts from anon;
