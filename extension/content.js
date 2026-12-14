(() => {
  if (document.getElementById("trading-assistant-host")) return;

  const host = document.createElement("div");
  host.id = "trading-assistant-host";
  Object.assign(host.style, {
    position: "fixed", right: "14px", bottom: "76px", zIndex: "2147483647",
    width: "min(310px, calc(100vw - 24px))", fontFamily: "Inter, Arial, sans-serif",
    pointerEvents: "none"
  });

  const shadow = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    *{box-sizing:border-box}
    .launcher,.toast,.panel{pointer-events:auto;font-family:Inter,Arial,sans-serif}
    .launcher{position:absolute;right:0;bottom:0;border:1px solid #39716d;border-radius:999px;padding:10px 14px;background:linear-gradient(120deg,#174c4a,#18344a);color:#a4f2d9;font-size:11px;font-weight:800;letter-spacing:.5px;box-shadow:0 7px 22px #0007;cursor:pointer}
    .toast{position:relative;margin-bottom:10px;padding:12px 13px;border:1px solid #365a6a;border-radius:13px;background:linear-gradient(145deg,#142a3d,#0b1725);color:#edf4fb;box-shadow:0 12px 36px #0009;cursor:pointer}
    .toast-top{display:flex;align-items:center;justify-content:space-between;gap:8px;color:#8fa9bc;font-size:9px;font-weight:800;letter-spacing:1px}
    .new{color:#72e0bf}.toast-main{display:flex;align-items:center;gap:10px;margin:7px 0 4px}
    .decision{font-size:22px;font-weight:900;letter-spacing:.6px;line-height:1}
    .CALL{color:#62e2b7}.PUT{color:#ff8999}.WAIT{color:#f3cd7f}
    .confidence{color:#a9bbca;font-size:10px}
    .summary{margin:6px 0 0;color:#d3e0ea;font-size:11px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .toast-foot{margin-top:8px;color:#75dabc;font-size:9px;font-weight:700}
    .dismiss{position:absolute;right:8px;top:7px;border:0;background:transparent;color:#91a7b8;font-size:17px;cursor:pointer;padding:0 3px}
    .panel{position:relative;margin-bottom:10px;background:linear-gradient(155deg,#122338,#0a1422);color:#edf4fb;border:1px solid #315168;border-radius:16px;box-shadow:0 18px 55px #0009;overflow:hidden;font-size:12px}
    .handle{padding:12px 13px;background:linear-gradient(105deg,#163a43,#17283d);color:#69e1bd;font-weight:800;letter-spacing:1px;display:flex;align-items:center;justify-content:space-between;user-select:none;touch-action:none}
    .brand{display:flex;align-items:center;gap:9px}.mark{width:25px;height:25px;border-radius:8px;background:#1e5554;color:#8af0cf;display:grid;place-items:center;font-size:10px}
    .sub{display:block;color:#91a8ba;font-size:8px;letter-spacing:1.2px;margin-top:3px}
    .body{padding:14px}.tag{display:inline-block;border-radius:6px;padding:5px 7px;background:#173b3b;color:#77dfc0;font-size:9px;font-weight:800;letter-spacing:.6px}
    .panel-decision{font-size:26px;font-weight:900;letter-spacing:1px;margin:10px 0}
    .confidence-box{display:flex;align-items:center;justify-content:space-between;background:#0a1b29;border:1px solid #244354;border-radius:10px;padding:10px}
    .confidence-box small{display:block;color:#8299ad;font-size:9px}.confidence-box strong{font-size:17px;color:#e8f4fb}
    .reason{line-height:1.6;color:#d4e0eb;margin:10px 0}
    .meta{color:#8fa4b8;font-size:10px;margin-top:9px;line-height:1.55}
    .divider{height:1px;background:#253c50;margin:12px 0}
    .action{border:1px solid #355267;border-radius:8px;background:#102438;color:#c4d4e1;min-width:29px;height:28px;font-size:16px;cursor:pointer}
    .panel-note{color:#8298aa;font-size:9px;line-height:1.5;margin-top:12px}
    .technical-readout{margin-top:12px;border:1px solid #2b4658;border-radius:10px;padding:9px;background:#0b1b2a}.technical-readout summary{font-size:9px;font-weight:800;color:#8fdcc5;cursor:pointer;letter-spacing:.7px}.technical-copy{display:grid;gap:5px;padding-top:8px}.technical-copy p{margin:0;color:#9eb2c1;font-size:9px;line-height:1.45}
    .outcome{margin-top:12px;padding:10px;border:1px solid #2b4658;border-radius:10px;background:#0b1b2a}
    .outcome-question{font-size:10px;font-weight:800;color:#dce8f0;margin-bottom:8px}
    .outcome-actions{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
    .outcome-button{border:1px solid #36576b;border-radius:7px;background:#13283a;color:#dce8f0;padding:7px 9px;font-size:9px;font-weight:750;cursor:pointer}
    .outcome-button:disabled{opacity:.5;cursor:wait}
    .outcome-skip{border:0;background:transparent;color:#8da5b7;font-size:9px;text-decoration:underline;cursor:pointer;padding:5px}
    .outcome-saved{font-size:10px;color:#80dfbf;line-height:1.5}
    .history{margin-top:16px;border-top:1px solid #253c50;padding-top:12px}
    .history-head{display:flex;align-items:center;justify-content:space-between;gap:8px}
    .history-title{color:#a9bdcc;font-size:9px;font-weight:800;letter-spacing:1px}
    .history-button{border:1px solid #355267;border-radius:7px;background:#102438;color:#79dabb;padding:6px 8px;font-size:9px;font-weight:700;cursor:pointer}
    .history-list{display:grid;gap:7px;margin-top:9px}
    .history-row{display:grid;grid-template-columns:auto 1fr auto;align-items:start;gap:8px;padding:8px;border:1px solid #243d50;border-radius:9px;background:#0b1b2a}
    .history-side{min-width:38px;font-size:12px;font-weight:900}
    .history-copy{min-width:0}.history-copy strong{display:block;color:#e1ebf3;font-size:10px}
    .history-copy p{margin:4px 0 0;color:#9eb1c0;font-size:9px;line-height:1.4;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
    .history-time{display:block;color:#728a9e;font-size:8px;margin-top:4px}
    .history-delete{border:0;background:transparent;color:#a4b4c1;font-size:14px;cursor:pointer;padding:0 3px}
    .history-empty{color:#8298aa;font-size:10px;line-height:1.5;padding:8px 0}
    .body{max-height:calc(72vh - 58px);overflow-y:auto;overscroll-behavior:contain}
    [hidden]{display:none!important}
  `;

  const panel = document.createElement("section");
  panel.className = "panel";
  panel.hidden = true;
  panel.innerHTML = '<div class="handle"><div class="brand"><span class="mark">TA</span><span>TRADE ASSIST<span class="sub">FULL CHART ANALYSIS</span></span></div><button class="action close" type="button" aria-label="Minimize panel">−</button></div><div class="body"></div>';

  const toast = document.createElement("section");
  toast.className = "toast";
  toast.hidden = true;
  const launcher = document.createElement("button");
  launcher.className = "launcher";
  launcher.type = "button";
  launcher.textContent = "✦ TRADE ASSIST";
  shadow.append(style, panel, toast, launcher);
  document.documentElement.append(host);

  const body = shadow.querySelector(".body");
  let latest = null;
  let latestJobId = null;
  let drag = null;

  function safeDecision(result) {
    const value = String(result?.decision || "WAIT").toUpperCase();
    return ["CALL", "PUT", "WAIT"].includes(value) ? value : "WAIT";
  }
  function openPanel() {
    panel.hidden = false;
    toast.hidden = true;
    launcher.hidden = true;
    chrome.storage.local.set({ analysisPanelVisible: true }).catch(() => {});
    loadHistory(false);
  }
  function closePanel() {
    panel.hidden = true;
    launcher.hidden = false;
    chrome.storage.local.set({ analysisPanelVisible: false }).catch(() => {});
  }
  function renderFull(saved) {
    const result = saved?.result || saved;
    if (!result) {
      body.textContent = "Capture a chart from the extension menu to start an AI analysis.";
      return;
    }
    latest = result;
    const decision = safeDecision(result);
    body.replaceChildren();
    const tag = document.createElement("span");
    tag.className = "tag";
    tag.textContent = (result.marketType || "MARKET") + " · COMPLETED ANALYSIS";
    const heading = document.createElement("div");
    heading.className = "panel-decision " + decision;
    heading.textContent = decision;
    const confidence = document.createElement("div");
    confidence.className = "confidence-box";
    const label = document.createElement("span");
    const small = document.createElement("small");
    small.textContent = "Interpretation confidence";
    label.append(small);
    const score = document.createElement("strong");
    score.textContent = Math.max(0, Math.min(100, Number(result.confidence) || 0)) + "%";
    confidence.append(label, score);
    const reason = document.createElement("p");
    reason.className = "reason";
    reason.textContent = result.reason || "No explanation was returned.";
    const divider = document.createElement("div");
    divider.className = "divider";
    const meta = document.createElement("div");
    meta.className = "meta";
    meta.textContent = "Expiry: " + (result.recommendedExpiry || "—") + " · Payout: " + (result.payoutGate || "—");
    const model = document.createElement("div");
    model.className = "meta";
    model.textContent = "Model: " + (result.modelLabel || result.model || "Unknown");
    const savedAt = document.createElement("div");
    savedAt.className = "meta";
    savedAt.textContent = saved?.savedAt ? "Completed " + new Date(saved.savedAt).toLocaleString() : "Latest completed result";
    const note = document.createElement("p");
    note.className = "panel-note";
    note.textContent = "Confidence is not win probability. Verify independently. Trade Assist does not place trades.";
    body.append(tag, heading, confidence, reason, divider, meta, model, savedAt, note);
    if (result.technicalAnalysis) {
      const technical = result.technicalAnalysis;
      const details = document.createElement("details"); details.className = "technical-readout";
      const summary = document.createElement("summary"); summary.textContent = "TECHNICAL READOUT";
      const copy = document.createElement("div"); copy.className = "technical-copy";
      const structure = document.createElement("p"); structure.textContent = "Structure: " + (technical.marketStructure?.trend || "unavailable") + " · " + (technical.marketStructure?.bos ? "BOS " + technical.marketStructure.bos : "no confirmed BOS");
      const candle = document.createElement("p"); candle.textContent = "Candles: " + (technical.candleCount || 0) + " · Source: " + (technical.source === "visual" ? "visual OHLC estimate" : technical.source === "platform" ? "platform OHLC" : "unavailable") + (technical.source === "visual" ? " · model-rated " + Math.round((technical.sourceConfidence || 0) * 100) + "%" : "");
      const patterns = document.createElement("p"); patterns.textContent = "Patterns: " + ((technical.patterns || []).map(p => p.name).join(", ") || "none confirmed");
      const higher = document.createElement("p"); higher.textContent = "Higher timeframe: " + (technical.higherTimeframeContext?.trend || "unavailable") + " · " + (technical.higherTimeframeContext?.aligned === true ? "aligned" : technical.higherTimeframeContext?.aligned === false ? "conflicting" : "not confirmed");
      const momentum = document.createElement("p"); momentum.textContent = "RSI: " + (technical.momentum?.rsi ?? "—") + " · ATR: " + (technical.volatility?.atr ?? "—");
      const expiry = document.createElement("p"); expiry.textContent = "Expiry: " + (technical.expiry?.expiryTime || "—") + " · " + (technical.expiry?.lateCandle ? "late candle" : "timing not flagged") + " · entry displacement " + (technical.expiry?.entryDisplacementAtr == null ? "—" : technical.expiry.entryDisplacementAtr.toFixed(2) + " ATR") + " · capture age " + (technical.expiry?.captureAgeMs == null ? "—" : (technical.expiry.captureAgeMs / 1000).toFixed(1) + "s");
      const smc = document.createElement("p"); smc.textContent = "FVGs: " + ((technical.smc?.fairValueGaps || []).length) + " · Order block: " + (technical.smc?.orderBlockCandidate ? "candidate detected" : "none confirmed");
      const levels = document.createElement("p"); levels.textContent = "Reaction zones: " + ((technical.supportResistance || []).slice(0,3).map(l=>l.type + " " + l.price).join(" · ") || "unavailable");
      const risks = document.createElement("p"); risks.textContent = "Risk checks: " + ((technical.riskFlags || []).join(", ") || "none");
      copy.append(structure, candle, patterns, higher, momentum, levels, expiry, smc, risks); details.append(summary, copy); body.append(details);
    }
    if (saved?.jobId) latestJobId = saved.jobId;
    renderOutcomeFeedback(saved, result);
    const history = document.createElement("section");
    history.className = "history";
    history.innerHTML = '<div class="history-head"><span class="history-title">SIGNAL HISTORY</span><button class="history-button see-all" type="button">See all</button></div><div class="history-list"><div class="history-empty">Loading recent signals…</div></div>';
    const clear = document.createElement("button");
    clear.className = "history-button clear-history";
    clear.type = "button";
    clear.textContent = "Clear history";
    clear.style.marginTop = "9px";
    history.append(clear);
    body.append(history);
    if (!panel.hidden) loadHistory(false);
    history.querySelector(".see-all").addEventListener("click", () => {
      const expanded = history.querySelector(".see-all").dataset.expanded === "true";
      loadHistory(!expanded);
    });
    clear.addEventListener("click", async () => {
      if (!confirm("Permanently delete all saved signals?")) return;
      clear.disabled = true;
      try {
        await chrome.runtime.sendMessage({ type: "CLEAR_SIGNAL_HISTORY" });
        await loadHistory(false);
      } catch (error) {
        history.querySelector(".history-list").textContent = error.message || "Could not clear history.";
      } finally { clear.disabled = false; }
    });
  }
  let outcomeUnlockTimer = null;
  async function renderOutcomeFeedback(saved, result) {
    const decision = safeDecision(result);
    const jobId = saved?.jobId || latestJobId;
    if (!jobId || !["CALL","PUT"].includes(decision)) return;
    const expiryRaw = result.expiryTimestamp || result.technicalAnalysis?.expiry?.expiryTimestamp;
    const expiryAt = expiryRaw ? Date.parse(expiryRaw) : NaN;
    if (!Number.isFinite(expiryAt)) return;
    const section = document.createElement("section"); section.className = "outcome";
    const question = document.createElement("div"); question.className = "outcome-question"; question.textContent = "Was this signal successful?";
    const actions = document.createElement("div"); actions.className = "outcome-actions"; section.append(question, actions);
    const history = body.querySelector(".history"); if (history) body.insertBefore(section, history); else body.append(section);
    if (Date.now() < expiryAt) {
      question.textContent = "Outcome feedback unlocks after expiry.";
      const wait = document.createElement("div"); wait.className = "outcome-saved"; wait.textContent = "Please wait until the contract expiry has passed."; actions.append(wait);
      if (outcomeUnlockTimer) clearTimeout(outcomeUnlockTimer);
      outcomeUnlockTimer = setTimeout(() => { if (!panel.hidden && latestJobId === jobId) renderFull({ result, jobId }); }, Math.min(expiryAt - Date.now() + 250, 2147480000));
      return;
    }
    try {
      const response = await chrome.runtime.sendMessage({type:"GET_SIGNAL_OUTCOME",jobId});
      if (!response?.ok) throw new Error(response?.error || "Could not load outcome feedback.");
      if (response.outcome) {
        const savedText = document.createElement("div"); savedText.className = "outcome-saved";
        const labels = {successful:"thumbs up — Successful",unsuccessful:"thumbs down — Unsuccessful",not_traded:"Not traded"};
        savedText.textContent = "Recorded: " + (labels[response.outcome.outcome] || response.outcome.outcome); actions.append(savedText); return;
      }
      const submit = async outcome => {
        for (const button of actions.querySelectorAll("button")) button.disabled = true;
        try {
          const savedOutcome = await chrome.runtime.sendMessage({type:"SUBMIT_SIGNAL_OUTCOME",jobId,outcome});
          if (!savedOutcome?.ok) throw new Error(savedOutcome?.error || "Could not save outcome.");
          const labels = {successful:"Successful",unsuccessful:"Unsuccessful",not_traded:"Not traded"};
          actions.replaceChildren(); const confirmation = document.createElement("div"); confirmation.className = "outcome-saved";
          confirmation.textContent = "Recorded: " + labels[savedOutcome.outcome?.outcome || outcome]; actions.append(confirmation);
        } catch (error) { question.textContent = error.message || "Could not save outcome."; for (const button of actions.querySelectorAll("button")) button.disabled = false; }
      };
      const good = document.createElement("button"); good.className = "outcome-button"; good.type = "button"; good.textContent = "👍 Successful"; good.addEventListener("click",()=>void submit("successful"));
      const bad = document.createElement("button"); bad.className = "outcome-button"; bad.type = "button"; bad.textContent = "👎 Unsuccessful"; bad.addEventListener("click",()=>void submit("unsuccessful"));
      const skip = document.createElement("button"); skip.className = "outcome-skip"; skip.type = "button"; skip.textContent = "Not traded"; skip.addEventListener("click",()=>void submit("not_traded"));
      actions.append(good,bad,skip);
    } catch (error) { const message = document.createElement("div"); message.className = "outcome-saved"; message.textContent = error.message || "Outcome feedback is unavailable."; actions.append(message); }
  }
  async function loadHistory(showAll = false) {
    const section = body.querySelector(".history");
    if (!section) return;
    const list = section.querySelector(".history-list");
    const toggle = section.querySelector(".see-all");
    list.innerHTML = '<div class="history-empty">Loading signals…</div>';
    try {
      const response = await chrome.runtime.sendMessage({ type: "GET_SIGNAL_HISTORY", limit: showAll ? 100 : 3 });
      if (!response?.ok) throw new Error(response?.error || "Could not load signal history.");
      const signals = response.signals || [];
      list.replaceChildren();
      if (!signals.length) {
        const empty = document.createElement("div");
        empty.className = "history-empty";
        empty.textContent = "No saved signals in the last 24 hours.";
        list.append(empty);
      } else {
        for (const signal of signals) {
          const row = document.createElement("div");
          row.className = "history-row";
          const decision = document.createElement("strong");
          decision.className = "history-side " + safeDecision(signal);
          decision.textContent = safeDecision(signal);
          const copy = document.createElement("div");
          copy.className = "history-copy";
          const title = document.createElement("strong");
          title.textContent = (signal.market_type || "MARKET") + " · " + Math.round(Number(signal.confidence) || 0) + "%";
          const reason = document.createElement("p");
          reason.textContent = signal.reason || "No explanation available.";
          const time = document.createElement("small");
          time.className = "history-time";
          time.textContent = new Date(signal.created_at).toLocaleString();
          copy.append(title, reason, time);
          const remove = document.createElement("button");
          remove.className = "history-delete";
          remove.type = "button";
          remove.setAttribute("aria-label", "Delete signal");
          remove.textContent = "×";
          remove.addEventListener("click", async () => {
            remove.disabled = true;
            try {
              await chrome.runtime.sendMessage({ type: "DELETE_SIGNAL", signalId: signal.id });
              await loadHistory(showAll);
            } catch (error) {
              remove.disabled = false;
              reason.textContent = error.message || "Could not delete signal.";
            }
          });
          row.append(decision, copy, remove);
          list.append(row);
        }
      }
      toggle.dataset.expanded = showAll ? "true" : "false";
      toggle.textContent = showAll ? "Show fewer" : "See all";
      section.querySelector(".clear-history").hidden = signals.length === 0;
    } catch (error) {
      list.textContent = error.message || "Could not load signal history.";
    }
  }

  function showNotification(saved) {
    const result = saved?.result || saved;
    if (!result) return;
    latest = result;
    latestJobId = saved?.jobId || latestJobId;
    const decision = safeDecision(result);
    toast.replaceChildren();
    const top = document.createElement("div");
    top.className = "toast-top";
    const brand = document.createElement("span");
    brand.textContent = "TRADE ASSIST";
    const fresh = document.createElement("span");
    fresh.className = "new";
    fresh.textContent = "NEW SIGNAL";
    top.append(brand, fresh);
    const close = document.createElement("button");
    close.className = "dismiss";
    close.type = "button";
    close.setAttribute("aria-label", "Dismiss signal notification");
    close.textContent = "×";
    const main = document.createElement("div");
    main.className = "toast-main";
    const signal = document.createElement("strong");
    signal.className = "decision " + decision;
    signal.textContent = decision;
    const confidence = document.createElement("span");
    confidence.className = "confidence";
    confidence.textContent = Math.max(0, Math.min(100, Number(result.confidence) || 0)) + "% confidence";
    main.append(signal, confidence);
    const summary = document.createElement("p");
    summary.className = "summary";
    summary.textContent = result.reason || "Your chart analysis is complete.";
    const foot = document.createElement("div");
    foot.className = "toast-foot";
    foot.textContent = "Tap to open full analysis";
    toast.append(top, close, main, summary, foot);
    toast.hidden = false;
    panel.hidden = true;
    launcher.hidden = true;
    close.addEventListener("click", event => {
      event.stopPropagation();
      chrome.runtime.sendMessage({ type: "ACK_SIGNAL_NOTIFICATION", jobId: latestJobId }).catch(() => {});
      toast.hidden = true;
      launcher.hidden = false;
      launcher.textContent = decision + " · VIEW SIGNAL";
    });
    toast.onclick = () => {
      chrome.runtime.sendMessage({ type: "ACK_SIGNAL_NOTIFICATION", jobId: latestJobId }).catch(() => {});
      openPanel();
    };
  }
  function restoreLauncher(saved) {
    if (!saved?.result) return;
    latest = saved.result;
    latestJobId = saved.jobId || null;
    const decision = safeDecision(saved.result);
    launcher.textContent = decision + " · VIEW SIGNAL";
  }

  shadow.querySelector(".close").addEventListener("click", closePanel);
  launcher.addEventListener("click", () => {
    renderFull({ result: latest });
    openPanel();
  });
  panel.querySelector(".handle").addEventListener("pointerdown", event => {
    if (event.target.closest("button")) return;
    const rect = host.getBoundingClientRect();
    drag = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    event.currentTarget.setPointerCapture(event.pointerId);
  });
  panel.querySelector(".handle").addEventListener("pointermove", event => {
    if (!drag) return;
    host.style.left = Math.max(8, event.clientX - drag.x) + "px";
    host.style.top = Math.max(8, event.clientY - drag.y) + "px";
    host.style.right = "auto";
    host.style.bottom = "auto";
  });
  panel.querySelector(".handle").addEventListener("pointerup", () => drag = null);
  panel.querySelector(".handle").addEventListener("pointercancel", () => drag = null);

  chrome.storage.local.get(["lastAnalysis", "analysisPanelVisible"]).then(async data => {
    if (data.lastAnalysis?.result) {
      renderFull(data.lastAnalysis);
      restoreLauncher(data.lastAnalysis);
    }
    if (data.analysisPanelVisible === true) {
      openPanel();
      return;
    }
    const pending = await chrome.runtime.sendMessage({ type: "GET_PENDING_SIGNAL_NOTIFICATION" }).catch(() => null);
    if (pending?.analysis?.result) {
      latestJobId = pending.analysis.jobId || latestJobId;
      renderFull(pending.analysis);
      showNotification(pending.analysis);
    }
  }).catch(() => {});

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.lastAnalysis && !changes.lastAnalysis.newValue) {
      latest = null;
      latestJobId = null;
      toast.hidden = true;
      panel.hidden = true;
      launcher.hidden = false;
      launcher.textContent = "✦ TRADE ASSIST";
      body.textContent = "No recent completed analysis. Capture a chart to begin.";
    }
    if (changes.analysisPanelVisible?.newValue === false) {
      panel.hidden = true;
      launcher.hidden = false;
    }
    if (changes.analysisPanelVisible?.newValue === true) {
      renderFull({ result: latest });
      panel.hidden = false;
      toast.hidden = true;
      launcher.hidden = true;
    }
  });

  function numericAttribute(element, names) {
    for (const name of names) {
      const raw = element.getAttribute(name);
      if (raw === null || raw.trim() === "") continue;
      const value = Number(raw.replace(/,/g, ""));
      if (Number.isFinite(value)) return value;
    }
    return null;
  }
  function candleTimestamp(element) {
    const raw = element.getAttribute("data-price-timestamp") || element.getAttribute("data-time") || element.getAttribute("data-timestamp") || element.getAttribute("data-time-ms");
    if (!raw) return null;
    const numeric = Number(raw);
    if (Number.isFinite(numeric)) return numeric < 100000000000 ? numeric * 1000 : numeric;
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  function extractPlatformMarketData() {
    const priceElement = document.querySelector("[data-current-price]");
    const observedPriceTime = priceElement ? candleTimestamp(priceElement) : null;
    const priceIsFresh = observedPriceTime !== null && Date.now() - observedPriceTime >= 0 && Date.now() - observedPriceTime <= 5000;
    const entryPrice = priceElement && priceIsFresh ? numericAttribute(priceElement, ["data-current-price"]) : null;
    const symbol = document.querySelector("[data-asset-name]")?.getAttribute("data-asset-name") || null;
    const visualFallback = { source: "visual", sourceConfidence: 0, candles: [], developingCandle: null, entryPrice, entryPriceSource: entryPrice !== null ? "platform_quote" : null, entryTimestamp: entryPrice !== null ? observedPriceTime : null, symbol };
    const selectors = [
      '[data-candle-closed="true"][data-open][data-high][data-low][data-close]',
      '[data-completed="true"][data-o][data-h][data-l][data-c]'
    ];
    let elements = [];
    for (const selector of selectors) {
      const found = Array.from(document.querySelectorAll(selector));
      if (found.length >= 25) { elements = found; break; }
    }
    if (elements.length < 25) {
      return { marketData: visualFallback, diagnostic: "The active chart did not expose 25 explicitly completed OHLC candles through its DOM. The selected model may attempt a visual OHLC fallback; no candle values were guessed." };
    }
    const candles = elements.map(element => ({
      timestamp: candleTimestamp(element),
      open: numericAttribute(element, ["data-open", "data-o"]),
      high: numericAttribute(element, ["data-high", "data-h"]),
      low: numericAttribute(element, ["data-low", "data-l"]),
      close: numericAttribute(element, ["data-close", "data-c"])
    })).filter(c => c.timestamp !== null && [c.open,c.high,c.low,c.close].every(Number.isFinite));
    if (candles.length < 25) {
      return { marketData: visualFallback, diagnostic: "The chart exposed candle elements, but fewer than 25 contained complete timestamped OHLC values. Visual fallback may be attempted." };
    }
    candles.sort((a,b)=>a.timestamp-b.timestamp);
    const currentElement = document.querySelector('[data-current-candle="true"][data-open][data-high][data-low][data-close]');
    let developingCandle = null;
    if (currentElement) {
      const candidate = { timestamp: candleTimestamp(currentElement), open: numericAttribute(currentElement, ["data-open"]), high: numericAttribute(currentElement, ["data-high"]), low: numericAttribute(currentElement, ["data-low"]), close: numericAttribute(currentElement, ["data-close"]) };
      if (candidate.timestamp !== null && [candidate.open,candidate.high,candidate.low,candidate.close].every(Number.isFinite)) developingCandle = candidate;
    }
    return {
      marketData: { source: "platform", sourceConfidence: 1, candles: candles.slice(-300), developingCandle, entryPrice, entryPriceSource: entryPrice !== null ? "platform_quote" : null, entryTimestamp: entryPrice !== null ? observedPriceTime : null, symbol },
      diagnostic: "Read-only platform DOM candle adapter returned " + candles.length + " completed candles."
    };
  }
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (message?.type === "SET_CAPTURE_VISIBILITY") {
      host.style.visibility = message.hidden ? "hidden" : "visible";
      sendResponse({ ok: true });
      return false;
    }
    if (message?.type !== "EXTRACT_MARKET_DATA") return false;
    try { sendResponse({ ok: true, ...extractPlatformMarketData() }); }
    catch (error) { sendResponse({ ok: false, marketData: null, diagnostic: error?.message || "Candle extraction failed." }); }
    return false;
  });

  chrome.runtime.onMessage.addListener(message => {
    if (message?.type === "ANALYSIS_COMPLETE" && message.analysis?.result) {
      const saved = message.analysis;
      if (saved.jobId && saved.jobId === latestJobId) return;
      latestJobId = saved.jobId || null;
      renderFull(saved);
      if (panel.hidden) showNotification(saved);
    }
    if (message?.type === "OPEN_ANALYSIS_PANEL") {
      renderFull({ result: latest });
      openPanel();
    }
  });
})();