drop policy if exists "Users can submit own performance outcomes" on public.performance_signal_outcomes;
create policy "Users can submit own performance outcomes"
on public.performance_signal_outcomes for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and source = 'self_reported'
  and exists (
    select 1 from public.performance_signal_records r
    where r.id = record_id and r.user_id = (select auth.uid()) and r.decision in ('CALL','PUT')
  )
);