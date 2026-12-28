import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Layers,
  MapPin,
  Move,
  Plus,
  Printer,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { doc, serverTimestamp, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { fetchStoredFileDataUrl, uploadFilePersistent } from '../services/storage';
import { analyzeFactoryLayout } from '../services/ai';
import { logAuditEvent, newRecordId } from '../services/db';
import { printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  DEFAULT_STATION_TYPES,
  STATION_STATUS_META,
  canEditQuality,
  canManageSystem,
  type FactoryMap,
  type MapZone,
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

/** Converts basic ASCII CAD .DXF line segments into a clean PNG floor plan file right in the browser */
async function convertDxfToPngFile(file: File): Promise<File> {
  const text = await file.text();
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];

  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i] === '0' && lines[i + 1] === 'LINE') {
      let x1 = 0; let y1 = 0; let x2 = 0; let y2 = 0;
      let j = i + 2;
      while (j < lines.length - 1 && lines[j] !== '0') {
        const code = lines[j];
        const val = parseFloat(lines[j + 1]);
        if (!Number.isNaN(val)) {
          if (code === '10') x1 = val;
          else if (code === '20') y1 = val;
          else if (code === '11') x2 = val;
          else if (code === '21') y2 = val;
        }
        j += 2;
      }
      segments.push({ x1, y1, x2, y2 });
      i = j - 1;
    }
  }

  if (segments.length === 0) {
    throw new Error('لم يتم العثور على خطوط قابلة للرسم داخل ملف DXF. يرجى تصدير المخطط إلى PDF أو PNG.');
  }

  let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
  segments.forEach((s) => {
    minX = Math.min(minX, s.x1, s.x2);
    maxX = Math.max(maxX, s.x1, s.x2);
    minY = Math.min(minY, s.y1, s.y2);
    maxY = Math.max(maxY, s.y1, s.y2);
  });

  const width = 1400;
  const height = 900;
  const pad = 60;
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanY);

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة Canvas لتحويل ملف CAD.');

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#ECEFF3';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < width; gx += 40) {
    ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, height); ctx.stroke();
  }
  for (let gy = 0; gy < height; gy += 40) {
    ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(width, gy); ctx.stroke();
  }

  ctx.strokeStyle = '#111318';
  ctx.lineWidth = 2;
  segments.forEach((s) => {
    const px1 = pad + (s.x1 - minX) * scale;
    const py1 = height - pad - (s.y1 - minY) * scale;
    const px2 = pad + (s.x2 - minX) * scale;
    const py2 = height - pad - (s.y2 - minY) * scale;
    ctx.beginPath();
    ctx.moveTo(px1, py1);
    ctx.lineTo(px2, py2);
    ctx.stroke();
  });

  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('فشل تحويل الرسم إلى صورة'))), 'image/png')
  );
  return new File([blob], file.name.replace(/\.dxf$/i, '.png'), { type: 'image/png' });
}

export function MapsView() {
  const {
    maps,
    stations,
    stationTypes,
    incidents,
    visits,
    userProfile,
    notify,
    focusedStationId,
    setFocusedStationId,
  } = useIpm();

  const [selectedMapId, setSelectedMapId] = useState<string>('');
  const [mapImageUrl, setMapImageUrl] = useState<string | null>(null);
  const [mapMimeType, setMapMimeType] = useState<string>('image/jpeg');

  // Pan & zoom state
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const draggingRef = useRef(false);
  const lastPosRef = useRef({ x: 0, y: 0 });

  // Filters & modes
  const [searchQ, setSearchQ] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [onlyFollowup, setOnlyFollowup] = useState(false);
  const [onlyInfested, setOnlyInfested] = useState(false);
  const [showZones, setShowZones] = useState(true);
  const [addStationMode, setAddStationMode] = useState(false);
  const [moveStationMode, setMoveStationMode] = useState(false);
  const [draggingStationId, setDraggingStationId] = useState<string | null>(null);
  const [dragPreviewCoords, setDragPreviewCoords] = useState<{ x: number; y: number } | null>(null);
  const [updateMapOpen, setUpdateMapOpen] = useState(false);
  const [updateFile, setUpdateFile] = useState<File | null>(null);
  const [updateBusy, setUpdateBusy] = useState(false);

  // Modals
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [newMapName, setNewMapName] = useState('');
  const [newMapBuilding, setNewMapBuilding] = useState('');
  const [newMapFloor, setNewMapFloor] = useState('الدور الأرضي');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const [analyzing, setAnalyzing] = useState(false);
  const [zoneEditorOpen, setZoneEditorOpen] = useState(false);
  const [editingZones, setEditingZones] = useState<MapZone[]>([]);

  const [newPinCoords, setNewPinCoords] = useState<{ x: number; y: number } | null>(null);
  const [pinCode, setPinCode] = useState('');
  const [pinTypeId, setPinTypeId] = useState('');
  const [pinZone, setPinZone] = useState('');
  const [pinNotes, setPinNotes] = useState('');

  const [activeStation, setActiveStation] = useState<PestStation | null>(null);

  const effectiveTypes = stationTypes.length > 0 ? stationTypes : DEFAULT_STATION_TYPES.map((t, i) => ({ ...t, id: `def-${i}` }));

  useEffect(() => {
    if (!selectedMapId && maps.length > 0) {
      setSelectedMapId(maps[0].id);
    } else if (selectedMapId && !maps.some((m) => m.id === selectedMapId) && maps.length > 0) {
      setSelectedMapId(maps[0].id);
    }
  }, [maps, selectedMapId]);

  const currentMap: FactoryMap | null = useMemo(
    () => maps.find((m) => m.id === selectedMapId) || null,
    [maps, selectedMapId]
  );

  // Load image source (asset or persisted Firestore file chunks)
  useEffect(() => {
    let alive = true;
    setMapImageUrl(null);
    if (!currentMap) return;
    if (currentMap.imageSourceType === 'asset' && currentMap.imageAssetUrl) {
      setMapImageUrl(currentMap.imageAssetUrl);
      setMapMimeType('image/jpeg');
    } else if (currentMap.imageFileId) {
      fetchStoredFileDataUrl(currentMap.imageFileId)
        .then((res) => {
          if (alive && res) {
            setMapImageUrl(res.dataUrl);
            setMapMimeType(res.mimeType);
          }
        })
        .catch(() => {
          if (alive) notify('error', 'تعذر تحميل صورة الخريطة المحفوظة');
        });
    }
    return () => {
      alive = false;
    };
  }, [currentMap, notify]);

  // Honor cross-module station focus (e.g. clicking "View on Map" from Stations view)
  useEffect(() => {
    if (!focusedStationId) return;
    const st = stations.find((s) => s.id === focusedStationId);
    if (st) {
      setSelectedMapId(st.mapId);
      setActiveStation(st);
      setFocusedStationId(null);
    }
  }, [focusedStationId, stations, setFocusedStationId]);

  const mapStations = useMemo(() => {
    if (!currentMap) return [];
    const q = searchQ.trim().toLowerCase();
    return stations.filter((s) => {
      if (s.mapId !== currentMap.id) return false;
      if (filterType !== 'all' && s.category !== filterType) return false;
      if (filterStatus !== 'all' && s.status !== filterStatus) return false;
      if (onlyFollowup && s.status !== 'needs_followup' && s.status !== 'damaged' && s.status !== 'missing') return false;
      if (onlyInfested && s.status !== 'infestation' && !(s.incidentCount && s.incidentCount > 0)) return false;
      if (q && !s.stationCode.toLowerCase().includes(q) && !(s.zoneName || '').toLowerCase().includes(q)) return false;
      return true;
    });
  }, [currentMap, stations, filterType, filterStatus, onlyFollowup, onlyInfested, searchQ]);

  const handleUploadMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !newMapName.trim() || !userProfile) return;
    const ext = selectedFile.name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'dwg') {
      notify('info', 'ملفات DWG الثنائية تحتاج إلى تصدير إلى DXF أو PDF أو PNG قبل الرفع والتحليل.');
      return;
    }
    setUploadBusy(true);
    try {
      const fileToUpload = ext === 'dxf' ? await convertDxfToPngFile(selectedFile) : selectedFile;
      const uploaded = await uploadFilePersistent(fileToUpload, 'factory_map', 1600);
      const id = newRecordId('map');
      await setDoc(doc(db, 'maps', id), {
        name: newMapName.trim().slice(0, 175),
        building: newMapBuilding.trim().slice(0, 115) || 'المبنى الرئيسي',
        floor: newMapFloor.trim().slice(0, 55) || 'الدور الأرضي',
        imageSourceType: 'file',
        imageFileId: uploaded.fileId,
        originalFileName: selectedFile.name.slice(0, 190),
        version: 1,
        approved: false,
        zones: [],
        aiAnalysisSummary: ext === 'dxf' ? 'تم تحويل مخطط CAD DXF تلقائياً إلى خريطة رقمية تفاعلية.' : '',
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_MAP',
        entityType: 'maps',
        entityId: id,
        entityRef: newMapName.trim(),
        summary: `تم رفع خريطة جديدة: ${newMapName.trim()} (${selectedFile.name})`,
        actor: userProfile,
      });
      setSelectedMapId(id);
      setUploadOpen(false);
      setNewMapName('');
      setNewMapBuilding('');
      setSelectedFile(null);
      notify('success', ext === 'dxf' ? 'تم تحويل مخطط DXF وحفظه بنجاح! يمكنك الآن تشغيل التحليل الذكي للمناطق.' : 'تم رفع الخريطة وحفظها بنجاح. يمكنك الآن تشغيل التحليل الذكي للمناطق.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'فشل رفع الخريطة');
    } finally {
      setUploadBusy(false);
    }
  };

  const handleReplaceMapImage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentMap || !updateFile || !userProfile) return;
    const ext = updateFile.name.split('.').pop()?.toLowerCase() || '';
    if (ext === 'dwg') {
      notify('info', 'ملفات DWG الثنائية تحتاج إلى تصدير إلى DXF أو PDF أو PNG قبل الرفع.');
      return;
    }
    setUpdateBusy(true);
    try {
      const fileToUpload = ext === 'dxf' ? await convertDxfToPngFile(updateFile) : updateFile;
      const uploaded = await uploadFilePersistent(fileToUpload, 'factory_map', 1600);
      const nextVer = (currentMap.version || 1) + 1;
      await updateDoc(doc(db, 'maps', currentMap.id), {
        imageSourceType: 'file',
        imageFileId: uploaded.fileId,
        originalFileName: updateFile.name.slice(0, 190),
        version: nextVer,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'UPDATE_MAP_VERSION',
        entityType: 'maps',
        entityId: currentMap.id,
        summary: `تحديث نسخة مخطط ${currentMap.name} إلى v${nextVer} مع الاحتفاظ بجميع المحطات والسجلات`,
        actor: userProfile,
      });
      setUpdateMapOpen(false);
      setUpdateFile(null);
      notify('success', `تم تحديث المخطط إلى الإصدار v${nextVer} دون فقد أي بيانات أو محطات`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تحديث الخريطة');
    } finally {
      setUpdateBusy(false);
    }
  };

  const handleCommitStationMove = async (stId: string, coords: { x: number; y: number }) => {
    if (!userProfile) return;
    const st = stations.find((s) => s.id === stId);
    if (!st) return;
    try {
      await updateDoc(doc(db, 'stations', stId), {
        x: Number(coords.x.toFixed(1)),
        y: Number(coords.y.toFixed(1)),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'MOVE_STATION',
        entityType: 'stations',
        entityId: stId,
        entityRef: st.stationCode,
        summary: `نقل موقع المحطة ${st.stationCode} إلى X=${coords.x.toFixed(1)}% Y=${coords.y.toFixed(1)}%`,
        actor: userProfile,
      });
      notify('success', `تم تحديث موقع المحطة ${st.stationCode}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `stations/${stId}`);
    }
  };

  const handleAnalyzeWithAI = async () => {
    if (!currentMap || !mapImageUrl || !userProfile) return;
    setAnalyzing(true);
    try {
      let base64ToSend = mapImageUrl;
      let mimeToSend = mapMimeType;
      if (currentMap.imageSourceType === 'asset') {
        const resp = await fetch(mapImageUrl);
        const blob = await resp.blob();
        mimeToSend = blob.type || 'image/jpeg';
        base64ToSend = await new Promise<string>((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.readAsDataURL(blob);
        });
      }
      const result = await analyzeFactoryLayout(base64ToSend, mimeToSend, currentMap.originalFileName || currentMap.name);
      const zonesWithIds: MapZone[] = (result.zones || []).slice(0, 30).map((z, idx) => ({
        id: `ai-z-${Date.now()}-${idx}`,
        name: z.name || `منطقة ${idx + 1}`,
        nameEn: z.nameEn || '',
        x: Math.max(0, Math.min(95, Number(z.x) || 10)),
        y: Math.max(0, Math.min(95, Number(z.y) || 10)),
        width: Math.max(5, Math.min(90, Number(z.width) || 15)),
        height: Math.max(5, Math.min(90, Number(z.height) || 15)),
        riskLevel: z.riskLevel || 'medium',
        suggestedStationType: z.suggestedStationType || '',
        suggestedStationCount: Number(z.suggestedStationCount) || 2,
        approved: false,
      }));

      await updateDoc(doc(db, 'maps', currentMap.id), {
        zones: zonesWithIds,
        aiAnalysisSummary: `${result.summary}\n\n${result.advisoryNotice || ''}`.slice(0, 2900),
        approved: false,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'AI_ANALYZE_MAP',
        entityType: 'maps',
        entityId: currentMap.id,
        summary: `تحليل AI مبدئي للمخطط ${currentMap.name} (بانتظار الاعتماد البشري)`,
        actor: userProfile,
      });
      notify('success', `تم اكتشاف ${zonesWithIds.length} منطقة بشكل استرشادي — يرجى المراجعة والاعتماد.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تحليل الخريطة بالذكاء الاصطناعي');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleApproveMap = async () => {
    if (!currentMap || !userProfile) return;
    try {
      const approvedZones = (currentMap.zones || []).map((z) => ({ ...z, approved: true }));
      await updateDoc(doc(db, 'maps', currentMap.id), {
        zones: approvedZones,
        approved: true,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'APPROVE_MAP',
        entityType: 'maps',
        entityId: currentMap.id,
        summary: `تم اعتماد خريطة ${currentMap.name} وجميع مناطقها`,
        actor: userProfile,
      });
      notify('success', 'تم اعتماد الخريطة والمناطق رسمياً');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `maps/${currentMap.id}`);
    }
  };

  const handleSaveZones = async () => {
    if (!currentMap || !userProfile) return;
    try {
      await updateDoc(doc(db, 'maps', currentMap.id), {
        zones: editingZones,
        updatedAt: serverTimestamp(),
      });
      setZoneEditorOpen(false);
      notify('success', 'تم تحديث أسماء وحدود المناطق بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `maps/${currentMap.id}`);
    }
  };

  const handleMapClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!addStationMode || !currentMap) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(1, Math.min(99, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(1, Math.min(99, ((e.clientY - rect.top) / rect.height) * 100));
    const hitZone = (currentMap.zones || []).find(
      (z) => x >= z.x && x <= z.x + z.width && y >= z.y && y <= z.y + z.height
    );
    setPinZone(hitZone?.name || '');
    const defaultType = effectiveTypes[0];
    setPinTypeId(defaultType.id);
    setPinCode(`${defaultType.code}-${String(stations.length + 1).padStart(3, '0')}`);
    setNewPinCoords({ x: Number(x.toFixed(1)), y: Number(y.toFixed(1)) });
  };

  const handleCreateStationAtPin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPinCoords || !currentMap || !userProfile) return;
    const stType = effectiveTypes.find((t) => t.id === pinTypeId) || effectiveTypes[0];
    const id = newRecordId('st');
    try {
      await setDoc(doc(db, 'stations', id), {
        stationCode: pinCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '-') || `ST-${Date.now().toString().slice(-4)}`,
        typeId: stType.id,
        typeNameAr: stType.nameAr,
        category: stType.category as StationCategory,
        mapId: currentMap.id,
        zoneName: pinZone.trim() || 'منطقة غير محددة',
        locationNotes: pinNotes.trim(),
        x: newPinCoords.x,
        y: newPinCoords.y,
        installDate: new Date().toISOString().slice(0, 10),
        status: 'active' as StationStatus,
        lastInspectionDate: new Date().toISOString().slice(0, 10),
        lastInspectionResult: 'تم التركيب والتسجيل على الخريطة',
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
        entityRef: pinCode.trim(),
        summary: `إضافة محطة ${pinCode.trim()} على خريطة ${currentMap.name}`,
        actor: userProfile,
      });
      setNewPinCoords(null);
      setPinNotes('');
      setAddStationMode(false);
      notify('success', `تم تثبيت المحطة ${pinCode.trim()} على الخريطة بنجاح`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `stations/${id}`);
    }
  };

  const handleDeleteMap = async () => {
    if (!currentMap || !userProfile) return;
    try {
      await deleteDoc(doc(db, 'maps', currentMap.id));
      await logAuditEvent({
        action: 'DELETE_MAP',
        entityType: 'maps',
        entityId: currentMap.id,
        summary: `حذف خريطة: ${currentMap.name}`,
        actor: userProfile,
      });
      notify('success', 'تم حذف الخريطة');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `maps/${currentMap.id}`);
    }
  };

  const handlePrintMapReport = () => {
    if (!currentMap) return;
    printOfficialReport({
      title: `تقرير توزيع محطات مكافحة الآفات — ${currentMap.name}`,
      referenceNo: `MAP-${currentMap.id.slice(-6).toUpperCase()}`,
      subtitle: `${currentMap.building} · ${currentMap.floor} · عدد المحطات الظاهرة: ${mapStations.length}`,
      columns: ['كود المحطة', 'النوع', 'المنطقة', 'الإحداثيات', 'الحالة', 'آخر فحص'],
      rows: mapStations.map((s) => [
        s.stationCode,
        s.typeNameAr || s.category,
        s.zoneName,
        `${s.x}% , ${s.y}%`,
        STATION_STATUS_META[s.status]?.labelAr || s.status,
        s.lastInspectionDate || '—',
      ]),
      notes: currentMap.aiAnalysisSummary || undefined,
    });
  };

  const stationIncidents = useMemo(
    () => (activeStation ? incidents.filter((i) => i.stationId === activeStation.id || i.stationCode === activeStation.stationCode) : []),
    [activeStation, incidents]
  );

  const stationVisits = useMemo(
    () =>
      activeStation
        ? visits.filter((v) => (v.inspectedRecords || []).some((r) => r.stationId === activeStation.id || r.stationCode === activeStation.stationCode))
        : [],
    [activeStation, visits]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="خرائط المصنع التفاعلية"
        titleEn="Factory Interactive Maps"
        subtitle="رفع مخططات الإنتاج والمخازن، التحليل الذكي للمناطق، تثبيت محطات المكافحة، واستعراض السجل التاريخي مباشرة."
        action={
          <>
            {canEditQuality(userProfile?.role) && (
              <button type="button" onClick={() => setUploadOpen(true)} className={btnPrimaryCls}>
                <Upload className="h-4 w-4" />
                رفع خريطة Layout جديدة
              </button>
            )}
            {currentMap && (
              <button type="button" onClick={handlePrintMapReport} className={btnSecondaryCls}>
                <Printer className="h-4 w-4" />
                طباعة / تصدير PDF
              </button>
            )}
          </>
        }
      />

      {maps.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="لا توجد خرائط مرفوعة بعد"
          description="قم برفع صورة مخطط المصنع (PNG / JPG / PDF) لبدء تحديد المناطق وتوزيع محطات مكافحة الآفات."
          action={
            canEditQuality(userProfile?.role) ? (
              <button type="button" onClick={() => setUploadOpen(true)} className={btnPrimaryCls}>
                <Upload className="h-4 w-4" />
                رفع أول خريطة
              </button>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Map Selector & AI Approval Bar */}
          <div className="panel-3d flex flex-wrap items-center justify-between gap-3 rounded-xl p-4">
            <div className="flex flex-wrap items-center gap-2">
              {maps.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setSelectedMapId(m.id);
                    setZoom(1);
                    setPan({ x: 0, y: 0 });
                  }}
                  className={`rounded-lg px-3 py-2 text-xs font-bold transition-colors ${
                    m.id === selectedMapId
                      ? 'bg-[#111318] text-white'
                      : 'border border-[#CFD4DD] bg-white text-[#334155] hover:bg-[#F3F4F6]'
                  }`}
                >
                  {m.name}
                  {m.isDemo ? ' (تجريبي)' : ''}
                </button>
              ))}
            </div>

            {currentMap && (
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-xs font-bold ${currentMap.approved ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                  {currentMap.approved ? 'خريطة معتمدة' : 'بانتظار مراجعة واعتماد المدير'}
                </span>
                {canEditQuality(userProfile?.role) && (
                  <>
                    <button type="button" disabled={analyzing} onClick={handleAnalyzeWithAI} className={btnSecondaryCls}>
                      <Sparkles className="h-4 w-4" />
                      {analyzing ? 'جاري التحليل...' : 'تحليل المناطق بـ AI Vision'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingZones(currentMap.zones || []);
                        setZoneEditorOpen(true);
                      }}
                      className={btnSecondaryCls}
                    >
                      تعديل المناطق يدوياً
                    </button>
                    <button
                      type="button"
                      onClick={() => setUpdateMapOpen(true)}
                      className={btnSecondaryCls}
                    >
                      <Upload className="h-4 w-4" />
                      تحديث المخطط (v{(currentMap.version || 1) + 1})
                    </button>
                    {!currentMap.approved && canManageSystem(userProfile?.role) && (
                      <button type="button" onClick={handleApproveMap} className={btnPrimaryCls}>
                        <CheckCircle2 className="h-4 w-4" />
                        اعتماد الخريطة
                      </button>
                    )}
                    {canManageSystem(userProfile?.role) && (
                      <button type="button" onClick={handleDeleteMap} className={btnDangerCls}>
                        <Trash2 className="h-4 w-4" />
                        حذف
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>

          {/* Filters & Toolbar */}
          <div className="panel-3d flex flex-wrap items-center gap-3 rounded-xl p-3">
            <div className="relative min-w-[200px] flex-1">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="بحث بكود المحطة أو اسم المنطقة..."
                className={`${inputCls} pr-9`}
              />
            </div>
            <select value={filterType} onChange={(e) => setFilterType(e.target.value)} className={`${inputCls} w-auto`}>
              <option value="all">جميع أنواع المحطات</option>
              <option value="rodent">قوارض (Rodents)</option>
              <option value="flying">حشرات طائرة (Flying/ILTs)</option>
              <option value="crawling">حشرات زاحفة (Crawling)</option>
              <option value="other">أخرى (Other)</option>
            </select>
            <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputCls} w-auto`}>
              <option value="all">جميع الحالات</option>
              {(Object.keys(STATION_STATUS_META) as StationStatus[]).map((k) => (
                <option key={k} value={k}>
                  {STATION_STATUS_META[k].labelAr}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setOnlyFollowup((v) => !v)}
              className={`rounded-lg px-3 py-2 text-xs font-bold border ${onlyFollowup ? 'bg-[#D97706] text-white border-[#D97706]' : 'bg-white text-[#334155] border-[#CFD4DD]'}`}
            >
              تحتاج متابعة
            </button>
            <button
              type="button"
              onClick={() => setOnlyInfested((v) => !v)}
              className={`rounded-lg px-3 py-2 text-xs font-bold border ${onlyInfested ? 'bg-[#DC2626] text-white border-[#DC2626]' : 'bg-white text-[#334155] border-[#CFD4DD]'}`}
            >
              بها إصابات
            </button>
            <button
              type="button"
              onClick={() => setShowZones((v) => !v)}
              className={`rounded-lg px-3 py-2 text-xs font-bold border ${showZones ? 'bg-[#111318] text-white border-[#111318]' : 'bg-white text-[#334155] border-[#CFD4DD]'}`}
            >
              إظهار المناطق
            </button>
            {canEditQuality(userProfile?.role) && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setAddStationMode((v) => !v);
                    setMoveStationMode(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold ${addStationMode ? 'bg-[#16A34A] text-white' : 'bg-[#111318] text-white'}`}
                >
                  <Plus className="h-4 w-4" />
                  {addStationMode ? 'انقر على الخريطة لتثبيت المحطة' : 'إضافة محطة على الخريطة'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoveStationMode((v) => !v);
                    setAddStationMode(false);
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-bold ${moveStationMode ? 'bg-[#0284C7] text-white border-[#0284C7]' : 'bg-white text-[#334155] border-[#CFD4DD]'}`}
                >
                  <Move className="h-4 w-4" />
                  {moveStationMode ? 'اسحب أي محطة لنقلها' : 'تحريك المحطات'}
                </button>
              </>
            )}
          </div>

          {/* Interactive Map Canvas */}
          <div className="panel-3d overflow-hidden rounded-2xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E6EC] bg-[#F8F9FB] px-4 py-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                {(Object.keys(STATION_STATUS_META) as StationStatus[]).map((k) => (
                  <span key={k} className="inline-flex items-center gap-1.5 font-semibold text-[#334155]">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATION_STATUS_META[k].color }} />
                    {STATION_STATUS_META[k].labelAr}
                  </span>
                ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))} className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white" title="تكبير">
                  <ZoomIn className="h-4 w-4" />
                </button>
                <span className="w-12 text-center font-mono font-bold tabular-nums">{Math.round(zoom * 100)}%</span>
                <button type="button" onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.25).toFixed(2))))} className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white" title="تصغير">
                  <ZoomOut className="h-4 w-4" />
                </button>
                <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white" title="إعادة ضبط">
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div
              className={`relative h-[560px] w-full overflow-hidden bg-[#ECEEF2] ${
                addStationMode ? 'cursor-crosshair' : moveStationMode ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
              }`}
              onPointerDown={(e) => {
                if (addStationMode || moveStationMode) return;
                draggingRef.current = true;
                lastPosRef.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
              }}
              onPointerMove={(e) => {
                if (!draggingRef.current) return;
                setPan({ x: e.clientX - lastPosRef.current.x, y: e.clientY - lastPosRef.current.y });
              }}
              onPointerUp={() => {
                draggingRef.current = false;
                if (draggingStationId && dragPreviewCoords) {
                  void handleCommitStationMove(draggingStationId, dragPreviewCoords);
                }
                setDraggingStationId(null);
                setDragPreviewCoords(null);
              }}
              onPointerLeave={() => {
                draggingRef.current = false;
                setDraggingStationId(null);
                setDragPreviewCoords(null);
              }}
            >
              <div
                className="relative mx-auto flex h-full w-full items-center justify-center transition-transform duration-75"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  transformOrigin: 'center center',
                }}
              >
                {mapImageUrl && mapMimeType.includes('pdf') ? (
                  <div className="relative h-full w-full bg-white" onClick={handleMapClick}>
                    <iframe src={mapImageUrl} title={currentMap?.name} className="pointer-events-none h-full w-full border-0" />
                    <div className="absolute inset-0" />
                    {mapStations.map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setActiveStation(st);
                        }}
                        style={{ left: `${st.x}%`, top: `${st.y}%`, backgroundColor: STATION_STATUS_META[st.status].color }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[9px] font-bold text-white shadow-lg"
                        title={`${st.stationCode} — ${st.zoneName}`}
                      >
                        {st.stationCode.slice(0, 2)}
                      </button>
                    ))}
                  </div>
                ) : mapImageUrl ? (
                  <div
                    className="relative inline-block max-h-full max-w-full select-none"
                    onClick={handleMapClick}
                    onPointerMove={(e) => {
                      if (!draggingStationId) return;
                      const rect = e.currentTarget.getBoundingClientRect();
                      const nx = Math.max(1, Math.min(99, ((e.clientX - rect.left) / rect.width) * 100));
                      const ny = Math.max(1, Math.min(99, ((e.clientY - rect.top) / rect.height) * 100));
                      setDragPreviewCoords({ x: nx, y: ny });
                    }}
                    onPointerUp={() => {
                      if (draggingStationId && dragPreviewCoords) {
                        void handleCommitStationMove(draggingStationId, dragPreviewCoords);
                      }
                      setDraggingStationId(null);
                      setDragPreviewCoords(null);
                    }}
                  >
                    <img
                      src={mapImageUrl}
                      alt={currentMap?.name || 'Factory Layout'}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      className="block max-h-[540px] w-auto rounded shadow-md"
                    />

                    {/* AI/Manual Zone Overlays */}
                    {showZones &&
                      (currentMap?.zones || []).map((z) => (
                        <div
                          key={z.id}
                          style={{
                            left: `${z.x}%`,
                            top: `${z.y}%`,
                            width: `${z.width}%`,
                            height: `${z.height}%`,
                          }}
                          className={`pointer-events-none absolute rounded border ${
                            z.approved ? 'border-solid' : 'border-dashed'
                          } ${
                            z.riskLevel === 'critical'
                              ? 'border-red-700 bg-red-600/10'
                              : z.riskLevel === 'high'
                                ? 'border-amber-600 bg-amber-500/10'
                                : 'border-slate-700 bg-slate-900/5'
                          }`}
                        >
                          <div className="inline-block rounded-br bg-[#111318]/85 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {z.name}{!z.approved ? ' (قيد المراجعة)' : ''}
                          </div>
                        </div>
                      ))}

                    {/* Interactive Station Markers (supports click + drag reposition) */}
                    {mapStations.map((st) => {
                      const isDragging = draggingStationId === st.id && dragPreviewCoords;
                      const mx = isDragging ? dragPreviewCoords.x : st.x;
                      const my = isDragging ? dragPreviewCoords.y : st.y;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onPointerDown={(ev) => {
                            if (!moveStationMode) return;
                            ev.stopPropagation();
                            setDraggingStationId(st.id);
                            setDragPreviewCoords({ x: st.x, y: st.y });
                          }}
                          onClick={(ev) => {
                            ev.stopPropagation();
                            if (moveStationMode) return;
                            setActiveStation(st);
                          }}
                          style={{
                            left: `${mx}%`,
                            top: `${my}%`,
                            backgroundColor: STATION_STATUS_META[st.status].color,
                          }}
                          className={`group absolute -translate-x-1/2 -translate-y-1/2 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[9px] font-bold text-white shadow-lg transition-transform ${moveStationMode ? 'cursor-move ring-2 ring-[#0284C7]' : 'hover:z-20 hover:scale-125'}`}
                          title={`${st.stationCode} · ${st.zoneName} · ${STATION_STATUS_META[st.status].labelAr}`}
                        >
                          <MapPin className="h-3.5 w-3.5" />
                          <span className="pointer-events-none absolute -top-7 hidden whitespace-nowrap rounded bg-[#111318] px-2 py-0.5 font-mono text-[10px] text-white shadow group-hover:block">
                            {st.stationCode}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div className="text-sm text-[#64748B]">جاري تحميل مخطط المصنع...</div>
                )}
              </div>
            </div>

            {currentMap?.aiAnalysisSummary && (
              <div className="border-t border-[#E2E6EC] bg-[#F8F9FB] px-4 py-3 text-xs text-[#334155]">
                <span className="font-bold text-[#111318]">ملخص تحليل الذكاء الاصطناعي للمخطط: </span>
                <span className="whitespace-pre-wrap">{currentMap.aiAnalysisSummary}</span>
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#64748B]">
            <Move className="h-3.5 w-3.5" />
            <span>اسحب الخريطة للتحريك واستخدم أزرار التكبير والتصغير. اضغط على أي محطة لعرض بطاقتها وسجلها الكامل.</span>
          </div>
        </>
      )}

      {/* Upload New Map Modal */}
      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="رفع خريطة Layout جديدة">
        <form onSubmit={handleUploadMap} className="space-y-4">
          <div>
            <FieldLabel required>اسم الخريطة / القسم</FieldLabel>
            <input required value={newMapName} onChange={(e) => setNewMapName(e.target.value)} className={inputCls} placeholder="مثال: صالة الإنتاج والمخازن — المبنى A" />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel required>المبنى</FieldLabel>
              <input required value={newMapBuilding} onChange={(e) => setNewMapBuilding(e.target.value)} className={inputCls} placeholder="المبنى الرئيسي" />
            </div>
            <div>
              <FieldLabel required>الدور</FieldLabel>
              <input required value={newMapFloor} onChange={(e) => setNewMapFloor(e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <FieldLabel required>ملف الخريطة (JPG / PNG / PDF / DXF CAD)</FieldLabel>
            <input
              required
              type="file"
              accept=".jpg,.jpeg,.png,.pdf,.webp,.dxf"
              onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
              className={`${inputCls} cursor-pointer`}
            />
            <p className="mt-1 text-[11px] text-[#64748B]">
              الحد الأقصى 8 ميجابايت. يتم تحويل ملفات CAD (.DXF) تلقائياً إلى خريطة رقمية داخل المتصفح. ملفات .DWG الثنائية تحتاج تصدير مسبق إلى DXF أو PDF.
            </p>
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E2E6EC] pt-3">
            <button type="button" onClick={() => setUploadOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" disabled={uploadBusy} className={btnPrimaryCls}>
              {uploadBusy ? 'جاري الرفع والحفظ...' : 'رفع وحفظ الخريطة'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Update Map Version Without Losing Stations Modal */}
      <Modal open={updateMapOpen} onClose={() => setUpdateMapOpen(false)} title={`تحديث مخطط: ${currentMap?.name || ''}`}>
        <form onSubmit={handleReplaceMapImage} className="space-y-4">
          <p className="text-xs text-[#475569]">
            سيتم رفع النسخة الجديدة من المخطط وزيادة رقم الإصدار مع الاحتفاظ بجميع المحطات والإحداثيات والزيارات والإصابات المرتبطة دون أي فقدان.
          </p>
          <div>
            <FieldLabel required>النسخة الجديدة (JPG / PNG / PDF / DXF)</FieldLabel>
            <input required type="file" accept=".jpg,.jpeg,.png,.pdf,.webp,.dxf" onChange={(e) => setUpdateFile(e.target.files?.[0] || null)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setUpdateMapOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" disabled={updateBusy} className={btnPrimaryCls}>
              {updateBusy ? 'جاري التحديث...' : 'حفظ الإصدار الجديد'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Manual Zone Editor Modal */}
      <Modal open={zoneEditorOpen} onClose={() => setZoneEditorOpen(false)} title="إدارة وتعديل أسماء وحدود المناطق" maxWidth="max-w-4xl">
        <div className="space-y-3">
          {editingZones.map((z, idx) => (
            <div key={z.id} className="grid grid-cols-2 gap-2 rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] p-3 sm:grid-cols-6">
              <div className="col-span-2">
                <FieldLabel>اسم المنطقة</FieldLabel>
                <input
                  value={z.name}
                  onChange={(e) =>
                    setEditingZones((prev) => prev.map((item, i) => (i === idx ? { ...item, name: e.target.value } : item)))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <FieldLabel>X%</FieldLabel>
                <input
                  type="number"
                  value={z.x}
                  onChange={(e) =>
                    setEditingZones((prev) => prev.map((item, i) => (i === idx ? { ...item, x: Number(e.target.value) } : item)))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <FieldLabel>Y%</FieldLabel>
                <input
                  type="number"
                  value={z.y}
                  onChange={(e) =>
                    setEditingZones((prev) => prev.map((item, i) => (i === idx ? { ...item, y: Number(e.target.value) } : item)))
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <FieldLabel>الخطورة</FieldLabel>
                <select
                  value={z.riskLevel}
                  onChange={(e) =>
                    setEditingZones((prev) =>
                      prev.map((item, i) => (i === idx ? { ...item, riskLevel: e.target.value as MapZone['riskLevel'] } : item))
                    )
                  }
                  className={inputCls}
                >
                  <option value="low">منخفضة</option>
                  <option value="medium">متوسطة</option>
                  <option value="high">عالية</option>
                  <option value="critical">حرجة</option>
                </select>
              </div>
              <div className="flex items-end">
                <button
                  type="button"
                  onClick={() => setEditingZones((prev) => prev.filter((_, i) => i !== idx))}
                  className={`${btnDangerCls} w-full`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  حذف
                </button>
              </div>
            </div>
          ))}
          <div className="flex flex-wrap justify-between gap-2 border-t border-[#E2E6EC] pt-3">
            <button
              type="button"
              onClick={() =>
                setEditingZones((prev) => [
                  ...prev,
                  { id: `z-${Date.now()}`, name: 'منطقة جديدة', x: 20, y: 20, width: 20, height: 20, riskLevel: 'medium' },
                ])
              }
              className={btnSecondaryCls}
            >
              <Plus className="h-4 w-4" />
              إضافة منطقة
            </button>
            <div className="flex gap-2">
              <button type="button" onClick={() => setZoneEditorOpen(false)} className={btnSecondaryCls}>إلغاء</button>
              <button type="button" onClick={handleSaveZones} className={btnPrimaryCls}>حفظ المناطق</button>
            </div>
          </div>
        </div>
      </Modal>

      {/* Add Station at Clicked Coordinates Modal */}
      <Modal
        open={Boolean(newPinCoords)}
        onClose={() => setNewPinCoords(null)}
        title="تثبيت محطة مكافحة جديدة على الخريطة"
        subtitle={newPinCoords ? `الإحداثيات المحددة: X=${newPinCoords.x}% , Y=${newPinCoords.y}%` : undefined}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleCreateStationAtPin} className="space-y-4">
          <div>
            <FieldLabel required>كود المحطة (Station ID)</FieldLabel>
            <input required value={pinCode} onChange={(e) => setPinCode(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" />
          </div>
          <div>
            <FieldLabel required>تصنيف المحطة</FieldLabel>
            <select value={pinTypeId} onChange={(e) => setPinTypeId(e.target.value)} className={inputCls}>
              {effectiveTypes.map((t) => (
                <option key={t.id} value={t.id}>{t.nameAr} — {t.nameEn}</option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel required>المنطقة التابعة لها</FieldLabel>
            <input required value={pinZone} onChange={(e) => setPinZone(e.target.value)} className={inputCls} />
          </div>
          <div>
            <FieldLabel>ملاحظات الموقع</FieldLabel>
            <textarea value={pinNotes} onChange={(e) => setPinNotes(e.target.value)} rows={2} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2 border-t border-[#E2E6EC] pt-3">
            <button type="button" onClick={() => setNewPinCoords(null)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>تثبيت وحفظ المحطة</button>
          </div>
        </form>
      </Modal>

      {/* Station Electronic Card Modal */}
      <Modal
        open={Boolean(activeStation)}
        onClose={() => setActiveStation(null)}
        title={activeStation ? `البطاقة الإلكترونية للمحطة: ${activeStation.stationCode}` : ''}
        maxWidth="max-w-2xl"
      >
        {activeStation && (
          <div className="space-y-5">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
              <div className="flex flex-col items-center gap-2 rounded-xl border border-[#E2E6EC] bg-white p-3">
                <QRCodeSVG value={`GOODIES-STATION:${activeStation.stationCode}`} size={118} />
                <div className="font-mono text-xs font-bold text-[#111318]" dir="ltr">{activeStation.stationCode}</div>
              </div>
              <div className="grid flex-1 grid-cols-2 gap-3 text-sm">
                <div>
                  <div className="text-[11px] text-[#64748B]">النوع</div>
                  <div className="font-bold">{activeStation.typeNameAr || activeStation.category}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64748B]">الحالة</div>
                  <div className={`font-bold ${STATION_STATUS_META[activeStation.status]?.text}`}>
                    {STATION_STATUS_META[activeStation.status]?.labelAr}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64748B]">المنطقة</div>
                  <div className="font-semibold">{activeStation.zoneName}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64748B]">تاريخ التركيب</div>
                  <div className="font-mono text-xs">{activeStation.installDate || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64748B]">آخر فحص</div>
                  <div className="font-mono text-xs">{activeStation.lastInspectionDate || '—'}</div>
                </div>
                <div>
                  <div className="text-[11px] text-[#64748B]">الإحداثيات</div>
                  <div className="font-mono text-xs" dir="ltr">X: {activeStation.x}% · Y: {activeStation.y}%</div>
                </div>
                <div className="col-span-2">
                  <div className="text-[11px] text-[#64748B]">نتيجة آخر فحص</div>
                  <div className="font-semibold text-[#111318]">{activeStation.lastInspectionResult || 'لا توجد نتائج مسجلة بعد'}</div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-[#E2E6EC] pt-4 sm:grid-cols-2">
              <div>
                <h4 className="mb-2 text-xs font-extrabold text-[#111318]">سجل الإصابات المرتبطة ({stationIncidents.length})</h4>
                {stationIncidents.length === 0 ? (
                  <p className="text-xs text-[#64748B]">لا توجد إصابات مسجلة بهذه المحطة.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {stationIncidents.slice(0, 5).map((inc) => (
                      <div key={inc.id} className="rounded border border-[#E2E6EC] bg-[#F8F9FB] p-2">
                        <div className="font-mono font-bold text-[#DC2626]">{inc.incidentCode}</div>
                        <div className="text-[#334155]">{inc.description || inc.pestType}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <h4 className="mb-2 text-xs font-extrabold text-[#111318]">سجل الزيارات السابقة ({stationVisits.length})</h4>
                {stationVisits.length === 0 ? (
                  <p className="text-xs text-[#64748B]">لا توجد زيارات موثقة بعد.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {stationVisits.slice(0, 5).map((v) => (
                      <div key={v.id} className="rounded border border-[#E2E6EC] bg-[#F8F9FB] p-2">
                        <div className="font-mono font-bold text-[#111318]">{v.visitCode}</div>
                        <div className="text-[#334155]">{v.scheduledDate} · {v.engineerName || '—'}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
