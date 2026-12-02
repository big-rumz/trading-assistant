-- Cover foreign-key lookups used when retrieving session events and signals.
create index if not exists analysis_events_session_id_idx on public.analysis_events(session_id) where session_id is not null;
create index if not exists signals_session_id_idx on public.signals(session_id);
