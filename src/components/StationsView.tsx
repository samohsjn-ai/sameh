import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  CameraOff,
  Download,
  Edit3,
  LayoutGrid,
  MapPin,
  Plus,
  Power,
  Printer,
  QrCode,
  Search,
  Settings2,
  Trash2,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { logAuditEvent, newRecordId } from '../services/db';
import { exportToExcel, printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  DEFAULT_STATION_TYPES,
  STATION_STATUS_META,
  canEditQuality,
  canManageSystem,
  type PestStation,
  type StationCategory,
  type StationStatus,
} from '../types/ipm';
import {
  EmptyState,
  FieldLabel,
  Modal,
  PageHeader,
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './shared/UiKit';

export function StationsView() {
  const {
    stations,
    stationTypes,
    maps,
    incidents,
    userProfile,
    notify,
    navigate,
    setFocusedStationId,
  } = useIpm();

  const [searchQ, setSearchQ] = useState('');
  const [filterCat, setFilterCat] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState<PestStation | null>(null);
  const [formCode, setFormCode] = useState('');
  const [formTypeId, setFormTypeId] = useState('');
  const [formMapId, setFormMapId] = useState('');
  const [formZone, setFormZone] = useState('');
  const [formStatus, setFormStatus] = useState<StationStatus>('active');
  const [formX, setFormX] = useState(50);
  const [formY, setFormY] = useState(50);
  const [formInstallDate, setFormInstallDate] = useState(new Date().toISOString().slice(0, 10));
  const [formLastResult, setFormLastResult] = useState('');
  const [formNotes, setFormNotes] = useState('');

  const [qrStation, setQrStation] = useState<PestStation | null>(null);
  const [batchQrOpen, setBatchQrOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [scanInput, setScanInput] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const singleQrRef = useRef<HTMLDivElement | null>(null);
  const batchQrRef = useRef<HTMLDivElement | null>(null);

  const [typesOpen, setTypesOpen] = useState(false);
  const [newTypeCode, setNewTypeCode] = useState('');
  const [newTypeAr, setNewTypeAr] = useState('');
  const [newTypeEn, setNewTypeEn] = useState('');
  const [newTypeCat, setNewTypeCat] = useState<StationCategory>('other');

  const effectiveTypes = stationTypes.length > 0 ? stationTypes : DEFAULT_STATION_TYPES.map((t, i) => ({ ...t, id: `stype-${t.code.toLowerCase()}`, _def: i }));

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return stations.filter((s) => {
      if (filterCat !== 'all' && s.category !== filterCat) return false;
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      if (q && !s.stationCode.toLowerCase().includes(q) && !s.zoneName.toLowerCase().includes(q) && !(s.typeNameAr || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stations, filterCat, filterStatus, searchQ]);

  const openCreate = () => {
    setEditing(null);
    const t0 = effectiveTypes[0];
    setFormTypeId(t0.id);
    setFormCode(`${t0.code}-${String(stations.length + 1).padStart(3, '0')}`);
    setFormMapId(maps[0]?.id || 'map-main-plant');
    setFormZone('');
    setFormStatus('active');
    setFormX(50);
    setFormY(50);
    setFormInstallDate(new Date().toISOString().slice(0, 10));
    setFormLastResult('');
    setFormNotes('');
    setEditorOpen(true);
  };

  const openEdit = (st: PestStation) => {
    setEditing(st);
    setFormCode(st.stationCode);
    setFormTypeId(st.typeId);
    setFormMapId(st.mapId);
    setFormZone(st.zoneName);
    setFormStatus(st.status);
    setFormX(st.x);
    setFormY(st.y);
    setFormInstallDate(st.installDate || new Date().toISOString().slice(0, 10));
    setFormLastResult(st.lastInspectionResult || '');
    setFormNotes(st.locationNotes || '');
    setEditorOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const stType = effectiveTypes.find((t) => t.id === formTypeId) || effectiveTypes[0];
    const cleanCode = formCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-');

    try {
      if (editing) {
        await updateDoc(doc(db, 'stations', editing.id), {
          stationCode: cleanCode,
          typeId: stType.id,
          typeNameAr: stType.nameAr,
          category: stType.category,
          mapId: formMapId,
          zoneName: formZone.trim(),
          status: formStatus,
          x: Math.max(0, Math.min(100, Number(formX))),
          y: Math.max(0, Math.min(100, Number(formY))),
          installDate: formInstallDate,
          lastInspectionResult: formLastResult.trim(),
          locationNotes: formNotes.trim(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPDATE_STATION',
          entityType: 'stations',
          entityId: editing.id,
          entityRef: cleanCode,
          summary: `تعديل بيانات المحطة ${cleanCode} (الحالة: ${STATION_STATUS_META[formStatus].labelAr})`,
          actor: userProfile,
        });
        notify('success', `تم تحديث المحطة ${cleanCode}`);
      } else {
        const id = newRecordId('st');
        await setDoc(doc(db, 'stations', id), {
          stationCode: cleanCode,
          typeId: stType.id,
          typeNameAr: stType.nameAr,
          category: stType.category,
          mapId: formMapId || 'unassigned',
          zoneName: formZone.trim(),
          status: formStatus,
          x: Math.max(0, Math.min(100, Number(formX))),
          y: Math.max(0, Math.min(100, Number(formY))),
          installDate: formInstallDate,
          lastInspectionDate: formInstallDate,
          lastInspectionResult: formLastResult.trim() || 'تم التركيب',
          locationNotes: formNotes.trim(),
          incidentCount: 0,
          visitCount: 0,
          createdByUid: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'CREATE_STATION',
          entityType: 'stations',
          entityId: id,
          entityRef: cleanCode,
          summary: `إضافة محطة جديدة ${cleanCode} في منطقة ${formZone.trim()}`,
          actor: userProfile,
        });
        notify('success', `تم إضافة المحطة ${cleanCode}`);
      }
      setEditorOpen(false);
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'stations');
    }
  };

  const handleDelete = async (st: PestStation) => {
    if (!userProfile) return;
    try {
      await deleteDoc(doc(db, 'stations', st.id));
      await logAuditEvent({
        action: 'DELETE_STATION',
        entityType: 'stations',
        entityId: st.id,
        entityRef: st.stationCode,
        summary: `حذف محطة ${st.stationCode} من السجل`,
        actor: userProfile,
      });
      notify('success', `تم حذف المحطة ${st.stationCode}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `stations/${st.id}`);
    }
  };

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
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
    if (!scanOpen) {
      stopCamera();
      setCameraError(null);
    }
    return () => {
      stopCamera();
    };
  }, [scanOpen]);

  const openStationByRawCode = (raw: string) => {
    const cleaned = raw.trim().replace(/^GOODIES-STATION:/i, '').toLowerCase();
    const match = stations.find((s) => s.stationCode.toLowerCase() === cleaned);
    if (!match) {
      notify('error', `لم يتم العثور على محطة بالكود: ${raw}`);
      return false;
    }
    stopCamera();
    setScanOpen(false);
    setQrStation(match);
    setScanInput('');
    return true;
  };

  const handleToggleStatus = async (st: PestStation) => {
    if (!userProfile) return;
    const nextStatus: StationStatus = st.status === 'disabled' ? 'active' : 'disabled';
    try {
      await updateDoc(doc(db, 'stations', st.id), {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'UPDATE_STATION',
        entityType: 'stations',
        entityId: st.id,
        entityRef: st.stationCode,
        summary:
          nextStatus === 'disabled'
            ? `تعطيل المحطة ${st.stationCode} مؤقتاً`
            : `إعادة تفعيل المحطة ${st.stationCode}`,
        actor: userProfile,
      });
      notify(
        'success',
        nextStatus === 'disabled'
          ? `تم تعطيل المحطة ${st.stationCode}`
          : `تم إعادة تفعيل المحطة ${st.stationCode}`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stations/${st.id}`);
    }
  };

  const startCameraScanner = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('الكاميرا غير مدعومة في هذا المتصفح. يمكنك إدخال كود المحطة يدوياً أدناه.');
      return;
    }

    type BarcodeDetectorLike = {
      detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
    };
    type BarcodeDetectorCtor = new (options?: { formats?: string[] }) => BarcodeDetectorLike;
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      // Wait a tick for video element to mount
      window.setTimeout(async () => {
        if (!videoRef.current || !streamRef.current) return;
        videoRef.current.srcObject = streamRef.current;
        try {
          await videoRef.current.play();
        } catch {
          // ignore autoplay error
        }

        if (!Detector) {
          setCameraError(
            'تم تشغيل الكاميرا، لكن المتصفح لا يدعم القراءة التلقائية لـ QR. وجّه الكاميرا أو أدخل الكود يدوياً.'
          );
          return;
        }

        let detector: BarcodeDetectorLike;
        try {
          detector = new Detector({ formats: ['qr_code'] });
        } catch {
          setCameraError('تعذر تهيئة قارئ QR التلقائي. استخدم الإدخال اليدوي أدناه.');
          return;
        }

        let scanning = true;
        const tick = async () => {
          if (!scanning || !videoRef.current || !streamRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const results = await detector.detect(videoRef.current);
              const val = results.find((r) => r.rawValue)?.rawValue;
              if (val) {
                scanning = false;
                setScanInput(val);
                openStationByRawCode(val);
                return;
              }
            } catch {
              // ignore transient frame errors
            }
          }
          rafRef.current = requestAnimationFrame(tick);
        };
        rafRef.current = requestAnimationFrame(tick);
      }, 60);
    } catch {
      setCameraError('تعذر الوصول إلى الكاميرا. تأكد من السماح بصلاحية الكاميرا أو أدخل الكود يدوياً.');
      stopCamera();
    }
  };

  const handleScanLookup = (e: React.FormEvent) => {
    e.preventDefault();
    openStationByRawCode(scanInput);
  };

  const printQrContainer = (el: HTMLDivElement | null, title: string, isBatch: boolean) => {
    if (!el) return;
    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);
    const docObj = iframe.contentWindow?.document;
    if (!docObj) {
      iframe.remove();
      return;
    }
    const safeTitle = title.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] || ch));
    const content = el.innerHTML;
    docObj.open();
    docObj.write(`<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<title>${safeTitle}</title>
<style>
  @page { size: A4; margin: 10mm; }
  * { box-sizing: border-box; font-family: "Cairo", system-ui, sans-serif; }
  body { margin: 0; background: #fff; color: #111318; }
  .sheet-single { display: flex; justify-content: center; padding: 24px; }
  .sheet-batch { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .sticker { border: 1.5px solid #111318; border-radius: 10px; padding: 10px; text-align: center; break-inside: avoid; page-break-inside: avoid; display: flex; flex-direction: column; align-items: center; justify-content: center; background: #fff; }
  .sticker svg { display: block; margin: 6px auto; }
</style>
</head>
<body>
  <div class="${isBatch ? 'sheet-batch' : 'sheet-single'}">${content}</div>
</body>
</html>`);
    docObj.close();
    window.setTimeout(() => {
      try {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } finally {
        window.setTimeout(() => iframe.remove(), 1200);
      }
    }, 200);
  };

  const handleAddType = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTypeCode.trim() || !newTypeAr.trim() || !userProfile) return;
    const id = `stype-${newTypeCode.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '')}-${Date.now().toString(36)}`;
    try {
      await setDoc(doc(db, 'stationTypes', id), {
        code: newTypeCode.trim().toUpperCase(),
        nameAr: newTypeAr.trim(),
        nameEn: newTypeEn.trim() || newTypeAr.trim(),
        category: newTypeCat,
        color: '#1F2937',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewTypeCode('');
      setNewTypeAr('');
      setNewTypeEn('');
      notify('success', 'تم إضافة تصنيف المحطة بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `stationTypes/${id}`);
    }
  };

  const handleExportExcel = () => {
    exportToExcel(
      'GOODIES-Pest-Stations',
      'Stations',
      filtered.map((s) => ({
        StationCode: s.stationCode,
        Type: s.typeNameAr || s.category,
        Category: s.category,
        Zone: s.zoneName,
        Status: STATION_STATUS_META[s.status].labelAr,
        X: s.x,
        Y: s.y,
        InstallDate: s.installDate || '',
        LastInspection: s.lastInspectionDate || '',
        LastResult: s.lastInspectionResult || '',
      }))
    );
  };

  const handlePrintAll = () => {
    printOfficialReport({
      title: 'سجل محطات مكافحة الآفات بالمصنع',
      referenceNo: `ST-REG-${new Date().getFullYear()}`,
      summaryItems: [
        { label: 'إجمالي المحطات', value: filtered.length },
        { label: 'نشطة وسليمة', value: filtered.filter((s) => s.status === 'active').length },
        { label: 'تحتاج متابعة', value: filtered.filter((s) => s.status === 'needs_followup').length },
        { label: 'إصابات مسجلة', value: filtered.filter((s) => s.status === 'infestation').length },
      ],
      columns: ['الكود', 'النوع', 'المنطقة', 'الحالة', 'آخر فحص', 'آخر نتيجة'],
      rows: filtered.map((s) => [
        s.stationCode,
        s.typeNameAr || s.category,
        s.zoneName,
        STATION_STATUS_META[s.status].labelAr,
        s.lastInspectionDate || '—',
        s.lastInspectionResult || '—',
      ]),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="إدارة محطات مكافحة الآفات"
        titleEn="Pest Stations Management"
        subtitle="إضافة وتعديل ونقل المحطات، إنشاء رموز QR للطباعة والمسح الميداني، وإدارة تصنيفات المحطات."
        action={
          <>
            <button type="button" onClick={() => setScanOpen(true)} className={btnSecondaryCls}>
              <QrCode className="h-4 w-4" />
              بحث / مسح QR
            </button>
            <button
              type="button"
              disabled={filtered.length === 0}
              onClick={() => setBatchQrOpen(true)}
              className={`${btnSecondaryCls} disabled:opacity-50`}
            >
              <LayoutGrid className="h-4 w-4" />
              ملصقات QR ({filtered.length})
            </button>
            {canManageSystem(userProfile?.role) && (
              <button type="button" onClick={() => setTypesOpen(true)} className={btnSecondaryCls}>
                <Settings2 className="h-4 w-4" />
                تصنيفات المحطات
              </button>
            )}
            <button type="button" onClick={handleExportExcel} className={btnSecondaryCls}>
              <Download className="h-4 w-4" />
              Excel
            </button>
            <button type="button" onClick={handlePrintAll} className={btnSecondaryCls}>
              <Printer className="h-4 w-4" />
              PDF
            </button>
            {canEditQuality(userProfile?.role) && (
              <button type="button" onClick={openCreate} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" />
                إضافة محطة
              </button>
            )}
          </>
        }
      />

      {/* Filters */}
      <div className="panel-3d flex flex-wrap items-center gap-3 rounded-xl p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="بحث بالكود أو المنطقة أو النوع..."
            className={`${inputCls} pr-9`}
          />
        </div>
        <select value={filterCat} onChange={(e) => setFilterCat(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="all">جميع التصنيفات</option>
          <option value="rodent">قوارض (Rodent)</option>
          <option value="flying">حشرات طائرة (Flying/ILT)</option>
          <option value="crawling">حشرات زاحفة (Crawling)</option>
          <option value="other">أخرى (Other)</option>
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="all">جميع الحالات</option>
          {(Object.keys(STATION_STATUS_META) as StationStatus[]).map((k) => (
            <option key={k} value={k}>{STATION_STATUS_META[k].labelAr}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="لا توجد محطات مطابقة"
          description="أضف محطة مكافحة جديدة يدوياً أو عبر النقر مباشرة داخل خرائط المصنع التفاعلية."
          action={
            canEditQuality(userProfile?.role) ? (
              <button type="button" onClick={openCreate} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" />
                إضافة محطة جديدة
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="panel-3d overflow-x-auto rounded-xl">
          <table className="w-full min-w-[780px] text-right text-sm">
            <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
              <tr>
                <th className="px-4 py-3">كود المحطة</th>
                <th className="px-4 py-3">النوع</th>
                <th className="px-4 py-3">المنطقة</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">آخر فحص</th>
                <th className="px-4 py-3">الإصابات</th>
                <th className="px-4 py-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {filtered.map((st) => {
                const incCount = incidents.filter((i) => i.stationId === st.id || i.stationCode === st.stationCode).length;
                return (
                  <tr key={st.id} className="hover:bg-[#F8F9FB]">
                    <td className="px-4 py-3 font-mono font-bold text-[#111318]" dir="ltr">
                      {st.stationCode}
                      {st.isDemo && <span className="mr-2 font-sans text-[10px] font-normal text-[#64748B]">تجريبي</span>}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#334155]">{st.typeNameAr || st.category}</td>
                    <td className="px-4 py-3 text-xs text-[#334155]">{st.zoneName}</td>
                    <td className={`px-4 py-3 text-xs font-bold ${STATION_STATUS_META[st.status].text}`}>
                      {STATION_STATUS_META[st.status].labelAr}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569]">
                      <div className="font-mono tabular-nums">{st.lastInspectionDate || '—'}</div>
                      <div className="truncate max-w-[180px] text-[11px] text-[#64748B]">{st.lastInspectionResult || ''}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums font-bold text-[#111318]">{incCount}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setQrStation(st)}
                          className="rounded border border-[#CFD4DD] bg-white p-1.5 text-[#111318] hover:bg-[#111318] hover:text-white"
                          title="بطاقة QR"
                        >
                          <QrCode className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setFocusedStationId(st.id);
                            navigate('maps');
                          }}
                          className="rounded border border-[#CFD4DD] bg-white p-1.5 text-[#111318] hover:bg-[#111318] hover:text-white"
                          title="عرض على الخريطة"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        {canEditQuality(userProfile?.role) && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleStatus(st)}
                              className={`rounded border p-1.5 ${
                                st.status === 'disabled'
                                  ? 'border-[#BBF7D0] bg-[#F0FDF4] text-[#15803D] hover:bg-[#16A34A] hover:text-white'
                                  : 'border-[#E5E7EB] bg-[#F8F9FB] text-[#475569] hover:bg-[#334155] hover:text-white'
                              }`}
                              title={st.status === 'disabled' ? 'إعادة تفعيل المحطة' : 'تعطيل المحطة'}
                            >
                              <Power className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openEdit(st)}
                              className="rounded border border-[#CFD4DD] bg-white p-1.5 text-[#111318] hover:bg-[#111318] hover:text-white"
                              title="تعديل"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {canManageSystem(userProfile?.role) && (
                          <button
                            type="button"
                            onClick={() => handleDelete(st)}
                            className="rounded border border-[#FECACA] bg-[#FEF2F2] p-1.5 text-[#B91C1C] hover:bg-[#DC2626] hover:text-white"
                            title="حذف"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Station Modal */}
      <Modal open={editorOpen} onClose={() => setEditorOpen(false)} title={editing ? `تعديل المحطة: ${editing.stationCode}` : 'إضافة محطة مكافحة جديدة'}>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel required>كود المحطة (Station ID)</FieldLabel>
              <input required value={formCode} onChange={(e) => setFormCode(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" />
            </div>
            <div>
              <FieldLabel required>تصنيف المحطة</FieldLabel>
              <select value={formTypeId} onChange={(e) => setFormTypeId(e.target.value)} className={inputCls}>
                {effectiveTypes.map((t) => (
                  <option key={t.id} value={t.id}>{t.nameAr} — {t.nameEn}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel required>الخريطة المرتبطة</FieldLabel>
              <select value={formMapId} onChange={(e) => setFormMapId(e.target.value)} className={inputCls}>
                {maps.map((m) => (
                  <option key={m.id} value={m.id}>{m.name}</option>
                ))}
                {maps.length === 0 && <option value="map-main-plant">غير محددة بعد</option>}
              </select>
            </div>
            <div>
              <FieldLabel required>المنطقة</FieldLabel>
              <input required value={formZone} onChange={(e) => setFormZone(e.target.value)} className={inputCls} placeholder="صالة الإنتاج، المخازن..." />
            </div>
            <div>
              <FieldLabel>الحالة</FieldLabel>
              <select value={formStatus} onChange={(e) => setFormStatus(e.target.value as StationStatus)} className={inputCls}>
                {(Object.keys(STATION_STATUS_META) as StationStatus[]).map((k) => (
                  <option key={k} value={k}>{STATION_STATUS_META[k].labelAr}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>تاريخ التركيب</FieldLabel>
              <input type="date" value={formInstallDate} onChange={(e) => setFormInstallDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel>إحداثي X%</FieldLabel>
              <input type="number" min={0} max={100} step="0.1" value={formX} onChange={(e) => setFormX(Number(e.target.value))} className={inputCls} />
            </div>
            <div>
              <FieldLabel>إحداثي Y%</FieldLabel>
              <input type="number" min={0} max={100} step="0.1" value={formY} onChange={(e) => setFormY(Number(e.target.value))} className={inputCls} />
            </div>
          </div>
          <div>
            <FieldLabel>نتيجة آخر فحص</FieldLabel>
            <input value={formLastResult} onChange={(e) => setFormLastResult(e.target.value)} className={inputCls} />
          </div>
          <div>
            <FieldLabel>ملاحظات الموقع</FieldLabel>
            <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E2E6EC] pt-3">
            <button type="button" onClick={() => setEditorOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>{editing ? 'حفظ التعديلات' : 'إضافة المحطة'}</button>
          </div>
        </form>
      </Modal>

      {/* Printable QR Card Modal */}
      <Modal open={Boolean(qrStation)} onClose={() => setQrStation(null)} title={qrStation ? `بطاقة QR للمحطة ${qrStation.stationCode}` : ''} maxWidth="max-w-md">
        {qrStation && (
          <div className="flex flex-col items-center gap-4 text-center">
            <div ref={singleQrRef}>
              <div className="sticker qr-light-surface rounded-2xl border-2 border-[#111318] bg-white p-6 shadow-md">
                <img
                  src={`${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg`}
                  alt="GOODIES"
                  className="mx-auto mb-2 h-12 w-12 rounded-full object-cover border border-[#111318]/25"
                />
                <div className="text-xs font-extrabold tracking-wide text-[#111318]" dir="ltr">GOODIES EGYPT CHTURA</div>
                <div className="my-4 flex justify-center">
                  <QRCodeSVG value={`GOODIES-STATION:${qrStation.stationCode}`} size={168} level="H" />
                </div>
                <div className="font-mono text-lg font-extrabold text-[#111318]" dir="ltr">{qrStation.stationCode}</div>
                <div className="mt-1 text-xs font-semibold text-[#475569]">{qrStation.typeNameAr || qrStation.category}</div>
                <div className="mt-0.5 text-xs text-[#64748B]">{qrStation.zoneName}</div>
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => printQrContainer(singleQrRef.current, `QR-${qrStation.stationCode}`, false)}
                className={btnPrimaryCls}
              >
                <Printer className="h-4 w-4" />
                طباعة ملصق QR
              </button>
              <button
                type="button"
                onClick={() => {
                  setFocusedStationId(qrStation.id);
                  setQrStation(null);
                  navigate('maps');
                }}
                className={btnSecondaryCls}
              >
                عرض على الخريطة
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Batch Print All QR Stickers Sheet Modal */}
      <Modal
        open={batchQrOpen}
        onClose={() => setBatchQrOpen(false)}
        title={`ورقة طباعة ملصقات QR (${filtered.length} محطة)`}
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3 print:hidden">
            <p className="text-xs text-[#475569]">
              جاهزة للطباعة على ورق A4 أو ورق الملصقات اللاصقة. يمكنك تصفية المحطات من الصفحة الرئيسية قبل الطباعة.
            </p>
            <div className="flex gap-2">
              <button type="button" onClick={() => setBatchQrOpen(false)} className={btnSecondaryCls}>
                إغلاق
              </button>
              <button
                type="button"
                onClick={() => printQrContainer(batchQrRef.current, 'GOODIES-QR-Stickers', true)}
                className={btnPrimaryCls}
              >
                <Printer className="h-4 w-4" />
                طباعة جميع الملصقات
              </button>
            </div>
          </div>
          <div ref={batchQrRef} className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {filtered.map((st) => (
              <div
                key={st.id}
                className="sticker qr-light-surface flex flex-col items-center rounded-xl border border-[#111318] bg-white p-3 text-center break-inside-avoid"
              >
                <img
                  src={`${window.location.origin}/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg`}
                  alt="GOODIES"
                  className="mb-1 h-8 w-8 rounded-full object-cover border border-[#111318]/20"
                />
                <div className="text-[9px] font-extrabold tracking-wide text-[#111318]" dir="ltr">
                  GOODIES EGYPT CHTURA
                </div>
                <div className="my-2 flex justify-center">
                  <QRCodeSVG value={`GOODIES-STATION:${st.stationCode}`} size={108} level="H" />
                </div>
                <div className="font-mono text-sm font-extrabold text-[#111318]" dir="ltr">
                  {st.stationCode}
                </div>
                <div className="mt-0.5 line-clamp-1 text-[10px] font-semibold text-[#475569]">
                  {st.typeNameAr || st.category}
                </div>
                <div className="line-clamp-1 text-[10px] text-[#64748B]">{st.zoneName}</div>
              </div>
            ))}
          </div>
        </div>
      </Modal>

      {/* Scan / Lookup QR Modal */}
      <Modal
        open={scanOpen}
        onClose={() => {
          stopCamera();
          setScanOpen(false);
        }}
        title="مسح QR أو الوصول السريع للمحطة"
        maxWidth="max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#E2E6EC] bg-[#F8F9FB] p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#111318]">المسح بالكاميرا الميدانية</div>
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-2.5 py-1.5 text-xs font-bold text-[#B91C1C]"
                >
                  <CameraOff className="h-3.5 w-3.5" />
                  إيقاف الكاميرا
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCameraScanner}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#111318] px-2.5 py-1.5 text-xs font-bold text-white"
                >
                  <Camera className="h-3.5 w-3.5" />
                  تشغيل الكاميرا
                </button>
              )}
            </div>
            {cameraActive && (
              <div className="relative mt-3 overflow-hidden rounded-lg border border-[#111318] bg-black">
                <video ref={videoRef} playsInline muted className="h-56 w-full object-cover" />
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-36 w-36 rounded-xl border-2 border-white/80 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
                </div>
              </div>
            )}
            {cameraError && (
              <div className="mt-2 rounded-lg border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-[11px] font-semibold text-[#92400E]">
                {cameraError}
              </div>
            )}
          </div>

          <form onSubmit={handleScanLookup} className="space-y-3 border-t border-[#E2E6EC] pt-3">
            <p className="text-xs text-[#475569]">
              أو أدخل كود المحطة / الصق محتوى QR Code للوصول مباشرة إلى بطاقة المحطة وسجلها.
            </p>
            <div>
              <FieldLabel required>كود المحطة / نص QR</FieldLabel>
              <input
                required
                value={scanInput}
                onChange={(e) => setScanInput(e.target.value)}
                className={`${inputCls} font-mono`}
                dir="ltr"
                placeholder="GOODIES-STATION:RBS-001 أو RBS-001"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setScanOpen(false);
                }}
                className={btnSecondaryCls}
              >
                إلغاء
              </button>
              <button type="submit" className={btnPrimaryCls}>
                فتح بطاقة المحطة
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* Configurable Station Types Modal */}
      <Modal open={typesOpen} onClose={() => setTypesOpen(false)} title="إدارة تصنيفات المحطات">
        <div className="space-y-4">
          <div className="divide-y divide-[#ECEEF2] rounded-lg border border-[#E2E6EC]">
            {effectiveTypes.map((t) => (
              <div key={t.id} className="flex items-center justify-between px-4 py-2.5 text-sm">
                <div>
                  <span className="font-mono font-bold text-[#111318]" dir="ltr">{t.code}</span>
                  <span className="mx-2 text-[#CBD5E1]">·</span>
                  <span className="font-semibold">{t.nameAr}</span>
                  <span className="mr-2 text-xs text-[#64748B]" dir="ltr">({t.nameEn})</span>
                </div>
                <span className="text-xs text-[#64748B]">{t.category}</span>
              </div>
            ))}
          </div>
          <form onSubmit={handleAddType} className="grid grid-cols-1 gap-3 border-t border-[#E2E6EC] pt-4 sm:grid-cols-2">
            <div>
              <FieldLabel required>الكود المختصر</FieldLabel>
              <input required value={newTypeCode} onChange={(e) => setNewTypeCode(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" placeholder="PHT" />
            </div>
            <div>
              <FieldLabel required>الفئة الرئيسية</FieldLabel>
              <select value={newTypeCat} onChange={(e) => setNewTypeCat(e.target.value as StationCategory)} className={inputCls}>
                <option value="rodent">قوارض</option>
                <option value="flying">حشرات طائرة</option>
                <option value="crawling">حشرات زاحفة</option>
                <option value="other">أخرى</option>
              </select>
            </div>
            <div>
              <FieldLabel required>الاسم بالعربية</FieldLabel>
              <input required value={newTypeAr} onChange={(e) => setNewTypeAr(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel>الاسم بالإنجليزية</FieldLabel>
              <input value={newTypeEn} onChange={(e) => setNewTypeEn(e.target.value)} className={inputCls} dir="ltr" />
            </div>
            <div className="sm:col-span-2 flex justify-end">
              <button type="submit" className={btnPrimaryCls}>إضافة التصنيف</button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
