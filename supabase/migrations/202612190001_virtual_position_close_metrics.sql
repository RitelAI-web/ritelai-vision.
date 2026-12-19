-- Persist auditable close metrics for owner virtual positions.
alter table public.owner_virtual_positions
  add column if not exists close_price numeric,
  add column if not exists close_pips numeric,
  add column if not exists realized_r numeric;

comment on column public.owner_virtual_positions.close_price is 'Observed live quote at verified virtual-position closure.';
comment on column public.owner_virtual_positions.close_pips is 'Signed pip result at closure, calculated from entry and close price.';
comment on column public.owner_virtual_positions.realized_r is 'Signed R multiple at closure using entry-to-stop distance.';
