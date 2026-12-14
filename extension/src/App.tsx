import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { Camera, Check, ChevronDown, CircleAlert, Eye, EyeOff, KeyRound, LoaderCircle, LogOut, Mail, ShieldCheck, Sparkles, X } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Progress } from "./components/ui";

type Decision = "CALL" | "PUT" | "WAIT";
type Session = { access_token: string; refresh_token: string; expires_at: number; user: { id: string; email?: string } };
type Analysis = { decision: Decision; confidence: number; reason: string; marketType?: string; recommendedExpiry?: string; payoutGate?: string; modelLabel?: string; model?: string; expiryTimestamp?: string; technicalAnalysis?: any; riskFlags?: string[] };
type Job = { jobId: string; status: string; stage?: string; progress?: number; result?: Analysis; error?: string };
type Settings = { marketType: string; timeframe: string; expiryTime: string; minPayout: number; sensitivity: string; aiModel: string; activeIndicators: string[] };
const cfg = (globalThis as typeof globalThis & { TRADING_ASSISTANT_CONFIG?: { SUPABASE_URL: string; SUPABASE_PUBLISHABLE_KEY: string; WORKER_API_URL: string } }).TRADING_ASSISTANT_CONFIG;
const defaults: Settings = { marketType: "REAL", timeframe: "M1", expiryTime: "1m", minPayout: 80, sensitivity: "BALANCED", aiModel: "cloudflare-qwen", activeIndicators: ["RSI", "Bollinger Bands", "MACD", "SMA/EMA"] };
const models = [
  { group: "Cloudflare Workers AI", options: [["cloudflare-qwen", "Qwen 3.8 27B"], ["cloudflare-gemma", "Gemma 4 26B"]] },
  { group: "Groq", options: [["groq-qwen", "Qwen 3.8 27B · Groq"]] },
  { group: "Google Gemini", options: [["gemini-31-flash-lite", "Gemini 3.1 Flash-Lite"], ["gemini-25-flash-lite", "Gemini 2.5 Flash-Lite"]] }
] as const;
const terminal = (status?: string) => ["COMPLETED", "FAILED", "CANCELLED"].includes(status || "");
const errorText = (error: unknown) => error instanceof Error ? error.message : "Something went wrong.";
async function authRequest(path: string, body: unknown, session?: Session) {
  if (!cfg) throw new Error("Extension configuration is missing.");
  const response = await fetch(cfg.SUPABASE_URL + path, { method: "POST", headers: { "Content-Type": "application/json", apikey: cfg.SUPABASE_PUBLISHABLE_KEY, ...(session ? { Authorization: "Bearer " + session.access_token } : {}) }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.msg || data.message || data.error_description || data.error || "Authentication request failed.");
  return data;
}
async function saveSession(data: any): Promise<Session> {
  const next: Session = { access_token: data.access_token, refresh_token: data.refresh_token, expires_at: Math.floor(Date.now() / 1000) + data.expires_in, user: data.user };
  await chrome.storage.local.set({ session: next });
  return next;
}
async function freshSession(session: Session): Promise<Session> {
  if (session.expires_at > Math.floor(Date.now() / 1000) + 90) return session;
  const data = await authRequest("/auth/v1/token?grant_type=refresh_token", { refresh_token: session.refresh_token });
  return saveSession(data);
}
export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authMode, setAuthMode] = useState<"signin" | "signup" | "forgot">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [settings, setSettings] = useState<Settings>(defaults);
  const [screenshot, setScreenshot] = useState<string | null>(null);
  const [marketData, setMarketData] = useState<Record<string, unknown> | null>(null);
  const [marketDataDiagnostic, setMarketDataDiagnostic] = useState("");
  const [job, setJob] = useState<Job | null>(null);
  const [result, setResult] = useState<Analysis | null>(null);
  const [resultJobId, setResultJobId] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [outcomeReady, setOutcomeReady] = useState(false);
  const [outcomeBusy, setOutcomeBusy] = useState(false);
  const [status, setStatus] = useState("Open a Pocket Option chart, capture the visible chart and review the AI interpretation.");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionStage, setActionStage] = useState<"idle" | "capturing" | "starting" | "analyzing">("idle");
  const captureRequestRef = useRef<string | null>(null);
  const cancelCaptureRef = useRef(false);
  const cancelAfterStartRef = useRef(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const configured = Boolean(cfg?.SUPABASE_URL && cfg?.SUPABASE_PUBLISHABLE_KEY && cfg?.WORKER_API_URL);
  const decision = useMemo(() => result?.decision || "WAIT", [result]);

  const load = useCallback(async () => {
    const stored = await chrome.storage.local.get(null) as Record<string, any>;
    if (stored.settings) setSettings({ ...defaults, ...stored.settings });
    if (stored.session) {
      try {
        const next = await freshSession(stored.session as Session);
        setSession(next);
      } catch { await chrome.storage.local.remove("session"); setSession(null); }
    }
    if (stored.lastAnalysis?.result) {
      const age = Date.now() - Date.parse(stored.lastAnalysis.savedAt || "");
      if (Number.isFinite(age) && age < 86400000) { setResult(stored.lastAnalysis.result as Analysis); setResultJobId(stored.lastAnalysis.jobId || null); }
      else await chrome.storage.local.remove(["lastAnalysis", "pendingSignalNotification"]);
    }
    if (stored.activeJobId) {
      const response = await chrome.runtime.sendMessage({ type: "GET_ANALYSIS_JOB", jobId: stored.activeJobId });
      if (response?.ok && response.job) { setJob(response.job as Job); if (!terminal(response.job.status)) setActionStage("analyzing"); }
    }
  }, []);
  useEffect(() => { void load().catch(e => setError(errorText(e))); }, [load]);

  const poll = useCallback(async (id: string) => {
    const response = await chrome.runtime.sendMessage({ type: "GET_ANALYSIS_JOB", jobId: id });
    if (!response?.ok) throw new Error(response?.error || "Could not retrieve analysis status.");
    const next = response.job as Job | null;
    if (!next) return null;
    setJob(next);
    if (next.status === "COMPLETED" && next.result) {
      setResult(next.result); setResultJobId(id); setOutcome(null); setOutcomeReady(false);
      setActionStage("idle");
      setStatus("Analysis complete. Your compact signal notification is available on the chart.");
      await chrome.storage.local.remove("activeJobId");
    } else if (next.status === "FAILED") {
      setActionStage("idle");
      setError(next.error || "Analysis failed.");
      await chrome.storage.local.remove("activeJobId");
    } else if (next.status === "CANCELLED") {
      setActionStage("idle");
      setStatus("Analysis cancelled. Your previous completed result remains available.");
      await chrome.storage.local.remove("activeJobId");
    }
    return next;
  }, []);
  useEffect(() => {
    if (!job?.jobId || terminal(job.status)) return;
    const timer = window.setInterval(() => { void poll(job.jobId).catch(e => setError(errorText(e))); }, 2500);
    return () => window.clearInterval(timer);
  }, [job?.jobId, job?.status, poll]);

  useEffect(() => {
    if (!result || !resultJobId || !["CALL", "PUT"].includes(result.decision)) return;
    let cancelled = false;
    let timer: number | undefined;
    const checkOutcome = async () => {
      const expiry = Date.parse(result.expiryTimestamp || result.technicalAnalysis?.expiry?.expiryTimestamp || "");
      if (!Number.isFinite(expiry)) return;
      if (Date.now() < expiry) { timer = window.setTimeout(checkOutcome, Math.min(expiry - Date.now() + 250, 2147480000)); return; }
      setOutcomeReady(true);
      const response = await chrome.runtime.sendMessage({ type: "GET_SIGNAL_OUTCOME", jobId: resultJobId });
      if (!cancelled && response?.ok) setOutcome(response.outcome?.outcome || null);
    };
    void checkOutcome();
    return () => { cancelled = true; if (timer) window.clearTimeout(timer); };
  }, [result, resultJobId]);
  const submitOutcome = async (value: "successful" | "unsuccessful" | "not_traded") => {
    if (!resultJobId) return;
    setOutcomeBusy(true);
    try {
      const response = await chrome.runtime.sendMessage({ type: "SUBMIT_SIGNAL_OUTCOME", jobId: resultJobId, outcome: value });
      if (!response?.ok) throw new Error(response?.error || "Could not save outcome.");
      setOutcome(response.outcome?.outcome || value);
    } catch (e) { setError(errorText(e)); } finally { setOutcomeBusy(false); }
  };
  const authenticate = async () => {
    setBusy(true); setError(""); setStatus(authMode === "signup" ? "Creating your account…" : "Signing in…");
    try {
      if (!configured) throw new Error("The Supabase URL and publishable key are not configured in extension/config.js.");
      if (!email.trim() || !email.includes("@")) throw new Error("Enter a valid email address.");
      if (authMode === "forgot") {
        await authRequest("/auth/v1/recover", { email: email.trim() });
        setStatus("Password reset email requested. Follow the secure link sent to your inbox.");
      } else {
        if (password.length < 8) throw new Error("Use a password with at least 8 characters.");
        if (authMode === "signup" && password !== confirmPassword) throw new Error("The passwords do not match.");
        const data = authMode === "signup"
          ? await authRequest("/auth/v1/signup", { email: email.trim(), password })
          : await authRequest("/auth/v1/token?grant_type=password", { email: email.trim(), password });
        if (data.access_token && data.refresh_token) {
          const next = await saveSession(data); setSession(next); setStatus("Signed in securely.");
          const stored = await chrome.storage.local.get("activeJobId");
          if (stored.activeJobId) { const response = await chrome.runtime.sendMessage({ type: "GET_ANALYSIS_JOB", jobId: stored.activeJobId }); if (response?.job) setJob(response.job); }
        } else {
          setAuthMode("signin"); setStatus("Account created. Check your email to confirm your address, then sign in.");
        }
      }
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(false); }
  };
  const logout = async () => {
    setBusy(true);
    try {
      if (session) await fetch(cfg!.SUPABASE_URL + "/auth/v1/logout", { method: "POST", headers: { apikey: cfg!.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + session.access_token } });
    } catch { /* local sign-out still clears the device session */ }
    await chrome.storage.local.remove("session"); setSession(null); setAccountOpen(false); setPasswordOpen(false); setStatus("You have been signed out.");
    setBusy(false);
  };
  const requestPasswordReset = () => { setAuthMode("forgot"); setPassword(""); setError(""); };
  const updatePassword = async () => {
    setError("");
    if (newPassword.length < 8) { setError("Use a password with at least 8 characters."); return; }
    if (newPassword !== newPasswordConfirm) { setError("The new passwords do not match."); return; }
    setBusy(true);
    try {
      const current = await freshSession(session!);
      const response = await fetch(cfg!.SUPABASE_URL + "/auth/v1/user", { method: "PUT", headers: { "Content-Type": "application/json", apikey: cfg!.SUPABASE_PUBLISHABLE_KEY, Authorization: "Bearer " + current.access_token }, body: JSON.stringify({ password: newPassword }) });
      const data = await response.json().catch(() => ({})); if (!response.ok) throw new Error(data.message || data.msg || "Password update failed.");
      setNewPassword(""); setNewPasswordConfirm(""); setPasswordOpen(false); setStatus("Password updated successfully.");
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  };
  const updateSetting = <K extends keyof Settings>(key: K, value: Settings[K]) => setSettings(s => ({ ...s, [key]: value }));
  const saveSettings = async () => {
    if (settings.minPayout < 0 || settings.minPayout > 100) throw new Error("Minimum payout must be between 0 and 100.");
    await chrome.storage.local.set({ settings }); return settings;
  };
  const startAnalysisFromCapture = async (capturedScreenshot: string, capturedMarketData: Record<string, unknown>) => {
    const savedSettings = await saveSettings();
    const response = await chrome.runtime.sendMessage({ type: "START_ANALYSIS_JOB", screenshot: capturedScreenshot, settings: { ...savedSettings, marketData: capturedMarketData } });
    if (!response?.ok) throw new Error(response?.error || "Could not start analysis.");
    const nextJob = response.job as Job;
    setJob(nextJob);
    setScreenshot(null);
    setStatus("Analysis started. It continues in the background if this popup closes.");
    if (cancelAfterStartRef.current && nextJob.jobId && !terminal(nextJob.status)) {
      const cancelled = await chrome.runtime.sendMessage({ type: "CANCEL_ANALYSIS_JOB", jobId: nextJob.jobId });
      if (!cancelled?.ok) throw new Error(cancelled.error || "Could not cancel the new analysis job.");
      setActionStage("analyzing");
      setStatus("Cancellation requested. Waiting for the worker to confirm.");
    } else {
      setActionStage(terminal(nextJob.status) ? "idle" : "analyzing");
    }
    cancelAfterStartRef.current = false;
  };
  const startCaptureAndAnalysis = async () => {
    if (job && !terminal(job.status)) return;
    const requestId = crypto.randomUUID();
    captureRequestRef.current = requestId;
    cancelCaptureRef.current = false;
    cancelAfterStartRef.current = false;
    setActionStage("capturing");
    setBusy(true);
    setError("");
    setStatus("Capturing the visible chart…");
    try {
      const response = await chrome.runtime.sendMessage({ type: "CAPTURE_CHART", requestId });
      if (cancelCaptureRef.current || response?.cancelled) {
        setStatus("Chart capture cancelled.");
        return;
      }
      if (!response?.ok) throw new Error(response?.error || "Chart capture failed.");
      const capturedMarketData = response.marketData
        ? { ...response.marketData, capturedAt: response.capturedAt || Date.now() }
        : { source: "visual", sourceConfidence: 0, candles: [], capturedAt: response.capturedAt || Date.now() };
      setScreenshot(response.screenshot);
      setMarketData(capturedMarketData);
      setMarketDataDiagnostic(response.marketDataDiagnostic || "");
      setActionStage("starting");
      setStatus("Chart captured. Sending it for analysis…");
      await startAnalysisFromCapture(response.screenshot, capturedMarketData);
    } catch (e) {
      setActionStage(job && !terminal(job.status) ? "analyzing" : "idle");
      setError(errorText(e));
    } finally {
      captureRequestRef.current = null;
      setBusy(false);
      if (cancelCaptureRef.current) setActionStage("idle");
    }
  };
  const cancelCurrentAction = async () => {
    if (actionStage === "capturing") {
      cancelCaptureRef.current = true;
      const requestId = captureRequestRef.current;
      if (requestId) await chrome.runtime.sendMessage({ type: "CANCEL_CAPTURE", requestId }).catch(() => null);
      setActionStage("idle");
      setStatus("Cancelling chart capture…");
      return;
    }
    if (actionStage === "starting") {
      cancelAfterStartRef.current = true;
      setStatus("Cancellation requested. Stopping the job as soon as the server confirms its ID…");
      return;
    }
    if (actionStage === "analyzing" && job?.jobId) {
      setBusy(true);
      try {
        const response = await chrome.runtime.sendMessage({ type: "CANCEL_ANALYSIS_JOB", jobId: job.jobId });
        if (!response?.ok) throw new Error(response.error || "Could not cancel analysis.");
        setStatus("Cancellation requested. Waiting for the worker to confirm.");
        const latest = await poll(job.jobId);
        if (latest?.status === "CANCELLED") setActionStage("idle");
      } catch (e) { setError(errorText(e)); }
      finally { setBusy(false); }
    }
  };

  if (!session) return <main className="app-shell auth-shell">
    <Brand />
    <Card className="auth-card"><CardHeader><Badge>SECURE ACCOUNT ACCESS</Badge><CardTitle>{authMode === "signup" ? "Create your account" : authMode === "forgot" ? "Reset your password" : "Welcome back."}</CardTitle><p className="muted">{authMode === "signup" ? "Create a private workspace for your chart analysis." : authMode === "forgot" ? "We will send a secure password-reset link to your email." : "Sign in to connect your chart workspace and analysis tools."}</p></CardHeader>
      <CardContent><form onSubmit={e => { e.preventDefault(); void authenticate(); }}>
        <Field label="Email address"><Input type="email" autoComplete="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" /></Field>
        {authMode !== "forgot" && <Field label="Password"><div className="password-wrap"><Input type={showPassword ? "text" : "password"} autoComplete={authMode === "signup" ? "new-password" : "current-password"} required minLength={8} value={password} onChange={e => setPassword(e.target.value)} placeholder="At least 8 characters" /><button type="button" className="icon-button" onClick={() => setShowPassword(v => !v)} aria-label="Toggle password visibility">{showPassword ? <EyeOff size={15}/> : <Eye size={15}/>}</button></div></Field>}
        {authMode === "signup" && <Field label="Confirm password"><Input type={showPassword ? "text" : "password"} autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} placeholder="Enter password again" /></Field>}
        <Button type="submit" variant="primary" className="full" disabled={busy}>{busy ? <LoaderCircle className="spin" size={16}/> : authMode === "forgot" ? <Mail size={16}/> : <ShieldCheck size={16}/>} {authMode === "signup" ? "Create account" : authMode === "forgot" ? "Send reset email" : "Sign in"}</Button>
      </form>
      <div className="auth-links">{authMode === "signin" ? <><button onClick={() => setAuthMode("signup")}>Create an account</button><button onClick={requestPasswordReset}>Forgot password?</button></> : <button onClick={() => { setAuthMode("signin"); setError(""); }}>Back to sign in</button>}</div>
      <Notice error={error} status={status}/>
    </CardContent></Card>
    <Footnote/>
  </main>;

  return <main className="app-shell">
    <header className="topbar"><Brand/><div className="account-menu"><Button variant="ghost" size="sm" onClick={() => setAccountOpen(v => !v)}><span className="avatar">{(session.user.email || "T").slice(0,1).toUpperCase()}</span><span className="account-email">{session.user.email}</span><ChevronDown size={14}/></Button>{accountOpen && <div className="account-pop"><button onClick={() => { setPasswordOpen(v => !v); setAccountOpen(false); }}><KeyRound size={14}/> Change password</button><button onClick={() => void logout()}><LogOut size={14}/> Sign out</button></div>}</div></header>
    {passwordOpen && <Card className="password-card"><CardHeader><CardTitle>Change password</CardTitle></CardHeader><CardContent><Field label="New password"><Input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} minLength={8}/></Field><Field label="Confirm new password"><Input type="password" value={newPasswordConfirm} onChange={e => setNewPasswordConfirm(e.target.value)} minLength={8}/></Field><div className="button-row"><Button variant="primary" onClick={() => void updatePassword()} disabled={busy}>Update password</Button><Button onClick={() => setPasswordOpen(false)}>Cancel</Button></div></CardContent></Card>}
    <div className="welcome"><Badge><Sparkles size={11}/> CHART INTELLIGENCE</Badge><h1>Analysis workspace</h1><p className="muted">Capture a chart, select your model and review a structured interpretation.</p></div>
    <details className="settings-disclosure"><summary>Market, expiry and model settings <span>{settings.marketType} · {settings.timeframe} · {settings.expiryTime}</span></summary><div className="settings-content">
      <div className="form-grid">
        <Field label="Market"><select value={settings.marketType} onChange={e => updateSetting("marketType", e.target.value)}><option>REAL</option><option>OTC</option></select></Field>
        <Field label="Timeframe"><select value={settings.timeframe} onChange={e => updateSetting("timeframe", e.target.value)}>{["S5","S15","S30","M1","M3","M5","M15"].map(x=><option key={x}>{x}</option>)}</select></Field>
        <Field label="Expiry"><select value={settings.expiryTime} onChange={e => updateSetting("expiryTime", e.target.value)}>{["30s","1m","2m","3m","5m"].map(x=><option key={x}>{x}</option>)}</select></Field>
        <Field label="Minimum payout %"><Input type="number" min="0" max="100" value={settings.minPayout} onChange={e => updateSetting("minPayout", Number(e.target.value))}/></Field>
        <Field label="Sensitivity"><select value={settings.sensitivity} onChange={e => updateSetting("sensitivity", e.target.value)}>{["CONSERVATIVE","BALANCED","AGGRESSIVE"].map(x=><option key={x}>{x}</option>)}</select></Field>
      </div>
      <Field label="Selected AI model"><select value={settings.aiModel} onChange={e => updateSetting("aiModel", e.target.value)}>{models.map(group=><optgroup label={group.group} key={group.group}>{group.options.map(([value,label])=><option value={value} key={value}>{label}</option>)}</optgroup>)}</select></Field>
      <p className="helper">Only the selected provider is called. Credentials remain on the server.</p>
    </div></details>
    <Card><CardHeader><CardTitle>Chart capture</CardTitle><span className="step">03 / INPUT</span></CardHeader><CardContent>
      {screenshot ? <div className="preview-wrap"><img src={screenshot} alt="Captured Pocket Option chart"/><Button size="sm" variant="ghost" className="preview-remove" onClick={() => { setScreenshot(null); setMarketData(null); setMarketDataDiagnostic(""); }}><X size={14}/> Remove</Button></div> : <div className="capture-empty"><Camera size={22}/><strong>Capture the visible chart</strong><span>Only the active browser tab is captured when you request it.</span></div>}
      {marketDataDiagnostic && <p className="helper">{marketDataDiagnostic}</p>}
      <div className="button-row"><Button variant="primary" className="full" onClick={() => actionStage === "idle" ? void startCaptureAndAnalysis() : void cancelCurrentAction()} disabled={busy && actionStage === "idle" || actionStage === "analyzing" && !job?.jobId}>{actionStage === "idle" ? <><Camera size={15}/> Capture &amp; Analyze</> : actionStage === "capturing" ? <><X size={15}/> Cancel Capture</> : actionStage === "starting" ? <><X size={15}/> Cancel Analysis</> : <><X size={15}/> Cancel Analysis</>}</Button></div>
    </CardContent></Card>
    {job && <Card><CardHeader><CardTitle>Analysis progress</CardTitle><Badge>{job.status}</Badge></CardHeader><CardContent><p className="job-stage">{job.stage || job.status}</p><Progress value={job.progress || 0}/><div className="progress-meta"><span>{job.status}</span><strong>{job.progress || 0}%</strong></div>{!terminal(job.status) && <p className="helper">Use the main action button above to cancel this analysis.</p>}</CardContent></Card>}
    {result && <Card className="result-card"><CardHeader><CardTitle>Latest interpretation</CardTitle><Badge className={decision}>{decision}</Badge></CardHeader><CardContent><div className="result-score"><strong>{Math.max(0,Math.min(100,Number(result.confidence)||0))}%</strong><span>interpretation confidence</span></div><Progress value={result.confidence}/><p className="result-reason">{result.reason || "No explanation was returned."}</p><div className="result-grid"><Metric label="MARKET" value={result.marketType || settings.marketType}/><Metric label="EXPIRY" value={result.recommendedExpiry || "—"}/><Metric label="PAYOUT" value={result.payoutGate || "—"}/><Metric label="MODEL" value={result.modelLabel || result.model || settings.aiModel}/></div><p className="helper">Confidence is not win probability. Verify independently. Trade Assist does not place trades.</p>
      {result.technicalAnalysis && <details className="technical-disclosure"><summary>Technical readout</summary><div className="technical-content"><p><strong>{result.technicalAnalysis.marketStructure?.trend || "Structure unavailable"}</strong> · {result.technicalAnalysis.candleCount || 0} candles · {result.technicalAnalysis.source === "visual" ? "Visual OHLC estimate" : result.technicalAnalysis.source === "platform" ? "Platform OHLC" : "No OHLC source"}{result.technicalAnalysis.source === "visual" ? " · model-rated " + Math.round((result.technicalAnalysis.sourceConfidence || 0) * 100) + "%" : ""}</p><p>Higher timeframe: {result.technicalAnalysis.higherTimeframeContext?.trend || "unavailable"} · {result.technicalAnalysis.higherTimeframeContext?.aligned === true ? "aligned" : result.technicalAnalysis.higherTimeframeContext?.aligned === false ? "conflicting" : "not confirmed"}</p><p>FVG candidates: {result.technicalAnalysis.smc?.fairValueGaps?.length || 0} · Order block: {result.technicalAnalysis.smc?.orderBlockCandidate ? "candidate" : "none"}</p><p>Nearest zones: {(result.technicalAnalysis.supportResistance || []).slice(0, 3).map((l: any)=>l.type + " " + l.price).join(" · ") || "unavailable"}</p><p>Expiry timing: {result.technicalAnalysis.expiry?.lateCandle ? "late candle" : "not flagged"} · Entry displacement: {result.technicalAnalysis.expiry?.entryDisplacementAtr == null ? "—" : result.technicalAnalysis.expiry.entryDisplacementAtr.toFixed(2) + " ATR"} · Capture age: {result.technicalAnalysis.expiry?.captureAgeMs == null ? "—" : (result.technicalAnalysis.expiry.captureAgeMs / 1000).toFixed(1) + "s"}</p><p>{(result.technicalAnalysis.patterns || []).map((p: any)=>p.name).join(" · ") || "No confirmed candle pattern"}</p><p>RSI: {result.technicalAnalysis.momentum?.rsi ?? "—"} · ATR: {result.technicalAnalysis.volatility?.atr ?? "—"}</p><p>Risk flags: {(result.technicalAnalysis.riskFlags || []).join(", ") || "None"}</p></div></details>}
      {result.decision !== "WAIT" && resultJobId && <div className="outcome-card"><strong>Was this signal successful?</strong>{outcome ? <p className="outcome-recorded">Recorded: {outcome === "successful" ? "👍 Successful" : outcome === "unsuccessful" ? "👎 Unsuccessful" : "Not traded"}</p> : outcomeReady ? <div className="button-row"><Button size="sm" disabled={outcomeBusy} onClick={()=>void submitOutcome("successful")}>👍 Successful</Button><Button size="sm" disabled={outcomeBusy} onClick={()=>void submitOutcome("unsuccessful")}>👎 Unsuccessful</Button><Button size="sm" variant="ghost" disabled={outcomeBusy} onClick={()=>void submitOutcome("not_traded")}>Not traded</Button></div> : <p className="helper">Feedback unlocks after the selected expiry.</p>}</div>}
    </CardContent></Card>}
    <Notice error={error} status={status}/><Footnote/>
  </main>;
}
function Brand() { return <div className="brand"><span className="brand-mark">TA</span><span><strong>TRADE<span>ASSIST</span></strong><small>CHART INTELLIGENCE</small></span></div>; }
function Field({label,children}:{label:string;children:ReactNode}) { return <div className="field"><Label>{label}</Label>{children}</div>; }
function Metric({label,value}:{label:string;value:string}) { return <div className="metric"><small>{label}</small><strong>{value}</strong></div>; }
function Notice({error,status}:{error:string;status:string}) { return <div className="notice-area">{error && <div className="notice error"><CircleAlert size={14}/>{error}</div>}{status && <div className="notice"><Check size={14}/>{status}</div>}</div>; }
function Footnote() { return <p className="footnote"><ShieldCheck size={13}/> Decision support only. No trades are placed automatically.</p>; }