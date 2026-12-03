-- Hidden per-IP daily backstop on design generation. Same shape as lead_submit_rate,
-- keyed by a hash of the caller's IP so no address is stored.
create table if not exists public.design_ip_rate (
  ip_hash text primary key,
  window_start timestamptz not null,
  hit_count integer not null default 0
);

alter table public.design_ip_rate enable row level security;
alter table public.design_ip_rate force row level security;
revoke all on table public.design_ip_rate from anon, authenticated, public;

-- Returns true when this call may generate a design, false once the daily limit is used.
create or replace function public.consume_design_slot(p_ip_hash text, p_limit integer default 6)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_rate public.design_ip_rate%rowtype;
  v_window interval := interval '24 hours';
begin
  if p_ip_hash is null or btrim(p_ip_hash) = '' then
    return true;
  end if;

  select * into v_rate from public.design_ip_rate where ip_hash = p_ip_hash for update;
  if not found then
    insert into public.design_ip_rate (ip_hash, window_start, hit_count)
    values (p_ip_hash, now(), 1)
    on conflict (ip_hash) do update set hit_count = public.design_ip_rate.hit_count + 1;
    return true;
  end if;

  if now() - v_rate.window_start >= v_window then
    update public.design_ip_rate set window_start = now(), hit_count = 1 where ip_hash = p_ip_hash;
    return true;
  end if;

  if v_rate.hit_count >= p_limit then
    return false;
  end if;

  update public.design_ip_rate set hit_count = hit_count + 1 where ip_hash = p_ip_hash;
  return true;
end;
$$;

revoke all on function public.consume_design_slot(text, integer) from public, anon, authenticated;
grant execute on function public.consume_design_slot(text, integer) to service_role;
