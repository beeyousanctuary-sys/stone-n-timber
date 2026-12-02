-- Quote, assignment, and deposit columns for the in-app flow.
-- Tokens are random UUIDs. Edge functions read them with the service role.
-- No anon or authenticated table policies are added.

alter table public.leads drop constraint if exists leads_status_ok;
alter table public.leads add constraint leads_status_ok check (status in (
  'new', 'pending_mason', 'assigned', 'quoted', 'approved', 'approved_by_mason',
  'accepted_by_client', 'deposit_paid', 'booked', 'closed'
));

alter table public.leads add column if not exists quote_token uuid default gen_random_uuid();
alter table public.leads add column if not exists project_token uuid default gen_random_uuid();
alter table public.leads add column if not exists mason_email text;
alter table public.leads add column if not exists carpenter_email text;
alter table public.leads add column if not exists quote_stone_cents integer;
alter table public.leads add column if not exists quote_timber_cents integer;
alter table public.leads add column if not exists quote_total_cents integer;
alter table public.leads add column if not exists quote_start_date date;
alter table public.leads add column if not exists quote_notes text;
alter table public.leads add column if not exists tradesperson_name text;
alter table public.leads add column if not exists tradesperson_phone text;
alter table public.leads add column if not exists quoted_at timestamptz;
alter table public.leads add column if not exists approved_at timestamptz;
alter table public.leads add column if not exists deposit_cents integer;
alter table public.leads add column if not exists partner_fee_cents integer;
alter table public.leads add column if not exists deposit_status text default 'unpaid';
alter table public.leads add column if not exists deposit_paid_at timestamptz;
alter table public.leads add column if not exists stripe_session_id text;
alter table public.leads add column if not exists revision_note text;

update public.leads set quote_token = gen_random_uuid() where quote_token is null;
update public.leads set project_token = gen_random_uuid() where project_token is null;
update public.leads set deposit_status = 'unpaid' where deposit_status is null;

alter table public.leads drop constraint if exists leads_deposit_status_ok;
alter table public.leads add constraint leads_deposit_status_ok
  check (deposit_status in ('unpaid', 'pending', 'paid'));

create unique index if not exists leads_quote_token_uidx on public.leads (quote_token);
create unique index if not exists leads_project_token_uidx on public.leads (project_token);

revoke all on table public.leads from anon, authenticated, public;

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
    'new', 'pending_mason', 'assigned', 'quoted', 'approved', 'approved_by_mason',
    'accepted_by_client', 'deposit_paid', 'booked', 'closed'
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
