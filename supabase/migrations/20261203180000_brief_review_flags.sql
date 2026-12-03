-- Client review flags. Idempotent. Does not drop columns or change fees.
-- client_requested_changes: a builder or admin marks that the client asked for changes.
-- needs_custom_review: free-text notes mentioned grade, height, or custom work. A label only.

alter table public.leads
  add column if not exists client_requested_changes boolean not null default false;

alter table public.leads
  add column if not exists needs_custom_review boolean not null default false;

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
         brief = case when p_brief is null then brief else brief || p_brief end,
         client_requested_changes = case
           when p_brief is not null and p_brief ? 'clientRequestedChanges'
             then coalesce((p_brief->>'clientRequestedChanges')::boolean, client_requested_changes)
           else client_requested_changes
         end,
         needs_custom_review = case
           when p_brief is not null and p_brief ? 'needsCustomReview'
             then coalesce((p_brief->>'needsCustomReview')::boolean, needs_custom_review)
           else needs_custom_review
         end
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
