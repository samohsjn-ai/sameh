import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Eye,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { uploadFilePersistent, fileToDataUrl } from '../services/storage';
import { analyzeIncidentPhoto } from '../services/ai';
import { generateHumanCode, logAuditEvent, newRecordId, pushNotification } from '../services/db';
import { exportToExcel, printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  INCIDENT_WORKFLOW_STEPS,
  PEST_TYPE_LABELS,
  SEVERITY_META,
  canEditQuality,
  canManageSystem,
  type IncidentWorkflowStatus,
  type PestIncident,
  type PestType,
  type Severity,
} from '../types/ipm';
import {
  EmptyState,
  FieldLabel,
  Modal,
  PageHeader,
  StoredImage,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './shared/UiKit';

export function IncidentsView() {
  const { incidents, stations, maps, userProfile, notify, navigate } = useIpm();

  const [searchQ, setSearchQ] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');

  const [createOpen, setCreateOpen] = useState(false);
  const [detailIncident, setDetailIncident] = useState<PestIncident | null>(null);

  // Create form state
  const [discoveredAt, setDiscoveredAt] = useState(new Date().toISOString().slice(0, 16));
  const [zoneName, setZoneName] = useState('');
  const [exactLocation, setExactLocation] = useState('');
  const [pestType, setPestType] = useState<PestType>('flying_insects');
  const [infestationType, setInfestationType] = useState('رصد مباشر');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [countObserved, setCountObserved] = useState(1);
  const [description, setDescription] = useState('');
  const [stationId, setStationId] = useState('');
  const [immediateActions, setImmediateActions] = useState('');
  const [productImpact, setProductImpact] = useState(false);
  const [pavlyNotified, setPavlyNotified] = useState(true);
  const [correctiveActionRequired, setCorrectiveActionRequired] = useState('');
  const [assignedTo, setAssignedTo] = useState('فريق شركة بافلي');
  const [targetCloseDate, setTargetCloseDate] = useState(new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10));
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [aiResultText, setAiResultText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  // Workflow update state
  const [wfStatus, setWfStatus] = useState<IncidentWorkflowStatus>('under_investigation');
  const [wfNote, setWfNote] = useState('');
  const [verificationNotes, setVerificationNotes] = useState('');
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return incidents.filter((inc) => {
      if (filterSeverity !== 'all' && inc.severity !== filterSeverity) return false;
      if (filterStatus !== 'all' && inc.workflowStatus !== filterStatus) return false;
      if (
        q &&
        !inc.incidentCode.toLowerCase().includes(q) &&
        !(inc.zoneName || '').toLowerCase().includes(q) &&
        !(inc.description || '').toLowerCase().includes(q) &&
        !(inc.stationCode || '').toLowerCase().includes(q)
      )
        return false;
      return true;
    });
  }, [incidents, filterSeverity, filterStatus, searchQ]);

  const handleAnalyzePhoto = async () => {
    if (!photoFile) {
      notify('info', 'يرجى إرفاق صورة الإصابة أولاً لتشغيل التحليل الاسترشادي.');
      return;
    }
    setAiBusy(true);
    try {
      const { dataUrl, mimeType } = await fileToDataUrl(photoFile, 1200);
      const res = await analyzeIncidentPhoto(dataUrl, mimeType, description, zoneName);
      setPestType(res.suspectedPestType || pestType);
      setSeverity(res.suggestedSeverity || severity);
      const text = [
        `الآفة المحتملة (استرشادي): ${res.pestNameAr}`,
        `الخصائص الظاهرة: ${res.visualCharacteristics}`,
        `الأولوية المقترحة: ${res.suggestedSeverity}`,
        `فحوصات أولية:\n- ${(res.immediateChecks || []).join('\n- ')}`,
        `إجراء تصحيحي مقترح: ${res.suggestedCorrectiveAction}`,
        res.disclaimer || '',
      ].join('\n\n');
      setAiResultText(text);
      if (!correctiveActionRequired) setCorrectiveActionRequired(res.suggestedCorrectiveAction || '');
      notify('success', 'تم التحليل الاسترشادي بنجاح — يرجى مراجعة واعتماد مهندس الجودة.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'فشل تحليل الصورة');
    } finally {
      setAiBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      const photoFileIds: string[] = [];
      if (photoFile) {
        const up = await uploadFilePersistent(photoFile, 'incident_photo', 1400);
        photoFileIds.push(up.fileId);
      }
      const linkedStation = stations.find((s) => s.id === stationId);
      const isRecurring = incidents.some(
        (i) => i.zoneName.trim() === zoneName.trim() && i.pestType === pestType
      );
      const code = generateHumanCode('INC');
      const id = newRecordId('inc');

      await setDoc(doc(db, 'incidents', id), {
        incidentCode: code,
        discoveredAt,
        reportedByUid: userProfile.uid,
        reportedByName: userProfile.displayName,
        zoneName: zoneName.trim(),
        exactLocation: exactLocation.trim(),
        pestType,
        infestationType: infestationType.trim(),
        severity,
        countObserved: Number(countObserved) || 1,
        description: description.trim(),
        stationId: linkedStation?.id || '',
        stationCode: linkedStation?.stationCode || '',
        mapId: linkedStation?.mapId || maps[0]?.id || '',
        photoFileIds,
        evidenceFileIds: [],
        immediateActions: immediateActions.trim(),
        productImpact,
        pavlyNotified,
        correctiveActionRequired: correctiveActionRequired.trim(),
        assignedTo: assignedTo.trim(),
        targetCloseDate,
        workflowStatus: 'new',
        isRecurring,
        aiAnalysisText: aiResultText.slice(0, 3800),
        aiReviewed: Boolean(aiResultText),
        historyLog: [
          {
            status: 'new',
            note: 'تم تسجيل البلاغ المبدئي',
            actorName: userProfile.displayName,
            timestamp: new Date().toISOString(),
          },
        ],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      if (linkedStation) {
        await updateDoc(doc(db, 'stations', linkedStation.id), {
          status: 'infestation',
          incidentCount: (linkedStation.incidentCount || 0) + 1,
          lastInspectionDate: new Date().toISOString().slice(0, 10),
          lastInspectionResult: `بلاغ إصابة: ${code}`,
          updatedAt: serverTimestamp(),
        });
      }

      await pushNotification({
        type: 'incident',
        severity: severity === 'critical' ? 'critical' : severity === 'high' ? 'high' : 'medium',
        title: `بلاغ إصابة ${severity === 'critical' ? 'حرجة' : 'جديدة'}: ${code}`,
        message: `${PEST_TYPE_LABELS[pestType].ar} في منطقة ${zoneName.trim()}${isRecurring ? ' (إصابة متكررة)' : ''}`,
        targetModule: 'incidents',
        targetEntityId: id,
      });

      await logAuditEvent({
        action: 'CREATE_INCIDENT',
        entityType: 'incidents',
        entityId: id,
        entityRef: code,
        summary: `تسجيل إصابة ${code} (${PEST_TYPE_LABELS[pestType].ar}) في ${zoneName.trim()}`,
        actor: userProfile,
      });

      setCreateOpen(false);
      setZoneName('');
      setExactLocation('');
      setDescription('');
      setImmediateActions('');
      setCorrectiveActionRequired('');
      setPhotoFile(null);
      setAiResultText('');
      setStationId('');
      notify('success', `تم تسجيل البلاغ ${code} بنجاح`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, 'incidents');
    } finally {
      setSaving(false);
    }
  };

  const handleAdvanceWorkflow = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailIncident || !userProfile) return;
    if (wfStatus === 'closed') {
      if (verificationNotes.trim().length < 3) {
        notify('error', 'لا يمكن إغلاق الإصابة دون توثيق التحقق من الفاعلية والإجراء المتخذ.');
        return;
      }
      if (!canEditQuality(userProfile.role)) {
        notify('error', 'إغلاق الإصابة متاح فقط لإدارة الجودة والمهندسين المخولين.');
        return;
      }
    }

    try {
      const nextEvidence = [...(detailIncident.evidenceFileIds || [])];
      if (evidenceFile) {
        const up = await uploadFilePersistent(evidenceFile, 'incident_evidence', 1400);
        nextEvidence.push(up.fileId);
      }
      const nextLog = [
        ...(detailIncident.historyLog || []),
        {
          status: wfStatus,
          note: wfNote.trim() || verificationNotes.trim() || `تغيير الحالة إلى ${wfStatus}`,
          actorName: userProfile.displayName,
          timestamp: new Date().toISOString(),
        },
      ].slice(-35);

      const updatePayload: Record<string, unknown> = {
        workflowStatus: wfStatus,
        evidenceFileIds: nextEvidence,
        historyLog: nextLog,
        updatedAt: serverTimestamp(),
      };
      if (wfStatus === 'closed') {
        updatePayload.verificationNotes = verificationNotes.trim();
        updatePayload.closedByUid = userProfile.uid;
        updatePayload.closedAt = new Date().toISOString();
      }
      await updateDoc(doc(db, 'incidents', detailIncident.id), updatePayload);
      await logAuditEvent({
        action: wfStatus === 'closed' ? 'CLOSE_INCIDENT' : 'UPDATE_INCIDENT',
        entityType: 'incidents',
        entityId: detailIncident.id,
        entityRef: detailIncident.incidentCode,
        summary: `تحديث حالة البلاغ ${detailIncident.incidentCode} إلى ${wfStatus}`,
        actor: userProfile,
      });

      setDetailIncident(null);
      setWfNote('');
      setVerificationNotes('');
      setEvidenceFile(null);
      notify('success', 'تم تحديث دورة عمل الإصابة وحفظ السجل التاريخي');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `incidents/${detailIncident.id}`);
    }
  };

  const handleCreateCapaFromIncident = async (inc: PestIncident) => {
    if (!userProfile) return;
    const id = newRecordId('capa');
    const code = generateHumanCode('CAPA');
    try {
      await setDoc(doc(db, 'capas', id), {
        capaCode: code,
        sourceType: 'incident',
        sourceId: inc.id,
        sourceRef: inc.incidentCode,
        description: `عدم مطابقة ناتجة عن إصابة ${PEST_TYPE_LABELS[inc.pestType].ar}: ${inc.description || inc.exactLocation || ''}`,
        location: inc.zoneName,
        severity: inc.severity,
        responsible: inc.assignedTo || 'شركة بافلي',
        rootCause: '',
        correctiveAction: inc.correctiveActionRequired || '',
        deadline: inc.targetCloseDate || new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        evidenceNotes: '',
        evidenceFileIds: [],
        effectivenessVerification: '',
        status: 'open',
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      notify('success', `تم فتح إجراء تصحيحي ${code} مرتبط بالبلاغ ${inc.incidentCode}`);
      navigate('capa');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `capas/${id}`);
    }
  };

  const handleExport = () => {
    exportToExcel(
      'GOODIES-Pest-Incidents',
      'Incidents',
      filtered.map((i) => ({
        IncidentID: i.incidentCode,
        Date: i.discoveredAt,
        Reporter: i.reportedByName,
        Zone: i.zoneName,
        PestType: PEST_TYPE_LABELS[i.pestType].ar,
        Severity: SEVERITY_META[i.severity].ar,
        Count: i.countObserved || 1,
        Status: INCIDENT_WORKFLOW_STEPS.find((s) => s.key === i.workflowStatus)?.ar || i.workflowStatus,
        Recurring: i.isRecurring ? 'نعم' : 'لا',
        Station: i.stationCode || '',
        CorrectiveAction: i.correctiveActionRequired || '',
      }))
    );
  };

  const handlePrint = () => {
    printOfficialReport({
      title: 'تقرير الإصابات والآفات المرصودة بالمصنع',
      referenceNo: `INC-RPT-${new Date().getFullYear()}`,
      summaryItems: [
        { label: 'إجمالي البلاغات', value: filtered.length },
        { label: 'مفتوحة', value: filtered.filter((i) => i.workflowStatus !== 'closed').length },
        { label: 'مغلقة', value: filtered.filter((i) => i.workflowStatus === 'closed').length },
        { label: 'حرجة / متكررة', value: filtered.filter((i) => i.severity === 'critical' || i.isRecurring).length },
      ],
      columns: ['رقم البلاغ', 'التاريخ', 'المنطقة', 'الآفة', 'الخطورة', 'الحالة', 'متكررة'],
      rows: filtered.map((i) => [
        i.incidentCode,
        (i.discoveredAt || '').slice(0, 10),
        i.zoneName,
        PEST_TYPE_LABELS[i.pestType].ar,
        SEVERITY_META[i.severity].ar,
        INCIDENT_WORKFLOW_STEPS.find((s) => s.key === i.workflowStatus)?.ar || i.workflowStatus,
        i.isRecurring ? 'نعم' : 'لا',
      ]),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="رصد وإدارة الإصابات"
        titleEn="Pest Infestation Monitoring"
        subtitle="تسجيل بلاغات الآفات، التحليل الاسترشادي للصور بـ AI Vision، ودورة العمل الكاملة حتى التحقق والإغلاق."
        action={
          <>
            <button type="button" onClick={handleExport} className={btnSecondaryCls}>
              <Download className="h-4 w-4" /> Excel
            </button>
            <button type="button" onClick={handlePrint} className={btnSecondaryCls}>
              <Printer className="h-4 w-4" /> PDF
            </button>
            {canEditQuality(userProfile?.role) && (
              <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" /> تسجيل إصابة جديدة
              </button>
            )}
          </>
        }
      />

      <div className="panel-3d flex flex-wrap items-center gap-3 rounded-xl p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <input value={searchQ} onChange={(e) => setSearchQ(e.target.value)} placeholder="بحث برقم البلاغ أو المنطقة أو المحطة..." className={`${inputCls} pr-9`} />
        </div>
        <select value={filterSeverity} onChange={(e) => setFilterSeverity(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="all">كل درجات الخطورة</option>
          {(Object.keys(SEVERITY_META) as Severity[]).map((k) => (
            <option key={k} value={k}>{SEVERITY_META[k].ar}</option>
          ))}
        </select>
        <select value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="all">كل المراحل</option>
          {INCIDENT_WORKFLOW_STEPS.map((s) => (
            <option key={s.key} value={s.key}>{s.ar}</option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title="لا توجد بلاغات إصابات مسجلة"
          description="عند رصد أي نشاط للآفات داخل المصنع، يمكنك تسجيل البلاغ هنا وربطه بالمحطة والخريطة وإرفاق الصور."
          action={
            canEditQuality(userProfile?.role) ? (
              <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" /> تسجيل أول بلاغ
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="panel-3d overflow-x-auto rounded-xl">
          <table className="w-full min-w-[820px] text-right text-sm">
            <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
              <tr>
                <th className="px-4 py-3">رقم البلاغ</th>
                <th className="px-4 py-3">التاريخ</th>
                <th className="px-4 py-3">المنطقة / المحطة</th>
                <th className="px-4 py-3">نوع الآفة</th>
                <th className="px-4 py-3">الخطورة</th>
                <th className="px-4 py-3">المرحلة</th>
                <th className="px-4 py-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {filtered.map((inc) => {
                const step = INCIDENT_WORKFLOW_STEPS.find((s) => s.key === inc.workflowStatus);
                return (
                  <tr key={inc.id} className="hover:bg-[#F8F9FB]">
                    <td className="px-4 py-3 font-mono font-bold text-[#111318]" dir="ltr">
                      {inc.incidentCode}
                      {inc.isRecurring && <span className="mr-2 font-sans text-[10px] font-bold text-[#B45309]">متكررة</span>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#475569]">{(inc.discoveredAt || '').slice(0, 10)}</td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-semibold text-[#111318]">{inc.zoneName}</div>
                      {inc.stationCode && <div className="font-mono text-[11px] text-[#64748B]" dir="ltr">{inc.stationCode}</div>}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">{PEST_TYPE_LABELS[inc.pestType].ar}</td>
                    <td className={`px-4 py-3 text-xs font-bold ${SEVERITY_META[inc.severity].textClass}`}>
                      {SEVERITY_META[inc.severity].ar}
                    </td>
                    <td className="px-4 py-3 text-xs font-bold text-[#334155]">
                      {step?.ar || inc.workflowStatus}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setDetailIncident(inc);
                            setWfStatus(inc.workflowStatus);
                            setVerificationNotes(inc.verificationNotes || '');
                          }}
                          className="inline-flex items-center gap-1 rounded border border-[#CFD4DD] bg-white px-2.5 py-1.5 text-xs font-bold hover:bg-[#111318] hover:text-white"
                        >
                          <Eye className="h-3.5 w-3.5" /> متابعة
                        </button>
                        {canEditQuality(userProfile?.role) && (
                          <button
                            type="button"
                            onClick={() => handleCreateCapaFromIncident(inc)}
                            className="inline-flex items-center gap-1 rounded border border-[#CFD4DD] bg-white px-2.5 py-1.5 text-xs font-bold hover:bg-[#111318] hover:text-white"
                            title="فتح إجراء تصحيحي CAPA"
                          >
                            <Wrench className="h-3.5 w-3.5" /> CAPA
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

      {/* New Incident Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="نموذج تسجيل بلاغ إصابة جديد" maxWidth="max-w-4xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel required>تاريخ ووقت الاكتشاف</FieldLabel>
              <input required type="datetime-local" value={discoveredAt} onChange={(e) => setDiscoveredAt(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel required>منطقة المصنع</FieldLabel>
              <input required value={zoneName} onChange={(e) => setZoneName(e.target.value)} className={inputCls} placeholder="مثال: التعبئة والتغليف" />
            </div>
            <div>
              <FieldLabel>الموقع الدقيق</FieldLabel>
              <input value={exactLocation} onChange={(e) => setExactLocation(e.target.value)} className={inputCls} placeholder="بجوار البوابة الجانبية" />
            </div>
            <div>
              <FieldLabel required>نوع الآفة</FieldLabel>
              <select value={pestType} onChange={(e) => setPestType(e.target.value as PestType)} className={inputCls}>
                {(Object.keys(PEST_TYPE_LABELS) as PestType[]).map((k) => (
                  <option key={k} value={k}>{PEST_TYPE_LABELS[k].ar} — {PEST_TYPE_LABELS[k].en}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>نوع الإصابة</FieldLabel>
              <input value={infestationType} onChange={(e) => setInfestationType(e.target.value)} className={inputCls} placeholder="آفة حية / آثار / استهلاك طعم" />
            </div>
            <div>
              <FieldLabel required>مستوى الخطورة</FieldLabel>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={inputCls}>
                {(Object.keys(SEVERITY_META) as Severity[]).map((k) => (
                  <option key={k} value={k}>{SEVERITY_META[k].ar} — {SEVERITY_META[k].en}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>العدد المرصود</FieldLabel>
              <input type="number" min={0} value={countObserved} onChange={(e) => setCountObserved(Number(e.target.value))} className={inputCls} />
            </div>
            <div>
              <FieldLabel>المحطة المرتبطة (إن وجدت)</FieldLabel>
              <select value={stationId} onChange={(e) => setStationId(e.target.value)} className={inputCls}>
                <option value="">بدون محطة محددة</option>
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>{s.stationCode} — {s.zoneName}</option>
                ))}
              </select>
            </div>
            <div>
              <FieldLabel>الموعد المستهدف للإغلاق</FieldLabel>
              <input type="date" value={targetCloseDate} onChange={(e) => setTargetCloseDate(e.target.value)} className={inputCls} />
            </div>
          </div>

          <div>
            <FieldLabel required>وصف الحالة</FieldLabel>
            <textarea required rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>الإجراءات الفورية المتخذة</FieldLabel>
              <textarea rows={2} value={immediateActions} onChange={(e) => setImmediateActions(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel>الإجراء التصحيحي المطلوب</FieldLabel>
              <textarea rows={2} value={correctiveActionRequired} onChange={(e) => setCorrectiveActionRequired(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel>المسؤول عن التنفيذ</FieldLabel>
              <input value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)} className={inputCls} />
            </div>
            <div className="flex flex-wrap items-center gap-6 pt-5 text-sm font-semibold text-[#111318]">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={productImpact} onChange={(e) => setProductImpact(e.target.checked)} className="h-4 w-4 accent-[#DC2626]" />
                تأثير محتمل على المنتج / الخامات
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={pavlyNotified} onChange={(e) => setPavlyNotified(e.target.checked)} className="h-4 w-4 accent-[#111318]" />
                تم إبلاغ شركة بافلي
              </label>
            </div>
          </div>

          {/* Photo + AI Vision Analysis */}
          <div className="rounded-xl border border-[#D4D8E0] bg-[#F8F9FB] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-bold text-[#111318]">إرفاق صورة الإصابة + التحليل الاسترشادي بـ AI Vision</div>
              <button type="button" disabled={aiBusy || !photoFile} onClick={handleAnalyzePhoto} className={btnSecondaryCls}>
                <Sparkles className="h-4 w-4" />
                {aiBusy ? 'جاري التحليل...' : 'تحليل الصورة بالذكاء الاصطناعي'}
              </button>
            </div>
            <input type="file" accept="image/*" onChange={(e) => setPhotoFile(e.target.files?.[0] || null)} className={inputCls} />
            {aiResultText && (
              <div className="rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs whitespace-pre-wrap text-[#1E293B]">
                <div className="mb-1 flex items-center gap-1.5 font-bold text-[#B45309]">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  نتيجة استرشادية — تحتاج مراجعة واعتماد مهندس الجودة
                </div>
                {aiResultText}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-[#E2E6EC] pt-3">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>{saving ? 'جاري الحفظ...' : 'حفظ البلاغ'}</button>
          </div>
        </form>
      </Modal>

      {/* Incident Workflow & Detail Modal */}
      <Modal
        open={Boolean(detailIncident)}
        onClose={() => setDetailIncident(null)}
        title={detailIncident ? `متابعة البلاغ: ${detailIncident.incidentCode}` : ''}
        maxWidth="max-w-3xl"
      >
        {detailIncident && (
          <div className="space-y-5">
            {/* Step Progress */}
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              {INCIDENT_WORKFLOW_STEPS.map((s, idx) => {
                const curIdx = INCIDENT_WORKFLOW_STEPS.findIndex((x) => x.key === detailIncident.workflowStatus);
                const done = idx <= curIdx;
                return (
                  <div
                    key={s.key}
                    className={`rounded-lg border px-2 py-2 text-center text-[11px] font-bold ${
                      done ? 'border-[#111318] bg-[#111318] text-white' : 'border-[#E2E6EC] bg-[#F8F9FB] text-[#64748B]'
                    }`}
                  >
                    {s.ar}
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3">
              <div><div className="text-[11px] text-[#64748B]">المنطقة</div><div className="font-bold">{detailIncident.zoneName}</div></div>
              <div><div className="text-[11px] text-[#64748B]">الآفة</div><div className="font-bold">{PEST_TYPE_LABELS[detailIncident.pestType].ar}</div></div>
              <div><div className="text-[11px] text-[#64748B]">الخطورة</div><div className={`font-bold ${SEVERITY_META[detailIncident.severity].textClass}`}>{SEVERITY_META[detailIncident.severity].ar}</div></div>
              <div><div className="text-[11px] text-[#64748B]">سجل بواسطة</div><div className="font-semibold">{detailIncident.reportedByName}</div></div>
              <div><div className="text-[11px] text-[#64748B]">تأثير على المنتج؟</div><div className="font-bold">{detailIncident.productImpact ? 'نعم — تحذير' : 'لا'}</div></div>
              <div><div className="text-[11px] text-[#64748B]">الموعد المستهدف</div><div className="font-mono text-xs">{detailIncident.targetCloseDate || '—'}</div></div>
            </div>

            {detailIncident.description && (
              <div className="rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] p-3 text-sm">{detailIncident.description}</div>
            )}

            {(detailIncident.photoFileIds || []).length > 0 && (
              <div>
                <div className="mb-2 text-xs font-bold text-[#111318]">صور الإصابة المرفقة</div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {detailIncident.photoFileIds!.map((fid) => (
                    <StoredImage key={fid} fileId={fid} alt="صورة الإصابة" className="h-36 w-full rounded-lg border object-cover" />
                  ))}
                </div>
              </div>
            )}

            {detailIncident.aiAnalysisText && (
              <div className="rounded-lg border border-[#F59E0B]/40 bg-[#FFFBEB] p-3 text-xs whitespace-pre-wrap text-[#78350F]">
                <div className="mb-1 font-bold">تحليل AI الاسترشادي:</div>
                {detailIncident.aiAnalysisText}
              </div>
            )}

            {/* Update Workflow Form */}
            {(detailIncident.workflowStatus !== 'closed' || canManageSystem(userProfile?.role)) && canEditQuality(userProfile?.role) && (
              <form onSubmit={handleAdvanceWorkflow} className="space-y-3 border-t border-[#E2E6EC] pt-4">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <FieldLabel required>المرحلة الجديدة</FieldLabel>
                    <select value={wfStatus} onChange={(e) => setWfStatus(e.target.value as IncidentWorkflowStatus)} className={inputCls}>
                      {INCIDENT_WORKFLOW_STEPS.map((s) => (
                        <option key={s.key} value={s.key}>{s.ar} — {s.en}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>إرفاق دليل تنفيذ (صورة / PDF)</FieldLabel>
                    <input type="file" accept="image/*,.pdf" onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)} className={inputCls} />
                  </div>
                </div>
                <div>
                  <FieldLabel>ملاحظات المتابعة / الإجراء المتخذ</FieldLabel>
                  <textarea rows={2} value={wfNote} onChange={(e) => setWfNote(e.target.value)} className={inputCls} />
                </div>
                {wfStatus === 'closed' && (
                  <div>
                    <FieldLabel required>توثيق التحقق من الفاعلية قبل الإغلاق (إلزامي)</FieldLabel>
                    <textarea required rows={2} value={verificationNotes} onChange={(e) => setVerificationNotes(e.target.value)} className={inputCls} placeholder="اكتب نتائج التحقق الميداني وعدم تكرار النشاط..." />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button type="submit" className={btnPrimaryCls}>
                    <CheckCircle2 className="h-4 w-4" /> تحديث الحالة وحفظ السجل
                  </button>
                </div>
              </form>
            )}

            {/* History Timeline */}
            <div className="border-t border-[#E2E6EC] pt-4">
              <div className="mb-2 text-xs font-extrabold text-[#111318]">السجل التاريخي للبلاغ</div>
              <div className="space-y-2">
                {(detailIncident.historyLog || []).map((h, i) => (
                  <div key={i} className="flex items-start justify-between gap-2 rounded-lg border border-[#ECEEF2] bg-[#F8F9FB] px-3 py-2 text-xs">
                    <div>
                      <span className="font-bold text-[#111318]">{INCIDENT_WORKFLOW_STEPS.find((s) => s.key === h.status)?.ar || h.status}</span>
                      <span className="mx-2 text-[#CBD5E1]">·</span>
                      <span>{h.note}</span>
                    </div>
                    <div className="shrink-0 font-mono text-[10px] text-[#64748B]">
                      {h.actorName} · {(h.timestamp || '').slice(0, 10)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
