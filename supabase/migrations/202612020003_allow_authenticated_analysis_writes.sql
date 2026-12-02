-- Owner-scoped writes for analysis sessions and generated signals.
create policy sessions_insert_own on public.analysis_sessions
for insert to authenticated with check ((select auth.uid()) = user_id);
create policy sessions_update_own on public.analysis_sessions
for update to authenticated using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);
create policy signals_insert_own on public.signals
for insert to authenticated with check ((select auth.uid()) = user_id);
grant insert, update on public.analysis_sessions to authenticated;
grant insert on public.signals to authenticated;
