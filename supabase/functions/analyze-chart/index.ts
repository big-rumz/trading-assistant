import { analyzeTechnicalData, type MarketData } from "./technical-analysis.ts";

const MODELS: Record<string, { provider: string; model: string; label: string }> = {
  "cloudflare-qwen": { provider: "cloudflare", model: "@cf/qwen/qwen3.8-27b", label: "Qwen 3.8 27B (Cloudflare)" },
  "cloudflare-gemma": { provider: "cloudflare", model: "@cf/google/gemma-4-26b-a4b-it", label: "Gemma 4 26B (Cloudflare)" },
  "groq-qwen": { provider: "groq", model: "qwen/qwen3.8-27b", label: "Qwen 3.8 27B (Groq)" },
  "gemini-25-flash-lite": { provider: "gemini", model: "gemini-2.5-flash-lite", label: "Gemini 2.5 Flash-Lite" },
  "gemini-31-flash-lite": { provider: "gemini", model: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite" }
};
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set(["image/jpeg", "image/png", "image/webp"]);
const TIMEFRAMES = new Set(["S5", "S15", "S30", "M1", "M3", "M5", "M15"]);
const EXPIRIES = new Set(["30s", "1m", "2m", "3m", "5m"]);
const SENSITIVITIES = new Set(["CONSERVATIVE", "BALANCED", "AGGRESSIVE"]);
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-analysis-worker-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { ...cors, "Content-Type": "application/json" },
});
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

function imageDataUrl(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n]+)$/);
  if (!m || !ALLOWED_MIME.has(m[1])) return null;
  const b64 = m[2].replace(/\s/g, "");
  const bytes = Math.floor(b64.length * 3 / 4);
  return bytes > 0 && bytes <= MAX_IMAGE_BYTES ? "data:" + m[1] + ";base64," + b64 : null;
}

function textValue(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (!Array.isArray(value)) return null;
  const parts = value.map((part) => {
    if (typeof part === "string") return part;
    if (record(part) && typeof part.text === "string") return part.text;
    if (record(part) && typeof part.content === "string") return part.content;
    return "";
  }).filter(Boolean);
  return parts.length ? parts.join("\n") : null;
}

function responseText(value: unknown, depth = 0): string | null {
  if (depth > 4) return null;
  const direct = textValue(value);
  if (direct !== null) return direct;
  if (!record(value)) return null;

  if (Array.isArray(value.candidates) && record(value.candidates[0])) {
    const candidate = value.candidates[0];
    if (record(candidate.content) && Array.isArray(candidate.content.parts)) {
      const parts = candidate.content.parts
        .map((part) => record(part) && typeof part.text === "string" ? part.text : "")
        .filter(Boolean);
      if (parts.length) return parts.join("\n");
    }
  }

  if (Array.isArray(value.choices) && record(value.choices[0])) {
    const choice = value.choices[0];
    if (record(choice.message)) {
      const content = textValue(choice.message.content);
      if (content !== null) return content;
    }
    const choiceText = textValue(choice.text);
    if (choiceText !== null) return choiceText;
  }

  for (const key of ["response", "output_text", "generated_text", "text", "content"]) {
    const content = textValue(value[key]);
    if (content !== null) return content;
  }
  for (const key of ["result", "data", "output", "message"]) {
    const nested = responseText(value[key], depth + 1);
    if (nested !== null) return nested;
  }
  return null;
}

function constantTimeEqual(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  const aa = encoder.encode(a);
  const bb = encoder.encode(b);
  let diff = aa.length ^ bb.length;
  const length = Math.max(aa.length, bb.length);
  for (let i = 0; i < length; i++) diff |= (aa[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);

  const expectedWorkerSecret = Deno.env.get("ANALYSIS_WORKER_SECRET");
  const suppliedWorkerSecret = req.headers.get("x-analysis-worker-secret") ?? "";
  if (!expectedWorkerSecret || !constantTimeEqual(suppliedWorkerSecret, expectedWorkerSecret)) {
    return reply({ error: "Unauthorized analysis caller." }, 401);
  }

  if (Number(req.headers.get("content-length") ?? "0") > 11 * 1024 * 1024) {
    return reply({ error: "Request is too large." }, 413);
  }

  let body: unknown;
  try { body = await req.json(); } catch { return reply({ error: "Invalid JSON body." }, 400); }
  if (!record(body) || !record(body.settings)) return reply({ error: "Expected imageBase64 and settings." }, 400);

  const image = imageDataUrl(body.imageBase64);
  if (!image) return reply({ error: "Use a JPEG, PNG or WebP data URL under 8 MiB." }, 400);

  const s = body.settings;
  const modelKey = typeof s.aiModel === "string" ? s.aiModel : "cloudflare-qwen";
  const selectedModel = MODELS[modelKey];
  if (!selectedModel) return reply({ error: "Unsupported AI model selection." }, 400);
  const market = s.marketType;
  const timeframe = s.timeframe;
  const expiry = s.expiryTime;
  const sensitivity = s.sensitivity ?? "CONSERVATIVE";
  const payout = Number(s.minPayout ?? 80);
  const indicators = Array.isArray(s.activeIndicators)
    ? s.activeIndicators.filter((x): x is string => typeof x === "string").slice(0, 12)
    : [];
  const marketData = record(s.marketData) ? s.marketData as unknown as MarketData : null;
  let technicalAnalysis = marketData
    ? analyzeTechnicalData(marketData, { timeframe: String(timeframe), expiryTime: String(expiry) })
    : { status: "UNAVAILABLE", usable: false, decision: "WAIT", reason: "Reliable structured candle data was not supplied.", expiry: null, riskFlags: ["STRUCTURED_CANDLE_DATA_UNAVAILABLE"] };
  const historicalEvidence = record(body.historicalEvidence) ? body.historicalEvidence : { scope: "unavailable", note: "No historical outcomes were supplied." };
  if (market !== "REAL" && market !== "OTC") return reply({ error: "marketType must be REAL or OTC." }, 400);
  if (typeof timeframe !== "string" || !TIMEFRAMES.has(timeframe)) return reply({ error: "Unsupported timeframe." }, 400);
  if (typeof expiry !== "string" || !EXPIRIES.has(expiry)) return reply({ error: "Unsupported expiryTime." }, 400);
  if (typeof sensitivity !== "string" || !SENSITIVITIES.has(sensitivity)) return reply({ error: "Unsupported sensitivity." }, 400);
  if (!Number.isFinite(payout) || payout < 0 || payout > 100) return reply({ error: "minPayout must be between 0 and 100." }, 400);

  const prompt = [
    "You are a cautious technical-chart image analyst. Analyze only what is visible; never invent prices, candles, indicators or payout values.",
    "Market mode: " + market + ". Treat REAL and OTC as distinct markets. Do not assume OTC prices correspond to an external exchange.",
    "Requested timeframe: " + timeframe + ". Fixed contract expiry: " + expiry + ". Keep this expiry exactly; do not substitute another duration. Minimum payout: " + payout + "%. Sensitivity: " + sensitivity + ". Indicators selected: " + indicators.join(", "),
    "This is fixed-expiry directional analysis, not a spot-Forex hold-until-target trade. Prioritize immediate candle behaviour and whether price can finish on the correct side of the actual contract entry quote at expiry. Higher-timeframe trend and SMC-style structure are context only.",
    "Never treat an unfinished candle as closed. Distinguish observed OHLC from provisional developing-candle values. Treat support/resistance as reaction zones and SMC labels as price-action interpretations, not proof of institutional orders.",
    "Hybrid candle extraction: if structured platform OHLC is supplied, use it and do not re-estimate it. If platform OHLC is unavailable, attempt visual extraction in THIS SAME RESPONSE only when candle boundaries and the price scale are clearly readable. Return the last 25 COMPLETED candles oldest-to-newest in visualCandles as numeric {open,high,low,close} objects. Return visualEntryPrice only if the live quote is clearly legible. Return visualExtractionConfidence from 0 to 1 based on actual readability. If any essential value is unclear, set visualCandles and/or visualEntryPrice to null. Never invent values.",
    "If the current unfinished candle is clearly visible, return visualDevelopingCandle as {open,high,low,close} and visualDevelopingCandleAgeSeconds as a number; otherwise return null for both. Do not include unfinished candles in visualCandles.",
    "Deterministic technical evidence (JSON): " + JSON.stringify(technicalAnalysis),
    "Relevant personal historical outcomes (JSON): " + JSON.stringify(historicalEvidence) + ". Treat these only as descriptive historical evidence, never as a guaranteed probability or standalone trade trigger. Exclude not-traded records and do not over-weight small samples.",
    "If platform OHLC is unavailable, attempt the visual OHLC fallback fields before deciding. A visual fallback is eligible only with at least 25 clearly readable completed candles, a clearly readable live entry quote, and visualExtractionConfidence of at least 0.85; the server will independently validate those extracted values. If visual extraction is incomplete or uncertain, return WAIT. If the deterministic engine has a valid directional decision, do not return the opposite direction; return WAIT when your interpretation conflicts. If the engine is waiting for a missing entry quote, provide visualEntryPrice only when it is clearly visible so the server can re-run the deterministic check.",
    "If the chart is blurry, cropped, obstructed, has fewer than 25 completed candles or is ambiguous, return WAIT.",
    "Return ONLY JSON with keys: decision (CALL|PUT|WAIT), confidence (0-100), recommendedExpiry (30s|1m|2m|3m|5m), detectedPayout (number or null), reason (string), chartQuality (GOOD|LIMITED|POOR), trend (BULLISH|BEARISH|SIDEWAYS|UNCLEAR), riskFlags (string array), visualCandles (array or null), visualEntryPrice (number or null), visualExtractionConfidence (0-1), visualDevelopingCandle (object or null), visualDevelopingCandleAgeSeconds (number or null).",
    "Confidence measures confidence in visual interpretation/setup quality, NOT probability of winning. Never promise profit. If payout is not clearly legible use null."
  ].join("\n");

  let upstream: Response;
  try {
    if (selectedModel.provider === "cloudflare") {
      const account = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
      const token = Deno.env.get("CLOUDFLARE_API_TOKEN");
      if (!account || !token) return reply({ error: "Cloudflare Workers AI credentials are not configured. Add CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN." }, 503);
      const payload: Record<string, unknown> = {
        model: selectedModel.model,
        temperature: 0.1,
        max_completion_tokens: 1600,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: prompt },
          { role: "user", content: [
            { type: "text", text: "Analyze this chart screenshot and return the requested JSON." },
            { type: "image_url", image_url: { url: image } }
          ]}
        ]
      };
      if (modelKey === "cloudflare-qwen") {
        payload.chat_template_kwargs = { enable_thinking: false };
      }
      upstream = await fetch("https://api.cloudflare.com/client/v4/accounts/" + account + "/ai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(45000)
      });
    } else if (selectedModel.provider === "groq") {
      const apiKey = Deno.env.get("GROQ_API_KEY");
      if (!apiKey) return reply({ error: "Groq is not configured. Add GROQ_API_KEY to Supabase Edge Function secrets." }, 503);
      upstream = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Authorization": "Bearer " + apiKey, "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel.model,
          temperature: 0.1,
          max_completion_tokens: 1000,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: prompt },
            { role: "user", content: [
              { type: "text", text: "Analyze this chart screenshot and return the requested JSON." },
              { type: "image_url", image_url: { url: image } }
            ]}
          ]
        }),
        signal: AbortSignal.timeout(45000)
      });
    } else {
      const apiKey = Deno.env.get("GEMINI_API_KEY");
      if (!apiKey) return reply({ error: "Gemini is not configured. Add GEMINI_API_KEY to Supabase Edge Function secrets." }, 503);
      const mimeType = image.slice(5, image.indexOf(";"));
      const base64 = image.slice(image.indexOf(",") + 1);
      upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + selectedModel.model + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: prompt }] },
          contents: [{ role: "user", parts: [
            { text: "Analyze this chart screenshot and return the requested JSON." },
            { inlineData: { mimeType, data: base64 } }
          ]}],
          generationConfig: { temperature: 0.1, maxOutputTokens: 1600, responseMimeType: "application/json" }
        }),
        signal: AbortSignal.timeout(45000)
      });
    }
  } catch {
    return reply({ error: selectedModel.label + " request failed or timed out." }, 502);
  }

  const upstreamText = await upstream.text();
  let upstreamBody: unknown = null;
  try { upstreamBody = JSON.parse(upstreamText); } catch { /* Keep non-JSON errors opaque. */ }
  if (!upstream.ok) {
    const providerErrors = record(upstreamBody) && Array.isArray(upstreamBody.errors)
      ? upstreamBody.errors.slice(0, 5).map((item) => {
          if (!record(item)) return null;
          return {
            code: typeof item.code === "number" || typeof item.code === "string" ? item.code : undefined,
            message: typeof item.message === "string" ? item.message.slice(0, 500) : undefined,
          };
        }).filter(Boolean)
      : [];
    const errorMessage = record(upstreamBody) && record(upstreamBody.error) && typeof upstreamBody.error.message === "string"
      ? upstreamBody.error.message.slice(0, 500) : undefined;
    console.error("Vision provider upstream failure:", JSON.stringify({
      provider: selectedModel.provider, model: selectedModel.model, status: upstream.status,
      errors: providerErrors, message: errorMessage
    }));
    return reply({ error: selectedModel.label + " is temporarily unavailable.", provider: selectedModel.provider, providerStatus: upstream.status }, 502);
  }

  const raw = responseText(upstreamBody);
  if (!raw) return reply({ error: "Vision model returned no readable response. No signal generated." }, 502);
  let parsed: unknown;
  const normalized = raw.trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/, "").trim();
  try { parsed = JSON.parse(normalized); } catch {
    return reply({ error: "Vision model response was not valid JSON. No signal generated." }, 502);
  }
  if (!record(parsed)) return reply({ error: "Invalid model response. No signal generated." }, 502);

  const decision = parsed.decision;
  const confidence = Number(parsed.confidence);
  // The user's selected contract expiry is authoritative; the model cannot silently change it.
  const recommendedExpiry = expiry;
  const detectedPayout = parsed.detectedPayout == null ? null : Number(parsed.detectedPayout);
  const reason = typeof parsed.reason === "string" ? parsed.reason.slice(0, 1000) : "";
  const quality = ["GOOD", "LIMITED", "POOR"].includes(String(parsed.chartQuality)) ? parsed.chartQuality : "LIMITED";

  if (!["CALL", "PUT", "WAIT"].includes(String(decision)) ||
      !Number.isFinite(confidence) || confidence < 0 || confidence > 100 ||
      (detectedPayout !== null && (!Number.isFinite(detectedPayout) || detectedPayout < 0 || detectedPayout > 100)) ||
      !reason) return reply({ error: "Model returned invalid signal fields. No signal generated." }, 502);

  const modelVisualEntryPrice = typeof parsed.visualEntryPrice === "number" && Number.isFinite(parsed.visualEntryPrice) ? parsed.visualEntryPrice : null;
  const visualEntryPrice = typeof marketData?.entryPrice === "number" && Number.isFinite(marketData.entryPrice) ? marketData.entryPrice : modelVisualEntryPrice;
  const visualEntryPriceSource = typeof marketData?.entryPrice === "number" && Number.isFinite(marketData.entryPrice) ? (marketData.entryPriceSource || "platform_quote") : (modelVisualEntryPrice !== null ? "visual_quote_estimate" : null);
  const capturedAtValue = Number(marketData?.capturedAt);
  const capturedAt = Number.isFinite(capturedAtValue) && capturedAtValue > 0 ? capturedAtValue : Date.now();
  if (marketData?.source === "platform" && technicalAnalysis.status === "ANALYZED" &&
      Array.isArray(technicalAnalysis.riskFlags) && technicalAnalysis.riskFlags.includes("PLATFORM_ENTRY_QUOTE_UNAVAILABLE") &&
      visualEntryPrice !== null) {
    const hybridData: MarketData = { ...marketData, entryPrice: visualEntryPrice, entryPriceSource: "visual_quote_estimate", entryTimestamp: capturedAt };
    technicalAnalysis = analyzeTechnicalData(hybridData, { timeframe: String(timeframe), expiryTime: String(expiry) });
  }
  if (technicalAnalysis.usable !== true && marketData?.source !== "platform" && Array.isArray(parsed.visualCandles)) {
    const rawCandles = parsed.visualCandles.slice(-300);
    const visualConfidence = Number(parsed.visualExtractionConfidence);
    const secondsByTimeframe: Record<string, number> = { S5: 5, S15: 15, S30: 30, M1: 60, M3: 180, M5: 300, M15: 900 };
    const barMs = (secondsByTimeframe[String(timeframe)] || 60) * 1000;
    const visualCandles: { timestamp: number; open: number; high: number; low: number; close: number }[] = [];
    for (let i = 0; i < rawCandles.length; i++) {
      const candle = rawCandles[i];
      if (!record(candle)) continue;
      const { open, high, low, close } = candle;
      if (![open, high, low, close].every(value => typeof value === "number" && Number.isFinite(value)) ||
          (high as number) < Math.max(open as number, close as number) || (low as number) > Math.min(open as number, close as number) || (high as number) < (low as number)) continue;
      visualCandles.push({ timestamp: capturedAt - (rawCandles.length - i) * barMs, open: open as number, high: high as number, low: low as number, close: close as number });
    }
    let developingCandle: MarketData["developingCandle"] = null;
    const visualDeveloping = record(parsed.visualDevelopingCandle) ? parsed.visualDevelopingCandle : null;
    const developingAge = Number(parsed.visualDevelopingCandleAgeSeconds);
    if (visualDeveloping && Number.isFinite(developingAge) && developingAge >= 0 && developingAge <= barMs / 1000) {
      const { open, high, low, close } = visualDeveloping;
      if ([open, high, low, close].every(value => typeof value === "number" && Number.isFinite(value)) &&
          (high as number) >= Math.max(open as number, close as number) && (low as number) <= Math.min(open as number, close as number) && (high as number) >= (low as number)) {
        developingCandle = { timestamp: capturedAt - developingAge * 1000, open: open as number, high: high as number, low: low as number, close: close as number };
      }
    }
    if (visualCandles.length >= 25 && visualCandles.length === rawCandles.length) {
      const visualData: MarketData = { source: "visual", sourceConfidence: Number.isFinite(visualConfidence) ? visualConfidence : 0, candles: visualCandles, developingCandle, entryPrice: visualEntryPrice, entryPriceSource: visualEntryPriceSource, entryTimestamp: visualEntryPrice !== null ? (typeof marketData?.entryTimestamp === "number" && Number.isFinite(marketData.entryTimestamp) ? marketData.entryTimestamp : capturedAt) : null, capturedAt, symbol: typeof marketData?.symbol === "string" ? marketData.symbol : null };
      technicalAnalysis = analyzeTechnicalData(visualData, { timeframe: String(timeframe), expiryTime: String(expiry) });
    }
  }
  // Enforce payout eligibility in code, not by relying on the vision model to obey the prompt.
  // If payout cannot be read, eligibility is unverified and the only safe result is WAIT.
  const payoutEligible = detectedPayout === null || detectedPayout >= payout;
  const payoutGate = detectedPayout === null ? "UNVERIFIED" : payoutEligible ? "PASS" : "FAIL";
  const technicalDirection = technicalAnalysis.decision;
  const technicalGatePass = technicalAnalysis.usable === true &&
    (technicalDirection === "CALL" || technicalDirection === "PUT") && decision === technicalDirection;
  const finalDecision = quality === "POOR" || !payoutEligible || !technicalGatePass ? "WAIT" : decision;
  const finalReason = !payoutEligible
    ? detectedPayout === null
      ? reason + " Payout could not be verified against the " + payout + "% minimum, so the result is WAIT."
      : reason + " Detected payout " + detectedPayout + "% is below the configured " + payout + "% minimum, so the result is WAIT."
    : quality === "POOR" ? reason + " Chart quality is poor, so the result is WAIT."
    : !technicalGatePass ? reason + " Deterministic technical validation did not confirm the same direction with reliable candle and expiry evidence, so the result is WAIT."
    : detectedPayout === null ? reason + " Payout could not be verified from the screenshot; check the platform payout before entering."
    : reason;
  const riskFlags = Array.isArray(parsed.riskFlags)
    ? parsed.riskFlags.filter((x) => typeof x === "string").slice(0, 8)
    : [];
  if (!payoutEligible) riskFlags.push("PAYOUT_BELOW_MINIMUM");
  else if (detectedPayout === null) riskFlags.push("PAYOUT_NOT_VERIFIED");
  if (!technicalGatePass) riskFlags.push("TECHNICAL_VALIDATION_NOT_PASSED");
  for (const flag of (Array.isArray(technicalAnalysis.riskFlags) ? technicalAnalysis.riskFlags : [])) {
    if (typeof flag === "string" && riskFlags.length < 10 && !riskFlags.includes(flag)) riskFlags.push(flag);
  }

  const expirySecondsByChoice: Record<string, number> = { "30s": 30, "1m": 60, "2m": 120, "3m": 180, "5m": 300 };
  const signalIssuedAt = Date.now();
  const signalExpiryTimestamp = new Date(signalIssuedAt + (expirySecondsByChoice[recommendedExpiry] || 60) * 1000).toISOString();

  return reply({
    decision: finalDecision,
    confidence: quality === "POOR" ? Math.min(confidence, 25) : confidence,
    recommendedExpiry,
    detectedPayout,
    payoutGate,
    reason: finalReason,
    chartQuality: quality,
    trend: parsed.trend ?? "UNCLEAR",
    technicalAnalysis,
    historicalEvidence,
    entryPrice: technicalAnalysis?.expiry?.entryPrice ?? null,
    entryPriceSource: technicalAnalysis?.expiry?.entryPriceSource ?? null,
    entryTimestamp: technicalAnalysis?.expiry?.entryTimestamp ? new Date(technicalAnalysis.expiry.entryTimestamp).toISOString() : null,
    signalIssuedAt: new Date(signalIssuedAt).toISOString(),
    expiryTimestamp: signalExpiryTimestamp,
    riskFlags: riskFlags.slice(0, 10),
    marketType: market,
    model: selectedModel.model,
    modelProvider: selectedModel.provider,
    modelLabel: selectedModel.label,
    disclaimer: "AI chart interpretation is uncertain. Confidence is not a win probability. Verify independently and use demo testing before risking money."
  });
});
