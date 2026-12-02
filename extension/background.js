importScripts("config.js");
const cfg = globalThis.TRADING_ASSISTANT_CONFIG || {};
async function currentSession() {
  const stored = await chrome.storage.local.get(["session"]);
  let session = stored.session;
  if (!session?.access_token) throw new Error("Sign in from the extension popup first.");
  if (!session.expires_at || session.expires_at < Math.floor(Date.now()/1000) + 60) {
    if (!session.refresh_token) throw new Error("Session expired. Sign in again.");
    const response = await fetch(cfg.SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    const data = await response.json();
    if (!response.ok) throw new Error("Session expired. Sign in again.");
    session = { access_token: data.access_token, refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now()/1000) + data.expires_in, user: data.user };
    await chrome.storage.local.set({ session });
  }
  return session;
}
async function workerRequest(path, options = {}) {
  let session = await currentSession();
  const send = s => fetch(cfg.WORKER_API_URL + path, {
    ...options, headers: { "Content-Type": "application/json", ...(options.headers || {}), Authorization: "Bearer " + s.access_token }
  });
  let response = await send(session);
  if (response.status === 401 && session.refresh_token) {
    const refresh = await fetch(cfg.SUPABASE_URL + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ refresh_token: session.refresh_token })
    });
    const data = await refresh.json();
    if (!refresh.ok) throw new Error("Session expired. Sign in again.");
    session = { access_token: data.access_token, refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now()/1000) + data.expires_in, user: data.user };
    await chrome.storage.local.set({ session });
    response = await send(session);
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Worker request failed (" + response.status + ").");
  return data;
}
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!message?.type) return false;
  (async () => {
    if (message.type === "CAPTURE_CHART") {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      const tab = tabs[0];
      if (!tab?.id || !tab.windowId) throw new Error("No active chart tab found.");
      const screenshot = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "jpeg", quality: 82 });
      sendResponse({ ok: true, screenshot, tabId: tab.id });
      return;
    }
    if (message.type === "START_ANALYSIS_JOB") {
      const result = await workerRequest("/api/jobs", {
        method: "POST", body: JSON.stringify({ screenshot: message.screenshot, settings: message.settings })
      });
      await chrome.storage.local.set({ activeJobId: result.jobId });
      sendResponse({ ok: true, job: result });
      return;
    }
    if (message.type === "GET_ANALYSIS_JOB") {
      const id = message.jobId || (await chrome.storage.local.get(["activeJobId"])).activeJobId;
      if (!id) { sendResponse({ ok: true, job: null }); return; }
      const job = await workerRequest("/api/jobs/" + encodeURIComponent(id));
      sendResponse({ ok: true, job });
      return;
    }
    if (message.type === "CANCEL_ANALYSIS_JOB") {
      const id = message.jobId || (await chrome.storage.local.get(["activeJobId"])).activeJobId;
      if (!id) throw new Error("There is no active analysis job.");
      const job = await workerRequest("/api/jobs/" + encodeURIComponent(id) + "/cancel", { method: "POST", body: "{}" });
      sendResponse({ ok: true, job });
      return;
    }
    if (message.type === "SHOW_ANALYSIS") {
      const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tabs[0]?.id) chrome.tabs.sendMessage(tabs[0].id, { type: "SHOW_ANALYSIS", result: message.result }).catch(() => {});
      sendResponse({ ok: true });
      return;
    }
    sendResponse({ ok: false, error: "Unknown extension message." });
  })().catch(error => sendResponse({ ok: false, error: error instanceof Error ? error.message : "Unexpected error." }));
  return true;
});
