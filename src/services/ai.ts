import type { MapZone, PestType, Severity, StationStatus, TrapKind, TrapSpeciesCount } from '../types/ipm';

export interface LayoutAnalysisResult {
  summary: string;
  zones: Omit<MapZone, 'id'>[];
  advisoryNotice?: string;
}

export interface IncidentAnalysisResult {
  suspectedPestType: PestType;
  pestNameAr: string;
  visualCharacteristics: string;
  suggestedSeverity: Severity;
  immediateChecks: string[];
  suggestedCorrectiveAction: string;
  confidenceNote?: string;
  disclaimer?: string;
}

export interface OcrDocumentResult {
  title: string;
  holderName?: string;
  issuer: string;
  documentNumber?: string;
  issueDate?: string;
  expiryDate?: string;
  specialty?: string;
  summary: string;
  notes?: string;
  advisoryNotice?: string;
}

export interface TrapScanResult {
  detectedStationCode?: string;
  detectedDateText?: string;
  ocrTextRaw?: string;
  trapTypeDetected: TrapKind;
  totalCount: number;
  speciesBreakdown: TrapSpeciesCount[];
  riskLevel: Severity;
  recommendedStationStatus: Extract<StationStatus, 'active' | 'needs_followup' | 'infestation'>;
  summaryAr: string;
  recommendedActionAr: string;
  advisoryNotice?: string;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((json as { error?: string }).error || `خطأ في الاتصال بالخادم (${res.status})`);
  }
  return json as T;
}

export function analyzeFactoryLayout(imageBase64: string, mimeType: string, fileName: string) {
  return postJson<LayoutAnalysisResult>('/api/ai/analyze-layout', {
    imageBase64,
    mimeType,
    fileName,
  });
}

export function analyzeIncidentPhoto(
  imageBase64: string,
  mimeType: string,
  description: string,
  zoneName: string
) {
  return postJson<IncidentAnalysisResult>('/api/ai/analyze-incident', {
    imageBase64,
    mimeType,
    description,
    zoneName,
  });
}

export function ocrDocumentFile(fileBase64: string, mimeType: string, documentKind: string) {
  return postJson<OcrDocumentResult>('/api/ai/ocr-document', {
    fileBase64,
    mimeType,
    documentKind,
  });
}

export function scanInsectTrapPhoto(
  imageBase64: string,
  mimeType: string,
  options?: { stationCode?: string; zoneName?: string; trapType?: string }
) {
  return postJson<TrapScanResult>('/api/ai/scan-trap', {
    imageBase64,
    mimeType,
    stationCode: options?.stationCode,
    zoneName: options?.zoneName,
    trapType: options?.trapType,
  });
}

export function generateAiSummary(
  contextType: 'monthly_performance' | 'visit_draft' | 'trend_analysis' | 'capa_suggestion',
  payload: unknown
) {
  return postJson<{ text: string; advisoryNotice?: string }>('/api/ai/generate-summary', {
    contextType,
    payload,
  });
}
