-- Add a third mapped target to owner-only virtual signal tracking.
-- Existing rows remain valid; the tracker populates TP3 for new and refreshed setups.
alter table public.owner_virtual_signals
  add column if not exists take_profit_3 numeric;

alter table public.owner_virtual_positions
  add column if not exists take_profit_3 numeric;

comment on column public.owner_virtual_signals.take_profit_3 is
  'Third projected target, derived from mapped swing liquidity or a conservative 4R fallback; not a probability.';
comment on column public.owner_virtual_positions.take_profit_3 is
  'Third target used by owner-only virtual position lifecycle tracking.';
