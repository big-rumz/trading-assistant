import { analyzeTechnicalData, type Candle } from "./technical-analysis.ts";

function makeCandles(count = 40): Candle[] {
  return Array.from({ length: count }, (_, i) => {
    const base = 100 + i * 0.03 + Math.sin(i / 2) * 0.08;
    return { timestamp: 1_800_000_000_000 + i * 60_000, open: base, high: base + 0.08, low: base - 0.08, close: base + 0.02 };
  });
}

Deno.test("rejects fewer than 25 completed candles", () => {
  const result = analyzeTechnicalData({ source: "platform", sourceConfidence: 1, candles: makeCandles(20), entryPrice: 101, entryTimestamp: Date.now() }, { timeframe: "M1", expiryTime: "1m" });
  if (result.status !== "INSUFFICIENT_DATA" || result.usable !== false) throw new Error("Insufficient history must be rejected.");
});

Deno.test("rejects malformed OHLC values", () => {
  const candles = makeCandles();
  candles[12] = { ...candles[12], high: candles[12].low - 1 };
  const result = analyzeTechnicalData({ source: "platform", sourceConfidence: 1, candles, entryPrice: 101, entryTimestamp: Date.now() }, { timeframe: "M1", expiryTime: "1m" });
  if (result.status !== "INVALID_DATA") throw new Error("Invalid OHLC sequence must be rejected.");
});

Deno.test("detects a bullish engulfing pattern from completed OHLC candles", () => {
  const candles = makeCandles();
  candles[candles.length - 2] = { timestamp: candles[candles.length - 2].timestamp, open: 101, high: 101.2, low: 99.7, close: 99.9 };
  candles[candles.length - 1] = { timestamp: candles[candles.length - 1].timestamp, open: 99.8, high: 101.3, low: 99.6, close: 101.1 };
  const result: any = analyzeTechnicalData({ source: "platform", sourceConfidence: 1, candles, entryPrice: 101.1, entryTimestamp: Date.now() }, { timeframe: "M1", expiryTime: "1m" });
  if (!result.patterns?.some((pattern: any) => pattern.name === "Bullish engulfing")) throw new Error("Expected bullish engulfing recognition.");
});

Deno.test("does not promote low-confidence visual OHLC to a usable signal", () => {
  const result = analyzeTechnicalData({ source: "visual", sourceConfidence: 0.5, candles: makeCandles(), entryPrice: 101, entryTimestamp: Date.now() }, { timeframe: "M1", expiryTime: "1m" });
  if (result.usable !== false || result.decision !== "WAIT") throw new Error("Low-confidence visual extraction must fail closed.");
});

Deno.test("accepts high-confidence visual candles as estimated data, not platform data", () => {
  const result: any = analyzeTechnicalData({ source: "visual", sourceConfidence: 0.9, candles: makeCandles(), entryPrice: makeCandles().at(-1)?.close, entryTimestamp: Date.now() }, { timeframe: "M1", expiryTime: "1m" });
  if (result.usable !== true || result.source !== "visual" || result.timestampAlignment !== "estimated_from_chart_order") throw new Error("High-confidence visual OHLC should be accepted only as explicitly estimated data.");
});
Deno.test("rejects a chart capture that is stale for a short expiry", () => {
  const capturedAt = Date.now() - 20000;
  const candles = makeCandles();
  const result: any = analyzeTechnicalData({ source: "platform", sourceConfidence: 1, candles, entryPrice: candles[candles.length - 1].close, entryTimestamp: capturedAt, capturedAt }, { timeframe: "M1", expiryTime: "1m" });
  if (result.decision !== "WAIT" || !result.riskFlags.includes("CHART_CAPTURE_TOO_OLD_FOR_SELECTED_EXPIRY")) throw new Error("Stale chart data must not generate a short-expiry signal.");
});
Deno.test("requires a fresh contract entry quote", () => {
  const result = analyzeTechnicalData({ source: "platform", sourceConfidence: 1, candles: makeCandles() }, { timeframe: "M1", expiryTime: "1m" });
  if (result.decision !== "WAIT" || !result.riskFlags.includes("PLATFORM_ENTRY_QUOTE_UNAVAILABLE") || !result.riskFlags.includes("DEVELOPING_CANDLE_UNAVAILABLE_FOR_SHORT_EXPIRY")) throw new Error("Missing entry quote and live-candle context must return WAIT.");
});

Deno.test("keeps optional price-action warnings from automatically vetoing a strong setup", () => {
  const candles = makeCandles(40);
  const now = Date.now();
  const last = candles[candles.length - 1];
  // A weak-bodied completed candle is advisory; the broader trend and momentum
  // can still support a direction when quote, timing and OHLC data are valid.
  candles[candles.length - 1] = { ...last, open: last.close - 0.005, close: last.close, high: last.close + 0.08, low: last.close - 0.08 };
  const result: any = analyzeTechnicalData({
    source: "platform", sourceConfidence: 1, candles,
    developingCandle: { timestamp: now - 5000, open: last.close, high: last.close + 0.04, low: last.close - 0.01, close: last.close + 0.03 },
    entryPrice: last.close + 0.01, entryTimestamp: now, capturedAt: now
  }, { timeframe: "M1", expiryTime: "1m" });
  if (result.riskFlags.includes("WEAK_LAST_CANDLE_BODY") && result.riskFlags.includes("CANDLE_INDECISION_PRESENT") && result.decision === "WAIT") {
    throw new Error("Advisory warnings alone should not force WAIT when core evidence and safeguards pass.");
  }
});
Deno.test("accepts 25 valid candles as sufficient core indicator history", () => {
  const candles = makeCandles(25);
  const result: any = analyzeTechnicalData({
    source: "platform", sourceConfidence: 1, candles,
    developingCandle: { timestamp: Date.now() - 5000, open: 101, high: 101.1, low: 100.9, close: 101.05 },
    entryPrice: candles[candles.length - 1].close, entryTimestamp: Date.now(), capturedAt: Date.now()
  }, { timeframe: "M1", expiryTime: "1m" });
  if (result.status !== "ANALYZED" || result.candleCount !== 25) throw new Error("25 valid completed candles should support core technical calculations.");
});
