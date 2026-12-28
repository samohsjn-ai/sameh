import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  Download,
  Eye,
  Loader2,
  MapPin,
  Plus,
  Printer,
  RefreshCw,
  ScanLine,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { logAuditEvent, newRecordId } from '../services/db';
import { fileToDataUrl, uploadFilePersistent } from '../services/storage';
import { scanInsectTrapPhoto, type TrapScanResult } from '../services/ai';
import { exportToExcel, printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  PEST_TYPE_LABELS,
  SEVERITY_META,
  canEditQuality,
  canLogFieldWork,
  canManageSystem,
  type PestType,
  type Severity,
  type StationStatus,
  type TrapKind,
  type TrapScanRecord,
  type TrapSpeciesCount,
} from '../types/ipm';
import {
  EmptyState,
  FieldLabel,
  FilePreviewModal,
  PageHeader,
  StoredImage,
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './shared/UiKit';

const TRAP_KIND_LABELS: Record<TrapKind, { ar: string; en: string }> = {
  glue_board: { ar: 'لوحة لاصقة (Glue Board)', en: 'Glue Board' },
  ilt_uv: { ar: 'مصيدة حشرات ضوئية (ILT/UV)', en: 'ILT UV Trap' },
  pheromone: { ar: 'مصيدة فرمونات', en: 'Pheromone Trap' },
  crawling_sticky: { ar: 'مصيدة حشرات زاحفة لاصقة', en: 'Crawling Sticky Trap' },
  rodent_glue: { ar: 'لوحة قوارض لاصقة', en: 'Rodent Glue Board' },
  unknown: { ar: 'غير محدد', en: 'Unspecified' },
};

const CONFIDENCE_LABELS: Record<'high' | 'medium' | 'low', { ar: string; cls: string }> = {
  high: { ar: 'ثقة عالية', cls: 'text-[#15803D]' },
  medium: { ar: 'ثقة متوسطة', cls: 'text-[#B45309]' },
  low: { ar: 'ثقة منخفضة', cls: 'text-[#DC2626]' },
};

export function TrapScannerView() {
  const {
    stations,
    trapScans,
    userProfile,
    notify,
    navigate,
    setFocusedStationId,
  } = useIpm();

  // Scanner inputs
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [stationId, setStationId] = useState('');
  const [zoneName, setZoneName] = useState('');
  const [trapType, setTrapType] = useState<TrapKind>('glue_board');
  const [scanning, setScanning] = useState(false);
  const [saving, setSaving] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);

  // Live camera capture
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Editable AI result state (Human-in-the-loop verification)
  const [aiResult, setAiResult] = useState<TrapScanResult | null>(null);
  const [editableSpecies, setEditableSpecies] = useState<TrapSpeciesCount[]>([]);
  const [editableRisk, setEditableRisk] = useState<Severity>('low');
  const [editableStationStatus, setEditableStationStatus] =
    useState<Extract<StationStatus, 'active' | 'needs_followup' | 'infestation'>>('active');
  const [editableSummary, setEditableSummary] = useState('');
  const [editableAction, setEditableAction] = useState('');
  const [reviewerNotes, setReviewerNotes] = useState('');
  const [updateStationCard, setUpdateStationCard] = useState(true);

  // History filters & preview
  const [searchQ, setSearchQ] = useState('');
  const [filterReview, setFilterReview] = useState<'all' | TrapScanRecord['reviewStatus']>('all');
  const [previewFileId, setPreviewFileId] = useState<string | null>(null);
  const [previewTitle, setPreviewTitle] = useState('');

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const setPhotoFile = (file: File) => {
    stopCamera();
    setScanError(null);
    setAiResult(null);
    setEditableSpecies([]);
    setSelectedFile(file);
    const url = URL.createObjectURL(file);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return url;
    });
  };

  const handleStartCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('الكاميرا المباشرة غير مدعومة في هذا المتصفح. استخدم زر رفع صورة المصيدة.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(async () => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          try {
            await videoRef.current.play();
          } catch {
            // ignore autoplay
          }
        }
      }, 60);
    } catch {
      setCameraError('تعذر تشغيل الكاميرا. تأكد من السماح بصلاحية الكاميرا أو ارفع صورة المصيدة من الجهاز.');
      stopCamera();
    }
  };

  const handleCaptureFrame = () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `trap-capture-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setPhotoFile(captured);
        notify('info', 'تم التقاط صورة المصيدة بنجاح — اضغط "تحليل وعدّ بالذكاء الاصطناعي"');
      },
      'image/jpeg',
      0.88
    );
  };

  const handleSelectStation = (id: string) => {
    setStationId(id);
    const st = stations.find((s) => s.id === id);
    if (st) {
      setZoneName(st.zoneName);
      if (st.category === 'flying') setTrapType('ilt_uv');
      else if (st.category === 'crawling') setTrapType('crawling_sticky');
      else if (st.category === 'rodent') setTrapType('rodent_glue');
    }
  };

  const computedTotalCount = useMemo(() => {
    return editableSpecies.reduce((sum, row) => sum + Math.max(0, Number(row.count) || 0), 0);
  }, [editableSpecies]);

  const handleRunAiScan = async () => {
    if (!selectedFile) {
      notify('error', 'يرجى التقاط أو رفع صورة لمصيدة الحشرات أولاً.');
      return;
    }
    setScanning(true);
    setScanError(null);
    try {
      const { dataUrl, mimeType } = await fileToDataUrl(selectedFile, 1600);
      const selectedStation = stations.find((s) => s.id === stationId);
      const result = await scanInsectTrapPhoto(dataUrl, mimeType, {
        stationCode: selectedStation?.stationCode,
        zoneName: zoneName || selectedStation?.zoneName,
        trapType,
      });

      setAiResult(result);
      setEditableSpecies(
        Array.isArray(result.speciesBreakdown)
          ? result.speciesBreakdown.map((sp) => ({
              speciesAr: sp.speciesAr || 'آفة غير مصنفة',
              speciesEn: sp.speciesEn || 'Unclassified',
              category: sp.category || 'flying_insects',
              count: Math.max(0, Math.round(Number(sp.count) || 0)),
              confidence: sp.confidence || 'medium',
              notes: sp.notes || '',
            }))
          : []
      );
      setEditableRisk(result.riskLevel || 'low');
      setEditableStationStatus(result.recommendedStationStatus || 'active');
      setEditableSummary(result.summaryAr || '');
      setEditableAction(result.recommendedActionAr || '');
      if (result.trapTypeDetected && result.trapTypeDetected !== 'unknown') {
        setTrapType(result.trapTypeDetected);
      }

      // Auto-match station if OCR detected a Station ID on the trap label
      if (!stationId && result.detectedStationCode) {
        const cleaned = result.detectedStationCode.trim().toLowerCase().replace(/\s+/g, '');
        const match = stations.find(
          (s) => s.stationCode.toLowerCase().replace(/\s+/g, '') === cleaned
        );
        if (match) {
          setStationId(match.id);
          if (!zoneName) setZoneName(match.zoneName);
          notify('success', `تم التعرف آلياً عبر OCR على المحطة ${match.stationCode}`);
          return;
        }
      }
      notify('success', `اكتمل الفحص الذكي — تم رصد ${result.totalCount ?? 0} حشرة`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر تحليل صورة المصيدة';
      setScanError(msg);
      notify('error', msg);
    } finally {
      setScanning(false);
    }
  };

  const handleResetScanner = () => {
    stopCamera();
    setSelectedFile(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setAiResult(null);
    setEditableSpecies([]);
    setEditableSummary('');
    setEditableAction('');
    setReviewerNotes('');
    setScanError(null);
  };

  const updateSpeciesRow = (index: number, patch: Partial<TrapSpeciesCount>) => {
    setEditableSpecies((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  };

  const addSpeciesRow = () => {
    setEditableSpecies((prev) => [
      ...prev,
      {
        speciesAr: 'نوع مضاف يدوياً',
        speciesEn: 'Manual Entry',
        category: 'flying_insects',
        count: 1,
        confidence: 'high',
        notes: '',
      },
    ]);
  };

  const removeSpeciesRow = (index: number) => {
    setEditableSpecies((prev) => prev.filter((_, i) => i !== index));
  };

  const saveScanLog = async (createIncidentAfter = false) => {
    if (!userProfile || !aiResult) return;
    const effectiveZone =
      zoneName.trim() || stations.find((s) => s.id === stationId)?.zoneName || 'منطقة غير محددة';
    setSaving(true);
    try {
      let uploadedPhotoId: string | undefined;
      if (selectedFile) {
        const up = await uploadFilePersistent(selectedFile, 'trap_scan', 1600);
        uploadedPhotoId = up.fileId;
      }

      const selectedStation = stations.find((s) => s.id === stationId);
      const scanId = newRecordId('trp');
      const scanCode = `TRP-${String(trapScans.length + 1).padStart(4, '0')}`;
      const nowIso = new Date().toISOString();
      const todayDate = nowIso.slice(0, 10);

      let linkedIncidentId: string | undefined;
      if (createIncidentAfter && canEditQuality(userProfile.role)) {
        const incId = newRecordId('inc');
        const incCode = `INC-${new Date().getFullYear()}-${String(Date.now()).slice(-4)}`;
        const topSpecies = [...editableSpecies].sort((a, b) => b.count - a.count)[0];
        const dominantPestType: PestType = topSpecies?.category || 'flying_insects';
        const incPayload: Record<string, unknown> = {
          incidentCode: incCode,
          discoveredAt: nowIso.slice(0, 16),
          reportedByUid: userProfile.uid,
          reportedByName: userProfile.displayName,
          zoneName: effectiveZone,
          exactLocation: selectedStation ? `محطة ${selectedStation.stationCode}` : TRAP_KIND_LABELS[trapType].ar,
          pestType: dominantPestType,
          infestationType: topSpecies ? `${topSpecies.speciesAr} (${topSpecies.speciesEn})` : 'رصد مصيدة',
          severity: editableRisk,
          countObserved: computedTotalCount,
          description: `${editableSummary}\n\nالأنواع المرصودة:\n${editableSpecies
            .map((s) => `- ${s.speciesAr} (${s.speciesEn}): ${s.count}`)
            .join('\n')}`,
          workflowStatus: 'new',
          aiAnalysisText: editableAction,
          aiReviewed: true,
          correctiveActionRequired: editableAction,
          historyLog: [
            {
              status: 'new',
              note: `تم التصعيد تلقائياً من سجل فحص المصيدة ${scanCode}`,
              actorName: userProfile.displayName,
              timestamp: nowIso,
            },
          ],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (selectedStation) {
          incPayload.stationId = selectedStation.id;
          incPayload.stationCode = selectedStation.stationCode;
          incPayload.mapId = selectedStation.mapId;
        }
        if (uploadedPhotoId) incPayload.photoFileIds = [uploadedPhotoId];
        await setDoc(doc(db, 'incidents', incId), incPayload);
        linkedIncidentId = incId;
        await logAuditEvent({
          action: 'CREATE_INCIDENT',
          entityType: 'incidents',
          entityId: incId,
          entityRef: incCode,
          summary: `تصعيد بلاغ إصابة من فحص المصيدة ${scanCode} (إجمالي ${computedTotalCount})`,
          actor: userProfile,
        });
      }

      const scanPayload: Record<string, unknown> = {
        scanCode,
        scannedAt: nowIso.slice(0, 16),
        scannedByUid: userProfile.uid,
        scannedByName: userProfile.displayName,
        zoneName: effectiveZone,
        trapType,
        totalCount: computedTotalCount,
        speciesBreakdown: editableSpecies.slice(0, 30),
        riskLevel: editableRisk,
        summaryAr: editableSummary.trim() || 'فحص مصيدة آلي عبر الرؤية الحاسوبية',
        recommendedActionAr: editableAction.trim() || 'متابعة المصيدة وفق البرنامج الوقائي.',
        reviewStatus: linkedIncidentId
          ? 'incident_created'
          : canEditQuality(userProfile.role)
            ? 'approved'
            : 'pending_review',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (selectedStation) {
        scanPayload.stationId = selectedStation.id;
        scanPayload.stationCode = selectedStation.stationCode;
      }
      if (aiResult.detectedStationCode) scanPayload.ocrStationCode = aiResult.detectedStationCode.slice(0, 80);
      if (aiResult.detectedDateText) scanPayload.ocrDateText = aiResult.detectedDateText.slice(0, 80);
      if (aiResult.ocrTextRaw) scanPayload.ocrTextRaw = aiResult.ocrTextRaw.slice(0, 2000);
      if (uploadedPhotoId) scanPayload.photoFileId = uploadedPhotoId;
      if (linkedIncidentId) scanPayload.linkedIncidentId = linkedIncidentId;
      if (reviewerNotes.trim()) scanPayload.reviewerNotes = reviewerNotes.trim().slice(0, 1500);

      await setDoc(doc(db, 'trapScans', scanId), scanPayload);

      // Optionally update the linked station inspection status & last result
      if (selectedStation && updateStationCard) {
        const resultLabel = `فحص ذكي (${scanCode}): ${computedTotalCount} حشرة — ${SEVERITY_META[editableRisk].ar}`;
        await updateDoc(doc(db, 'stations', selectedStation.id), {
          lastInspectionDate: todayDate,
          lastInspectionResult: resultLabel.slice(0, 290),
          status: linkedIncidentId ? 'infestation' : editableStationStatus,
          visitCount: (selectedStation.visitCount || 0) + 1,
          updatedAt: serverTimestamp(),
        });
      }

      await logAuditEvent({
        action: 'TRAP_SCAN_LOGGED',
        entityType: 'trapScans',
        entityId: scanId,
        entityRef: scanCode,
        summary: `تسجيل فحص مصيدة ذكي ${scanCode} (${effectiveZone}) — إجمالي العدد: ${computedTotalCount}`,
        actor: userProfile,
      });

      notify(
        'success',
        linkedIncidentId
          ? `تم حفظ الفحص ${scanCode} وتصعيد بلاغ إصابة جديد بنجاح`
          : `تم حفظ سجل فحص المصيدة ${scanCode} بنجاح`
      );
      handleResetScanner();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'trapScans');
    } finally {
      setSaving(false);
    }
  };

  const handleApproveScan = async (scan: TrapScanRecord) => {
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'trapScans', scan.id), {
        reviewStatus: 'approved',
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'APPROVE_TRAP_SCAN',
        entityType: 'trapScans',
        entityId: scan.id,
        entityRef: scan.scanCode,
        summary: `اعتماد نتيجة عدّ المصيدة ${scan.scanCode}`,
        actor: userProfile,
      });
      notify('success', `تم اعتماد السجل ${scan.scanCode}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `trapScans/${scan.id}`);
    }
  };

  const handleDeleteScan = async (scan: TrapScanRecord) => {
    if (!userProfile) return;
    try {
      await deleteDoc(doc(db, 'trapScans', scan.id));
      await logAuditEvent({
        action: 'DELETE_TRAP_SCAN',
        entityType: 'trapScans',
        entityId: scan.id,
        entityRef: scan.scanCode,
        summary: `حذف سجل فحص المصيدة ${scan.scanCode}`,
        actor: userProfile,
      });
      notify('success', `تم حذف السجل ${scan.scanCode}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `trapScans/${scan.id}`);
    }
  };

  const sortedScans = useMemo(() => {
    return [...trapScans].sort((a, b) => (b.scannedAt || '').localeCompare(a.scannedAt || ''));
  }, [trapScans]);

  const filteredScans = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return sortedScans.filter((s) => {
      if (filterReview !== 'all' && s.reviewStatus !== filterReview) return false;
      if (
        q &&
        !s.scanCode.toLowerCase().includes(q) &&
        !(s.stationCode || '').toLowerCase().includes(q) &&
        !(s.ocrStationCode || '').toLowerCase().includes(q) &&
        !s.zoneName.toLowerCase().includes(q) &&
        !s.speciesBreakdown.some(
          (sp) => sp.speciesAr.toLowerCase().includes(q) || sp.speciesEn.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });
  }, [sortedScans, searchQ, filterReview]);

  const stats = useMemo(() => {
    const totalPests = trapScans.reduce((sum, s) => sum + (Number(s.totalCount) || 0), 0);
    const pending = trapScans.filter((s) => s.reviewStatus === 'pending_review').length;
    const highRisk = trapScans.filter((s) => s.riskLevel === 'high' || s.riskLevel === 'critical').length;
    return { totalScans: trapScans.length, totalPests, pending, highRisk };
  }, [trapScans]);

  const chartData = useMemo(() => {
    return sortedScans
      .slice(0, 10)
      .reverse()
      .map((s) => ({
        code: s.stationCode || s.scanCode,
        count: s.totalCount,
      }));
  }, [sortedScans]);

  const handleExportExcel = () => {
    exportToExcel(
      'GOODIES-Trap-Scan-Logs',
      'TrapScans',
      filteredScans.map((s) => ({
        ScanCode: s.scanCode,
        Date: s.scannedAt,
        Station: s.stationCode || s.ocrStationCode || '',
        Zone: s.zoneName,
        TrapType: TRAP_KIND_LABELS[s.trapType]?.ar || s.trapType,
        TotalCount: s.totalCount,
        Species: s.speciesBreakdown.map((sp) => `${sp.speciesAr}:${sp.count}`).join(' | '),
        Risk: SEVERITY_META[s.riskLevel]?.ar || s.riskLevel,
        Status: s.reviewStatus,
        Inspector: s.scannedByName,
      }))
    );
  };

  const handlePrintPdf = () => {
    printOfficialReport({
      title: 'سجل فحص مصائد الحشرات بالذكاء الاصطناعي و OCR',
      referenceNo: `TRP-LOG-${new Date().getFullYear()}`,
      summaryItems: [
        { label: 'إجمالي الفحوصات', value: stats.totalScans },
        { label: 'إجمالي الآفات المرصودة', value: stats.totalPests },
        { label: 'بانتظار الاعتماد', value: stats.pending },
        { label: 'حالات خطر مرتفع/حرج', value: stats.highRisk },
      ],
      columns: ['الكود', 'التاريخ', 'المحطة', 'المنطقة', 'الأنواع والعدد', 'الإجمالي', 'الخطورة'],
      rows: filteredScans.map((s) => [
        s.scanCode,
        (s.scannedAt || '').replace('T', ' '),
        s.stationCode || s.ocrStationCode || '—',
        s.zoneName,
        s.speciesBreakdown.map((sp) => `${sp.speciesAr} (${sp.count})`).join('، ') || 'لا يوجد',
        s.totalCount,
        SEVERITY_META[s.riskLevel]?.ar || s.riskLevel,
      ]),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        titleAr="ماسح مصائد الحشرات الذكي (AI Vision & OCR)"
        titleEn="AI Vision & OCR Insect Trap Scanner"
        subtitle="التقط أو ارفع صورة اللوحة اللاصقة لتحديد الأنواع وعدّها آلياً وقراءة كود المحطة وتاريخ الفحص عبر OCR."
        action={
          <>
            <button type="button" onClick={handleExportExcel} className={btnSecondaryCls}>
              <Download className="h-4 w-4" />
              Excel
            </button>
            <button type="button" onClick={handlePrintPdf} className={btnSecondaryCls}>
              <Printer className="h-4 w-4" />
              PDF
            </button>
          </>
        }
      />

      {/* Quick KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="kpi-3d rounded-xl p-4">
          <div className="text-xs font-semibold text-[#64748B]">إجمالي الفحوصات المسجلة</div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#111318]">{stats.totalScans}</div>
        </div>
        <div className="kpi-3d rounded-xl p-4">
          <div className="text-xs font-semibold text-[#64748B]">إجمالي الحشرات المرصودة</div>
          <div className="mt-1.5 font-mono text-2xl font-bold tabular-nums text-[#0369A1]">{stats.totalPests}</div>
        </div>
        <div className="kpi-3d rounded-xl p-4">
          <div className="text-xs font-semibold text-[#64748B]">بانتظار اعتماد الجودة</div>
          <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${stats.pending > 0 ? 'text-[#B45309]' : 'text-[#15803D]'}`}>
            {stats.pending}
          </div>
        </div>
        <div className="kpi-3d rounded-xl p-4">
          <div className="text-xs font-semibold text-[#64748B]">مصائد عالية/حرجة الخطورة</div>
          <div className={`mt-1.5 font-mono text-2xl font-bold tabular-nums ${stats.highRisk > 0 ? 'text-[#DC2626]' : 'text-[#15803D]'}`}>
            {stats.highRisk}
          </div>
        </div>
      </div>

      {/* Scanner Workspace */}
      {canLogFieldWork(userProfile?.role) && (
        <section className="panel-3d rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] pb-3">
            <div className="flex items-center gap-3">
              <div data-accent="gold" className="icon-cube-3d flex h-11 w-11 items-center justify-center rounded-xl text-white">
                <ScanLine className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-extrabold text-[#111318]">مساحة الفحص والتصنيف الفوري</h2>
                <p className="text-xs text-[#64748B]">يدعم التصوير المباشر بالكاميرا أو رفع صور ألواح ILT والمصائد اللاصقة.</p>
              </div>
            </div>
            {(selectedFile || aiResult) && (
              <button type="button" onClick={handleResetScanner} className={btnSecondaryCls}>
                <RefreshCw className="h-4 w-4" />
                فحص صورة جديدة
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Left: Capture & Inputs */}
            <div className="space-y-4 lg:col-span-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <FieldLabel>ربط بمحطة (أو عبر OCR آلياً)</FieldLabel>
                  <select value={stationId} onChange={(e) => handleSelectStation(e.target.value)} className={inputCls}>
                    <option value="">قراءة آلية / غير محددة</option>
                    {stations.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.stationCode} — {s.zoneName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel>نوع المصيدة</FieldLabel>
                  <select value={trapType} onChange={(e) => setTrapType(e.target.value as TrapKind)} className={inputCls}>
                    {(Object.keys(TRAP_KIND_LABELS) as TrapKind[]).map((k) => (
                      <option key={k} value={k}>
                        {TRAP_KIND_LABELS[k].ar}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <FieldLabel>منطقة المصنع</FieldLabel>
                <input
                  value={zoneName}
                  onChange={(e) => setZoneName(e.target.value)}
                  className={inputCls}
                  placeholder="مثال: صالة الإنتاج، مخزن التعبئة..."
                />
              </div>

              {/* Camera / Upload Controls */}
              <div className="flex flex-wrap gap-2">
                {cameraActive ? (
                  <>
                    <button type="button" onClick={handleCaptureFrame} className={btnPrimaryCls}>
                      <Camera className="h-4 w-4" />
                      التقاط الصورة الآن
                    </button>
                    <button type="button" onClick={stopCamera} className={btnSecondaryCls}>
                      <CameraOff className="h-4 w-4" />
                      إيقاف الكاميرا
                    </button>
                  </>
                ) : (
                  <button type="button" onClick={handleStartCamera} className={btnPrimaryCls}>
                    <Camera className="h-4 w-4" />
                    تشغيل الكاميرا
                  </button>
                )}

                <label className={`${btnSecondaryCls} cursor-pointer`}>
                  <Upload className="h-4 w-4" />
                  <span>رفع صورة المصيدة</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="sr-only"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setPhotoFile(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>

              {cameraError && (
                <div className="rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-xs font-semibold text-[#92400E]">
                  {cameraError}
                </div>
              )}

              {/* Camera / Image Stage */}
              <div className="relative overflow-hidden rounded-xl border border-dashed border-[#CFD4DD] bg-[#F8F9FB] min-h-[260px] flex items-center justify-center">
                {cameraActive ? (
                  <div className="relative w-full bg-black">
                    <video ref={videoRef} playsInline muted className="max-h-[360px] w-full object-contain" />
                    <div className="pointer-events-none absolute inset-4 rounded-xl border-2 border-[#D4AF37]/80" />
                  </div>
                ) : previewUrl ? (
                  <img src={previewUrl} alt="Trap Preview" className="max-h-[380px] w-full object-contain rounded-lg" />
                ) : (
                  <div className="p-8 text-center space-y-2 text-[#64748B]">
                    <ScanLine className="mx-auto h-10 w-10 opacity-60" />
                    <div className="text-sm font-bold text-[#334155]">لم يتم اختيار صورة بعد</div>
                    <div className="text-xs">صوّر اللوحة اللاصقة مباشرة بإضاءة واضحة أو ارفع صورة محفوظة.</div>
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={!selectedFile || scanning}
                onClick={handleRunAiScan}
                className={`${btnPrimaryCls} w-full py-3`}
              >
                {scanning ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    جاري تحليل الصورة والتعرف على الأنواع والعدّ عبر الذكاء الاصطناعي...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    تحليل وعدّ الحشرات وقراءة OCR
                  </>
                )}
              </button>

              {scanError && (
                <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs font-semibold text-[#B91C1C]">
                  {scanError}
                </div>
              )}
            </div>

            {/* Right: AI Analysis & Editable Verification */}
            <div className="lg:col-span-7">
              {!aiResult ? (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center rounded-xl border border-[#E2E6EC] bg-[#F8F9FB] p-8 text-center">
                  <div data-accent="slate" className="icon-cube-3d mb-4 flex h-14 w-14 items-center justify-center rounded-2xl text-white">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <h3 className="text-base font-extrabold text-[#111318]">نتائج التحليل الذكي وقراءة OCR</h3>
                  <p className="mt-1 max-w-md text-xs leading-relaxed text-[#64748B]">
                    بعد رفع الصورة والضغط على زر التحليل، ستظهر هنا قائمة الحشرات المكتشفة وعدد كل نوع، بالإضافة إلى كود المحطة والتاريخ المقروء عبر OCR، مع إمكانية تعديل الأرقام واعتمادها قبل الحفظ.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* Advisory notice */}
                  <div className="flex items-start gap-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] p-3 text-xs text-[#92400E]">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{aiResult.advisoryNotice}</span>
                  </div>

                  {/* Top Result Summary */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                    <div className="kpi-3d rounded-xl p-3 text-center">
                      <div className="text-[11px] font-semibold text-[#64748B]">إجمالي العدّ المعتمد</div>
                      <div className="mt-1 font-mono text-3xl font-extrabold tabular-nums text-[#111318]">
                        {computedTotalCount}
                      </div>
                    </div>
                    <div className="kpi-3d rounded-xl p-3">
                      <div className="text-[11px] font-semibold text-[#64748B]">درجة الخطورة</div>
                      <select
                        value={editableRisk}
                        onChange={(e) => setEditableRisk(e.target.value as Severity)}
                        className={`${inputCls} mt-1 text-xs font-bold`}
                      >
                        {(Object.keys(SEVERITY_META) as Severity[]).map((k) => (
                          <option key={k} value={k}>
                            {SEVERITY_META[k].ar} ({SEVERITY_META[k].en})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="kpi-3d rounded-xl p-3 col-span-2 sm:col-span-1">
                      <div className="text-[11px] font-semibold text-[#64748B]">الحالة المقترحة للمحطة</div>
                      <select
                        value={editableStationStatus}
                        onChange={(e) =>
                          setEditableStationStatus(e.target.value as 'active' | 'needs_followup' | 'infestation')
                        }
                        className={`${inputCls} mt-1 text-xs font-bold`}
                      >
                        <option value="active">سليمة / نشطة</option>
                        <option value="needs_followup">تحتاج متابعة</option>
                        <option value="infestation">إصابة مسجلة</option>
                      </select>
                    </div>
                  </div>

                  {/* OCR Extracted Box */}
                  {(aiResult.detectedStationCode || aiResult.detectedDateText || aiResult.ocrTextRaw) && (
                    <div className="rounded-xl border border-[#E2E6EC] bg-[#F8F9FB] p-3 text-xs space-y-1">
                      <div className="font-bold text-[#111318]">النصوص المستخرجة من المصيدة عبر OCR</div>
                      <div className="flex flex-wrap gap-x-6 gap-y-1 text-[#475569]">
                        {aiResult.detectedStationCode && (
                          <span>
                            كود المحطة المقروء:{' '}
                            <strong className="font-mono text-[#111318]" dir="ltr">
                              {aiResult.detectedStationCode}
                            </strong>
                          </span>
                        )}
                        {aiResult.detectedDateText && (
                          <span>
                            التاريخ المكتوب:{' '}
                            <strong className="font-mono text-[#111318]" dir="ltr">
                              {aiResult.detectedDateText}
                            </strong>
                          </span>
                        )}
                      </div>
                      {aiResult.ocrTextRaw && (
                        <div className="pt-1 font-mono text-[11px] text-[#64748B] whitespace-pre-wrap" dir="auto">
                          {aiResult.ocrTextRaw}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Editable Species Breakdown */}
                  <div className="rounded-xl border border-[#E2E6EC] overflow-hidden">
                    <div className="flex items-center justify-between border-b border-[#E2E6EC] bg-[#F8F9FB] px-3 py-2">
                      <span className="text-xs font-extrabold text-[#111318]">
                        تصنيف وعدّ الأنواع ({editableSpecies.length})
                      </span>
                      <button
                        type="button"
                        onClick={addSpeciesRow}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CFD4DD] bg-white px-2 py-1 text-[11px] font-bold text-[#111318] hover:bg-[#111318] hover:text-white"
                      >
                        <Plus className="h-3 w-3" />
                        إضافة نوع
                      </button>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[540px] text-right text-xs">
                        <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-[#475569]">
                          <tr>
                            <th className="px-2.5 py-2">النوع (عربي)</th>
                            <th className="px-2.5 py-2">Species (EN)</th>
                            <th className="px-2.5 py-2">الفئة</th>
                            <th className="px-2.5 py-2 w-20">العدد</th>
                            <th className="px-2.5 py-2 w-24">الثقة</th>
                            <th className="px-2.5 py-2 w-10"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#ECEEF2]">
                          {editableSpecies.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-3 py-5 text-center text-[#64748B]">
                                لم يتم رصد حشرات على المصيدة (0). يمكنك إضافة نوع يدوياً إذا لزم.
                              </td>
                            </tr>
                          ) : (
                            editableSpecies.map((sp, idx) => (
                              <tr key={idx}>
                                <td className="p-1.5">
                                  <input
                                    value={sp.speciesAr}
                                    onChange={(e) => updateSpeciesRow(idx, { speciesAr: e.target.value })}
                                    className={`${inputCls} py-1 px-2 text-xs`}
                                  />
                                </td>
                                <td className="p-1.5">
                                  <input
                                    value={sp.speciesEn}
                                    dir="ltr"
                                    onChange={(e) => updateSpeciesRow(idx, { speciesEn: e.target.value })}
                                    className={`${inputCls} py-1 px-2 text-xs font-mono`}
                                  />
                                </td>
                                <td className="p-1.5">
                                  <select
                                    value={sp.category}
                                    onChange={(e) => updateSpeciesRow(idx, { category: e.target.value as PestType })}
                                    className={`${inputCls} py-1 px-2 text-xs`}
                                  >
                                    {(Object.keys(PEST_TYPE_LABELS) as PestType[]).map((k) => (
                                      <option key={k} value={k}>
                                        {PEST_TYPE_LABELS[k].ar}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="p-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    value={sp.count}
                                    onChange={(e) =>
                                      updateSpeciesRow(idx, { count: Math.max(0, Number(e.target.value) || 0) })
                                    }
                                    className={`${inputCls} py-1 px-2 text-xs font-mono font-bold text-center`}
                                  />
                                </td>
                                <td className={`p-1.5 font-bold ${CONFIDENCE_LABELS[sp.confidence]?.cls || ''}`}>
                                  {CONFIDENCE_LABELS[sp.confidence]?.ar || sp.confidence}
                                </td>
                                <td className="p-1.5 text-center">
                                  <button
                                    type="button"
                                    onClick={() => removeSpeciesRow(idx)}
                                    className="rounded p-1 text-[#DC2626] hover:bg-[#FEF2F2]"
                                    title="حذف السطر"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Summary & Action */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <FieldLabel>ملخص الفحص</FieldLabel>
                      <textarea
                        rows={2}
                        value={editableSummary}
                        onChange={(e) => setEditableSummary(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <FieldLabel>التوصية والإجراء التصحيحي</FieldLabel>
                      <textarea
                        rows={2}
                        value={editableAction}
                        onChange={(e) => setEditableAction(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                  </div>
                  <div>
                    <FieldLabel>ملاحظات مهندس الجودة (اختياري)</FieldLabel>
                    <input
                      value={reviewerNotes}
                      onChange={(e) => setReviewerNotes(e.target.value)}
                      className={inputCls}
                      placeholder="مثال: تم التحقق بصرياً واستبدال اللوحة اللاصقة..."
                    />
                  </div>

                  {stationId && (
                    <label className="flex items-center gap-2 text-xs font-semibold text-[#334155]">
                      <input
                        type="checkbox"
                        checked={updateStationCard}
                        onChange={(e) => setUpdateStationCard(e.target.checked)}
                        className="h-4 w-4 accent-[#111318]"
                      />
                      <span>تحديث تاريخ ونتيجة آخر فحص وحالة المحطة تلقائياً عند الحفظ</span>
                    </label>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 border-t border-[#E2E6EC] pt-3">
                    {canEditQuality(userProfile?.role) && computedTotalCount > 0 && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => saveScanLog(true)}
                        className={btnDangerCls}
                      >
                        <AlertTriangle className="h-4 w-4" />
                        حفظ وتصعيد كبلاغ إصابة
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => saveScanLog(false)}
                      className={btnPrimaryCls}
                    >
                      {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                      حفظ سجل العدّ والتصنيف
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* Quick Trend Chart */}
      {chartData.length > 0 && (
        <section className="panel-3d rounded-xl p-5">
          <h3 className="mb-3 text-sm font-bold text-[#111318]">إحصائية أعداد الآفات في آخر الفحوصات</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="code" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="عدد الحشرات" fill="#D4AF37" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Filters & Count Logs History */}
      <section className="space-y-3">
        <div className="panel-3d flex flex-wrap items-center gap-3 rounded-xl p-3">
          <div className="relative min-w-[200px] flex-1">
            <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
            <input
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="بحث بالكود أو المحطة أو المنطقة أو نوع الحشرة..."
              className={`${inputCls} pr-9`}
            />
          </div>
          <select
            value={filterReview}
            onChange={(e) => setFilterReview(e.target.value as 'all' | TrapScanRecord['reviewStatus'])}
            className={`${inputCls} w-auto`}
          >
            <option value="all">جميع حالات المراجعة</option>
            <option value="pending_review">بانتظار الاعتماد</option>
            <option value="approved">معتمد</option>
            <option value="incident_created">تم تصعيده لبلاغ</option>
          </select>
        </div>

        {filteredScans.length === 0 ? (
          <EmptyState
            icon={ScanLine}
            title="لا توجد سجلات فحص مصائد مطابقة"
            description="التقط أو ارفع صورة أول لوحة لاصقة لبدء سجل العدّ والتصنيف الآلي بالذكاء الاصطناعي."
          />
        ) : (
          <div className="panel-3d overflow-x-auto rounded-xl">
            <table className="w-full min-w-[860px] text-right text-sm">
              <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
                <tr>
                  <th className="px-3 py-3">الصورة</th>
                  <th className="px-3 py-3">الكود والتاريخ</th>
                  <th className="px-3 py-3">المحطة / المنطقة</th>
                  <th className="px-3 py-3">الأنواع المرصودة</th>
                  <th className="px-3 py-3">الإجمالي</th>
                  <th className="px-3 py-3">الخطورة</th>
                  <th className="px-3 py-3">الحالة</th>
                  <th className="px-3 py-3">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2]">
                {filteredScans.map((scan) => (
                  <tr key={scan.id} className="hover:bg-[#F8F9FB]">
                    <td className="px-3 py-2.5 w-20">
                      {scan.photoFileId ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewFileId(scan.photoFileId || null);
                            setPreviewTitle(`${scan.scanCode} — ${scan.stationCode || scan.zoneName}`);
                          }}
                          className="block overflow-hidden rounded-lg border border-[#CFD4DD]"
                        >
                          <StoredImage fileId={scan.photoFileId} alt={scan.scanCode} className="h-12 w-16 object-cover" />
                        </button>
                      ) : (
                        <div className="h-12 w-16 rounded-lg border border-dashed border-[#CFD4DD] flex items-center justify-center text-[10px] text-[#64748B]">
                          بدون صورة
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-mono font-bold text-[#111318]" dir="ltr">{scan.scanCode}</div>
                      <div className="font-mono text-[11px] text-[#64748B]" dir="ltr">
                        {(scan.scannedAt || '').replace('T', ' ')}
                      </div>
                      <div className="text-[11px] text-[#64748B]">{scan.scannedByName}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs">
                      <div className="font-mono font-bold text-[#111318]" dir="ltr">
                        {scan.stationCode || scan.ocrStationCode || '—'}
                      </div>
                      <div className="text-[#475569]">{scan.zoneName}</div>
                      <div className="text-[10px] text-[#64748B]">{TRAP_KIND_LABELS[scan.trapType]?.ar}</div>
                    </td>
                    <td className="px-3 py-2.5 text-xs max-w-[260px]">
                      {scan.speciesBreakdown.length === 0 ? (
                        <span className="text-[#15803D] font-semibold">نظيفة (0)</span>
                      ) : (
                        <div className="space-y-0.5">
                          {scan.speciesBreakdown.slice(0, 3).map((sp, i) => (
                            <div key={i} className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="truncate text-[#334155]">{sp.speciesAr}</span>
                              <span className="font-mono font-bold text-[#111318]">{sp.count}</span>
                            </div>
                          ))}
                          {scan.speciesBreakdown.length > 3 && (
                            <div className="text-[10px] text-[#64748B]">
                              +{scan.speciesBreakdown.length - 3} أنواع أخرى
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 font-mono text-base font-extrabold tabular-nums text-[#111318]">
                      {scan.totalCount}
                    </td>
                    <td className={`px-3 py-2.5 text-xs font-bold ${SEVERITY_META[scan.riskLevel]?.textClass || ''}`}>
                      {SEVERITY_META[scan.riskLevel]?.ar || scan.riskLevel}
                    </td>
                    <td className="px-3 py-2.5 text-xs font-bold">
                      {scan.reviewStatus === 'approved' && <span className="text-[#15803D]">معتمد</span>}
                      {scan.reviewStatus === 'pending_review' && <span className="text-[#B45309]">بانتظار الاعتماد</span>}
                      {scan.reviewStatus === 'incident_created' && <span className="text-[#DC2626]">تم تصعيده لبلاغ</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex items-center gap-1.5">
                        {scan.photoFileId && (
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewFileId(scan.photoFileId || null);
                              setPreviewTitle(`${scan.scanCode} — ${scan.stationCode || scan.zoneName}`);
                            }}
                            className="rounded border border-[#CFD4DD] bg-white p-1.5 text-[#111318] hover:bg-[#111318] hover:text-white"
                            title="عرض الصورة"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {scan.stationId && (
                          <button
                            type="button"
                            onClick={() => {
                              setFocusedStationId(scan.stationId || null);
                              navigate('maps');
                            }}
                            className="rounded border border-[#CFD4DD] bg-white p-1.5 text-[#111318] hover:bg-[#111318] hover:text-white"
                            title="عرض على الخريطة"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canEditQuality(userProfile?.role) && scan.reviewStatus === 'pending_review' && (
                          <button
                            type="button"
                            onClick={() => handleApproveScan(scan)}
                            className="rounded border border-[#BBF7D0] bg-[#F0FDF4] p-1.5 text-[#15803D] hover:bg-[#16A34A] hover:text-white"
                            title="اعتماد النتيجة"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canManageSystem(userProfile?.role) && (
                          <button
                            type="button"
                            onClick={() => handleDeleteScan(scan)}
                            className="rounded border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#B91C1C] hover:bg-[#DC2626] hover:text-white"
                            title="حذف السجل"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <FilePreviewModal
        open={Boolean(previewFileId)}
        onClose={() => setPreviewFileId(null)}
        fileId={previewFileId || undefined}
        title={previewTitle}
      />
    </div>
  );
}
