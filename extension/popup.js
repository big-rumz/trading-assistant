const cfg = globalThis.TRADING_ASSISTANT_CONFIG || {};
const $ = id => document.getElementById(id);
const configured = cfg.SUPABASE_URL && cfg.SUPABASE_PUBLISHABLE_KEY && cfg.WORKER_API_URL;
let session = null;
let screenshot = null;
let pollHandle = null;
let activeJobId = null;
let lastResult = null;

function showWorkspace() {
  $("auth").classList.toggle("hidden", !!session);
  $("workspace").classList.toggle("hidden", !session);
  if (session) $("signedIn").textContent = session.user?.email || "Authenticated";
}
function showStatus(message, error = false) {
  $("status").textContent = message;
  $("status").classList.toggle("error", error);
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function renderResult(result) {
  lastResult = result;
  const decision = ["CALL", "PUT", "WAIT"].includes(String(result.decision).toUpperCase())
    ? String(result.decision).toUpperCase() : "WAIT";
  const confidence = Math.max(0, Math.min(100, Number(result.confidence) || 0));
  const model = result.modelLabel || result.model || "Configured vision model";
  $("result").innerHTML =
    '<div class="result-top"><span class="muted">AI INTERPRETATION</span><span class="badge ' + decision + '">' + decision + '</span></div>' +
    '<div class="result-score"><strong>' + confidence + '%</strong><span>interpretation confidence</span></div>' +
    '<div class="result-meter" role="presentation"><i style="width:' + confidence + '%"></i></div>' +
    '<p class="result-explanation">' + escapeHtml(result.reason || "No explanation was returned.") + '</p>' +
    '<div class="result-meta">' +
      '<div><small>MARKET</small><strong>' + escapeHtml(result.marketType || "—") + '</strong></div>' +
      '<div><small>EXPIRY</small><strong>' + escapeHtml(result.recommendedExpiry || "—") + '</strong></div>' +
      '<div><small>PAYOUT CHECK</small><strong>' + escapeHtml(result.payoutGate || "—") + '</strong></div>' +
      '<div><small>VISION MODEL</small><strong>' + escapeHtml(model) + '</strong></div>' +
    '</div>' +
    '<p class="result-disclaimer">Confidence is not win probability. Verify independently. Trade Assist does not place trades.</p>';
  $("result").classList.remove("hidden");
}
async function load() {
  const stored = await chrome.storage.local.get(["session", "settings", "activeJobId", "lastAnalysis"]);
  session = stored.session || null;
  const settings = stored.settings || {};
  for (const [id, key] of [["market","marketType"],["timeframe","timeframe"],["expiry","expiryTime"],["payout","minPayout"],["sensitivity","sensitivity"],["aiModel","aiModel"]]) {
    if (settings[key] != null) $(id).value = settings[key];
  }
  activeJobId = stored.activeJobId || null;
  showWorkspace();
  if (stored.lastAnalysis?.result) {
    const savedAt = Date.parse(stored.lastAnalysis.savedAt || "");
    if (!Number.isFinite(savedAt) || Date.now() - savedAt >= 24 * 60 * 60 * 1000) {
      await chrome.storage.local.remove(["lastAnalysis", "pendingSignalNotification"]);
    } else {
      renderResult(stored.lastAnalysis.result);
    }
  }
  if (!configured) $("authStatus").textContent = "Configure the Supabase URL, publishable key and Worker API URL in extension/config.js.";
  if (session && activeJobId) { await pollJob(); startPolling(); }
}
async function signIn() {
  if (!configured) { $("authStatus").textContent = "Configure extension/config.js first."; return; }
  $("login").disabled = true;
  $("authStatus").textContent = "Signing in…";
  try {
    const response = await fetch(cfg.SUPABASE_URL + "/auth/v1/token?grant_type=password", {
      method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_PUBLISHABLE_KEY },
      body: JSON.stringify({ email: $("email").value, password: $("password").value })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.msg || data.message || data.error_description || "Sign-in failed.");
    session = { access_token: data.access_token, refresh_token: data.refresh_token,
      expires_at: Math.floor(Date.now()/1000) + data.expires_in, user: data.user };
    await chrome.storage.local.set({ session });
    showWorkspace();
    if (activeJobId) { await pollJob(); startPolling(); }
  } catch (error) {
    $("authStatus").textContent = error.message;
    $("authStatus").classList.add("error");
  } finally { $("login").disabled = false; }
}
async function saveSettings() {
  const settings = {
    marketType: $("market").value, timeframe: $("timeframe").value, expiryTime: $("expiry").value,
    minPayout: Number($("payout").value), sensitivity: $("sensitivity").value, aiModel: $("aiModel").value || "cloudflare-qwen",
    activeIndicators: ["RSI", "Bollinger Bands", "MACD", "SMA/EMA"]
  };
  if (!Number.isFinite(settings.minPayout) || settings.minPayout < 0 || settings.minPayout > 100) throw new Error("Minimum payout must be between 0 and 100.");
  await chrome.storage.local.set({ settings });
  return settings;
}
async function capture() {
  $("capture").disabled = true;
  showStatus("Capturing the visible chart…");
  try {
    const response = await chrome.runtime.sendMessage({ type: "CAPTURE_CHART" });
    if (!response?.ok) throw new Error(response?.error || "Screenshot capture failed.");
    screenshot = response.screenshot;
    $("preview").src = screenshot;
    $("preview").classList.remove("hidden");
    $("capture").classList.add("hidden");
    $("retake").classList.remove("hidden");
    $("discard").classList.remove("hidden");
    $("analyze").disabled = false;
    showStatus("Review the screenshot. Retake or cancel it if the chart is not clear.");
  } catch (error) { showStatus(error.message, true); }
  finally { $("capture").disabled = false; }
}
function clearCapture() {
  screenshot = null;
  $("preview").removeAttribute("src");
  $("preview").classList.add("hidden");
  $("capture").classList.remove("hidden");
  $("retake").classList.add("hidden");
  $("discard").classList.add("hidden");
  $("analyze").disabled = true;
}
async function beginAnalysis() {
  if (!screenshot) return;
  $("analyze").disabled = true;
  $("capture").disabled = true;
  try {
    const settings = await saveSettings();
    showStatus("Uploading screenshot and creating a durable analysis job…");
    const response = await chrome.runtime.sendMessage({ type: "START_ANALYSIS_JOB", screenshot, settings });
    if (!response?.ok) throw new Error(response?.error || "Could not start analysis.");
    activeJobId = response.job.jobId;
    screenshot = null;
    clearCapture();
    $("jobPanel").classList.remove("hidden");
    $("cancelJob").classList.remove("hidden");
    showStatus("The analysis continues independently. Your previous completed result remains saved.");
    await pollJob();
    startPolling();
  } catch (error) {
    showStatus(error.message, true);
    $("analyze").disabled = !screenshot;
  } finally { $("capture").disabled = false; }
}
function startPolling() {
  if (pollHandle) clearInterval(pollHandle);
  pollHandle = setInterval(pollJob, 2200);
}
async function pollJob() {
  if (!activeJobId) return;
  try {
    const response = await chrome.runtime.sendMessage({ type: "GET_ANALYSIS_JOB", jobId: activeJobId });
    if (!response?.ok) throw new Error(response?.error || "Could not retrieve job status.");
    const job = response.job;
    if (!job) return;
    $("jobPanel").classList.remove("hidden");
    $("jobStatus").textContent = (job.stage || job.status) + " · " + job.status;
    $("progressBar").style.width = Math.max(0, Math.min(100, Number(job.progress) || 0)) + "%";
    const terminal = ["COMPLETED", "FAILED", "CANCELLED"].includes(job.status);
    $("cancelJob").classList.toggle("hidden", terminal);
    if (job.status === "COMPLETED" && job.result) {
      renderResult(job.result);
      showStatus("Analysis complete. Your full result is available here, and a compact signal notification was sent to the chart.");
      if (pollHandle) clearInterval(pollHandle);
      pollHandle = null;
      activeJobId = null;
      await chrome.storage.local.remove("activeJobId");
    } else if (job.status === "FAILED") {
      showStatus(job.error || "Analysis failed.", true);
      if (pollHandle) clearInterval(pollHandle);
      pollHandle = null;
      activeJobId = null;
      await chrome.storage.local.remove("activeJobId");
    } else if (job.status === "CANCELLED") {
      showStatus("Analysis job cancelled. No result was published.");
      if (pollHandle) clearInterval(pollHandle);
      pollHandle = null;
      activeJobId = null;
      await chrome.storage.local.remove("activeJobId");
    } else {
      showStatus("The job is running independently. You can close this popup and reopen it to check progress.");
    }
  } catch (error) {
    $("jobStatus").textContent = "Reconnecting… " + error.message;
  }
}
async function cancelJob() {
  $("cancelJob").disabled = true;
  try {
    const response = await chrome.runtime.sendMessage({ type: "CANCEL_ANALYSIS_JOB", jobId: activeJobId });
    if (!response?.ok) throw new Error(response?.error || "Could not cancel job.");
    $("jobStatus").textContent = "Cancellation requested…";
    showStatus("Cancellation requested. Waiting for the server to confirm.");
    startPolling();
  } catch (error) { showStatus(error.message, true); }
  finally { $("cancelJob").disabled = false; }
}

$("login").addEventListener("click", signIn);
$("logout").addEventListener("click", async () => {
  session = null;
  if (pollHandle) clearInterval(pollHandle);
  pollHandle = null;
  await chrome.storage.local.remove(["session", "activeJobId"]);
  activeJobId = null;
  showWorkspace();
});
$("capture").addEventListener("click", capture);
$("retake").addEventListener("click", capture);
$("discard").addEventListener("click", () => { clearCapture(); showStatus("Screenshot discarded. No analysis job was started."); });
$("analyze").addEventListener("click", beginAnalysis);
$("cancelJob").addEventListener("click", cancelJob);
load().catch(error => showStatus(error.message, true));
