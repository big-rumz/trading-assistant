import { useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { ArrowUpRight, BookOpen, CheckCircle2, Chrome, Download, FileArchive, LogOut, MonitorDown, RefreshCw, ShieldCheck, Smartphone, Sparkles, Trash2, UserRound, AlertCircle } from "lucide-react";
import { isSupabaseConfigured, supabase } from "./lib/supabase";

const extensionZip = "https://github.com/big-rumz/trading-assistant/releases/download/extension-latest/trading-assistant-extension.zip";
const repository = "https://github.com/big-rumz/trading-assistant";
type Signal = { id: string; decision: "CALL"|"PUT"|"WAIT"; confidence: number; reason: string; market_type: string; recommended_expiry: string; created_at: string; expires_at: string; model_name?: string|null };

export default function App() {
  const [session,setSession] = useState<any>(null);
  const [authMode,setAuthMode] = useState<"signin"|"signup"|"reset"|"update">("signin");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [newPassword,setNewPassword] = useState("");
  const [status,setStatus] = useState("");
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [signals,setSignals] = useState<Signal[]>([]);
  const [profileDraft,setProfileDraft] = useState("");
  const [refreshing,setRefreshing] = useState(false);
  const [clearConfirmOpen,setClearConfirmOpen] = useState(false);
  const recovery = useMemo(()=>new URLSearchParams(window.location.search).get("type")==="recovery",[]);
  useEffect(()=>{if(!clearConfirmOpen)return;const onKeyDown=(event:KeyboardEvent)=>{if(event.key==="Escape"&&!busy)setClearConfirmOpen(false);};window.addEventListener("keydown",onKeyDown);return()=>window.removeEventListener("keydown",onKeyDown);},[clearConfirmOpen,busy]);
  useEffect(()=>{
    if(!supabase)return;
    void supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>setSession(next));
    if(recovery)setAuthMode("update");
    return ()=>subscription.unsubscribe();
  },[recovery]);
  const loadAccount = async () => {
    if(!supabase||!session?.user?.id)return;
    setRefreshing(true);setError("");
    try{
      const [history,profileResult]=await Promise.all([
        supabase.from("signals").select("id,decision,confidence,reason,market_type,recommended_expiry,created_at,expires_at,model_name").gt("expires_at",new Date().toISOString()).order("created_at",{ascending:false}).limit(100),
        supabase.from("profiles").select("display_name").eq("id",session.user.id).maybeSingle()
      ]);
      if(history.error)throw history.error;
      if(profileResult.error)throw profileResult.error;
      setSignals((history.data||[]) as Signal[]);
      setProfileDraft(profileResult.data?.display_name||"");
    }catch(e){setError(e instanceof Error?e.message:"Could not load account data.");}
    finally{setRefreshing(false);}
  };
  useEffect(()=>{if(session)void loadAccount();},[session?.user?.id]);
  const authenticate=async(e:FormEvent)=>{
    e.preventDefault();if(!supabase)return;setBusy(true);setError("");setStatus("");
    try{
      if(authMode==="signin"){const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;setStatus("Signed in successfully.");}
      else if(authMode==="signup"){const {data,error}=await supabase.auth.signUp({email,password});if(error)throw error;setStatus(data.session?"Account created and signed in.":"Account created. Confirm your email, then sign in.");setAuthMode("signin");}
      else if(authMode==="reset"){const {error}=await supabase.auth.resetPasswordForEmail(email);if(error)throw error;setStatus("Password reset email sent. Open the secure link to finish resetting your password.");}
      else {const {error}=await supabase.auth.updateUser({password:newPassword});if(error)throw error;setStatus("Password updated successfully.");setAuthMode("signin");window.history.replaceState({}, "", window.location.pathname);}
    }catch(e){setError(e instanceof Error?e.message:"Authentication failed.");}finally{setBusy(false);}
  };
  const signOut=async()=>{if(!supabase)return;await supabase.auth.signOut();setSignals([]);setStatus("You have signed out.");};
  const saveProfile=async()=>{
    if(!supabase||!session)return;setBusy(true);setError("");
    try{const {error}=await supabase.from("profiles").upsert({id:session.user.id,display_name:profileDraft,updated_at:new Date().toISOString()});if(error)throw error;setStatus("Profile saved.");}
    catch(e){setError(e instanceof Error?e.message:"Could not save profile.");}finally{setBusy(false);}
  };
  const deleteSignal=async(id:string)=>{
    if(!supabase)return;const {error}=await supabase.from("signals").delete().eq("id",id);if(error){setError(error.message);return;}setSignals(rows=>rows.filter(row=>row.id!==id));
  };
  const clearHistory=async()=>{
    if(!supabase)return;setBusy(true);setError("");
    try{const {error}=await supabase.from("signals").delete().gt("expires_at","1970-01-01T00:00:00.000Z");if(error)throw error;setSignals([]);setClearConfirmOpen(false);setStatus("Signal history cleared.");}
    catch(e){setError(e instanceof Error?e.message:"Could not clear signal history.");}
    finally{setBusy(false);}
  };
  return <main className="download-shell">
    <header className="site-header">
      <a className="brand" href="#" aria-label="Trade Assist home"><span className="brand-mark">TA</span><span><strong>TRADE<span>ASSIST</span></strong><small>CHART INTELLIGENCE</small></span></a>
      <span className="header-status"><i/> EXTENSION PORTAL</span>
    </header>
    <section className="hero">
      <div className="hero-copy">
        <span className="eyebrow"><Sparkles size={14}/> POCKET OPTION COMPANION</span>
        <h1>Sharper chart reads.<br/><em>One focused workspace.</em></h1>
        <p>Trade Assist brings AI-assisted chart interpretation directly into your browser. Capture the chart, choose your settings, and review the analysis without juggling separate tools.</p>
        <div className="hero-actions"><a className="button-primary" href={extensionZip}><Download size={17}/> Download extension ZIP</a><a className="button-quiet" href={repository} target="_blank" rel="noreferrer">View source <ArrowUpRight size={15}/></a></div>
        <p className="download-note"><ShieldCheck size={14}/> Standalone extension package. No backend secrets are included.</p>
      </div>
      <div className="hero-visual" aria-label="Trade Assist extension preview">
        <div className="visual-top"><span/><span/><span/><small>TRADE ASSIST · CHART INTELLIGENCE</small></div>
        <div className="visual-label">MARKET SNAPSHOT <b>REAL · M1</b></div>
        <div className="chart-art"><div className="chart-grid"/><svg viewBox="0 0 460 180" role="img" aria-label="Decorative market chart"><path d="M0 132 L35 118 L64 135 L92 94 L121 108 L150 75 L178 96 L209 55 L240 73 L270 39 L302 61 L331 32 L362 55 L394 20 L430 38 L460 12" fill="none" stroke="#62dcb6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg></div>
        <div className="signal-preview"><span className="signal-icon"><Sparkles size={17}/></span><div><small>COMPACT CHART SIGNAL</small><strong>CALL · Short explanation</strong></div><span className="ready">READY</span></div>
      </div>
    </section>
    <section className="feature-strip">
      <article><span className="feature-icon"><MonitorDown size={18}/></span><div><strong>Persistent chart panel</strong><p>Keep the latest signal close to the chart without blocking the workspace.</p></div></article>
      <article><span className="feature-icon"><ShieldCheck size={18}/></span><div><strong>Private account history</strong><p>Your saved signals are scoped to your authenticated account.</p></div></article>
      <article><span className="feature-icon"><Smartphone size={18}/></span><div><strong>Chromium compatible</strong><p>Install the unpacked extension in a browser that supports Manifest V3.</p></div></article>
    </section>
    <section className="install-section"><div className="section-intro"><span className="eyebrow">GET STARTED</span><h2>Install the extension</h2><p>Download the ZIP, extract it, and load the extracted folder in your Chromium browser's extension manager.</p></div>
      <div className="steps"><article><span>01</span><div><strong>Download package</strong><p>Use the official release ZIP above.</p></div><FileArchive size={19}/></article><article><span>02</span><div><strong>Extract the ZIP</strong><p>Keep the extracted folder available on your device.</p></div><BookOpen size={19}/></article><article><span>03</span><div><strong>Load unpacked</strong><p>Enable developer mode and select the extracted extension folder.</p></div><Chrome size={19}/></article></div>
    </section>
    <section className="account-section">
      <div className="account-heading"><div><span className="eyebrow"><UserRound size={13}/> ACCOUNT PORTAL</span><h2>{session?"Your account":"Sign in or create an account"}</h2><p>Manage your Trade Assist account and access your recent signals. History is not shown in the extension toolbar popup.</p></div>{session&&<button className="button-quiet" onClick={()=>void signOut()}><LogOut size={15}/> Sign out</button>}</div>
      {!isSupabaseConfigured||!supabase?<p className="portal-message error">Add the Supabase URL and publishable key to the dashboard environment to enable account access.</p>:!session?<div className="portal-auth">
        <div className="auth-tabs">{(["signin","signup","reset"] as const).map(mode=><button key={mode} className={authMode===mode?"active":""} onClick={()=>setAuthMode(mode)}>{mode==="signin"?"Sign in":mode==="signup"?"Create account":"Forgot password"}</button>)}</div>
        <form onSubmit={authenticate} className="portal-form"><label>Email address<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com"/></label>{authMode!=="reset"&&<label>Password<input type="password" required minLength={8} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 8 characters"/></label>}<button className="button-primary" disabled={busy}>{busy?"Please wait…":authMode==="signin"?"Sign in":authMode==="signup"?"Create account":"Send reset email"}</button></form>
      </div>:authMode==="update"?<form className="portal-form update-form" onSubmit={authenticate}><label>New password<input type="password" required minLength={8} value={newPassword} onChange={e=>setNewPassword(e.target.value)} placeholder="At least 8 characters"/></label><button className="button-primary" disabled={busy}>Update password</button></form>:<div className="account-workspace">
        <div className="profile-card"><div className="profile-title"><UserRound size={17}/><strong>Profile settings</strong></div><label>Display name<input value={profileDraft} onChange={e=>setProfileDraft(e.target.value)} placeholder="Your display name"/></label><button className="button-quiet" onClick={()=>void saveProfile()} disabled={busy}>Save profile</button><p className="profile-email">{session.user.email}</p></div>
        <div className="history-card"><div className="history-title"><div><strong>Recent signal history</strong><small>Automatically removed after 24 hours</small></div><button className="icon-refresh" onClick={()=>void loadAccount()} disabled={refreshing}><RefreshCw size={15}/></button></div>
          {signals.length===0?<p className="empty-history">No saved signals in the last 24 hours.</p>:<div className="history-table">{signals.map(signal=><article className="history-item" key={signal.id}><span className={"signal-badge "+signal.decision}>{signal.decision}</span><div className="history-copy"><strong>{signal.market_type} · {Math.round(Number(signal.confidence)||0)}% confidence</strong><p>{signal.reason}</p><small>{new Date(signal.created_at).toLocaleString()} · {signal.recommended_expiry}</small></div><button className="delete-signal" title="Delete signal" onClick={()=>void deleteSignal(signal.id)}><Trash2 size={15}/></button></article>)}</div>}
          {signals.length>0&&<button className="clear-history" onClick={()=>setClearConfirmOpen(true)}>Clear all signals</button>}
        </div>
      </div>}
      {status&&<p className="portal-message"><CheckCircle2 size={14}/>{status}</p>}{error&&<p className="portal-message error"><AlertCircle size={14}/>{error}</p>}
    </section>
    {clearConfirmOpen&&<div className="dialog-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setClearConfirmOpen(false);}}><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="clear-history-title" aria-describedby="clear-history-description"><span className="dialog-icon"><Trash2 size={18}/></span><h3 id="clear-history-title">Clear signal history?</h3><p id="clear-history-description">This permanently deletes the saved signals currently in your account. This action cannot be undone.</p><div className="dialog-actions"><button type="button" className="button-quiet" onClick={()=>setClearConfirmOpen(false)} disabled={busy}>Cancel</button><button type="button" className="button-danger" onClick={()=>void clearHistory()} disabled={busy}>{busy?"Clearing…":"Delete history"}</button></div></section></div>}
    <footer><span>TRADE ASSIST · CHART INTELLIGENCE</span><span>Decision support only · No automatic trade execution</span></footer>
  </main>;
}