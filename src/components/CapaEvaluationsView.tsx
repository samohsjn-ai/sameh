import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Plus,
  Printer,
  Settings2,
  Sparkles,
  TrendingUp,
  Wrench,
} from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { generateHumanCode, logAuditEvent, newRecordId } from '../services/db';
import { generateAiSummary } from '../services/ai';
import { printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  SEVERITY_META,
  canEditQuality,
  canManageSystem,
  type CapaRecord,
  type ContractorEvaluation,
  type EvaluationCriterion,
  type Severity,
} from '../types/ipm';
import {
  EmptyState,
  FieldLabel,
  Modal,
  PageHeader,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './shared/UiKit';

export function CapaView() {
  const { capas, userProfile, notify } = useIpm();
  const [createOpen, setCreateOpen] = useState(false);
  const [activeCapa, setActiveCapa] = useState<CapaRecord | null>(null);

  const [sourceType, setSourceType] = useState<CapaRecord['sourceType']>('incident');
  const [sourceRef, setSourceRef] = useState('');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [responsible, setResponsible] = useState('شركة بافلي');
  const [deadline, setDeadline] = useState(new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10));

  // Detail state
  const [rootCause, setRootCause] = useState('');
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [evidenceNotes, setEvidenceNotes] = useState('');
  const [effectiveness, setEffectiveness] = useState('');
  const [status, setStatus] = useState<CapaRecord['status']>('open');
  const [aiBusy, setAiBusy] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const id = newRecordId('capa');
    const code = generateHumanCode('CAPA');
    try {
      await setDoc(doc(db, 'capas', id), {
        capaCode: code,
        sourceType,
        sourceRef: sourceRef.trim(),
        description: description.trim(),
        location: location.trim(),
        severity,
        responsible: responsible.trim(),
        rootCause: '',
        correctiveAction: '',
        deadline,
        evidenceNotes: '',
        evidenceFileIds: [],
        effectivenessVerification: '',
        status: 'open',
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_CAPA',
        entityType: 'capas',
        entityId: id,
        entityRef: code,
        summary: `إنشاء إجراء تصحيحي ${code}`,
        actor: userProfile,
      });
      setCreateOpen(false);
      setDescription('');
      setLocation('');
      setSourceRef('');
      notify('success', `تم إنشاء حالة CAPA رقم ${code}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `capas/${id}`);
    }
  };

  const openDetail = (c: CapaRecord) => {
    setActiveCapa(c);
    setRootCause(c.rootCause || '');
    setCorrectiveAction(c.correctiveAction || '');
    setEvidenceNotes(c.evidenceNotes || '');
    setEffectiveness(c.effectivenessVerification || '');
    setStatus(c.status);
  };

  const handleAiSuggest = async () => {
    if (!activeCapa) return;
    setAiBusy(true);
    try {
      const res = await generateAiSummary('capa_suggestion', {
        description: activeCapa.description,
        location: activeCapa.location,
        severity: activeCapa.severity,
        sourceType: activeCapa.sourceType,
      });
      setCorrectiveAction(res.text);
      notify('success', 'تم توليد مقترح التحليل والإجراء التصحيحي للمراجعة');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر الاتصال بالذكاء الاصطناعي');
    } finally {
      setAiBusy(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCapa || !userProfile) return;
    if (status === 'closed' && effectiveness.trim().length < 3) {
      notify('error', 'يجب توثيق التحقق من الفاعلية قبل إغلاق حالة CAPA.');
      return;
    }
    try {
      await updateDoc(doc(db, 'capas', activeCapa.id), {
        rootCause: rootCause.trim(),
        correctiveAction: correctiveAction.trim(),
        evidenceNotes: evidenceNotes.trim(),
        effectivenessVerification: effectiveness.trim(),
        status,
        closedAt: status === 'closed' ? new Date().toISOString() : '',
        closedByUid: status === 'closed' ? userProfile.uid : '',
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: status === 'closed' ? 'CLOSE_CAPA' : 'UPDATE_CAPA',
        entityType: 'capas',
        entityId: activeCapa.id,
        entityRef: activeCapa.capaCode,
        summary: `تحديث حالة ${activeCapa.capaCode} إلى ${status}`,
        actor: userProfile,
      });
      setActiveCapa(null);
      notify('success', 'تم حفظ تحديثات الإجراء التصحيحي');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `capas/${activeCapa.id}`);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="الإجراءات التصحيحية والوقائية CAPA"
        titleEn="Corrective Actions – CAPA"
        subtitle="إدارة حالات عدم المطابقة، تحليل السبب الجذري، أدلة التنفيذ، والتحقق من الفاعلية قبل الإغلاق."
        action={
          canEditQuality(userProfile?.role) && (
            <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> حالة CAPA جديدة
            </button>
          )
        }
      />

      {capas.length === 0 ? (
        <EmptyState
          icon={Wrench}
          title="لا توجد حالات عدم مطابقة مسجلة"
          description="يمكنك إنشاء إجراء تصحيحي مباشرة هنا أو من داخل أي بلاغ إصابة مسجل."
          action={canEditQuality(userProfile?.role) ? <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> فتح أول حالة</button> : undefined}
        />
      ) : (
        <div className="panel-3d overflow-x-auto rounded-xl">
          <table className="w-full min-w-[780px] text-right text-sm">
            <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
              <tr>
                <th className="px-4 py-3">رقم الحالة</th>
                <th className="px-4 py-3">المصدر</th>
                <th className="px-4 py-3">وصف عدم المطابقة</th>
                <th className="px-4 py-3">المسؤول</th>
                <th className="px-4 py-3">الموعد النهائي</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">إجراء</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {capas.map((c) => (
                <tr key={c.id} className="hover:bg-[#F8F9FB]">
                  <td className="px-4 py-3 font-mono font-bold text-[#111318]" dir="ltr">{c.capaCode}</td>
                  <td className="px-4 py-3 text-xs">{c.sourceType} {c.sourceRef ? `(${c.sourceRef})` : ''}</td>
                  <td className="px-4 py-3 text-xs max-w-xs truncate">{c.description}</td>
                  <td className="px-4 py-3 text-xs">{c.responsible}</td>
                  <td className="px-4 py-3 font-mono text-xs">{c.deadline || '—'}</td>
                  <td className={`px-4 py-3 text-xs font-bold ${c.status === 'closed' ? 'text-[#15803D]' : 'text-[#B45309]'}`}>
                    {c.status === 'open' ? 'مفتوحة' : c.status === 'in_progress' ? 'قيد التنفيذ' : c.status === 'pending_verification' ? 'بانتظار التحقق' : 'مغلقة'}
                  </td>
                  <td className="px-4 py-3">
                    <button type="button" onClick={() => openDetail(c)} className={btnSecondaryCls}>متابعة</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="فتح حالة عدم مطابقة وإجراء تصحيحي CAPA">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <FieldLabel>مصدر الحالة</FieldLabel>
              <select value={sourceType} onChange={(e) => setSourceType(e.target.value as CapaRecord['sourceType'])} className={inputCls}>
                <option value="incident">إصابة مسجلة</option>
                <option value="visit">تقرير زيارة</option>
                <option value="station">محطة مكافحة</option>
                <option value="document">مستند / ترخيص</option>
                <option value="evaluation">تقييم شركة بافلي</option>
                <option value="audit">تفتيش / تدقيق</option>
              </select>
            </div>
            <div><FieldLabel>الرقم المرجعي للمصدر</FieldLabel><input value={sourceRef} onChange={(e) => setSourceRef(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" /></div>
            <div><FieldLabel>الموقع</FieldLabel><input value={location} onChange={(e) => setLocation(e.target.value)} className={inputCls} /></div>
            <div>
              <FieldLabel>الخطورة</FieldLabel>
              <select value={severity} onChange={(e) => setSeverity(e.target.value as Severity)} className={inputCls}>
                {(Object.keys(SEVERITY_META) as Severity[]).map((k) => <option key={k} value={k}>{SEVERITY_META[k].ar}</option>)}
              </select>
            </div>
            <div><FieldLabel required>المسؤول عن التصحيح</FieldLabel><input required value={responsible} onChange={(e) => setResponsible(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>الموعد النهائي</FieldLabel><input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} /></div>
          </div>
          <div><FieldLabel required>وصف عدم المطابقة</FieldLabel><textarea required rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>إنشاء CAPA</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(activeCapa)} onClose={() => setActiveCapa(null)} title={activeCapa ? `متابعة ${activeCapa.capaCode}` : ''} maxWidth="max-w-3xl">
        {activeCapa && (
          <form onSubmit={handleUpdate} className="space-y-4">
            <div className="rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] p-3 text-sm">{activeCapa.description}</div>
            <div>
              <div className="mb-1 flex items-center justify-between">
                <FieldLabel>تحليل السبب الجذري (Root Cause)</FieldLabel>
                <button type="button" disabled={aiBusy} onClick={handleAiSuggest} className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
                  <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? 'جاري الاقتراح...' : 'مقترح AI'}
                </button>
              </div>
              <textarea rows={2} value={rootCause} onChange={(e) => setRootCause(e.target.value)} className={inputCls} />
            </div>
            <div><FieldLabel>الإجراء التصحيحي والوقائي</FieldLabel><textarea rows={3} value={correctiveAction} onChange={(e) => setCorrectiveAction(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>أدلة التنفيذ</FieldLabel><textarea rows={2} value={evidenceNotes} onChange={(e) => setEvidenceNotes(e.target.value)} className={inputCls} /></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <FieldLabel>حالة الإجراء</FieldLabel>
                <select value={status} onChange={(e) => setStatus(e.target.value as CapaRecord['status'])} className={inputCls}>
                  <option value="open">مفتوحة</option>
                  <option value="in_progress">قيد التنفيذ</option>
                  <option value="pending_verification">بانتظار التحقق</option>
                  <option value="closed">مغلقة</option>
                </select>
              </div>
            </div>
            <div>
              <FieldLabel required={status === 'closed'}>التحقق من الفاعلية وقرار الإغلاق</FieldLabel>
              <textarea required={status === 'closed'} rows={2} value={effectiveness} onChange={(e) => setEffectiveness(e.target.value)} className={inputCls} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setActiveCapa(null)} className={btnSecondaryCls}>إغلاق</button>
              <button type="submit" className={btnPrimaryCls}><CheckCircle2 className="h-4 w-4" /> حفظ</button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

export function EvaluationsView() {
  const { evaluations, evalConfig, visits, incidents, capas, userProfile, notify } = useIpm();
  const isManager = canManageSystem(userProfile?.role);

  const [createOpen, setCreateOpen] = useState(false);
  const [weightsOpen, setWeightsOpen] = useState(false);

  const [periodType, setPeriodType] = useState<ContractorEvaluation['periodType']>('monthly');
  const [periodLabel, setPeriodLabel] = useState(new Date().toISOString().slice(0, 7));
  const [criteriaScores, setCriteriaScores] = useState<EvaluationCriterion[]>(evalConfig.criteria);
  const [nonConformities, setNonConformities] = useState('');
  const [correctiveActions, setCorrectiveActions] = useState('');
  const [aiSummary, setAiSummary] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const [editThreshold, setEditThreshold] = useState(evalConfig.passThreshold);
  const [editWeights, setEditWeights] = useState<EvaluationCriterion[]>(evalConfig.criteria);

  const calcTotal = useMemo(() => {
    const sumW = criteriaScores.reduce((acc, c) => acc + (Number(c.weight) || 0), 0) || 100;
    const weighted = criteriaScores.reduce((acc, c) => acc + ((Number(c.score) || 0) * (Number(c.weight) || 0)) / sumW, 0);
    return Math.round(weighted * 10) / 10;
  }, [criteriaScores]);

  const handleAiSummary = async () => {
    setAiBusy(true);
    try {
      const res = await generateAiSummary('monthly_performance', {
        period: periodLabel,
        totalScore: calcTotal,
        passThreshold: evalConfig.passThreshold,
        completedVisits: visits.filter((v) => v.status === 'completed').length,
        overdueVisits: visits.filter((v) => v.status === 'overdue').length,
        openIncidents: incidents.filter((i) => i.workflowStatus !== 'closed').length,
        openCapas: capas.filter((c) => c.status !== 'closed').length,
        criteriaScores,
      });
      setAiSummary(res.text);
      notify('success', 'تم توليد ملخص الأداء التنفيذي بنجاح');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر التوليد');
    } finally {
      setAiBusy(false);
    }
  };

  const handleSaveEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const id = newRecordId('ev');
    const code = generateHumanCode('EVL');
    try {
      await setDoc(doc(db, 'evaluations', id), {
        evalCode: code,
        periodType,
        periodLabel: periodLabel.trim(),
        scores: criteriaScores,
        totalScore: calcTotal,
        passThreshold: evalConfig.passThreshold,
        nonConformities: nonConformities.trim(),
        correctiveActions: correctiveActions.trim(),
        aiSummary: aiSummary.slice(0, 2900),
        evaluatedByUid: userProfile.uid,
        evaluatedByName: userProfile.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_EVALUATION',
        entityType: 'evaluations',
        entityId: id,
        entityRef: code,
        summary: `تقييم أداء شركة بافلي (${periodLabel}): ${calcTotal}%`,
        actor: userProfile,
      });
      setCreateOpen(false);
      notify('success', `تم حفظ التقييم ${code} بنسبة ${calcTotal}%`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `evaluations/${id}`);
    }
  };

  const handleSaveWeights = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await setDoc(doc(db, 'settings', 'evaluationWeights'), {
        passThreshold: Number(editThreshold) || 80,
        criteria: editWeights,
        updatedAt: serverTimestamp(),
      });
      setWeightsOpen(false);
      notify('success', 'تم تحديث أوزان التقييم ومعيار النجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/evaluationWeights');
    }
  };

  const trendData = useMemo(
    () => [...evaluations].sort((a, b) => a.periodLabel.localeCompare(b.periodLabel)).map((e) => ({ period: e.periodLabel, score: e.totalScore })),
    [evaluations]
  );

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="تقييم أداء شركة بافلي"
        titleEn="Contractor Performance Evaluation"
        subtitle="تقييم دوري (شهري / ربع سنوي / سنوي) بأوزان قابلة للتعديل، اتجاهات الأداء، وتقارير التقييم الرسمية."
        action={
          isManager && (
            <>
              <button
                type="button"
                onClick={() => {
                  setEditWeights(evalConfig.criteria);
                  setEditThreshold(evalConfig.passThreshold);
                  setWeightsOpen(true);
                }}
                className={btnSecondaryCls}
              >
                <Settings2 className="h-4 w-4" /> أوزان ومعايير التقييم
              </button>
              <button
                type="button"
                onClick={() => {
                  setCriteriaScores(evalConfig.criteria);
                  setCreateOpen(true);
                }}
                className={btnPrimaryCls}
              >
                <Plus className="h-4 w-4" /> تقييم جديد
              </button>
            </>
          )
        }
      />

      {trendData.length > 0 && (
        <div className="panel-3d rounded-xl p-5">
          <h3 className="mb-3 text-sm font-bold text-[#111318]">اتجاه أداء شركة بافلي عبر الفترات</h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trendData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                <XAxis dataKey="period" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Line type="monotone" dataKey="score" name="الدرجة %" stroke="#111318" strokeWidth={3} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {evaluations.length === 0 ? (
        <EmptyState
          icon={TrendingUp}
          title="لا توجد تقييمات دورية مسجلة بعد"
          description="أنشئ أول تقييم شهري أو ربع سنوي لأداء شركة بافلي مع إمكانية تعديل الأوزان وتوليد ملخص AI تنفيذي."
          action={isManager ? <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> بدء تقييم</button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {evaluations.map((ev) => {
            const passed = ev.totalScore >= (ev.passThreshold || 80);
            return (
              <div key={ev.id} className="panel-3d rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <div className="font-mono text-xs text-[#64748B]" dir="ltr">{ev.evalCode}</div>
                    <h3 className="text-base font-extrabold text-[#111318]">{ev.periodLabel} ({ev.periodType === 'monthly' ? 'شهري' : ev.periodType === 'quarterly' ? 'ربع سنوي' : 'سنوي'})</h3>
                  </div>
                  <div className="text-left">
                    <div className={`font-mono text-2xl font-bold tabular-nums ${passed ? 'text-[#15803D]' : 'text-[#DC2626]'}`}>{ev.totalScore}%</div>
                    <div className="text-[11px] font-bold text-[#64748B]">{passed ? 'ناجح / مطابق' : 'دون المستوى'}</div>
                  </div>
                </div>
                {ev.aiSummary && <p className="text-xs leading-relaxed text-[#334155] whitespace-pre-wrap border-t border-[#ECEEF2] pt-3">{ev.aiSummary}</p>}
                <div className="flex justify-end border-t border-[#ECEEF2] pt-2">
                  <button
                    type="button"
                    onClick={() =>
                      printOfficialReport({
                        title: `تقرير تقييم أداء شركة بافلي — ${ev.periodLabel}`,
                        referenceNo: ev.evalCode,
                        summaryItems: [
                          { label: 'النتيجة النهائية', value: `${ev.totalScore}%` },
                          { label: 'حد النجاح', value: `${ev.passThreshold || 80}%` },
                          { label: 'الحالة', value: passed ? 'مطابق' : 'يحتاج تحسين' },
                          { label: 'المُقيّم', value: ev.evaluatedByName || '—' },
                        ],
                        columns: ['المعيار', 'الوزن %', 'الدرجة %'],
                        rows: (ev.scores || []).map((s) => [s.nameAr, s.weight, s.score || 0]),
                        notes: `${ev.aiSummary || ''}\n\nعدم المطابقات: ${ev.nonConformities || '—'}\nالإجراءات: ${ev.correctiveActions || '—'}`,
                      })
                    }
                    className={btnSecondaryCls}
                  >
                    <Printer className="h-3.5 w-3.5" /> طباعة التقرير
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Evaluation Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="إنشاء تقييم دوري لشركة بافلي" maxWidth="max-w-3xl">
        <form onSubmit={handleSaveEvaluation} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <FieldLabel>نوع الفترة</FieldLabel>
              <select value={periodType} onChange={(e) => setPeriodType(e.target.value as ContractorEvaluation['periodType'])} className={inputCls}>
                <option value="monthly">شهري</option>
                <option value="quarterly">ربع سنوي</option>
                <option value="annual">سنوي</option>
              </select>
            </div>
            <div><FieldLabel required>الفترة</FieldLabel><input required value={periodLabel} onChange={(e) => setPeriodLabel(e.target.value)} className={inputCls} placeholder="2026-12 أو Q4-2026" /></div>
            <div className="flex flex-col justify-center rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] px-3 text-center">
              <div className="text-[11px] text-[#64748B]">الإجمالي الموزون</div>
              <div className="font-mono text-xl font-extrabold text-[#111318]">{calcTotal}%</div>
            </div>
          </div>

          <div className="divide-y divide-[#ECEEF2] rounded-xl border border-[#E2E6EC]">
            {criteriaScores.map((c, idx) => (
              <div key={c.id} className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm">
                <div className="flex-1">
                  <div className="font-semibold text-[#111318]">{c.nameAr}</div>
                  <div className="text-[11px] text-[#64748B]">الوزن: {c.weight}%</div>
                </div>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={c.score ?? 90}
                  onChange={(e) =>
                    setCriteriaScores((prev) => prev.map((item, i) => (i === idx ? { ...item, score: Number(e.target.value) } : item)))
                  }
                  className={`${inputCls} w-24 text-center font-mono`}
                />
              </div>
            ))}
          </div>

          <div><FieldLabel>حالات عدم المطابقة</FieldLabel><textarea rows={2} value={nonConformities} onChange={(e) => setNonConformities(e.target.value)} className={inputCls} /></div>
          <div><FieldLabel>الإجراءات التصحيحية المطلوبة</FieldLabel><textarea rows={2} value={correctiveActions} onChange={(e) => setCorrectiveActions(e.target.value)} className={inputCls} /></div>
          <div>
            <div className="mb-1 flex items-center justify-between">
              <FieldLabel>ملخص تنفيذي</FieldLabel>
              <button type="button" disabled={aiBusy} onClick={handleAiSummary} className="inline-flex items-center gap-1 text-xs font-bold hover:underline">
                <Sparkles className="h-3.5 w-3.5" /> {aiBusy ? 'جاري التحليل...' : 'إعداد الملخص الشهري بـ AI'}
              </button>
            </div>
            <textarea rows={3} value={aiSummary} onChange={(e) => setAiSummary(e.target.value)} className={inputCls} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>اعتماد وحفظ التقييم</button>
          </div>
        </form>
      </Modal>

      {/* Configurable Weights Modal */}
      <Modal open={weightsOpen} onClose={() => setWeightsOpen(false)} title="تعديل أوزان التقييم ومعيار النجاح">
        <form onSubmit={handleSaveWeights} className="space-y-4">
          <div>
            <FieldLabel>الحد الأدنى للنجاح (%)</FieldLabel>
            <input type="number" min={0} max={100} value={editThreshold} onChange={(e) => setEditThreshold(Number(e.target.value))} className={`${inputCls} w-32 font-mono`} />
          </div>
          <div className="space-y-2">
            {editWeights.map((c, idx) => (
              <div key={c.id} className="flex items-center justify-between gap-3">
                <span className="text-xs font-semibold flex-1">{c.nameAr}</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={c.weight}
                  onChange={(e) =>
                    setEditWeights((prev) => prev.map((item, i) => (i === idx ? { ...item, weight: Number(e.target.value) } : item)))
                  }
                  className={`${inputCls} w-20 text-center font-mono`}
                />
              </div>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setWeightsOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ الأوزان</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
