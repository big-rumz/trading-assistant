-- Durable analysis jobs. The table may already exist in projects provisioned
-- through the Supabase dashboard; all DDL below is intentionally idempotent.
create table if not exists public.analysis_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  workflow_instance_id text,
  analysis_session_id uuid references public.analysis_sessions(id) on delete set null,
  status text not null default 'QUEUED'
    check (status in ('QUEUED','CAPTURING','UPLOADING','ANALYZING','SAVING','COMPLETED','FAILED','CANCEL_REQUESTED','CANCELLED')),
  stage text,
  progress integer not null default 0 check (progress between 0 and 100),
  screenshot_path text,
  settings jsonb not null default '{}'::jsonb,
  result jsonb,
  error_code text,
  error_message text,
  cancel_requested_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists analysis_jobs_user_created_idx
  on public.analysis_jobs (user_id, created_at desc);
create index if not exists analysis_jobs_active_idx
  on public.analysis_jobs (status)
  where status in ('QUEUED','UPLOADING','ANALYZING','SAVING','CANCEL_REQUESTED');

alter table public.analysis_jobs enable row level security;
grant select on public.analysis_jobs to authenticated;
drop policy if exists "Users can read their own analysis jobs" on public.analysis_jobs;
create policy "Users can read their own analysis jobs"
  on public.analysis_jobs for select to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'analysis_jobs'
  ) then
    alter publication supabase_realtime add table public.analysis_jobs;
  end if;
end
$$;

create or replace function public.complete_analysis_job(p_job_id uuid, p_result jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job public.analysis_jobs%rowtype;
  v_session_id uuid;
  v_settings jsonb;
begin
  select * into v_job from public.analysis_jobs where id = p_job_id for update;
  if not found then raise exception 'Analysis job not found'; end if;

  if v_job.status in ('CANCEL_REQUESTED', 'CANCELLED') then
    update public.analysis_jobs
      set status = 'CANCELLED', stage = 'Cancelled', progress = 0,
          result = null, completed_at = now(), updated_at = now()
    where id = p_job_id;
    return null;
  end if;

  if v_job.status = 'COMPLETED' then return v_job.analysis_session_id; end if;
  v_settings := coalesce(v_job.settings, '{}'::jsonb);

  insert into public.analysis_sessions (
    user_id, market_type, timeframe, expiry_time, status,
    detected_payout, completed_at, request_metadata
  ) values (
    v_job.user_id, v_settings->>'marketType', v_settings->>'timeframe',
    v_settings->>'expiryTime', 'COMPLETED',
    nullif(p_result->>'detectedPayout', 'null')::numeric, now(),
    jsonb_build_object('source','browser_extension_workflow',
      'minPayout',v_settings->'minPayout','sensitivity',v_settings->'sensitivity')
  ) returning id into v_session_id;

  insert into public.signals (
    session_id, user_id, market_type, decision, confidence,
    recommended_expiry, detected_payout, reason, analysis_details,
    model_provider, model_name
  ) values (
    v_session_id, v_job.user_id, v_settings->>'marketType',
    p_result->>'decision', (p_result->>'confidence')::numeric,
    p_result->>'recommendedExpiry',
    nullif(p_result->>'detectedPayout', 'null')::numeric,
    p_result->>'reason',
    jsonb_build_object('chartQuality',p_result->'chartQuality','trend',p_result->'trend',
      'riskFlags',p_result->'riskFlags','payoutGate',p_result->'payoutGate'),
    'cloudflare', p_result->>'model'
  );

  update public.analysis_jobs set status='COMPLETED', stage='Analysis complete',
    progress=100, analysis_session_id=v_session_id, result=p_result,
    completed_at=now(), updated_at=now()
  where id=p_job_id;
  return v_session_id;
end;
$$;

revoke all on function public.complete_analysis_job(uuid, jsonb) from public;
revoke all on function public.complete_analysis_job(uuid, jsonb) from anon;
revoke all on function public.complete_analysis_job(uuid, jsonb) from authenticated;
grant execute on function public.complete_analysis_job(uuid, jsonb) to service_role;
