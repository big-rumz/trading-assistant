import { ArrowUpRight, BookOpen, CheckCircle2, Chrome, Download, FileArchive, MonitorDown, ShieldCheck, Smartphone, Sparkles } from "lucide-react";

const extensionZip = "https://github.com/big-rumz/trading-assistant/releases/download/extension-latest/trading-assistant-extension.zip";
const repository = "https://github.com/big-rumz/trading-assistant";

export default function App() {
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
        <div className="hero-actions">
          <a className="button-primary" href={extensionZip}><Download size={17}/> Download extension ZIP</a>
          <a className="button-quiet" href={repository} target="_blank" rel="noreferrer">View source <ArrowUpRight size={15}/></a>
        </div>
        <p className="download-note"><ShieldCheck size={14}/> Standalone extension package from the official GitHub release. No backend secrets are included.</p>
      </div>
      <div className="hero-visual" aria-label="Trade Assist extension preview">
        <div className="visual-top"><span/><span/><span/><small>TRADE ASSIST · CHART INTELLIGENCE</small></div>
        <div className="visual-label">MARKET SNAPSHOT <b>REAL · M1</b></div>
        <div className="chart-art"><div className="chart-grid"/><svg viewBox="0 0 460 180" role="img" aria-label="Decorative market chart"><path d="M0 132 L35 118 L64 135 L92 94 L121 108 L150 75 L178 96 L209 55 L240 73 L270 39 L302 61 L331 32 L362 55 L394 20 L430 38 L460 12" fill="none" stroke="#62dcb6" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M0 132 L35 118 L64 135 L92 94 L121 108 L150 75 L178 96 L209 55 L240 73 L270 39 L302 61 L331 32 L362 55 L394 20 L430 38 L460 12 L460 180 L0 180Z" fill="url(#fill)" opacity=".18"/><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#62dcb6"/><stop offset="1" stopColor="#62dcb6" stopOpacity="0"/></linearGradient></defs></svg></div>
        <div className="signal-preview"><span className="signal-icon"><Sparkles size={16}/></span><div><small>AI INTERPRETATION</small><strong>Chart analysis, in your browser</strong></div><span className="ready">READY</span></div>
      </div>
    </section>
    <section className="feature-strip">
      <article><span className="feature-icon"><MonitorDown size={19}/></span><div><strong>Browser-first workflow</strong><p>Capture and analyze from the extension popup.</p></div></article>
      <article><span className="feature-icon"><ShieldCheck size={19}/></span><div><strong>Private account access</strong><p>Your authenticated workspace stays protected.</p></div></article>
      <article><span className="feature-icon"><Sparkles size={19}/></span><div><strong>Multiple AI providers</strong><p>Provider selection is managed in the extension.</p></div></article>
    </section>
    <section className="install-section">
      <div className="section-intro"><span className="eyebrow">GETTING STARTED</span><h2>Install in a few steps.</h2><p>This portal is for downloading the extension package and installation guidance. Chart analysis happens in the browser extension.</p></div>
      <div className="steps">
        <article><span>01</span><FileArchive size={22}/><h3>Download the extension ZIP</h3><p>Download and extract the standalone package. The extracted folder contains the extension manifest and required runtime files.</p></article>
        <article><span>02</span><Chrome size={22}/><h3>Load the extension</h3><p>Open your Chromium browser's extensions page, enable Developer mode, and choose <b>Load unpacked</b>. Select the extracted <code>extension/</code> folder.</p></article>
        <article><span>03</span><CheckCircle2 size={22}/><h3>Connect and capture</h3><p>Open the extension toolbar menu, sign in with your account, open a supported Pocket Option chart, and capture it.</p></article>
      </div>
    </section>
    <section className="compatibility">
      <div><Smartphone size={20}/><span><strong>Mobile browser support</strong><small>Requires a Chromium-based Android browser that supports unpacked Manifest V3 extensions. Support varies by browser.</small></span></div>
      <a href={repository} target="_blank" rel="noreferrer">Installation documentation <BookOpen size={15}/></a>
    </section>
    <footer><span>TRADE ASSISTANT</span><span>AI-assisted interpretation · No automated trades</span><a href={repository} target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={13}/></a></footer>
  </main>;
}