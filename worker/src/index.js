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
  return { apikey: env.SUPABASE_SERVICE_ROLE_KEY, ...extra };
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
async function updateJobIfStatuses(env, id, statuses, patch) {
  const filter = statuses.join(",");
  const response = await fetch(supabaseUrl(env, "/rest/v1/analysis_jobs?id=eq." + encodeURIComponent(id) + "&status=in.(" + filter + ")"), {
    method: "PATCH",
    headers: adminHeaders(env, { "Content-Type": "application/json", Prefer: "return=representation" }),
    body: JSON.stringify({ ...patch, updated_at: new Date().toISOString() })
  });
  const rows = await readJson(response);
  return rows[0] || null;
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
  if (typeof data.signedURL !== "string" || !data.signedURL) {
    throw new Error("Supabase did not return a signed screenshot URL.");
  }
  // Supabase Storage returns a path relative to /storage/v1 (for example,
  // /object/sign/<bucket>/<path>?token=...). Preserve absolute URLs, and
  // add the Storage API prefix before resolving relative paths.
  if (/^https?:\/\//i.test(data.signedURL)) return data.signedURL;
  const storagePath = data.signedURL.startsWith("/storage/v1/")
    ? data.signedURL
    : data.signedURL.startsWith("/")
      ? "/storage/v1" + data.signedURL
      : "/storage/v1/" + data.signedURL;
  return new URL(storagePath, env.SUPABASE_URL).toString();
}
async function saveAnalysis(env, job, result) {
  const response = await fetch(supabaseUrl(env, "/rest/v1/rpc/complete_analysis_job"), {
    method: "POST",
    headers: adminHeaders(env, { "Content-Type": "application/json" }),
    body: JSON.stringify({ p_job_id: job.id, p_result: result })
  });
  return await readJson(response);
}

async function getHistoricalEvidence(env, job) {
  const settings = job.settings || {};
  const asset = settings.marketData?.symbol || null;
  let query = "/rest/v1/performance_signal_records?user_id=eq." + encodeURIComponent(job.user_id) +
    "&market_type=eq." + encodeURIComponent(settings.marketType || "REAL") +
    "&timeframe=eq." + encodeURIComponent(settings.timeframe || "M1") +
    "&expiry_time=eq." + encodeURIComponent(settings.expiryTime || "1m");
  if (asset) query += "&asset=eq." + encodeURIComponent(asset);
  query += "&select=decision,technical_snapshot,performance_signal_outcomes(outcome,source)&order=created_at.desc&limit=300";
  const response = await fetch(supabaseUrl(env, query), { headers: adminHeaders(env), signal: AbortSignal.timeout(10000) });
  const rows = await readJson(response);
  const summary = { scope: "personal", marketType: settings.marketType || "REAL", timeframe: settings.timeframe || "M1", expiryTime: settings.expiryTime || "1m", asset: asset || "ALL_ASSETS", minimumSampleForRate: 30, directions: {}, patternGroups: [] };
  const groups = new Map();
  for (const decision of ["CALL", "PUT"]) {
    const counts = { selfReported: { successful: 0, unsuccessful: 0 }, verified: { successful: 0, unsuccessful: 0 } };
    for (const row of rows) {
      if (row.decision !== decision) continue;
      const technical = row.technical_snapshot || {};
      const patternNames = (technical.patterns || []).map(p => p?.name).filter(Boolean).sort().slice(0, 2);
      const trend = technical.marketStructure?.trend || "UNCLEAR";
      const signature = trend + " | " + (patternNames.join(" + ") || "NO_CONFIRMED_PATTERN");
      for (const outcome of row.performance_signal_outcomes || []) {
        if (!["successful", "unsuccessful"].includes(outcome.outcome)) continue;
        const bucket = outcome.source === "verified" ? counts.verified : counts.selfReported;
        bucket[outcome.outcome]++;
        const key = decision + "::" + signature + "::" + outcome.source;
        const group = groups.get(key) || { decision, signature, source: outcome.source, successful: 0, unsuccessful: 0 };
        group[outcome.outcome]++; groups.set(key, group);
      }
    }
    const selfN = counts.selfReported.successful + counts.selfReported.unsuccessful;
    const verifiedN = counts.verified.successful + counts.verified.unsuccessful;
    summary.directions[decision] = {
      selfReported: { sampleCount: selfN, successful: counts.selfReported.successful, unsuccessful: counts.selfReported.unsuccessful, historicalRate: selfN >= 30 ? Number((counts.selfReported.successful / selfN * 100).toFixed(1)) : null },
      verified: { sampleCount: verifiedN, successful: counts.verified.successful, unsuccessful: counts.verified.unsuccessful, historicalRate: verifiedN >= 30 ? Number((counts.verified.successful / verifiedN * 100).toFixed(1)) : null }
    };
  }
  summary.patternGroups = Array.from(groups.values()).map(group => {
    const sampleCount = group.successful + group.unsuccessful;
    return { ...group, sampleCount, historicalRate: sampleCount >= 30 ? Number((group.successful / sampleCount * 100).toFixed(1)) : null };
  }).sort((a,b) => b.sampleCount - a.sampleCount).slice(0, 12);
  summary.note = "Personal historical outcomes only. Asset-scoped when a symbol is available. Not-traded records are excluded. Rates are withheld below 30 resolved outcomes and are not probabilities of the next contract.";
  return summary;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") return json({ ok: true, service: "Trading Assistant API", runtime: "Cloudflare Workers" });
    if (url.pathname === "/download" || url.pathname === "/download/") return Response.redirect(DOWNLOAD_URL, 302);
    if (url.pathname.startsWith("/api/signals")) {
      if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) return json({ error: "Worker backend is not configured." }, 503);
      const user = await authenticatedUser(request, env);
      if (!user?.id) return json({ error: "Authentication required." }, 401);

      if (url.pathname === "/api/signals" && request.method === "GET") {
        const requested = Number(url.searchParams.get("limit") || 3);
        const limit = Math.max(1, Math.min(100, Number.isFinite(requested) ? Math.floor(requested) : 3));
        const query = "/rest/v1/signals?user_id=eq." + encodeURIComponent(user.id) +
          "&expires_at=gt." + encodeURIComponent(new Date().toISOString()) +
          "&select=id,decision,confidence,reason,market_type,recommended_expiry,detected_payout,created_at,expires_at,analysis_details,model_provider,model_name" +
          "&order=created_at.desc&limit=" + limit;
        const response = await fetch(supabaseUrl(env, query), { headers: adminHeaders(env) });
        const signals = await readJson(response);
        return json({ signals });
      }

      if (url.pathname === "/api/signals" && request.method === "DELETE") {
        const response = await fetch(supabaseUrl(env, "/rest/v1/signals?user_id=eq." + encodeURIComponent(user.id)), {
          method: "DELETE",
          headers: adminHeaders(env, { Prefer: "return=representation" })
        });
        const deleted = await readJson(response);
        return json({ deleted: deleted.length });
      }

      const signalMatch = /^\/api\/signals\/([0-9a-f-]+)$/i.exec(url.pathname);
      if (signalMatch && request.method === "DELETE") {
        const response = await fetch(supabaseUrl(env, "/rest/v1/signals?id=eq." + encodeURIComponent(signalMatch[1]) +
          "&user_id=eq." + encodeURIComponent(user.id)), {
          method: "DELETE",
          headers: adminHeaders(env, { Prefer: "return=representation" })
        });
        const deleted = await readJson(response);
        if (!deleted.length) return json({ error: "Signal not found." }, 404);
        return json({ deleted: 1 });
      }
      return json({ error: "Method not allowed." }, 405);
    }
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
          !["cloudflare-qwen", "cloudflare-gemma", "groq-qwen", "gemini-35-flash-lite", "gemini-38-flash"].includes(settings.aiModel || "cloudflare-qwen") ||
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
          await updateJob(env, id, { workflow_instance_id: id });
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
        const changed = await updateJobIfStatuses(env, id, ["QUEUED", "UPLOADING", "ANALYZING", "SAVING"], {
          status: "CANCEL_REQUESTED", stage: "Cancellation requested", cancel_requested_at: new Date().toISOString()
        });
        const latest = changed || await getJob(env, id);
        return json({ jobId: id, status: latest.status }, latest.status === "CANCEL_REQUESTED" ? 202 : 200);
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
      const marked = await step.do("mark-analyzing", async () => updateJobIfStatuses(env, jobId, ["QUEUED"], {
        status: "ANALYZING", stage: "Analyzing chart with selected vision model", progress: 40, started_at: new Date().toISOString()
      }));
      if (!marked && await cancelled()) {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
        return;
      }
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
          body: JSON.stringify({ imageBase64, settings: current.settings, historicalEvidence: await getHistoricalEvidence(env, current) }),
          signal: AbortSignal.timeout(55000)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error((data.error || "Chart analysis failed") + (data.providerStatus ? " (provider HTTP " + data.providerStatus + ")" : "") + (data.providerMessage ? ": " + String(data.providerMessage).slice(0, 260) : "") + ".");
        return data;
      });
      if (await cancelled() || !result) {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
        return;
      }
      const saving = await updateJobIfStatuses(env, jobId, ["ANALYZING"], { status: "SAVING", stage: "Saving signal history", progress: 80 });
      if (!saving && await cancelled()) {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
        return;
      }
      const sessionId = await step.do("save-signal-history-atomically", async () => saveAnalysis(env, job, result));
      if (!sessionId) {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, result: null, completed_at: new Date().toISOString() });
        return;
      }
      await updateJob(env, jobId, { status: "COMPLETED", stage: "Analysis complete", progress: 100, analysis_session_id: sessionId, result, completed_at: new Date().toISOString() });
    } catch (error) {
      const current = await getJob(env, jobId).catch(() => null);
      if (current?.status === "COMPLETED") {
        return;
      } else if (current?.status === "CANCEL_REQUESTED" || current?.status === "CANCELLED") {
        await updateJob(env, jobId, { status: "CANCELLED", stage: "Cancelled", progress: 0, completed_at: new Date().toISOString() });
      } else {
        await updateJobIfStatuses(env, jobId, ["QUEUED", "UPLOADING", "ANALYZING", "SAVING"], {
          status: "FAILED", stage: "Analysis failed", error_code: "WORKFLOW_FAILED",
          error_message: String(error.message || error).slice(0, 1000), completed_at: new Date().toISOString()
        });
        throw error;
      }
    }
  }
}
