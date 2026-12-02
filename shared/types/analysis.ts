export type MarketType = "REAL" | "OTC";
export type Decision = "CALL" | "PUT" | "WAIT";
export type Timeframe = "S5" | "S15" | "S30" | "M1" | "M3" | "M5" | "M15";
export type ExpiryTime = "30s" | "1m" | "2m" | "3m" | "5m";
export type Sensitivity = "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE";

export interface AnalysisSettings {
  marketType: MarketType;
  timeframe: Timeframe;
  expiryTime: ExpiryTime;
  activeIndicators: string[];
  minPayout: number;
  sensitivity: Sensitivity;
}

export interface AnalyzeChartRequest {
  imageBase64: string;
  settings: AnalysisSettings;
}

export interface AnalyzeChartResponse {
  decision: Decision;
  confidence: number;
  recommendedExpiry: ExpiryTime;
  detectedPayout: number | null;
  reason: string;
  analysisId: string;
  disclaimer: string;
}
