importScripts("config.js");
const cfg = globalThis.TRADING_ASSISTANT_CONFIG || {};
const ALARM_PREFIX = "trading-assistant-analysis-";
const SIGNAL_EXPIRY_ALARM = "trading-assistant-signal-expiry";
const SIGNAL_RETENTION_MS = 24 * 60 * 60 * 1000;
const cancelledCaptureRequests = new Set();
async function currentSession() {
  const stored = await chrome.storage.local.get(["session"]);
  let session = stored.session;
  if (!session?.access_token) throw new Error("Sign in from the extension popup first.");
  if (!session.expires_at || session.expires_at < Math.floor(Date.now()/1000) + 60) {
    if (!session.refresh_token) throw new Error("Session expired. Sign in again.");
    const response = await fetch(cfg.SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", { method:"POST", headers:{"Content-Type":"application/json",apikey:cfg.SUPABASE_PUBLISHABLE_KEY}, body:JSON.stringify({refresh_token:session.refresh_token}) });
    const data = await response.json();
    if (!response.ok) throw new Error("Session expired. Sign in again.");
    session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+data.expires_in,user:data.user};
    await chrome.storage.local.set({session});
  }
  return session;
}
async function workerRequest(path, options={}) {
  let session=await currentSession();
  const send=s=>fetch(cfg.WORKER_API_URL+path,{...options,headers:{"Content-Type":"application/json",...(options.headers||{}),Authorization:"Bearer "+s.access_token}});
  let response=await send(session);
  if(response.status===401&&session.refresh_token){
    const refresh=await fetch(cfg.SUPABASE_URL+"/auth/v1/token?grant_type=refresh_token",{method:"POST",headers:{"Content-Type":"application/json",apikey:cfg.SUPABASE_PUBLISHABLE_KEY},body:JSON.stringify({refresh_token:session.refresh_token})});
    const data=await refresh.json(); if(!refresh.ok)throw new Error("Session expired. Sign in again.");
    session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+data.expires_in,user:data.user}; await chrome.storage.local.set({session}); response=await send(session);
  }
  const data=await response.json().catch(()=>({})); if(!response.ok)throw new Error(data.error||"Worker request failed ("+response.status+")."); return data;
}
async function supabaseRequest(path, options={}) {
  let session=await currentSession();
  const send=s=>fetch(cfg.SUPABASE_URL+path,{...options,headers:{
    apikey:cfg.SUPABASE_PUBLISHABLE_KEY,
    Authorization:"Bearer "+s.access_token,
    ...(options.headers||{})
  }});
  let response=await send(session);
  if(response.status===401&&session.refresh_token){
    const refresh=await fetch(cfg.SUPABASE_URL+"/auth/v1/token?grant_type=refresh_token",{
      method:"POST",
      headers:{"Content-Type":"application/json",apikey:cfg.SUPABASE_PUBLISHABLE_KEY},
      body:JSON.stringify({refresh_token:session.refresh_token})
    });
    const data=await refresh.json();
    if(!refresh.ok)throw new Error("Session expired. Sign in again.");
    session={access_token:data.access_token,refresh_token:data.refresh_token,expires_at:Math.floor(Date.now()/1000)+data.expires_in,user:data.user};
    await chrome.storage.local.set({session});
    response=await send(session);
  }
  const data=await response.json().catch(()=>null);
  if(!response.ok)throw new Error(data?.message||data?.error||"Supabase request failed ("+response.status+").");
  return data;
}
async function finishJob(jobId, job, tabId) {
  if(job?.status==="COMPLETED"&&job.result){
    const stored=await chrome.storage.local.get(["lastAnalysis"]);
    if(stored.lastAnalysis?.jobId!==jobId){
      const saved={jobId,result:job.result,savedAt:job.completedAt||new Date().toISOString(),tabId:tabId||null};
      await chrome.storage.local.set({lastAnalysis:saved,pendingSignalNotification:{jobId,tabId:tabId||null}});
      await chrome.alarms.create(SIGNAL_EXPIRY_ALARM,{delayInMinutes:24*60});
      if(tabId) chrome.tabs.sendMessage(tabId,{type:"ANALYSIS_COMPLETE",analysis:saved}).catch(()=>{});
    }
  }
  if(["COMPLETED","FAILED","CANCELLED"].includes(job?.status)){
    await chrome.alarms.clear(ALARM_PREFIX+jobId);
    const stored=await chrome.storage.local.get(["activeJobId"]);
    if(stored.activeJobId===jobId) await chrome.storage.local.remove(["activeJobId","activeJobTabId"]);
  }
  return job;
}
async function pollInBackground(jobId) {
  const stored=await chrome.storage.local.get(["activeJobTabId"]);
  const job=await workerRequest("/api/jobs/"+encodeURIComponent(jobId));
  await finishJob(jobId,job,stored.activeJobTabId);
  if(!["COMPLETED","FAILED","CANCELLED"].includes(job.status)) await chrome.alarms.create(ALARM_PREFIX+jobId,{delayInMinutes:0.5,periodInMinutes:0.5});
}
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name===SIGNAL_EXPIRY_ALARM){
    chrome.storage.local.get(["lastAnalysis"]).then(async stored=>{
      const savedAt=Date.parse(stored.lastAnalysis?.savedAt||"");
      if(!Number.isFinite(savedAt)||Date.now()-savedAt>=SIGNAL_RETENTION_MS){
        await chrome.storage.local.remove(["lastAnalysis","pendingSignalNotification"]);
      } else {
        await chrome.alarms.create(SIGNAL_EXPIRY_ALARM,{delayInMinutes:Math.max(0.1,(SIGNAL_RETENTION_MS-(Date.now()-savedAt))/60000)});
      }
    }).catch(error=>console.warn("Signal expiry check failed:",error.message));
    return;
  }
  if(!alarm.name.startsWith(ALARM_PREFIX))return;
  const id=alarm.name.slice(ALARM_PREFIX.length);
  pollInBackground(id).catch(error=>console.warn("Background analysis check failed:",error.message));
});
async function restoreSignalExpiry() {
  const stored=await chrome.storage.local.get(["lastAnalysis"]);
  const savedAt=Date.parse(stored.lastAnalysis?.savedAt||"");
  if(!Number.isFinite(savedAt)||Date.now()-savedAt>=SIGNAL_RETENTION_MS){
    if(stored.lastAnalysis) await chrome.storage.local.remove(["lastAnalysis","pendingSignalNotification"]);
    await chrome.alarms.clear(SIGNAL_EXPIRY_ALARM);
    return;
  }
  await chrome.alarms.create(SIGNAL_EXPIRY_ALARM,{delayInMinutes:Math.max(0.1,(SIGNAL_RETENTION_MS-(Date.now()-savedAt))/60000)});
}
chrome.runtime.onStartup.addListener(async()=>{
  const stored=await chrome.storage.local.get(["activeJobId"]);
  if(stored.activeJobId) await chrome.alarms.create(ALARM_PREFIX+stored.activeJobId,{delayInMinutes:0.5,periodInMinutes:0.5});
  await restoreSignalExpiry();
});
chrome.runtime.onInstalled.addListener(async()=>{
  const stored=await chrome.storage.local.get(["activeJobId"]);
  if(stored.activeJobId) await chrome.alarms.create(ALARM_PREFIX+stored.activeJobId,{delayInMinutes:0.5,periodInMinutes:0.5});
  await restoreSignalExpiry();
});
chrome.runtime.onMessage.addListener((message,sender,sendResponse)=>{
  if(!message?.type)return false;
  (async()=>{
    if(message.type==="CANCEL_CAPTURE"){
      if(message.requestId) cancelledCaptureRequests.add(String(message.requestId));
      sendResponse({ok:true,cancelled:true}); return;
    }
    if(message.type==="CAPTURE_CHART"){
      const requestId=String(message.requestId||"");
      const isCancelled=()=>Boolean(requestId)&&cancelledCaptureRequests.has(requestId);
      const tabs=await chrome.tabs.query({active:true,currentWindow:true}); const tab=tabs[0];
      if(!tab?.id||!tab.windowId)throw new Error("No active chart tab found.");
      await chrome.tabs.sendMessage(tab.id,{type:"SET_CAPTURE_VISIBILITY",hidden:true}).catch(()=>null);
      try {
        await new Promise(resolve=>setTimeout(resolve,180));
        if(isCancelled()){cancelledCaptureRequests.delete(requestId);sendResponse({ok:false,cancelled:true});return;}
        const screenshot=await chrome.tabs.captureVisibleTab(tab.windowId,{format:"jpeg",quality:90});
        if(isCancelled()){cancelledCaptureRequests.delete(requestId);sendResponse({ok:false,cancelled:true});return;}
        if(requestId)cancelledCaptureRequests.delete(requestId);
        sendResponse({ok:true,screenshot,tabId:tab.id,capturedAt:Date.now(),marketData:null,marketDataDiagnostic:"Captured a clean chart view with the extension overlay temporarily hidden."});
      } finally {
        await chrome.tabs.sendMessage(tab.id,{type:"SET_CAPTURE_VISIBILITY",hidden:false}).catch(()=>null);
      }
      return;
    }
    if(message.type==="START_ANALYSIS_JOB"){
      const existing=await chrome.storage.local.get(["activeJobId","activeJobTabId"]);
      if(existing.activeJobId){
        const active=await workerRequest("/api/jobs/"+encodeURIComponent(existing.activeJobId));
        if(!["COMPLETED","FAILED","CANCELLED"].includes(active.status)){
          sendResponse({ok:true,job:{...active,jobId:existing.activeJobId},reused:true}); return;
        }
        await finishJob(existing.activeJobId,active,existing.activeJobTabId);
      }
      const tabs=await chrome.tabs.query({active:true,currentWindow:true}); const tab=tabs[0];
      const result=await workerRequest("/api/jobs",{method:"POST",body:JSON.stringify({screenshot:message.screenshot,settings:message.settings})});
      await chrome.storage.local.set({activeJobId:result.jobId,activeJobTabId:tab?.id||null});
      await chrome.alarms.create(ALARM_PREFIX+result.jobId,{delayInMinutes:0.5,periodInMinutes:0.5});
      sendResponse({ok:true,job:result}); return;
    }
    if(message.type==="GET_ANALYSIS_JOB"){
      const id=message.jobId||(await chrome.storage.local.get(["activeJobId"])).activeJobId;
      if(!id){sendResponse({ok:true,job:null});return;}
      const job=await workerRequest("/api/jobs/"+encodeURIComponent(id));
      const stored=await chrome.storage.local.get(["activeJobTabId"]);
      await finishJob(id,job,stored.activeJobTabId);
      sendResponse({ok:true,job}); return;
    }
    if(message.type==="CANCEL_ANALYSIS_JOB"){
      const id=message.jobId||(await chrome.storage.local.get(["activeJobId"])).activeJobId;
      if(!id)throw new Error("There is no active analysis job.");
      const job=await workerRequest("/api/jobs/"+encodeURIComponent(id)+"/cancel",{method:"POST",body:"{}"});
      sendResponse({ok:true,job}); return;
    }
    if(message.type==="GET_PENDING_SIGNAL_NOTIFICATION"){
      const stored=await chrome.storage.local.get(["lastAnalysis","pendingSignalNotification"]);
      const pending=stored.pendingSignalNotification;
      const tabId=sender?.tab?.id;
      if(pending?.tabId===tabId&&stored.lastAnalysis?.jobId===pending.jobId){
        sendResponse({ok:true,analysis:stored.lastAnalysis});
      } else sendResponse({ok:true,analysis:null});
      return;
    }
    if(message.type==="ACK_SIGNAL_NOTIFICATION"){
      const stored=await chrome.storage.local.get(["pendingSignalNotification"]);
      if(stored.pendingSignalNotification?.jobId===message.jobId){
        await chrome.storage.local.remove("pendingSignalNotification");
      }
      sendResponse({ok:true}); return;
    }
    if(message.type==="GET_SIGNAL_HISTORY"){
      const limit=Math.max(1,Math.min(100,Number(message.limit)||3));
      const query="/rest/v1/signals?expires_at=gt."+encodeURIComponent(new Date().toISOString())+
        "&select=id,decision,confidence,reason,market_type,recommended_expiry,detected_payout,created_at,expires_at,analysis_details,model_provider,model_name"+
        "&order=created_at.desc&limit="+limit;
      const signals=await supabaseRequest(query);
      sendResponse({ok:true,signals:signals||[]}); return;
    }
    if(message.type==="DELETE_SIGNAL"){
      if(!message.signalId)throw new Error("Signal ID is required.");
      const data=await supabaseRequest("/rest/v1/signals?id=eq."+encodeURIComponent(message.signalId),{
        method:"DELETE",headers:{Prefer:"return=representation"}
      });
      sendResponse({ok:true,deleted:(data||[]).length}); return;
    }
    if(message.type==="CLEAR_SIGNAL_HISTORY"){
      const stored=await chrome.storage.local.get(["session"]);
      const userId=stored.session?.user?.id;
      if(!userId)throw new Error("Sign in to manage signal history.");
      const data=await supabaseRequest("/rest/v1/signals?user_id=eq."+encodeURIComponent(userId),{
        method:"DELETE",headers:{Prefer:"return=representation"}
      });
      sendResponse({ok:true,deleted:(data||[]).length}); return;
    }
    if(message.type==="GET_SIGNAL_OUTCOME" || message.type==="SUBMIT_SIGNAL_OUTCOME"){
      const jobId=String(message.jobId||"");
      if(!/^[0-9a-f-]{36}$/i.test(jobId))throw new Error("A valid analysis job is required.");
      const records=await supabaseRequest("/rest/v1/performance_signal_records?job_id=eq."+encodeURIComponent(jobId)+"&select=id,user_id,decision,expiry_timestamp&limit=1");
      const record=records?.[0];
      if(!record)throw new Error("The permanent signal record is not available yet.");
      if(!["CALL","PUT"].includes(record.decision))throw new Error("Only CALL and PUT signals can receive an outcome.");
      const outcomePath="/rest/v1/performance_signal_outcomes?record_id=eq."+encodeURIComponent(record.id)+"&select=outcome,source,submitted_at&limit=1";
      if(message.type==="GET_SIGNAL_OUTCOME"){
        const outcomes=await supabaseRequest(outcomePath);
        sendResponse({ok:true,outcome:outcomes?.[0]||null,expiryTimestamp:record.expiry_timestamp}); return;
      }
      const outcome=String(message.outcome||"");
      if(!["successful","unsuccessful","not_traded"].includes(outcome))throw new Error("Choose Successful, Unsuccessful or Not traded.");
      if(record.expiry_timestamp&&Date.parse(record.expiry_timestamp)>Date.now())throw new Error("Outcome feedback becomes available after the signal expiry.");
      const stored=await chrome.storage.local.get(["session"]);
      const userId=stored.session?.user?.id;
      if(!userId||userId!==record.user_id)throw new Error("You can only submit feedback for your own signal.");
      let inserted;
      try {
        inserted=await supabaseRequest("/rest/v1/performance_signal_outcomes",{
          method:"POST",headers:{"Content-Type":"application/json",Prefer:"return=representation"},
          body:JSON.stringify({record_id:record.id,user_id:userId,outcome,source:"self_reported"})
        });
      } catch (error) {
        const existing=await supabaseRequest(outcomePath);
        if(existing?.[0]){sendResponse({ok:true,outcome:existing[0],alreadyRecorded:true});return;}
        throw error;
      }
      sendResponse({ok:true,outcome:inserted?.[0]||{outcome,source:"self_reported"}}); return;
    }
    if(message.type==="OPEN_ANALYSIS_PANEL"){
      const tabs=await chrome.tabs.query({active:true,currentWindow:true});
      if(tabs[0]?.id)chrome.tabs.sendMessage(tabs[0].id,{type:"OPEN_ANALYSIS_PANEL"}).catch(()=>{});
      sendResponse({ok:true}); return;
    }
    sendResponse({ok:false,error:"Unknown extension message."});
  })().catch(error=>sendResponse({ok:false,error:error instanceof Error?error.message:"Unexpected error."}));
  return true;
});