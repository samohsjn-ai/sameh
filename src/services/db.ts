import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  DEFAULT_EVAL_CRITERIA,
  DEFAULT_STATION_TYPES,
  type ModuleKey,
  type UserProfile,
} from '../types/ipm';

export function newRecordId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function generateHumanCode(prefix: string): string {
  const yr = new Date().getFullYear();
  const num = Math.floor(1000 + Math.random() * 9000);
  return `${prefix}-${yr}-${num}`;
}

export async function logAuditEvent(params: {
  action: string;
  entityType: string;
  entityId: string;
  entityRef?: string;
  summary: string;
  actor: UserProfile | null;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = newRecordId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', id), {
      action: params.action.slice(0, 60),
      entityType: params.entityType.slice(0, 60),
      entityId: params.entityId.slice(0, 128),
      entityRef: (params.entityRef || '').slice(0, 100),
      summary: params.summary.slice(0, 480),
      actorUid: uid,
      actorName: (params.actor?.displayName || auth.currentUser?.displayName || 'مستخدم').slice(0, 140),
      actorRole: (params.actor?.role || 'auditor').slice(0, 60),
      timestamp: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Audit log skipped:', error);
  }
}

export async function pushNotification(params: {
  type: string;
  severity: 'critical' | 'high' | 'medium' | 'info';
  title: string;
  message: string;
  targetModule?: ModuleKey;
  targetEntityId?: string;
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) return;
  const id = newRecordId('ntf');
  try {
    await setDoc(doc(db, 'notifications', id), {
      type: params.type.slice(0, 55),
      severity: params.severity,
      title: params.title.slice(0, 190),
      message: params.message.slice(0, 950),
      targetModule: params.targetModule || 'dashboard',
      targetEntityId: params.targetEntityId || '',
      readByUids: [],
      createdByUid: uid,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    console.warn('Notification push skipped:', error);
  }
}

/** Explicit user-triggered starter dataset (tagged with isDemo: true so users can clearly separate or clear it) */
export async function seedStarterWorkspace(actor: UserProfile): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('يجب تسجيل الدخول أولاً.');

  const batch = writeBatch(db);
  const now = serverTimestamp();

  // 1. Default station types
  DEFAULT_STATION_TYPES.forEach((st, idx) => {
    const id = `stype-${st.code.toLowerCase()}`;
    batch.set(doc(db, 'stationTypes', id), {
      ...st,
      createdAt: now,
      updatedAt: now,
    });
    void idx;
  });

  // 2. Starter Factory Map using our generated architectural floor plan asset
  const mapId = 'map-main-plant';
  batch.set(doc(db, 'maps', mapId), {
    name: 'المبنى الرئيسي — خطوط الإنتاج والمخازن',
    building: 'المبنى A',
    floor: 'الدور الأرضي',
    imageSourceType: 'asset',
    imageAssetUrl: '/src/assets/images/factory_layout_sample_1798457154736.jpg',
    originalFileName: 'GOODIES-Main-Plant-Layout-A001.jpg',
    version: 1,
    approved: true,
    isDemo: true,
    aiAnalysisSummary: 'مخطط افتراضي استرشادي لبدء توزيع محطات مكافحة الآفات. يرجى رفع مخطط المصنع الفعلي واعتماده.',
    zones: [
      { id: 'z1', name: 'صالة الإنتاج الرئيسية', nameEn: 'Main Processing Hall', x: 25, y: 31, width: 34, height: 34, riskLevel: 'high', approved: true },
      { id: 'z2', name: 'مخازن الخامات الجافة', nameEn: 'Dry Ingredient Storage', x: 16, y: 12, width: 29, height: 15, riskLevel: 'high', approved: true },
      { id: 'z3', name: 'التعبئة والتغليف', nameEn: 'Packaging & Storage', x: 61, y: 31, width: 20, height: 34, riskLevel: 'medium', approved: true },
      { id: 'z4', name: 'غرف التبريد والتجميد', nameEn: 'Chiller & Freezer Rooms', x: 62, y: 12, width: 26, height: 15, riskLevel: 'low', approved: true },
      { id: 'z5', name: 'أرصفة الاستلام والشحن', nameEn: 'Loading Docks', x: 12, y: 33, width: 10, height: 29, riskLevel: 'critical', approved: true },
      { id: 'z6', name: 'منطقة الشحن السفلي', nameEn: 'Shipping Bay', x: 30, y: 70, width: 18, height: 14, riskLevel: 'high', approved: true },
    ],
    createdByUid: uid,
    createdAt: now,
    updatedAt: now,
  });

  // 3. Starter Pest Control Stations
  const starterStations = [
    { id: 'st-rbs-001', code: 'RBS-001', typeId: 'stype-rbs', typeNameAr: 'محطات طعوم القوارض', category: 'rodent', zone: 'أرصفة الاستلام والشحن', x: 15, y: 38, status: 'active', lastResult: 'خالية وسليمة' },
    { id: 'st-rbs-002', code: 'RBS-002', typeId: 'stype-rbs', typeNameAr: 'محطات طعوم القوارض', category: 'rodent', zone: 'أرصفة الاستلام والشحن', x: 15, y: 55, status: 'needs_followup', lastResult: 'استهلاك طفيف للطعم' },
    { id: 'st-rbs-003', code: 'RBS-003', typeId: 'stype-rbs', typeNameAr: 'محطات طعوم القوارض', category: 'rodent', zone: 'منطقة الشحن السفلي', x: 38, y: 79, status: 'active', lastResult: 'خالية وسليمة' },
    { id: 'st-rms-004', code: 'RMS-004', typeId: 'stype-rms', typeNameAr: 'محطات رصد القوارض', category: 'rodent', zone: 'مخازن الخامات الجافة', x: 24, y: 19, status: 'active', lastResult: 'لا توجد علامات نشاط' },
    { id: 'st-ilt-005', code: 'ILT-005', typeId: 'stype-ilt', typeNameAr: 'مصائد الحشرات الضوئية', category: 'flying', zone: 'صالة الإنتاج الرئيسية', x: 36, y: 46, status: 'active', lastResult: 'تبديل لوح لاصق - طبيعي' },
    { id: 'st-ilt-006', code: 'ILT-006', typeId: 'stype-ilt', typeNameAr: 'مصائد الحشرات الضوئية', category: 'flying', zone: 'التعبئة والتغليف', x: 67, y: 44, status: 'infestation', lastResult: 'رصد كثافة عالية للحشرات الطائرة' },
    { id: 'st-fms-007', code: 'FMS-007', typeId: 'stype-fms', typeNameAr: 'محطات رصد الحشرات الطائرة', category: 'flying', zone: 'مخازن الخامات الجافة', x: 39, y: 18, status: 'active', lastResult: 'سليمة' },
    { id: 'st-cms-008', code: 'CMS-008', typeId: 'stype-cms', typeNameAr: 'نقاط رصد الحشرات الزاحفة', category: 'crawling', zone: 'صالة الإنتاج الرئيسية', x: 52, y: 58, status: 'needs_followup', lastResult: 'وجود نشاط محدود قرب المصرف' },
    { id: 'st-cms-009', code: 'CMS-009', typeId: 'stype-cms', typeNameAr: 'نقاط رصد الحشرات الزاحفة', category: 'crawling', zone: 'غرف التبريد والتجميد', x: 74, y: 19, status: 'active', lastResult: 'سليمة' },
    { id: 'st-oth-010', code: 'OTH-010', typeId: 'stype-oth', typeNameAr: 'محطات رصد آفات أخرى', category: 'other', zone: 'التعبئة والتغليف', x: 77, y: 57, status: 'damaged', lastResult: 'الغطاء الخارجي يحتاج استبدال' },
  ];

  const todayStr = new Date().toISOString().slice(0, 10);
  starterStations.forEach((s) => {
    batch.set(doc(db, 'stations', s.id), {
      stationCode: s.code,
      typeId: s.typeId,
      typeNameAr: s.typeNameAr,
      category: s.category,
      mapId,
      zoneName: s.zone,
      locationNotes: 'بيانات أولية تجريبية',
      x: s.x,
      y: s.y,
      installDate: '2026-01-15',
      status: s.status,
      lastInspectionDate: todayStr,
      lastInspectionResult: s.lastResult,
      correctiveActionNotes: '',
      incidentCount: s.status === 'infestation' ? 1 : 0,
      visitCount: 2,
      isDemo: true,
      createdByUid: uid,
      createdAt: now,
      updatedAt: now,
    });
  });

  // 4. Pavly contractor profile
  const nextYear = new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10);
  const soonDate = new Date(Date.now() + 24 * 86400000).toISOString().slice(0, 10);
  batch.set(doc(db, 'contractor', 'profile'), {
    legalName: 'شركة بافلي لخدمات مكافحة الآفات والصحة العامة (Pavly Pest Control)',
    phone: '+20 100 000 0000',
    email: 'operations@pavly-pest.example',
    address: 'المنطقة الصناعية — القاهرة، مصر',
    accountManager: 'م. كريم عادل',
    contractStart: '2026-01-01',
    contractEnd: nextYear,
    scopeOfServices: 'مكافحة القوارض والحشرات الطائرة والزاحفة وآفات المخازن وفق معايير BRCGS & ISO 22000.',
    agreedVisitsPerMonth: 8,
    servicesProvided: 'فحص دوري، صيانة ILTs، رصد الطعوم، تقارير فنية شهرية، استجابة للطوارئ خلال 6 ساعات.',
    licenseNumber: 'PVL-MOH-2026-441',
    licenseExpiry: soonDate,
    status: 'expiring_soon',
    isDemo: true,
    updatedAt: now,
  });

  // 5. Evaluation weights config
  batch.set(doc(db, 'settings', 'evaluationWeights'), {
    passThreshold: 80,
    criteria: DEFAULT_EVAL_CRITERIA,
    updatedAt: now,
  });

  try {
    await batch.commit();
    await logAuditEvent({
      action: 'SEED_DEMO',
      entityType: 'system',
      entityId: 'workspace',
      summary: 'تم تحميل بيانات تهيئة أولية (وضع تجريبي منفصل) لبدء العمل.',
      actor,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch/seed');
  }
}

export async function clearDemoRecords(actor: UserProfile): Promise<number> {
  const collections = [
    'maps',
    'stations',
    'incidents',
    'pavlyTeam',
    'qualityEngineers',
    'visits',
    'documents',
    'capas',
    'evaluations',
  ];
  let removed = 0;
  for (const col of collections) {
    const snap = await getDocs(query(collection(db, col), where('isDemo', '==', true)));
    for (const d of snap.docs) {
      await deleteDoc(d.ref);
      removed++;
    }
  }
  await logAuditEvent({
    action: 'CLEAR_DEMO',
    entityType: 'system',
    entityId: 'workspace',
    summary: `تم حذف ${removed} سجل تجريبي بنجاح.`,
    actor,
  });
  return removed;
}
