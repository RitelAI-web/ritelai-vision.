-- Preserve the original stop independently from the trailing/protected stop.
-- Existing rows can only be backfilled from their currently stored stop; historical
-- pre-trailing risk cannot be reconstructed if it was not previously persisted.
alter table public.owner_virtual_positions
  add column if not exists initial_stop_loss numeric;

update public.owner_virtual_positions
set initial_stop_loss = stop_loss
where initial_stop_loss is null and stop_loss is not null;
