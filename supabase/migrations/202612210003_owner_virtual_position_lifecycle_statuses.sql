-- Align persisted position states with the lifecycle implemented by owner-virtual-tracker.
alter table public.owner_virtual_positions
  drop constraint if exists owner_virtual_positions_status_check;
alter table public.owner_virtual_positions
  add constraint owner_virtual_positions_status_check
  check (status = any (array['OPEN','TP1','TP2','TP3','SL','CLOSED','CLOSED_INVALID']::text[]));
