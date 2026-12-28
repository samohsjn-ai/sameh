export type UserRole =
  | 'super_admin'
  | 'quality_manager'
  | 'quality_engineer'
  | 'contractor_manager'
  | 'pavly_member'
  | 'auditor';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  role: UserRole;
  department?: string;
  jobTitle?: string;
  phone?: string;
  assignedZones?: string[];
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ModuleKey =
  | 'dashboard'
  | 'maps'
  | 'stations'
  | 'trap_scanner'
  | 'incidents'
  | 'contractor'
  | 'team'
  | 'engineers'
  | 'visits'
  | 'legal_docs'
  | 'technical_docs'
  | 'capa'
  | 'evaluations'
  | 'reports'
  | 'notifications'
  | 'settings';

export interface MapZone {
  id: string;
  name: string;
  nameEn?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  riskLevel: 'critical' | 'high' | 'medium' | 'low';
  suggestedStationType?: string;
  suggestedStationCount?: number;
  approved?: boolean;
}

export interface FactoryMap {
  id: string;
  name: string;
  building: string;
  floor: string;
  imageSourceType: 'file' | 'asset';
  imageFileId?: string;
  imageAssetUrl?: string;
  originalFileName?: string;
  version?: number;
  approved: boolean;
  zones?: MapZone[];
  aiAnalysisSummary?: string;
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type StationCategory = 'rodent' | 'flying' | 'crawling' | 'other';

export interface StationType {
  id: string;
  code: string;
  nameAr: string;
  nameEn: string;
  category: StationCategory;
  color?: string;
  active: boolean;
}

export type StationStatus =
  | 'active'
  | 'needs_followup'
  | 'infestation'
  | 'missing'
  | 'damaged'
  | 'disabled';

export interface PestStation {
  id: string;
  stationCode: string;
  typeId: string;
  typeNameAr?: string;
  category: StationCategory;
  mapId: string;
  zoneName: string;
  locationNotes?: string;
  x: number;
  y: number;
  installDate?: string;
  status: StationStatus;
  lastInspectionDate?: string;
  lastInspectionResult?: string;
  correctiveActionNotes?: string;
  photoFileId?: string;
  incidentCount?: number;
  visitCount?: number;
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type PestType =
  | 'rodents'
  | 'flying_insects'
  | 'crawling_insects'
  | 'stored_product_insects'
  | 'birds'
  | 'other';

export type Severity = 'critical' | 'high' | 'medium' | 'low';

export type IncidentWorkflowStatus =
  | 'new'
  | 'under_investigation'
  | 'corrective_assigned'
  | 'under_implementation'
  | 'verification'
  | 'closed';

export interface IncidentHistoryEntry {
  status: string;
  note: string;
  actorName: string;
  timestamp: string;
}

export interface PestIncident {
  id: string;
  incidentCode: string;
  discoveredAt: string;
  reportedByUid: string;
  reportedByName: string;
  zoneName: string;
  exactLocation?: string;
  pestType: PestType;
  infestationType?: string;
  severity: Severity;
  countObserved?: number;
  description?: string;
  stationId?: string;
  stationCode?: string;
  mapId?: string;
  photoFileIds?: string[];
  evidenceFileIds?: string[];
  immediateActions?: string;
  productImpact?: boolean;
  pavlyNotified?: boolean;
  correctiveActionRequired?: string;
  assignedTo?: string;
  targetCloseDate?: string;
  workflowStatus: IncidentWorkflowStatus;
  isRecurring?: boolean;
  aiAnalysisText?: string;
  aiReviewed?: boolean;
  verificationNotes?: string;
  closedByUid?: string;
  closedAt?: string;
  historyLog?: IncidentHistoryEntry[];
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TrapKind =
  | 'glue_board'
  | 'ilt_uv'
  | 'pheromone'
  | 'crawling_sticky'
  | 'rodent_glue'
  | 'unknown';

export interface TrapSpeciesCount {
  speciesAr: string;
  speciesEn: string;
  category: PestType;
  count: number;
  confidence: 'high' | 'medium' | 'low';
  notes?: string;
}

export interface TrapScanRecord {
  id: string;
  scanCode: string;
  scannedAt: string;
  scannedByUid: string;
  scannedByName: string;
  stationId?: string;
  stationCode?: string;
  zoneName: string;
  trapType: TrapKind;
  ocrStationCode?: string;
  ocrDateText?: string;
  ocrTextRaw?: string;
  photoFileId?: string;
  totalCount: number;
  speciesBreakdown: TrapSpeciesCount[];
  riskLevel: Severity;
  summaryAr: string;
  recommendedActionAr: string;
  reviewStatus: 'pending_review' | 'approved' | 'incident_created';
  linkedIncidentId?: string;
  reviewerNotes?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContractorProfile {
  id?: string;
  legalName: string;
  phone?: string;
  email?: string;
  address?: string;
  accountManager?: string;
  contractStart?: string;
  contractEnd?: string;
  scopeOfServices?: string;
  agreedVisitsPerMonth?: number;
  servicesProvided?: string;
  licenseNumber?: string;
  licenseExpiry?: string;
  status: 'active' | 'expiring_soon' | 'expired' | 'suspended';
  isDemo?: boolean;
  updatedAt?: unknown;
}

export interface TrainingCertificate {
  id: string;
  title: string;
  issuer: string;
  trainingDate?: string;
  expiryDate?: string;
  fileId?: string;
  fileName?: string;
  ocrSuggested?: boolean;
  approved: boolean;
}

export interface PavlyTeamMember {
  id: string;
  fullName: string;
  employeeId: string;
  jobTitle: string;
  phone?: string;
  joinDate?: string;
  specialty?: string;
  photoFileId?: string;
  approvalStatus: 'approved' | 'pending' | 'suspended' | 'expired';
  certificates?: TrainingCertificate[];
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface QualityEngineer {
  id: string;
  name: string;
  employeeCode: string;
  department: string;
  jobTitle: string;
  phone?: string;
  email?: string;
  assignedZones?: string[];
  permissionsSummary?: string;
  photoFileId?: string;
  linkedUid?: string;
  active: boolean;
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface VisitStationInspection {
  stationId: string;
  stationCode: string;
  zoneName: string;
  status: StationStatus;
  hasInfestation: boolean;
  notes?: string;
  inspectedAt: string;
}

export interface UninspectedStationNote {
  stationId: string;
  stationCode: string;
  reason: string;
}

export interface VisitRecord {
  id: string;
  visitCode: string;
  scheduledDate: string;
  scheduledTime?: string;
  visitType: 'routine' | 'emergency' | 'followup' | 'audit';
  pavlyMemberNames?: string[];
  pavlyMemberIds?: string[];
  engineerName?: string;
  engineerId?: string;
  zones?: string[];
  mapId?: string;
  plannedStationIds?: string[];
  inspectedRecords?: VisitStationInspection[];
  uninspectedNotes?: UninspectedStationNote[];
  servicesPlanned?: string;
  materialsUsed?: string;
  technicalNotes?: string;
  recommendations?: string;
  beforePhotoFileIds?: string[];
  afterPhotoFileIds?: string[];
  status: 'scheduled' | 'in_progress' | 'completed' | 'overdue' | 'cancelled';
  startedAt?: string;
  endedAt?: string;
  approvedByName?: string;
  signatureText?: string;
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type DocumentCategory = 'contract' | 'legal' | 'training' | 'technical' | 'reports';

export interface DocumentVersionHistory {
  version: number;
  fileId?: string;
  fileName?: string;
  uploadedAt: string;
  uploadedByName: string;
  notes?: string;
}

export interface ControlledDocument {
  id: string;
  docCode: string;
  title: string;
  category: DocumentCategory;
  subCategory?: string;
  issuer?: string;
  issueDate?: string;
  expiryDate?: string;
  uploadedAt?: string;
  uploadedByUid: string;
  uploadedByName?: string;
  reviewStatus: 'pending_review' | 'approved' | 'rejected';
  reviewNotes?: string;
  version: number;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
  fileSize?: number;
  previousVersions?: DocumentVersionHistory[];
  ocrSummary?: string;
  linkedMemberId?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CapaRecord {
  id: string;
  capaCode: string;
  sourceType: 'incident' | 'visit' | 'station' | 'document' | 'evaluation' | 'audit';
  sourceId?: string;
  sourceRef?: string;
  description: string;
  location?: string;
  severity: Severity;
  responsible: string;
  rootCause?: string;
  correctiveAction?: string;
  deadline?: string;
  evidenceNotes?: string;
  evidenceFileIds?: string[];
  effectivenessVerification?: string;
  status: 'open' | 'in_progress' | 'pending_verification' | 'closed';
  closedAt?: string;
  closedByUid?: string;
  isDemo?: boolean;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EvaluationCriterion {
  id: string;
  nameAr: string;
  weight: number; // sums to 100
  score?: number; // 0..100
}

export interface ContractorEvaluation {
  id: string;
  evalCode: string;
  periodType: 'monthly' | 'quarterly' | 'annual';
  periodLabel: string;
  scores?: EvaluationCriterion[];
  totalScore: number;
  passThreshold?: number;
  nonConformities?: string;
  correctiveActions?: string;
  aiSummary?: string;
  evaluatedByUid: string;
  evaluatedByName?: string;
  isDemo?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  type: string;
  severity: 'critical' | 'high' | 'medium' | 'info';
  title: string;
  message: string;
  targetModule?: ModuleKey;
  targetEntityId?: string;
  readByUids?: string[];
  createdByUid: string;
  createdAt?: unknown;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  entityRef?: string;
  summary: string;
  actorUid: string;
  actorName: string;
  actorRole?: string;
  timestamp?: unknown;
}

export interface EvaluationConfig {
  passThreshold: number;
  criteria: EvaluationCriterion[];
}

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'مدير النظام الأعلى (Super Admin)',
  quality_manager: 'مدير الجودة (Quality Manager)',
  quality_engineer: 'مهندس الجودة (Quality Engineer)',
  contractor_manager: 'مدير شركة بافلي (Contractor Manager)',
  pavly_member: 'فني فريق بافلي (Pavly Team Member)',
  auditor: 'مراجع للقراءة فقط (Read Only Auditor)',
};

export const STATION_STATUS_META: Record<
  StationStatus,
  { labelAr: string; labelEn: string; color: string; bg: string; text: string }
> = {
  active: { labelAr: 'سليمة / نشطة', labelEn: 'Active', color: '#16A34A', bg: 'bg-[#16A34A]', text: 'text-[#15803D]' },
  needs_followup: { labelAr: 'تحتاج متابعة', labelEn: 'Follow-up', color: '#D97706', bg: 'bg-[#D97706]', text: 'text-[#B45309]' },
  infestation: { labelAr: 'إصابة مسجلة', labelEn: 'Infestation', color: '#DC2626', bg: 'bg-[#DC2626]', text: 'text-[#B91C1C]' },
  missing: { labelAr: 'مفقودة', labelEn: 'Missing', color: '#7C3AED', bg: 'bg-[#7C3AED]', text: 'text-[#6D28D9]' },
  damaged: { labelAr: 'تالفة', labelEn: 'Damaged', color: '#EA580C', bg: 'bg-[#EA580C]', text: 'text-[#C2410C]' },
  disabled: { labelAr: 'موقوفة', labelEn: 'Disabled', color: '#6B7280', bg: 'bg-[#6B7280]', text: 'text-[#4B5563]' },
};

export const PEST_TYPE_LABELS: Record<PestType, { ar: string; en: string }> = {
  rodents: { ar: 'قوارض', en: 'Rodents' },
  flying_insects: { ar: 'حشرات طائرة', en: 'Flying Insects' },
  crawling_insects: { ar: 'حشرات زاحفة', en: 'Crawling Insects' },
  stored_product_insects: { ar: 'آفات مخازن وحبوب', en: 'Stored Product Insects' },
  birds: { ar: 'طيور', en: 'Birds' },
  other: { ar: 'آفات أخرى', en: 'Other Pests' },
};

export const SEVERITY_META: Record<
  Severity,
  { ar: string; en: string; color: string; textClass: string }
> = {
  critical: { ar: 'حرجة', en: 'Critical', color: '#991B1B', textClass: 'text-[#991B1B]' },
  high: { ar: 'عالية', en: 'High', color: '#DC2626', textClass: 'text-[#DC2626]' },
  medium: { ar: 'متوسطة', en: 'Medium', color: '#D97706', textClass: 'text-[#B45309]' },
  low: { ar: 'منخفضة', en: 'Low', color: '#16A34A', textClass: 'text-[#15803D]' },
};

export const INCIDENT_WORKFLOW_STEPS: { key: IncidentWorkflowStatus; ar: string; en: string }[] = [
  { key: 'new', ar: 'بلاغ جديد', en: 'New Incident' },
  { key: 'under_investigation', ar: 'قيد الفحص', en: 'Under Investigation' },
  { key: 'corrective_assigned', ar: 'تم إسناد الإجراء', en: 'Corrective Assigned' },
  { key: 'under_implementation', ar: 'قيد التنفيذ', en: 'Under Implementation' },
  { key: 'verification', ar: 'التحقق من الفاعلية', en: 'Verification' },
  { key: 'closed', ar: 'مغلق', en: 'Closed' },
];

export const DOC_SUBCATEGORIES: Record<DocumentCategory, string[]> = {
  contract: ['العقد الأساسي', 'ملاحق العقد', 'نطاق الأعمال', 'اتفاقيات إضافية', 'تجديد التعاقد', 'محاضر الاتفاق'],
  legal: ['ترخيص مزاولة المهنة', 'التراخيص القانونية للشركة', 'السجل التجاري', 'البطاقة الضريبية', 'التأمينات الاجتماعية', 'مستندات قانونية أخرى'],
  training: ['شهادات تدريب أفراد بافلي', 'شهادات التأهيل الفني', 'التدريب على مكافحة الآفات', 'سلامة استخدام المبيدات', 'التدريب على سلامة الغذاء'],
  technical: ['خطة مكافحة الآفات', 'برنامج الزيارات', 'قائمة المواد والمبيدات', 'نشرات بيانات السلامة SDS', 'شهادات تسجيل المواد', 'تقارير الفحص', 'تقارير المعايرة'],
  reports: ['تقارير الزيارات', 'تقارير الإصابات', 'المراسلات الرسمية', 'محاضر الاجتماعات', 'تقارير الأداء', 'إجراءات التصحيح والمتابعة'],
};

export const DEFAULT_EVAL_CRITERIA: EvaluationCriterion[] = [
  { id: 'c1', nameAr: 'الالتزام بمواعيد الزيارات', weight: 15, score: 90 },
  { id: 'c2', nameAr: 'الالتزام بنطاق العقد', weight: 10, score: 95 },
  { id: 'c3', nameAr: 'كفاءة فحص المحطات', weight: 15, score: 88 },
  { id: 'c4', nameAr: 'سرعة الاستجابة للإصابات', weight: 15, score: 85 },
  { id: 'c5', nameAr: 'كفاءة الإجراءات التصحيحية', weight: 10, score: 88 },
  { id: 'c6', nameAr: 'تكرار الإصابات', weight: 10, score: 82 },
  { id: 'c7', nameAr: 'اكتمال التقارير', weight: 5, score: 92 },
  { id: 'c8', nameAr: 'صلاحية الوثائق القانونية', weight: 5, score: 95 },
  { id: 'c9', nameAr: 'كفاءة وتأهيل أفراد الفريق', weight: 5, score: 90 },
  { id: 'c10', nameAr: 'جودة الخدمة المقدمة', weight: 10, score: 90 },
];

export const DEFAULT_STATION_TYPES: Omit<StationType, 'id'>[] = [
  { code: 'RBS', nameAr: 'محطات طعوم القوارض', nameEn: 'Rodent Bait Stations', category: 'rodent', color: '#1F2937', active: true },
  { code: 'RMS', nameAr: 'محطات رصد القوارض', nameEn: 'Rodent Monitoring Stations', category: 'rodent', color: '#4B5563', active: true },
  { code: 'ILT', nameAr: 'مصائد الحشرات الضوئية', nameEn: 'Insect Light Traps (ILTs)', category: 'flying', color: '#0284C7', active: true },
  { code: 'FMS', nameAr: 'محطات رصد الحشرات الطائرة', nameEn: 'Flying Insect Monitoring Stations', category: 'flying', color: '#0EA5E9', active: true },
  { code: 'CMS', nameAr: 'نقاط رصد الحشرات الزاحفة', nameEn: 'Crawling Insect Monitoring Points', category: 'crawling', color: '#D97706', active: true },
  { code: 'OTH', nameAr: 'محطات رصد آفات أخرى', nameEn: 'Other Pest Monitoring Stations', category: 'other', color: '#64748B', active: true },
];

export function canEditQuality(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'quality_manager' || role === 'quality_engineer';
}

export function canManageSystem(role?: UserRole): boolean {
  return role === 'super_admin' || role === 'quality_manager';
}

export function canLogFieldWork(role?: UserRole): boolean {
  return (
    role === 'super_admin' ||
    role === 'quality_manager' ||
    role === 'quality_engineer' ||
    role === 'contractor_manager' ||
    role === 'pavly_member'
  );
}

export function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const target = new Date(dateStr);
  if (isNaN(target.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.ceil((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function formatValidityStatus(expiryDate?: string): {
  status: 'valid' | 'expiring_90' | 'expiring_30' | 'expiring_7' | 'expired' | 'none';
  label: string;
  textClass: string;
  days: number | null;
} {
  const days = daysUntil(expiryDate);
  if (days === null) return { status: 'none', label: 'بدون تاريخ انتهاء', textClass: 'text-[#64748B]', days: null };
  if (days < 0) return { status: 'expired', label: `منتهي منذ ${Math.abs(days)} يوم`, textClass: 'text-[#DC2626]', days };
  if (days <= 7) return { status: 'expiring_7', label: `ينتهي خلال ${days} أيام`, textClass: 'text-[#DC2626]', days };
  if (days <= 30) return { status: 'expiring_30', label: `ينتهي خلال ${days} يوماً`, textClass: 'text-[#EA580C]', days };
  if (days <= 60) return { status: 'expiring_90', label: `ينتهي خلال ${days} يوماً`, textClass: 'text-[#D97706]', days };
  if (days <= 90) return { status: 'expiring_90', label: `ينتهي خلال ${days} يوماً`, textClass: 'text-[#B45309]', days };
  return { status: 'valid', label: `ساري (${days} يوم)`, textClass: 'text-[#15803D]', days };
}
