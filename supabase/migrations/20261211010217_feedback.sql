-- Homeowner notes from the results screen.
-- anon and authenticated may insert one row. They cannot read, change, or delete.
-- An admin (app_metadata.role = admin, the same stamp as the rest of the desk) can read.
-- Apply in the Supabase SQL editor for project hrysmscsnkfqekyotlja.

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  message text not null,
  contact text,
  page text not null,
  source text,
  constraint feedback_message_len check (char_length(btrim(message)) between 1 and 1000),
  constraint feedback_contact_len check (contact is null or char_length(btrim(contact)) between 1 and 200),
  constraint feedback_page_len check (char_length(btrim(page)) between 1 and 300),
  constraint feedback_source_len check (source is null or char_length(btrim(source)) between 1 and 200)
);

comment on table public.feedback is
  'Notes from the results screen. Public insert only. Admins read. source holds utm or source query values when the visit had them.';
comment on column public.feedback.source is
  'Optional utm or source query string from the page that sent the note. Null when the visit had none.';

create index if not exists feedback_created_at_idx on public.feedback (created_at desc);

alter table public.feedback enable row level security;
alter table public.feedback force row level security;

revoke all on table public.feedback from anon, authenticated;

grant insert on table public.feedback to anon, authenticated;
grant select on table public.feedback to authenticated;

drop policy if exists feedback_insert_public on public.feedback;
create policy feedback_insert_public
  on public.feedback
  for insert
  to anon, authenticated
  with check (
    char_length(btrim(message)) between 1 and 1000
    and (contact is null or char_length(btrim(contact)) between 1 and 200)
    and char_length(btrim(page)) between 1 and 300
    and (source is null or char_length(btrim(source)) between 1 and 200)
  );

drop policy if exists feedback_admin_read on public.feedback;
create policy feedback_admin_read
  on public.feedback
  for select
  to authenticated
  using ((select auth.jwt() -> 'app_metadata' ->> 'role') = 'admin');
