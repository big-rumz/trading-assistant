import { WorkflowEntrypoint } from "cloudflare:workers";

const DOWNLOAD_URL = "https://github.com/big-rumz/trading-assistant/archive/refs/heads/main.zip";
const JSON_HEADERS = { "Content-Type": "application/json", "Cache-Control": "no-store" };
const ACTIVE = new Set(["QUEUED", "UPLOADING", "ANALYZING", "SAVING", "CANCEL_REQUESTED"]);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS });
}
function supabaseUrl(env, path) {
  return new URL(path.replace(/^\//, ""), env.SUPABASE_URL.replace(/\/$/, "") + "/");
}
function adminHeaders(env, extra = {}) {
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY, ...extra };
}
async function readJson(response) {
  const value = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(value.message || value.error || "Supabase request failed (" + response.status + ")");
  return value;
}
async function authenticatedUser(request, env) {
  const token = (request.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const response = await fetch(supabaseUrl(env, "/auth/v1/user"), {
    headers: { apikey: env.SUPABASE_ANON_KEY || env.SUPABASE_SERVICE_ROLE_KEY, Authorization: "Bearer " + token },
    signal: AbortSignal.timeout(10000)
  });
  if (!response.ok) return null;
  return response.json();
}
async function updateJob(env, id, patch) {
  const response = await fetch(supabaseUrl(env, "/rest/v1/analysis_jobs?id=eq." + encodeURIComponent(id)), {
    method: "PATCH", headers: adminHeaders(env, { "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() })
  });
  if (!response.ok) throw new Error("Could not update analysis job (" + response.status + "): " + (await response.text()).slice(0, 300));
}
async function getJob(env, id) {
  const response = await fetch(supabaseUrl(env, "/rest/v1/analysis_jobs?id=eq." + encodeURIComponent(id) + "&select=*"), { headers: adminHeaders(env) });
  const rows = await readJson(response);
  return rows[0] || null;
}
async function putScreenshot(env, jobId, dataUrl) {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/.exec(dataUrl || "");
  if (!match) throw new Error("Screenshot must be a JPEG, PNG or WebP data URL.");
  const binary = Uint8Array.from(atob(match[2].replace(/\s/g, "")), c => c.charCodeAt(0));
  if (!binary.length || binary.length > 8 * 1024 * 1024) throw new Error("Screenshot exceeds the 8 MiB limit.");
  const ext = match[1] === "image/png" ? "png" : match[1] === "image/webp" ? "webp" : "jpg";
  const path = jobId + "/chart." + ext;
  const response = await fetch(supabaseUrl(env, "/storage/v1/object/chart-screenshots/" + path), {
    method: "POST", headers: adminHeaders(env, { "Content-Type": match[1], "x-upsert": "true" }), body: binary
  });
  if (!response.ok) throw new Error("Screenshot upload failed (" + response.status + "): " + (await response.text()).slice(0, 250));
  return path;
}
async function signedScreenshot(env, path) {
  const response = await fetch(supabaseUrl(env, "/storage/v1/object/sign/chart-screenshots/" + path), {
    method: "POST", headers: adminHeaders(env, { "Content-Type": "application/json" }), body: JSON.stringify({ expiresIn: 300 })
  });
  const data = await readJson(response);
  return new URL(data.signedURL, env.SUPABASE_URL).toString();
}
async function saveAnalysis(env, job, result) {
  const settings = job.settings || {};
  const sessionResponse = await fetch(supabaseUrl(env, "/rest/v1/analysis_sessions"), {
    method: "POST", headers: adminHeaders(env, { "Content-Type": "application/json", Prefer: "return=representation" }),
    body: JSON.stringify({
      user_id: job.user_id, market_type: settings.marketType, timeframe: settings.timeframe,
      expiry_time: settings.expiryTime, status: "COMPLETED", detected_payout: result.detectedPayout,
      completed_at: new Date().toISOString(),
      request_metadata: { source: "browser_extension_workflow", minPayout: settings.minPayout, sensitivity: settings.sensitivity }
    })
  });
  const sessions = await readJson(sessionResponse);
  const sessionId = sessions[0]?.id;
  if (!sessionId) throw new Error("Analysis session was not created.");
  const signalResponse = await fetch(supabaseUrl(env, "/rest/v1/signals"), {
    method: "POST", headers: adminHeaders(env, { "Content-Type": "application/json", Prefer: "return=minimal" }),
    body: JSON.stringify({
      session_id: sessionId, user_id: job.user_id, market_type: settings.marketType,
      decision: result.decision, confidence: result.confidence, recommended_expiry: result.recommendedExpiry,
      detected_payout: result.detectedPayout, reason: result.reason,
      analysis_details: { chartQuality: result.chartQuality, trend: result.trend, riskFlags: result.riskFlags, payoutGate: result.payoutGate },
      model_provider: "cloudflare", model_name: result.model
    })
  });
  if (!signalResponse.ok) throw new Error("Signal history save failed: " + (await signalResponse.text()).slice(0, 300));
  return sessionId;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "Trading Assistant API", runtime: "Cloudflare Workers" });
    if (url.pathname === "/download" || url.pathname === "/download/") return Response.redirect(DOWNLOAD_URL, 302);
    if (url.pathname.startsWith("/api/jobs")) {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: "Worker backend is not configured." }, 503);
      const user = await authenticatedUser(request, env);
      if (!user?.id) return json({ error: "Authentication required." }, 401);

      if (url.pathname === "/api/jobs" && request.method === "POST") {
        if (!env.ANALYSIS_WORKER_SECRET || !env.ANALYSIS_WORKFLOW) return json({ error: "Analysis workflow is not configured." }, 503);
        let body;
        try { body = await request.json(); } catch { return json({ error: "Invalid JSON body." }, 400); }
        const settings = body?.settings;
        if (!body || typeof body.screenshot !== "string" || !settings || !["REAL", "OTC"].includes(settings.marketType) ||
          !["S5", "S15", "S30", "M1", "M3", "M5", "M15"].includes(settings.timeframe) ||
          !["30s", "1m", "2m", "3m", "5m"].includes(settings.expiryTime) ||
          !["CONSERVATIVE", "BALANCED", "AGGRESSIVE"].includes(settings.sensitivity) ||
          !Number.isFinite(Number(settings.minPayout)) || Number(settings.minPayout) < 0 || Number(settings.minPayout) > 100) {
          return json({ error: "Invalid screenshot or analysis settings." }, 400);
        }
        const id = crypto.randomUUID();
        const inserted = await fetch(supabaseUrl(env, "/rest/v1/analysis_jobs"), {
          method: "POST", headers: adminHeaders(env, { "Content-Type": "application/json", Prefer: "return=minimal" }),
          body: JSON.stringify({ id, user_id: user.id, status: "UPLOADING", stage: "Uploading screenshot", progress: 10, settings })
        });
        if (!inserted.ok) return json({ error: "Could not create analysis job: " + (await inserted.text()).slice(0, 250) }, 502);
        try {
          const screenshotPath = await putScreenshot(env, id, body.screenshot);
          await updateJob(env, id, { screenshot_path: screenshotPath, status: "QUEUED", stage: "Queued for analysis", progress: 20 });
          await env.ANALYSIS_WORKFLOW.create({ id, params: { jobId: id } });
          return json({ jobId: id, status: "QUEUED", stage: "Queued for analysis", progress: 20 }, 202);
        } catch (error) {
          await updateJob(env, id, { status: "FAILED", stage: "Could not start analysis", error_code: "START_FAILED", error_message: String(error.message || error), completed_at: new Date().toISOString() }).catch(() => {});
          return json({ error: String(error.message || error), jobId: id }, 502);
        }
      }

      const match = /^\/api\/jobs\/([0-9a-f-]+)(\/cancel)?$/i.exec(url.pathname);
      if (!match) return json({ error: "Not found." }, 404);
      const id = match[1];
      const job = await getJob(env, id);
      if (!job || job.user_id !== user.id) return json({ error: "Job not found." }, 404);
      if (match[2] && request.method === "POST") {
        if (["COMPLETED", "FAILED", "CANCELLED"].includes(job.status)) return json({ jobId: id, status: job.status });
        await updateJob(env, id, { status: "CANCEL_REQUESTED", stage: "Cancellation requested", cancel_requested_at: new Date().toISOString() });
        return json({ jobId: id, status: "CANCEL_REQUESTED" }, 202);
      }
      if (request.method !== "GET") return json({ error: "Method not allowed." }, 405);
      const latest = await getJob(env, id);
      return json({ jobId: id, status: latest.status, stage: latest.stage, progress: latest.progress, result: latest.result, error: latest.error_message });
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
        console.error("Supabase keep-alive skipped: required Worker secrets are missing.");
        return;
      }
      const response = await fetch(supabaseUrl(env, "/rest/v1/analysis_jobs?select=id&limit=1"), {
        headers: adminHeaders(env), signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Supabase keep-alive failed (" + response.status + "): " + (await response.text()).slice(0, 300));
      console.log("Supabase keep-alive succeeded", { cron: controller.cron, scheduledTime: new Date(controller.scheduledTime).toISOString() });
    })());
  }
};

export class AnalysisWorkflow extends WorkflowEntrypoint {
  async run(event, step) {
    const { jobId } = event.payload;
    const env = this.env;
    const job = await step.do("load-job", async () => getJob(env, jobId));
    if (!job) throw new Error("Analysis job not found.");
    const cancelled = async () => {
      const current = await getJob(env, jobId);
      return !current || current.status === "CANCEL_REQUESTED" || current.status === "CANCELLED";
    };
    if (await cancelled()) { await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() }); return; }

    try {
      await step.do("mark-analyzing", async () => updateJob(env, jobId, { status: "ANALYZING", stage: "Analyzing chart with Qwen", progress: 40, started_at: new Date().toISOString() }));
      const result = await step.do("qwen-chart-analysis", { retries: { limit: 2, delay: "5 seconds", backoff: "exponential" }, timeout: "60 seconds" }, async () => {
        const current = await getJob(env, jobId);
        if (!current || current.status === "CANCEL_REQUESTED" || current.status === "CANCELLED") return null;
        const imageUrl = await signedScreenshot(env, current.screenshot_path);
        const imageResponse = await fetch(imageUrl);
        if (!imageResponse.ok) throw new Error("Could not retrieve private chart screenshot.");
        const bytes = new Uint8Array(await imageResponse.arrayBuffer());
        let binary = ""; for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        const mime = imageResponse.headers.get("content-type") || "image/jpeg";
        const imageBase64 = "data:" + mime.split(";")[0] + ";base64," + btoa(binary);
        const response = await fetch(env.SUPABASE_URL + "/functions/v1/analyze-chart", {
          method: "POST",
          headers: { "Content-Type": "application/json", "apikey": env.SUPABASE_SERVICE_ROLE_KEY, "x-analysis-worker-secret": env.ANALYSIS_WORKER_SECRET },
          body: JSON.stringify({ imageBase64, settings: current.settings }),
          signal: AbortSignal.timeout(55000)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || "Chart analysis failed (" + response.status + ").");
        return data;
      });
      if (await cancelled() || !result) {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
        return;
      }
      await updateJob(env, jobId, { status: "SAVING", stage: "Saving signal history", progress: 80 });
      const sessionId = await step.do("save-signal-history", async () => saveAnalysis(env, job, result));
      if (await cancelled()) {
        // A cancellation received during persistence must not expose a completed result.
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, analysis_session_id: null, result: null, completed_at: new Date().toISOString() });
        return;
      }
      await updateJob(env, jobId, { status: "COMPLETED", stage: "Analysis complete", progress: 100, analysis_session_id: sessionId, result, completed_at: new Date().toISOString() });
    } catch (error) {
      const current = await getJob(env, jobId).catch(() => null);
      if (current?.status === "CANCEL_REQUESTED" || current?.status === "CANCELLED") {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
      } else {
        await updateJob(env, jobId, { status: "FAILED", stage: "Analysis failed", error_code: "WORKFLOW_FAILED", error_message: String(error.message || error).slice(0, 1000), completed_at: new Date().toISOString() });
        throw error;
      }
    }
  }
}
