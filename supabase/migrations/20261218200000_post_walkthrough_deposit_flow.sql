-- Post-walkthrough 6% booking deposit flow.
-- Adds two timestamps to public.leads:
--   design_approved_at       admin approved the design and is arranging the free site walkthrough
--   confirmed_price_sent_at  admin sent the confirmed all-in price and the booking deposit link
-- Existing statuses, check constraints, RLS and grants are unchanged, so leads approved
-- before this flow keep working. Safe to run again.

alter table public.leads add column if not exists design_approved_at timestamptz;
alter table public.leads add column if not exists confirmed_price_sent_at timestamptz;

comment on column public.leads.design_approved_at is 'When the admin approved the design and started arranging the free site walkthrough.';
comment on column public.leads.confirmed_price_sent_at is 'When the admin sent the confirmed all-in price and 6% booking deposit link after the walkthrough.';
