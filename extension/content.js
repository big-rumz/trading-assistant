(() => {
  if (document.getElementById("trading-assistant-host")) return;
  const host = document.createElement("div");
  host.id = "trading-assistant-host";
  Object.assign(host.style, { position:"fixed", right:"18px", bottom:"88px", zIndex:"2147483647", width:"320px", maxWidth:"calc(100vw - 28px)", fontFamily:"Inter,Arial,sans-serif", pointerEvents:"none" });
  const shadow = host.attachShadow({ mode:"closed" });
  const style = document.createElement("style");
  style.textContent = `
    *{box-sizing:border-box}.launcher{pointer-events:auto;position:absolute;right:0;bottom:0;border:1px solid #39716d;border-radius:999px;padding:11px 15px;background:linear-gradient(120deg,#174c4a,#18344a);color:#a4f2d9;font:800 11px Inter,Arial,sans-serif;letter-spacing:.6px;box-shadow:0 8px 28px #0008;cursor:pointer}.panel{pointer-events:auto;background:linear-gradient(155deg,#122338,#0a1422);color:#edf4fb;border:1px solid #315168;border-radius:16px;box-shadow:0 18px 55px #0009;overflow:hidden;font:12px Inter,Arial,sans-serif;margin-bottom:10px}.handle{padding:13px 14px;background:linear-gradient(105deg,#163a43,#17283d);color:#69e1bd;font-weight:800;letter-spacing:1.1px;cursor:move;touch-action:none;display:flex;align-items:center;justify-content:space-between;user-select:none}.brand{display:flex;align-items:center;gap:9px}.mark{width:25px;height:25px;border-radius:8px;background:#1e5554;color:#8af0cf;display:grid;place-items:center;font-size:10px}.sub{display:block;color:#91a8ba;font-size:8px;letter-spacing:1.5px;margin-top:3px}.body{padding:15px}.hint{color:#a5b7c9;line-height:1.6}.decision{font-size:23px;font-weight:900;letter-spacing:1px;margin:2px 0 9px}.CALL{color:#62e2b7}.PUT{color:#ff8999}.WAIT{color:#f3cd7f}.meta{color:#8fa4b8;font-size:10px;margin-top:9px;line-height:1.55}.reason{line-height:1.6;color:#d4e0eb;margin:8px 0}.action{border:1px solid #355267;border-radius:8px;background:#102438;color:#c4d4e1;min-width:28px;height:27px;font-size:15px;cursor:pointer}.divider{height:1px;background:#253c50;margin:12px 0}.confidence{display:flex;align-items:center;justify-content:space-between;background:#0a1b29;border:1px solid #244354;border-radius:10px;padding:10px}.confidence small{display:block;color:#8299ad;font-size:9px}.confidence strong{font-size:17px;color:#e8f4fb}.tag{display:inline-block;border-radius:6px;padding:5px 7px;background:#173b3b;color:#77dfc0;font-size:9px;font-weight:800;letter-spacing:.6px}
  `;
  const panel = document.createElement("section");
  panel.className = "panel";
  panel.hidden = true;
  panel.innerHTML = '<div class="handle"><div class="brand"><span class="mark">TA</span><span>TRADE ASSIST<span class="sub">PERSISTENT CHART INTELLIGENCE</span></span></div><button class="action close" aria-label="Minimize panel">−</button></div><div class="body"></div>';
  const launcher = document.createElement("button");
  launcher.className = "launcher";
  launcher.textContent = "✦ TRADE ASSIST";
  launcher.type = "button";
  shadow.append(style, panel, launcher);
  document.documentElement.append(host);
  const body = shadow.querySelector(".body");
  let latest = null;
  function showPanel() { panel.hidden = false; launcher.hidden = true; }
  function hidePanel() { panel.hidden = true; launcher.hidden = false; }
  function render(result, savedAt) {
    if (!result) { body.textContent = "Capture a chart from the extension menu to start an AI analysis. Your completed results will remain available here."; return; }
    latest = result;
    body.replaceChildren();
    const tag = document.createElement("span"); tag.className = "tag"; tag.textContent = (result.marketType || "MARKET") + " · SAVED ANALYSIS";
    const decision = document.createElement("div"); decision.className = "decision " + (["CALL","PUT","WAIT"].includes(String(result.decision).toUpperCase()) ? String(result.decision).toUpperCase() : "WAIT"); decision.textContent = String(result.decision || "WAIT").toUpperCase();
    const confidence = document.createElement("div"); confidence.className = "confidence";
    const left = document.createElement("span"); const small = document.createElement("small"); small.textContent = "Interpretation confidence"; left.append(small);
    const value = document.createElement("strong"); value.textContent = Math.max(0,Math.min(100,Number(result.confidence)||0)) + "%"; confidence.append(left,value);
    const reason = document.createElement("p"); reason.className = "reason"; reason.textContent = result.reason || "No explanation was returned.";
    const divider = document.createElement("div"); divider.className = "divider";
    const meta = document.createElement("div"); meta.className = "meta"; meta.textContent = "Expiry: " + (result.recommendedExpiry || "—") + " · Payout: " + (result.payoutGate || "—");
    const model = document.createElement("div"); model.className = "meta"; model.textContent = "Model: " + (result.modelLabel || result.model || "Unknown");
    const saved = document.createElement("div"); saved.className = "meta"; saved.textContent = "Saved result" + (savedAt ? " · " + new Date(savedAt).toLocaleString() : "") + ". Closing this panel will not delete it.";
    const note = document.createElement("div"); note.className = "meta"; note.textContent = "Confidence is not win probability. Verify independently. No trades are placed.";
    body.append(tag,decision,confidence,reason,divider,meta,model,saved,note);
  }
  shadow.querySelector(".close").addEventListener("click", hidePanel);
  launcher.addEventListener("click", showPanel);
  const handle = shadow.querySelector(".handle"); let drag = null;
  handle.addEventListener("pointerdown", e => { if (e.target.closest("button")) return; const r=host.getBoundingClientRect(); drag={x:e.clientX-r.left,y:e.clientY-r.top}; handle.setPointerCapture(e.pointerId); });
  handle.addEventListener("pointermove", e => { if(!drag)return; host.style.left=Math.max(8,e.clientX-drag.x)+"px";host.style.top=Math.max(8,e.clientY-drag.y)+"px";host.style.right="auto";host.style.bottom="auto"; });
  handle.addEventListener("pointerup",()=>drag=null); handle.addEventListener("pointercancel",()=>drag=null);
  chrome.storage.local.get(["lastAnalysis","analysisPanelVisible"]).then(data => {
    if (data.lastAnalysis) { render(data.lastAnalysis.result,data.lastAnalysis.savedAt); showPanel(); }
    else render(null);
    if (data.analysisPanelVisible === false) hidePanel();
  });
  chrome.storage.onChanged.addListener((changes, area) => {
    if(area !== "local") return;
    if(changes.lastAnalysis?.newValue) { render(changes.lastAnalysis.newValue.result,changes.lastAnalysis.newValue.savedAt); showPanel(); }
    if(changes.analysisPanelVisible?.newValue === false) hidePanel();
    if(changes.analysisPanelVisible?.newValue === true) showPanel();
  });
  chrome.runtime.onMessage.addListener(message => {
    if(message?.type === "SHOW_ANALYSIS" && message.result) { render(message.result,new Date().toISOString()); showPanel(); }
    if(message?.type === "TOGGLE_ANALYSIS_PANEL") showPanel();
  });
})();