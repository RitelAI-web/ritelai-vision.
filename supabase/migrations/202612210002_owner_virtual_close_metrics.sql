-- Persist close metrics used by the owner virtual-position lifecycle.
alter table public.owner_virtual_positions
  add column if not exists close_price numeric,
  add column if not exists close_pips numeric,
  add column if not exists realized_r numeric;
