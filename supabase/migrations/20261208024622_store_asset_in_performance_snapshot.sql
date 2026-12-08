create or replace function public.complete_analysis_job(p_job_id uuid, p_result jsonb)
returns uuid language plpgsql security definer set search_path = public
as $function$
declare
  v_job public.analysis_jobs%rowtype;
  v_session_id uuid;
  v_signal_id uuid;
  v_record_id uuid;
  v_settings jsonb;
begin
  select * into v_job from public.analysis_jobs where id = p_job_id for update;
  if not found then raise exception 'Analysis job not found'; end if;
  if v_job.status in ('CANCEL_REQUESTED', 'CANCELLED') then
    update public.analysis_jobs set status='CANCELLED',stage='Cancelled',progress=0,result=null,completed_at=now(),updated_at=now() where id=p_job_id;
    return null;
  end if;
  if v_job.status='COMPLETED' then return v_job.analysis_session_id; end if;
  v_settings:=coalesce(v_job.settings,'{}'::jsonb);
  insert into public.analysis_sessions (user_id,market_type,timeframe,expiry_time,status,detected_payout,completed_at,request_metadata)
  values (v_job.user_id,v_settings->>'marketType',v_settings->>'timeframe',v_settings->>'expiryTime','COMPLETED',
    nullif(p_result->>'detectedPayout','null')::numeric,now(),
    jsonb_build_object('source','browser_extension_workflow','minPayout',v_settings->'minPayout','sensitivity',v_settings->'sensitivity',
      'aiModel',coalesce(v_settings->>'aiModel','cloudflare-qwen'),'modelProvider',coalesce(p_result->>'modelProvider','cloudflare'),'modelName',p_result->>'model'))
  returning id into v_session_id;
  insert into public.signals (session_id,user_id,market_type,decision,confidence,recommended_expiry,detected_payout,reason,analysis_details,model_provider,model_name)
  values (v_session_id,v_job.user_id,v_settings->>'marketType',p_result->>'decision',(p_result->>'confidence')::numeric,
    p_result->>'recommendedExpiry',nullif(p_result->>'detectedPayout','null')::numeric,p_result->>'reason',
    jsonb_build_object('chartQuality',p_result->'chartQuality','trend',p_result->'trend','riskFlags',p_result->'riskFlags',
      'payoutGate',p_result->'payoutGate','modelLabel',p_result->'modelLabel','technicalAnalysis',p_result->'technicalAnalysis'),
    coalesce(p_result->>'modelProvider','cloudflare'),p_result->>'model')
  returning id into v_signal_id;
  insert into public.performance_signal_records (job_id,signal_id,user_id,market_type,asset,timeframe,expiry_time,decision,confidence,model_provider,model_name,
    entry_price,entry_price_source,entry_timestamp,expiry_timestamp,analysis_snapshot,technical_snapshot)
  values (v_job.id,v_signal_id,v_job.user_id,v_settings->>'marketType',coalesce(v_settings->'marketData'->>'symbol',p_result->>'asset'),
    v_settings->>'timeframe',coalesce(p_result->>'recommendedExpiry',v_settings->>'expiryTime'),p_result->>'decision',(p_result->>'confidence')::numeric,
    p_result->>'modelProvider',p_result->>'model',nullif(p_result->>'entryPrice','')::numeric,p_result->>'entryPriceSource',
    nullif(p_result->>'entryTimestamp','')::timestamptz,nullif(p_result->>'expiryTimestamp','')::timestamptz,
    jsonb_build_object('reason',p_result->'reason','chartQuality',p_result->'chartQuality','payoutGate',p_result->'payoutGate',
      'riskFlags',p_result->'riskFlags','recommendedExpiry',p_result->'recommendedExpiry'),coalesce(p_result->'technicalAnalysis','{}'::jsonb))
  returning id into v_record_id;
  update public.analysis_jobs set status='COMPLETED',stage='Analysis complete',progress=100,analysis_session_id=v_session_id,
    result=p_result,completed_at=now(),updated_at=now() where id=p_job_id;
  return v_session_id;
end;
$function$;
revoke all on function public.complete_analysis_job(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.complete_analysis_job(uuid,jsonb) to service_role;
