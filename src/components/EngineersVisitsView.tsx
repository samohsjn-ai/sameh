import React, { useState } from 'react';
import {
  CheckCircle2,
  ClipboardCheck,
  Download,
  Play,
  Plus,
  Printer,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { generateHumanCode, logAuditEvent, newRecordId } from '../services/db';
import { generateAiSummary } from '../services/ai';
import { exportToExcel, printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  STATION_STATUS_META,
  canEditQuality,
  canManageSystem,
  type StationStatus,
  type VisitRecord,
  type VisitStationInspection,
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

export function QualityEngineersView() {
  const { qualityEngineers, visits, incidents, userProfile, notify } = useIpm();
  const isManager = canManageSystem(userProfile?.role);

  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [employeeCode, setEmployeeCode] = useState('');
  const [department, setDepartment] = useState('إدارة الجودة وسلامة الغذاء');
  const [jobTitle, setJobTitle] = useState('مهندس جودة');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [zonesText, setZonesText] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const id = newRecordId('qe');
    try {
      await setDoc(doc(db, 'qualityEngineers', id), {
        name: name.trim(),
        employeeCode: employeeCode.trim(),
        department: department.trim(),
        jobTitle: jobTitle.trim(),
        phone: phone.trim(),
        email: email.trim(),
        assignedZones: zonesText.split(',').map((s) => s.trim()).filter(Boolean),
        permissionsSummary: 'تسجيل الإصابات، مراجعة الزيارات، متابعة المحطات',
        active: true,
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_ENGINEER',
        entityType: 'qualityEngineers',
        entityId: id,
        summary: `إضافة مهندس جودة: ${name.trim()}`,
        actor: userProfile,
      });
      setOpen(false);
      setName('');
      setEmployeeCode('');
      setPhone('');
      setEmail('');
      setZonesText('');
      notify('success', 'تم إضافة مهندس الجودة بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `qualityEngineers/${id}`);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="إدارة مهندسي الجودة"
        titleEn="Quality Engineers"
        subtitle="توزيع مناطق المصنع على مهندسي الجودة ومتابعة البلاغات والزيارات التي قام كل مهندس بمراجعتها."
        action={
          isManager && (
            <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> إضافة مهندس جودة
            </button>
          )
        }
      />

      {qualityEngineers.length === 0 ? (
        <EmptyState
          icon={UserCheck}
          title="لا يوجد مهندسو جودة مضافون بعد"
          description="أضف مهندسي الجودة وحدد المناطق المسؤول عنها كل مهندس لمتابعة الإصابات والزيارات بدقة."
          action={isManager ? <button type="button" onClick={() => setOpen(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> إضافة مهندس</button> : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {qualityEngineers.map((eng) => {
            const engVisits = visits.filter((v) => v.engineerId === eng.id || v.engineerName === eng.name).length;
            const engIncidents = incidents.filter((i) => i.reportedByName === eng.name).length;
            return (
              <div key={eng.id} className="panel-3d rounded-xl p-5 space-y-3">
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-extrabold text-[#111318]">{eng.name}</h3>
                    <div className="text-xs text-[#64748B]">{eng.jobTitle} · <span className="font-mono">{eng.employeeCode}</span></div>
                  </div>
                  <span className={`text-xs font-bold ${eng.active ? 'text-[#15803D]' : 'text-[#6B7280]'}`}>{eng.active ? 'نشط' : 'غير نشط'}</span>
                </div>
                <div className="text-xs text-[#475569] space-y-1">
                  <div>القسم: <strong className="text-[#111318]">{eng.department}</strong></div>
                  <div>المناطق المسؤولة عنها: <strong className="text-[#111318]">{(eng.assignedZones || []).join('، ') || 'كافة المناطق'}</strong></div>
                  <div>التواصل: <span className="font-mono" dir="ltr">{eng.phone || eng.email || '—'}</span></div>
                </div>
                <div className="grid grid-cols-2 gap-2 border-t border-[#ECEEF2] pt-3 text-center text-xs">
                  <div className="rounded bg-[#F8F9FB] p-2">
                    <div className="font-mono text-lg font-bold text-[#111318]">{engVisits}</div>
                    <div className="text-[#64748B]">زيارات مراجعة</div>
                  </div>
                  <div className="rounded bg-[#F8F9FB] p-2">
                    <div className="font-mono text-lg font-bold text-[#111318]">{engIncidents}</div>
                    <div className="text-[#64748B]">بلاغات مسجلة</div>
                  </div>
                </div>
                {isManager && (
                  <button
                    type="button"
                    onClick={() => deleteDoc(doc(db, 'qualityEngineers', eng.id)).then(() => notify('success', 'تم الحذف'))}
                    className={`${btnDangerCls} w-full`}
                  >
                    <Trash2 className="h-3.5 w-3.5" /> حذف
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="إضافة مهندس جودة جديد">
        <form onSubmit={handleAdd} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><FieldLabel required>الاسم الكامل</FieldLabel><input required value={name} onChange={(e) => setName(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel required>الرقم الوظيفي</FieldLabel><input required value={employeeCode} onChange={(e) => setEmployeeCode(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" /></div>
            <div><FieldLabel>القسم</FieldLabel><input value={department} onChange={(e) => setDepartment(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>الوظيفة</FieldLabel><input value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>رقم الهاتف</FieldLabel><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} dir="ltr" /></div>
            <div><FieldLabel>البريد الإلكتروني</FieldLabel><input value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} dir="ltr" /></div>
            <div className="sm:col-span-2">
              <FieldLabel>المناطق المسؤول عنها (مفصولة بفاصلة ,)</FieldLabel>
              <input value={zonesText} onChange={(e) => setZonesText(e.target.value)} className={inputCls} placeholder="صالة الإنتاج، التعبئة والتغليف" />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function VisitsView() {
  const { visits, stations, pavlyTeam, qualityEngineers, userProfile, notify } = useIpm();
  const [createOpen, setCreateOpen] = useState(false);
  const [activeVisit, setActiveVisit] = useState<VisitRecord | null>(null);

  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('09:00');
  const [visitType, setVisitType] = useState<VisitRecord['visitType']>('routine');
  const [engineerId, setEngineerId] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [servicesPlanned, setServicesPlanned] = useState('فحص جميع محطات القوارض ومصائد الحشرات الطائرة والزاحفة');

  // Execution state
  const [records, setRecords] = useState<VisitStationInspection[]>([]);
  const [materialsUsed, setMaterialsUsed] = useState('');
  const [technicalNotes, setTechnicalNotes] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [signatureText, setSignatureText] = useState('');
  const [aiDraftBusy, setAiDraftBusy] = useState(false);

  const approvedMembers = pavlyTeam.filter((m) => m.approvalStatus === 'approved');

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const eng = qualityEngineers.find((x) => x.id === engineerId);
    const members = approvedMembers.filter((m) => selectedMemberIds.includes(m.id));
    const code = generateHumanCode('VIS');
    const id = newRecordId('vis');
    try {
      await setDoc(doc(db, 'visits', id), {
        visitCode: code,
        scheduledDate,
        scheduledTime,
        visitType,
        pavlyMemberIds: members.map((m) => m.id),
        pavlyMemberNames: members.map((m) => m.fullName),
        engineerId: eng?.id || '',
        engineerName: eng?.name || userProfile.displayName,
        plannedStationIds: stations.map((s) => s.id),
        inspectedRecords: [],
        uninspectedNotes: [],
        servicesPlanned: servicesPlanned.trim(),
        status: 'scheduled',
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'SCHEDULE_VISIT',
        entityType: 'visits',
        entityId: id,
        entityRef: code,
        summary: `جدولة زيارة ${code} بتاريخ ${scheduledDate}`,
        actor: userProfile,
      });
      setCreateOpen(false);
      setSelectedMemberIds([]);
      notify('success', `تم جدولة الزيارة ${code}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `visits/${id}`);
    }
  };

  const openExecution = (v: VisitRecord) => {
    setActiveVisit(v);
    setRecords(v.inspectedRecords || []);
    setMaterialsUsed(v.materialsUsed || '');
    setTechnicalNotes(v.technicalNotes || '');
    setRecommendations(v.recommendations || '');
    setSignatureText(v.signatureText || userProfile?.displayName || '');
  };

  const toggleStationCheck = (stId: string, stCode: string, zone: string, status: StationStatus) => {
    setRecords((prev) => {
      const exists = prev.find((r) => r.stationId === stId);
      const item: VisitStationInspection = {
        stationId: stId,
        stationCode: stCode,
        zoneName: zone,
        status,
        hasInfestation: status === 'infestation',
        inspectedAt: new Date().toISOString(),
      };
      if (exists) return prev.map((r) => (r.stationId === stId ? item : r));
      return [...prev, item];
    });
  };

  const handleGenerateDraft = async () => {
    if (!activeVisit) return;
    setAiDraftBusy(true);
    try {
      const res = await generateAiSummary('visit_draft', {
        visitCode: activeVisit.visitCode,
        date: activeVisit.scheduledDate,
        inspectedCount: records.length,
        totalStations: stations.length,
        infestationsFound: records.filter((r) => r.hasInfestation).map((r) => r.stationCode),
        materialsUsed,
        currentNotes: technicalNotes,
      });
      setTechnicalNotes(res.text);
      notify('success', 'تم توليد مسودة التقرير الفني للمراجعة البشرية');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر توليد المسودة');
    } finally {
      setAiDraftBusy(false);
    }
  };

  const handleSaveVisitExecution = async (complete: boolean) => {
    if (!activeVisit || !userProfile) return;
    try {
      const uninspected = stations
        .filter((s) => !records.some((r) => r.stationId === s.id))
        .map((s) => ({ stationId: s.id, stationCode: s.stationCode, reason: 'لم يتم الفحص خلال هذه الزيارة' }));

      await updateDoc(doc(db, 'visits', activeVisit.id), {
        inspectedRecords: records,
        uninspectedNotes: uninspected,
        materialsUsed: materialsUsed.trim(),
        technicalNotes: technicalNotes.trim(),
        recommendations: recommendations.trim(),
        status: complete ? 'completed' : 'in_progress',
        startedAt: activeVisit.startedAt || new Date().toISOString(),
        endedAt: complete ? new Date().toISOString() : '',
        approvedByName: complete ? userProfile.displayName : '',
        signatureText: complete ? signatureText.trim() : '',
        updatedAt: serverTimestamp(),
      });

      // Update inspected stations' latest inspection status
      for (const r of records) {
        await updateDoc(doc(db, 'stations', r.stationId), {
          status: r.status,
          lastInspectionDate: new Date().toISOString().slice(0, 10),
          lastInspectionResult: `زيارة ${activeVisit.visitCode}: ${STATION_STATUS_META[r.status].labelAr}`,
          updatedAt: serverTimestamp(),
        });
      }

      await logAuditEvent({
        action: complete ? 'COMPLETE_VISIT' : 'UPDATE_VISIT',
        entityType: 'visits',
        entityId: activeVisit.id,
        entityRef: activeVisit.visitCode,
        summary: `${complete ? 'إتمام واعتماد' : 'تحديث'} الزيارة ${activeVisit.visitCode} (${records.length} محطة مفحوصة)`,
        actor: userProfile,
      });

      setActiveVisit(null);
      notify('success', complete ? 'تم اعتماد تقرير الزيارة وتحديث حالات المحطات' : 'تم حفظ تقدم الزيارة');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `visits/${activeVisit.id}`);
    }
  };

  const handlePrintVisit = (v: VisitRecord) => {
    const inspected = v.inspectedRecords || [];
    printOfficialReport({
      title: `تقرير زيارة مكافحة الآفات — ${v.visitCode}`,
      referenceNo: v.visitCode,
      subtitle: `التاريخ: ${v.scheduledDate} · مهندس الجودة: ${v.engineerName || '—'} · فريق بافلي: ${(v.pavlyMemberNames || []).join('، ') || '—'}`,
      summaryItems: [
        { label: 'حالة الزيارة', value: v.status === 'completed' ? 'مكتملة' : v.status },
        { label: 'المحطات المفحوصة', value: inspected.length },
        { label: 'غير المفحوصة', value: (v.uninspectedNotes || []).length },
        { label: 'إصابات مكتشفة', value: inspected.filter((r) => r.hasInfestation).length },
      ],
      columns: ['كود المحطة', 'المنطقة', 'الحالة', 'إصابة؟'],
      rows: inspected.map((r) => [
        r.stationCode,
        r.zoneName,
        STATION_STATUS_META[r.status]?.labelAr || r.status,
        r.hasInfestation ? 'نعم' : 'لا',
      ]),
      notes: `${v.technicalNotes || ''}\n\nالمواد المستخدمة: ${v.materialsUsed || '—'}\nالتوصيات: ${v.recommendations || '—'}`,
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="إدارة ومتابعة الزيارات"
        titleEn="Visit Management"
        subtitle="جدولة زيارات شركة بافلي، التسجيل الميداني المباشر للمحطات، وإصدار تقارير الزيارات الرسمية PDF / Excel."
        action={
          <>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'GOODIES-Visits',
                  'Visits',
                  visits.map((v) => ({
                    VisitCode: v.visitCode,
                    Date: v.scheduledDate,
                    Type: v.visitType,
                    Status: v.status,
                    Engineer: v.engineerName || '',
                    PavlyTeam: (v.pavlyMemberNames || []).join(', '),
                    Inspected: (v.inspectedRecords || []).length,
                  }))
                )
              }
              className={btnSecondaryCls}
            >
              <Download className="h-4 w-4" /> Excel
            </button>
            {canEditQuality(userProfile?.role) && (
              <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}>
                <Plus className="h-4 w-4" /> جدولة زيارة جديدة
              </button>
            )}
          </>
        }
      />

      {visits.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="لا توجد زيارات مجدولة أو منفذة"
          description="قم بجدولة زيارة دورية أو طارئة لشركة بافلي وابدأ بتوثيق فحص المحطات مباشرة من التابلت أو الموبايل."
          action={canEditQuality(userProfile?.role) ? <button type="button" onClick={() => setCreateOpen(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> جدولة أول زيارة</button> : undefined}
        />
      ) : (
        <div className="panel-3d overflow-x-auto rounded-xl">
          <table className="w-full min-w-[780px] text-right text-sm">
            <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
              <tr>
                <th className="px-4 py-3">رقم الزيارة</th>
                <th className="px-4 py-3">التاريخ والموعد</th>
                <th className="px-4 py-3">النوع</th>
                <th className="px-4 py-3">مهندس الجودة</th>
                <th className="px-4 py-3">فحص المحطات</th>
                <th className="px-4 py-3">الحالة</th>
                <th className="px-4 py-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {visits.map((v) => (
                <tr key={v.id} className="hover:bg-[#F8F9FB]">
                  <td className="px-4 py-3 font-mono font-bold text-[#111318]" dir="ltr">{v.visitCode}</td>
                  <td className="px-4 py-3 font-mono text-xs">{v.scheduledDate} · {v.scheduledTime || '09:00'}</td>
                  <td className="px-4 py-3 text-xs font-semibold">
                    {v.visitType === 'routine' ? 'دورية' : v.visitType === 'emergency' ? 'طارئة' : v.visitType === 'followup' ? 'متابعة' : 'مراجعة'}
                  </td>
                  <td className="px-4 py-3 text-xs">{v.engineerName || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs font-bold">
                    {(v.inspectedRecords || []).length} / {stations.length}
                  </td>
                  <td className={`px-4 py-3 text-xs font-bold ${v.status === 'completed' ? 'text-[#15803D]' : v.status === 'overdue' ? 'text-[#DC2626]' : 'text-[#0369A1]'}`}>
                    {v.status === 'completed' ? 'مكتملة' : v.status === 'in_progress' ? 'جارية' : v.status === 'overdue' ? 'متأخرة' : 'مجدولة'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button type="button" onClick={() => openExecution(v)} className="inline-flex items-center gap-1 rounded border border-[#CFD4DD] bg-white px-2.5 py-1.5 text-xs font-bold hover:bg-[#111318] hover:text-white">
                        <Play className="h-3.5 w-3.5" /> {v.status === 'completed' ? 'عرض' : 'تنفيذ / فحص'}
                      </button>
                      <button type="button" onClick={() => handlePrintVisit(v)} className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white" title="طباعة التقرير PDF">
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Schedule Visit Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="جدولة زيارة شركة بافلي">
        <form onSubmit={handleSchedule} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div><FieldLabel required>تاريخ الزيارة</FieldLabel><input required type="date" value={scheduledDate} onChange={(e) => setScheduledDate(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>الموعد</FieldLabel><input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} className={inputCls} /></div>
            <div>
              <FieldLabel>نوع الزيارة</FieldLabel>
              <select value={visitType} onChange={(e) => setVisitType(e.target.value as VisitRecord['visitType'])} className={inputCls}>
                <option value="routine">زيارة دورية</option>
                <option value="emergency">زيارة طارئة</option>
                <option value="followup">زيارة متابعة</option>
                <option value="audit">تفتيش / تدقيق</option>
              </select>
            </div>
          </div>
          <div>
            <FieldLabel>مهندس الجودة المسؤول</FieldLabel>
            <select value={engineerId} onChange={(e) => setEngineerId(e.target.value)} className={inputCls}>
              <option value="">{userProfile?.displayName} (الحالي)</option>
              {qualityEngineers.map((eng) => <option key={eng.id} value={eng.id}>{eng.name}</option>)}
            </select>
          </div>
          <div>
            <FieldLabel>أفراد فريق بافلي المعتمدين فقط (يُمنع إسناد غير المعتمدين)</FieldLabel>
            {approvedMembers.length === 0 ? (
              <p className="text-xs text-[#B45309]">لا يوجد فنيون معتمدون حالياً — يمكنك الاعتماد من قسم فريق بافلي.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {approvedMembers.map((m) => (
                  <label key={m.id} className="inline-flex items-center gap-2 rounded-lg border border-[#CFD4DD] bg-white px-3 py-1.5 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedMemberIds.includes(m.id)}
                      onChange={() =>
                        setSelectedMemberIds((prev) =>
                          prev.includes(m.id) ? prev.filter((x) => x !== m.id) : [...prev, m.id]
                        )
                      }
                    />
                    {m.fullName}
                  </label>
                ))}
              </div>
            )}
          </div>
          <div><FieldLabel>الخدمات المطلوب تنفيذها</FieldLabel><textarea rows={2} value={servicesPlanned} onChange={(e) => setServicesPlanned(e.target.value)} className={inputCls} /></div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ وجدولة الزيارة</button>
          </div>
        </form>
      </Modal>

      {/* Visit Execution & Report Modal */}
      <Modal
        open={Boolean(activeVisit)}
        onClose={() => setActiveVisit(null)}
        title={activeVisit ? `تنفيذ وتقرير الزيارة: ${activeVisit.visitCode}` : ''}
        maxWidth="max-w-4xl"
      >
        {activeVisit && (
          <div className="space-y-4">
            <div className="text-xs text-[#475569]">
              اضغط على حالة كل محطة أثناء الفحص الميداني (مفحوصة: <strong>{records.length}</strong> / {stations.length}).
            </div>

            <div className="max-h-72 overflow-y-auto divide-y divide-[#ECEEF2] rounded-xl border border-[#E2E6EC]">
              {stations.map((st) => {
                const rec = records.find((r) => r.stationId === st.id);
                return (
                  <div key={st.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#111318]" dir="ltr">{st.stationCode}</span>
                      <span className="mx-2 text-[#CBD5E1]">·</span>
                      <span>{st.zoneName}</span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(['active', 'needs_followup', 'infestation', 'damaged'] as StationStatus[]).map((statusKey) => (
                        <button
                          key={statusKey}
                          type="button"
                          onClick={() => toggleStationCheck(st.id, st.stationCode, st.zoneName, statusKey)}
                          className={`rounded px-2 py-1 text-[11px] font-bold border ${
                            rec?.status === statusKey
                              ? 'text-white border-transparent'
                              : 'bg-white text-[#334155] border-[#CFD4DD]'
                          }`}
                          style={rec?.status === statusKey ? { backgroundColor: STATION_STATUS_META[statusKey].color } : undefined}
                        >
                          {STATION_STATUS_META[statusKey].labelAr}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div><FieldLabel>المواد / المبيدات المستخدمة (إن وجدت)</FieldLabel><input value={materialsUsed} onChange={(e) => setMaterialsUsed(e.target.value)} className={inputCls} /></div>
              <div><FieldLabel>توقيع / اسم المعتمد</FieldLabel><input value={signatureText} onChange={(e) => setSignatureText(e.target.value)} className={inputCls} /></div>
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between">
                <FieldLabel>الملاحظات الفنية وتقرير الزيارة</FieldLabel>
                <button type="button" disabled={aiDraftBusy} onClick={handleGenerateDraft} className="inline-flex items-center gap-1 text-xs font-bold text-[#111318] hover:underline">
                  <Sparkles className="h-3.5 w-3.5" /> {aiDraftBusy ? 'جاري التوليد...' : 'توليد مسودة التقرير بـ AI'}
                </button>
              </div>
              <textarea rows={4} value={technicalNotes} onChange={(e) => setTechnicalNotes(e.target.value)} className={inputCls} />
            </div>

            <div><FieldLabel>التوصيات والإجراءات المطلوبة</FieldLabel><textarea rows={2} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className={inputCls} /></div>

            <div className="flex flex-wrap justify-between gap-2 border-t border-[#E2E6EC] pt-3">
              <button type="button" onClick={() => handlePrintVisit(activeVisit)} className={btnSecondaryCls}>
                <Printer className="h-4 w-4" /> طباعة التقرير PDF
              </button>
              <div className="flex gap-2">
                <button type="button" onClick={() => handleSaveVisitExecution(false)} className={btnSecondaryCls}>حفظ التقدم</button>
                <button type="button" onClick={() => handleSaveVisitExecution(true)} className={btnPrimaryCls}>
                  <CheckCircle2 className="h-4 w-4" /> إنهاء واعتماد الزيارة
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
