-- Remove duplicate SELECT policy and avoid per-row auth.uid() evaluation.
drop policy if exists "owner reads own virtual positions" on public.owner_virtual_positions;
alter policy "owner manages own virtual positions" on public.owner_virtual_positions
using (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and lower(coalesce(p.role,'')) in ('owner','super_admin')
  )
)
with check (
  user_id = (select auth.uid())
  and exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid())
      and lower(coalesce(p.role,'')) in ('owner','super_admin')
  )
);
