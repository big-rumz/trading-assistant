import { useState } from "react";
import { Activity, ArrowUpRight, BarChart3, Bell, CircleHelp, Clock3, Gauge, LayoutDashboard, ScanLine, Settings2, ShieldCheck, TrendingDown, TrendingUp, Wifi } from "lucide-react";
import type { MarketType } from "./types";
import { isSupabaseConfigured } from "./lib/supabase";

export default function App() {
  const [market, setMarket] = useState<MarketType>("REAL");
  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Activity size={20}/></div><div><strong>TRADE<span>ASSIST</span></strong><small>ANALYSIS WORKSPACE</small></div></div>
        <div className="nav-label">WORKSPACE</div>
        <a className="nav-item active"><LayoutDashboard size={17}/> Overview</a>
        <a className="nav-item"><ScanLine size={17}/> Chart Analyzer</a>
        <a className="nav-item"><BarChart3 size={17}/> Performance</a>
        <a className="nav-item"><Clock3 size={17}/> Signal History</a>
        <div className="nav-label">PREFERENCES</div>
        <a className="nav-item"><Settings2 size={17}/> Settings</a>
        <div className="sidebar-bottom"><ShieldCheck size={16}/><span>Security-first workspace</span></div>
      </aside>
      <section className="main-panel">
        <header className="topbar"><div><span className="eyebrow">TRADING INTELLIGENCE</span><h1>Overview</h1></div><div className="top-actions"><span className={isSupabaseConfigured ? "connection online" : "connection"}><Wifi size={14}/>{isSupabaseConfigured ? "Backend configured" : "Backend setup pending"}</span><button className="icon-button" aria-label="Notifications"><Bell size={18}/></button><div className="avatar">TA</div></div></header>
        <section className="welcome"><div><span className="eyebrow">YOUR ANALYSIS WORKSPACE</span><h2>Trade with structure.<br/><em>Not emotion.</em></h2><p>One workspace for REAL and OTC chart analysis, signal review and performance measurement.</p></div><div className="welcome-icon"><Activity size={42}/></div></section>
        <div className="section-heading"><div><span className="eyebrow">MARKET ENVIRONMENT</span><h3>Select analysis mode</h3></div><span className="muted">Separate rules and performance</span></div>
        <div className="market-grid">
          <button className={market === "REAL" ? "market-card selected" : "market-card"} onClick={() => setMarket("REAL")}><div className="market-icon real"><TrendingUp size={21}/></div><div className="market-copy"><strong>REAL MARKET</strong><span>Live financial markets</span></div><span className="radio-dot"/></button>
          <button className={market === "OTC" ? "market-card selected" : "market-card"} onClick={() => setMarket("OTC")}><div className="market-icon otc"><TrendingDown size={21}/></div><div className="market-copy"><strong>OTC MARKET</strong><span>Over-the-counter charts</span></div><span className="radio-dot"/></button>
        </div>
        <div className="section-heading"><div><span className="eyebrow">SYSTEM STATUS</span><h3>Foundation setup</h3></div><span className="status-pill"><span/>Phase 1–2</span></div>
        <div className="status-grid"><article className="status-card"><div className="status-top"><span>Supabase connection</span><ShieldCheck size={17}/></div><strong>{isSupabaseConfigured ? "Configured" : "Awaiting environment keys"}</strong><small>{isSupabaseConfigured ? "Client initialized" : "Add dashboard environment variables"}</small></article><article className="status-card"><div className="status-top"><span>Selected market</span><Gauge size={17}/></div><strong>{market}</strong><small>Market data kept independent</small></article><article className="status-card"><div className="status-top"><span>Analysis engine</span><ScanLine size={17}/></div><strong>In development</strong><small>No unverified signals generated</small></article></div>
        <section className="notice"><CircleHelp size={18}/><div><strong>Build status</strong><p>This is the initial dashboard shell. Authentication, chart capture, AI analysis and live signal generation will be connected in subsequent phases. No trading signals are generated at this stage.</p></div><ArrowUpRight size={16}/></section>
        <footer>TRADING ASSISTANT <span>•</span> DISCIPLINED ANALYSIS <span>•</span> {new Date().getFullYear()}</footer>
      </section>
    </main>
  );
}
