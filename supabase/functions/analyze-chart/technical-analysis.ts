export type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume?: number };
export type MarketData = {
  source: "platform" | "visual";
  sourceConfidence: number;
  candles: Candle[];
  developingCandle?: Candle | null;
  higherTimeframe?: string | null;
  higherTimeframeCandles?: Candle[];
  entryPrice?: number | null;
  entryPriceSource?: string | null;
  entryTimestamp?: number | null;
  expiryTimestamp?: number | null;
  symbol?: string | null;
  capturedAt?: number | null;
};
type Pattern = { name: string; direction: "BULLISH" | "BEARISH" | "NEUTRAL"; strength: number };
const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const mean = (xs: number[]) => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
function ema(values: number[], period: number): number[] {
  if (!values.length) return [];
  const k=2/(period+1), out=[values[0]];
  for(let i=1;i<values.length;i++) out.push(values[i]*k+out[i-1]*(1-k));
  return out;
}
function rsi(values: number[], period=14): number | null {
  if(values.length<period+1)return null;
  let gains=0,losses=0;
  for(let i=values.length-period;i<values.length;i++){const d=values[i]-values[i-1];if(d>0)gains+=d;else losses-=d;}
  if(losses===0)return 100;
  const rs=(gains/period)/(losses/period);
  return 100-100/(1+rs);
}
function atr(c: Candle[], period=14): number | null {
  if(c.length<period+1)return null;
  const ranges:number[]=[];
  for(let i=1;i<c.length;i++) ranges.push(Math.max(c[i].high-c[i].low,Math.abs(c[i].high-c[i-1].close),Math.abs(c[i].low-c[i-1].close)));
  return mean(ranges.slice(-period));
}
function macd(values: number[]) {
  if (values.length < 35) return null;
  const fast = ema(values, 12), slow = ema(values, 26);
  const line = values.map((_, i) => fast[i] - slow[i]);
  const signal = ema(line, 9), i = values.length - 1;
  return { line: line[i], signal: signal[i], histogram: line[i] - signal[i] };
}
function fairValueGaps(c: Candle[]) {
  const gaps: { direction: string; low: number; high: number; index: number }[] = [];
  for (let i = Math.max(2, c.length - 12); i < c.length; i++) {
    if (c[i].low > c[i - 2].high) gaps.push({ direction: "BULLISH", low: c[i - 2].high, high: c[i].low, index: i });
    if (c[i].high < c[i - 2].low) gaps.push({ direction: "BEARISH", low: c[i].high, high: c[i - 2].low, index: i });
  }
  return gaps.slice(-4);
}
function orderBlockCandidate(c: Candle[], atrValue: number | null, bos: string | null) {
  if (!atrValue || !bos) return null;
  const last = c[c.length - 1], range = last.high - last.low, body = Math.abs(last.close - last.open);
  if (range < atrValue * 1.35 || body / Math.max(range, Number.EPSILON) < 0.65) return null;
  const opposite = bos === "BULLISH" ? (x: Candle) => x.close < x.open : (x: Candle) => x.close > x.open;
  for (let i = c.length - 2; i >= Math.max(0, c.length - 7); i--) {
    if (opposite(c[i])) return { direction: bos, low: c[i].low, high: c[i].high, basis: "last opposing candle before displacement", candidateOnly: true };
  }
  return null;
}
function candlePattern(c: Candle[]): Pattern[] {
  const out:Pattern[]=[];
  if(c.length<3)return out;
  const a=c[c.length-3],p=c[c.length-2],x=c[c.length-1];
  const body=Math.abs(x.close-x.open), range=Math.max(x.high-x.low,Number.EPSILON);
  const upper=x.high-Math.max(x.open,x.close), lower=Math.min(x.open,x.close)-x.low;
  const prevBody=Math.abs(p.close-p.open);
  if(x.close>x.open&&p.close<p.open&&x.open<=p.close&&x.close>=p.open&&body>=prevBody*.8)out.push({name:"Bullish engulfing",direction:"BULLISH",strength:2});
  if(x.close<x.open&&p.close>p.open&&x.open>=p.close&&x.close<=p.open&&body>=prevBody*.8)out.push({name:"Bearish engulfing",direction:"BEARISH",strength:2});
  if(lower>=body*2&&upper<=Math.max(body*.6,range*.12)&&x.close>x.open)out.push({name:"Hammer / bullish rejection",direction:"BULLISH",strength:1});
  if(upper>=body*2&&lower<=Math.max(body*.6,range*.12)&&x.close<x.open)out.push({name:"Shooting star / bearish rejection",direction:"BEARISH",strength:1});
  if(body/range<=.1)out.push({name:"Doji / indecision",direction:"NEUTRAL",strength:1});
  if(x.high<p.high&&x.low>p.low)out.push({name:"Inside bar",direction:"NEUTRAL",strength:1});
  if(a.close<a.open&&Math.abs(p.close-p.open)<Math.abs(a.close-a.open)*.55&&x.close>x.open&&x.close>(a.open+a.close)/2)out.push({name:"Morning-star candidate",direction:"BULLISH",strength:2});
  if(a.close>a.open&&Math.abs(p.close-p.open)<Math.abs(a.close-a.open)*.55&&x.close<x.open&&x.close<(a.open+a.close)/2)out.push({name:"Evening-star candidate",direction:"BEARISH",strength:2});
  return out;
}
function pivots(c:Candle[], left=2,right=2) {
  const highs:number[]=[],lows:number[]=[];
  for(let i=left;i<c.length-right;i++){
    let hi=true,lo=true;
    for(let j=i-left;j<=i+right;j++){if(j===i)continue;if(c[j].high>=c[i].high)hi=false;if(c[j].low<=c[i].low)lo=false;}
    if(hi)highs.push(i);if(lo)lows.push(i);
  }
  return {highs,lows};
}
function nearestLevels(c:Candle[], p:{highs:number[];lows:number[]}, current:number, volatility:number) {
  const tolerance=Math.max(volatility*.22,Math.abs(current)*1e-7);
  const candidates=[...p.highs.map(i=>({price:c[i].high,type:"resistance"})),...p.lows.map(i=>({price:c[i].low,type:"support"}))];
  const levels:{price:number;type:string;touches:number;distance:number}[]=[];
  for(const candidate of candidates){
    const existing=levels.find(l=>l.type===candidate.type&&Math.abs(l.price-candidate.price)<=tolerance);
    if(existing){existing.price=(existing.price*existing.touches+candidate.price)/(existing.touches+1);existing.touches++;}
    else levels.push({price:candidate.price,type:candidate.type,touches:1,distance:Math.abs(candidate.price-current)});
  }
  return levels.sort((a,b)=>a.distance-b.distance).slice(0,6).map(l=>({...l,price:Number(l.price.toPrecision(8)),distancePct:current?Number((l.distance/Math.abs(current)*100).toFixed(4)):null}));
}
function marketStructure(c:Candle[], volatility:number) {
  const p=pivots(c), hi=p.highs.slice(-3).map(i=>c[i].high),lo=p.lows.slice(-3).map(i=>c[i].low);
  let trend:"BULLISH"|"BEARISH"|"RANGING"|"UNCLEAR"="UNCLEAR";
  if(hi.length>=2&&lo.length>=2){
    const higherHigh=hi[hi.length-1]>hi[hi.length-2],higherLow=lo[lo.length-1]>lo[lo.length-2];
    const lowerHigh=hi[hi.length-1]<hi[hi.length-2],lowerLow=lo[lo.length-1]<lo[lo.length-2];
    if(higherHigh&&higherLow)trend="BULLISH";else if(lowerHigh&&lowerLow)trend="BEARISH";else trend="RANGING";
  }
  const last=c[c.length-1],prevHigh=p.highs.length?c[p.highs[p.highs.length-1]].high:null,prevLow=p.lows.length?c[p.lows[p.lows.length-1]].low:null;
  const bos:"BULLISH"|"BEARISH"|null=prevHigh!==null&&last.close>prevHigh?"BULLISH":prevLow!==null&&last.close<prevLow?"BEARISH":null;
  const sweepHigh=prevHigh!==null&&last.high>prevHigh&&last.close<prevHigh;
  const sweepLow=prevLow!==null&&last.low<prevLow&&last.close>prevLow;
  return {trend,bos,sweepHigh,sweepLow,swingHighs:hi,swingLows:lo,pivotCount:p.highs.length+p.lows.length,pivots:p};
}
export function analyzeTechnicalData(input: MarketData, settings:{timeframe:string;expiryTime:string}) {
  const candles=Array.isArray(input?.candles)?input.candles:[];
  const flags:string[]=[];
  if(candles.length<25)return {status:"INSUFFICIENT_DATA",usable:false,decision:"WAIT",expiry:null,reason:"At least 25 completed candles are required to calculate the core EMA, RSI and price-action context.",riskFlags:["INSUFFICIENT_OHLC_HISTORY"]};
  const clean=candles.slice(-300);
  for(let i=0;i<clean.length;i++){
    const x=clean[i];
    if(![x.timestamp,x.open,x.high,x.low,x.close].every(finite)||x.high<x.low||x.high<Math.max(x.open,x.close)||x.low>Math.min(x.open,x.close)||(i>0&&x.timestamp<=clean[i-1].timestamp))
      return {status:"INVALID_DATA",usable:false,decision:"WAIT",expiry:null,reason:"OHLC values failed integrity validation.",riskFlags:["INVALID_OHLC_SEQUENCE"]};
  }
  const confidence=clamp(Number(input.sourceConfidence)||0,0,1);
  if(input.source==="visual"&&confidence<.75)flags.push("LOW_VISUAL_EXTRACTION_CONFIDENCE");
  if(input.source!=="platform"&&input.source!=="visual")flags.push("UNKNOWN_CANDLE_SOURCE");
  const closes=clean.map(x=>x.close),last=clean[clean.length-1],previous=clean[clean.length-2],developingCandle=input.developingCandle||null;
  const atrValue=atr(clean),fast=ema(closes,9),slow=ema(closes,21),momentumRsi=rsi(closes);
  const higherCandles=Array.isArray(input.higherTimeframeCandles)?input.higherTimeframeCandles.slice(-300):[];
  let higherTimeframeContext: { timeframe: string | null; trend: string; aligned: boolean | null; candleCount: number } = { timeframe: input.higherTimeframe || null, trend: "UNAVAILABLE", aligned: null, candleCount: 0 };
  if(higherCandles.length>=30&&higherCandles.every((x,i)=>[x.timestamp,x.open,x.high,x.low,x.close].every(finite)&&x.high>=Math.max(x.open,x.close)&&x.low<=Math.min(x.open,x.close)&&x.high>=x.low&&(i===0||x.timestamp>higherCandles[i-1].timestamp))){
    const htfCloses=higherCandles.map(x=>x.close),htfFast=ema(htfCloses,9),htfSlow=ema(htfCloses,21);
    const htfTrend=htfFast[htfFast.length-1]>htfSlow[htfSlow.length-1]?"BULLISH":htfFast[htfFast.length-1]<htfSlow[htfSlow.length-1]?"BEARISH":"SIDEWAYS";
    higherTimeframeContext={timeframe:input.higherTimeframe||null,trend:htfTrend,aligned:null,candleCount:higherCandles.length};
  }
  const patterns=candlePattern(clean),structure=marketStructure(clean,atrValue||0);
  const levels=nearestLevels(clean,structure.pivots,last.close,atrValue||0);
  const gaps=fairValueGaps(clean),orderBlock=orderBlockCandidate(clean,atrValue,structure.bos);
  const macdValue=macd(closes);
  const recentRanges=clean.slice(-20).map(x=>x.high-x.low),baseRange=mean(clean.slice(-60,-20).map(x=>x.high-x.low));
  const currentRange=last.high-last.low,volatilityRatio=baseRange>0?currentRange/baseRange:null;
  const candleBody=Math.abs(last.close-last.open),bodyRatio=currentRange?candleBody/currentRange:0;
  const directionScores={BULLISH:0,BEARISH:0};
  const add=(direction:"BULLISH"|"BEARISH"|null,points:number)=>{if(direction)directionScores[direction]+=points;};
  add(fast[fast.length-1]>slow[slow.length-1]?"BULLISH":"BEARISH",1);
  add(last.close>last.open?"BULLISH":last.close<last.open?"BEARISH":null,bodyRatio>.6?2:bodyRatio>.35?1:0);
  add(structure.trend==="BULLISH"?"BULLISH":structure.trend==="BEARISH"?"BEARISH":null,1);
  add(structure.bos,2);
  add(structure.sweepLow?"BULLISH":structure.sweepHigh?"BEARISH":null,1);
  for(const p of patterns)add(p.direction==="NEUTRAL"?null:p.direction,p.strength);
  const rsiDirection=momentumRsi===null?null:momentumRsi>=55&&momentumRsi<=75?"BULLISH":momentumRsi<=45&&momentumRsi>=25?"BEARISH":null;
  add(rsiDirection,1);
  add(macdValue ? (macdValue.histogram>0?"BULLISH":macdValue.histogram<0?"BEARISH":null) : null,1);
  if(developingCandle){
    const validDeveloping=[developingCandle.timestamp,developingCandle.open,developingCandle.high,developingCandle.low,developingCandle.close].every(finite)&&developingCandle.high>=Math.max(developingCandle.open,developingCandle.close)&&developingCandle.low<=Math.min(developingCandle.open,developingCandle.close)&&developingCandle.high>=developingCandle.low;
    if(!validDeveloping)flags.push("INVALID_DEVELOPING_CANDLE");
    else{
      const liveRange=developingCandle.high-developingCandle.low,liveBody=Math.abs(developingCandle.close-developingCandle.open),liveBodyRatio=liveRange?liveBody/liveRange:0;
      if(liveBodyRatio>.55)add(developingCandle.close>developingCandle.open?"BULLISH":"BEARISH",0.5);
      if(liveBodyRatio<.12)flags.push("DEVELOPING_CANDLE_INDECISION");
    }
  }
  const winner=directionScores.BULLISH>directionScores.BEARISH?"BULLISH":directionScores.BEARISH>directionScores.BULLISH?"BEARISH":"NEUTRAL";
  if(higherTimeframeContext.trend!=="UNAVAILABLE"&&higherTimeframeContext.trend!=="SIDEWAYS")higherTimeframeContext.aligned=higherTimeframeContext.trend===winner;
  const margin=Math.abs(directionScores.BULLISH-directionScores.BEARISH);
  const total=Math.max(directionScores.BULLISH,directionScores.BEARISH);
  const nearLevel=levels.find(l=>l.distance<=Math.max((atrValue||0)*.35,Number.EPSILON));
  if(nearLevel&&((nearLevel.type==="resistance"&&winner==="BULLISH")||(nearLevel.type==="support"&&winner==="BEARISH")))flags.push("DIRECTION_MOVING_INTO_NEARBY_REACTION_ZONE");
  if(patterns.some(p=>p.direction==="NEUTRAL"))flags.push("CANDLE_INDECISION_PRESENT");
  if(volatilityRatio!==null&&volatilityRatio>2.5)flags.push("ABNORMAL_CANDLE_RANGE");
  if(bodyRatio<.18)flags.push("WEAK_LAST_CANDLE_BODY");
  if(structure.trend==="RANGING")flags.push("RANGING_MICROSTRUCTURE");
  if(input.source==="visual"&&confidence<.85)flags.push("VISUAL_OHLC_ESTIMATES");
  const timeframeSeconds:Record<string,number>={S5:5,S15:15,S30:30,M1:60,M3:180,M5:300,M15:900};
  const expirySeconds:Record<string,number>={"30s":30,"1m":60,"2m":120,"3m":180,"5m":300};
  const barSeconds=timeframeSeconds[settings.timeframe]||60,expiry=expirySeconds[settings.expiryTime]||60;
  const expectedIntervalMs=barSeconds*1000;
  if(clean.slice(1).some((c,i)=>{const delta=c.timestamp-clean[i].timestamp;return delta<expectedIntervalMs*.5||delta>expectedIntervalMs*1.5;}))flags.push("IRREGULAR_CANDLE_INTERVALS");
  const now=Date.now(),inputEntryTimestamp=finite(input.entryTimestamp)?input.entryTimestamp:null,hasEntryTimestamp=inputEntryTimestamp!==null,entryTime=inputEntryTimestamp??now;
  const captureAgeMs=finite(input.capturedAt)?Math.max(0,now-input.capturedAt):null;
  const maxCaptureAgeMs=Math.min(15000,Math.max(5000,expiry*250));
  if(captureAgeMs!==null&&captureAgeMs>maxCaptureAgeMs)flags.push("CHART_CAPTURE_TOO_OLD_FOR_SELECTED_EXPIRY");
  const expiryTime=finite(input.expiryTimestamp)?input.expiryTimestamp:hasEntryTimestamp?entryTime+expiry*1000:null;
  const developing=developingCandle;
  const developingAge=developing?Math.max(0,(now-developing.timestamp)/1000):null;
  const lateCandle=developingAge!==null&&developingAge>barSeconds*.8;
  if(lateCandle)flags.push("LATE_CANDLE_ENTRY_WINDOW");
  if(!developing&&expiry<=barSeconds*2)flags.push("DEVELOPING_CANDLE_UNAVAILABLE_FOR_SHORT_EXPIRY");
  if(expiry<barSeconds*.5)flags.push("EXPIRY_SHORTER_THAN_CHART_CONTEXT");
  const entryPrice=finite(input.entryPrice)?input.entryPrice:null;
  if(entryPrice===null)flags.push("PLATFORM_ENTRY_QUOTE_UNAVAILABLE");
  const entryDisplacementAtr=entryPrice!==null&&atrValue?Math.abs(entryPrice-last.close)/atrValue:null;
  if(entryDisplacementAtr!==null&&entryDisplacementAtr>.75)flags.push("ENTRY_PRICE_DISPLACED_FROM_LAST_COMPLETED_CANDLE");
  const expectedMoveRange=atrValue?atrValue*Math.sqrt(expiry/barSeconds):null;
  const opposingType=winner==="BULLISH"?"resistance":winner==="BEARISH"?"support":null;
  const opposingLevel=opposingType&&entryPrice!==null?levels.find(l=>l.type===opposingType&&Math.abs(l.price-entryPrice)<=(expectedMoveRange||0)*.35):null;
  if(opposingLevel)flags.push("OPPOSING_REACTION_ZONE_CLOSE_TO_ENTRY");
  const enoughEvidence=margin>=2&&total>=4&&winner!=="NEUTRAL";
  const dataUsable=input.source==="platform"||(input.source==="visual"&&confidence>=.85);
  const timingUsable=!lateCandle&&expiry>=barSeconds*.5;
  // Separate hard data/timing safeguards from advisory chart conditions.
  // Optional SMC/HTF context, a weak last candle, ranging structure or a nearby
  // reaction zone should reduce confidence, not automatically veto every setup.
  const blockingFlags=new Set([
    "LOW_VISUAL_EXTRACTION_CONFIDENCE","UNKNOWN_CANDLE_SOURCE","INVALID_DEVELOPING_CANDLE",
    "ABNORMAL_CANDLE_RANGE","IRREGULAR_CANDLE_INTERVALS","CHART_CAPTURE_TOO_OLD_FOR_SELECTED_EXPIRY",
    "LATE_CANDLE_ENTRY_WINDOW","DEVELOPING_CANDLE_UNAVAILABLE_FOR_SHORT_EXPIRY",
    "EXPIRY_SHORTER_THAN_CHART_CONTEXT","PLATFORM_ENTRY_QUOTE_UNAVAILABLE",
    "ENTRY_PRICE_DISPLACED_FROM_LAST_COMPLETED_CANDLE","OPPOSING_REACTION_ZONE_CLOSE_TO_ENTRY",
    "CANDLE_SOURCE_NOT_RELIABLE_ENOUGH"
  ]);
  const hardRiskFlags=flags.filter(flag=>blockingFlags.has(flag));
  const direction=enoughEvidence&&dataUsable&&timingUsable&&hardRiskFlags.length===0?winner:"WAIT";
  if(!dataUsable)flags.push("CANDLE_SOURCE_NOT_RELIABLE_ENOUGH");
  if(!enoughEvidence)flags.push("TECHNICAL_CONFLUENCE_INSUFFICIENT");
  if(!timingUsable)flags.push("EXPIRY_TIMING_NOT_FAVOURABLE");
  const normalizedConfidence=clamp(45+margin*5+Math.min(total,8)*2-(flags.length*4),0,85);
  return {
    status:"ANALYZED",usable:dataUsable,timestampAlignment:input.source==="visual"?"estimated_from_chart_order":"platform_timestamp",decision:direction==="BULLISH"?"CALL":direction==="BEARISH"?"PUT":"WAIT",
    directionalBias:winner,confluenceScore:total,opposingScore:Math.min(directionScores.BULLISH,directionScores.BEARISH),
    technicalConfidence:normalizedConfidence,source:input.source,sourceConfidence:confidence,
    candleCount:clean.length,latestCandle:{timestamp:last.timestamp,open:last.open,high:last.high,low:last.low,close:last.close,bodyRatio:Number(bodyRatio.toFixed(3))},
    developingCandle:developing?{timestamp:developing.timestamp,open:developing.open,high:developing.high,low:developing.low,close:developing.close,provisional:true}:null,
    patterns,marketStructure:{trend:structure.trend,bos:structure.bos,choch:structure.bos==="BULLISH"&&structure.trend==="BEARISH"?"BULLISH":structure.bos==="BEARISH"&&structure.trend==="BULLISH"?"BEARISH":null,sweepHigh:structure.sweepHigh,sweepLow:structure.sweepLow,swingHighs:structure.swingHighs,swingLows:structure.swingLows},
    higherTimeframeContext,
    supportResistance:levels,smc:{fairValueGaps:gaps,orderBlockCandidate:orderBlock},momentum:{rsi:momentumRsi===null?null:Number(momentumRsi.toFixed(2)),ema9:Number(fast[fast.length-1].toPrecision(8)),ema21:Number(slow[slow.length-1].toPrecision(8)),macd:macdValue?{line:Number(macdValue.line.toPrecision(8)),signal:Number(macdValue.signal.toPrecision(8)),histogram:Number(macdValue.histogram.toPrecision(8))}:null,direction:rsiDirection},
    volatility:{atr:atrValue,rangeRatio:volatilityRatio===null?null:Number(volatilityRatio.toFixed(2)),regime:volatilityRatio!==null&&volatilityRatio>2?"EXPANSION":structure.trend==="RANGING"?"CONTRACTION_OR_RANGE":"NORMAL"},
    expiry:{timeframe:settings.timeframe,expiryTime:settings.expiryTime,entryTimestamp:hasEntryTimestamp?entryTime:null,expiryTimestamp:expiryTime,lateCandle,captureAgeMs,maxCaptureAgeMs,expectedMoveRange,entryDisplacementAtr,entryPrice:finite(input.entryPrice)?input.entryPrice:null,entryPriceSource:finite(input.entryPrice)?(input.entryPriceSource||"platform_quote"):null},
    blockingRiskFlags:hardRiskFlags,riskFlags:flags
  };
}
