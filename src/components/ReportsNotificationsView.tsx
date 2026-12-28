import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Check,
  Download,
  Printer,
  Sparkles,
} from 'lucide-react';
import { arrayUnion, doc, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { generateAiSummary } from '../services/ai';
import { exportToExcel, printOfficialReport } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  PEST_TYPE_LABELS,
  STATION_STATUS_META,
  daysUntil,
  formatValidityStatus,
} from '../types/ipm';
import { PageHeader, btnPrimaryCls, btnSecondaryCls, inputCls } from './shared/UiKit';

export function ReportsView() {
  const { stations, incidents, visits, pavlyTeam, documents, capas, evaluations, notify } = useIpm();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [aiTrend, setAiTrend] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const matchDate = (val?: string) => {
    const d = (val || '').slice(0, 10);
    if (dateFrom && d && d < dateFrom) return false;
    if (dateTo && d && d > dateTo) return false;
    return true;
  };

  const filtInc = incidents.filter(
    (i) => matchDate(i.discoveredAt) && (!zoneFilter || i.zoneName.includes(zoneFilter))
  );
  const filtStations = stations.filter((s) => !zoneFilter || s.zoneName.includes(zoneFilter));
  const filtVisits = visits.filter((v) => matchDate(v.scheduledDate));

  const reportCards = [
    {
      id: 'daily_inc',
      title: '1. تقرير الإصابات اليومية',
      count: filtInc.length,
      runPdf: () =>
        printOfficialReport({
          title: 'تقرير الإصابات اليومية',
          referenceNo: `RPT-DINC-${new Date().getFullYear()}`,
          columns: ['الرقم', 'التاريخ', 'المنطقة', 'الآفة', 'الخطورة', 'الحالة'],
          rows: filtInc.map((i) => [i.incidentCode, (i.discoveredAt || '').slice(0, 10), i.zoneName, PEST_TYPE_LABELS[i.pestType].ar, i.severity, i.workflowStatus]),
        }),
      runXls: () =>
        exportToExcel('GOODIES-Daily-Incidents', 'Incidents', filtInc.map((i) => ({ Code: i.incidentCode, Date: i.discoveredAt, Zone: i.zoneName, Pest: i.pestType, Severity: i.severity, Status: i.workflowStatus }))),
    },
    {
      id: 'monthly_inc',
      title: '2. تقرير الإصابات الشهرية',
      count: filtInc.length,
      runPdf: () =>
        printOfficialReport({
          title: 'تقرير الإصابات الشهرية',
          referenceNo: `RPT-MINC-${new Date().getFullYear()}`,
          columns: ['الشهر', 'إجمالي البلاغات', 'مفتوحة', 'مغلقة'],
          rows: Array.from(
            filtInc.reduce((acc, i) => {
              const m = (i.discoveredAt || '').slice(0, 7) || 'غير محدد';
              const cur = acc.get(m) || { total: 0, open: 0, closed: 0 };
              cur.total++;
              if (i.workflowStatus === 'closed') cur.closed++;
              else cur.open++;
              acc.set(m, cur);
              return acc;
            }, new Map<string, { total: number; open: number; closed: number }>())
          ).map(([m, v]) => [m, v.total, v.open, v.closed]),
        }),
      runXls: () =>
        exportToExcel('GOODIES-Monthly-Incidents', 'Monthly', filtInc.map((i) => ({ Month: (i.discoveredAt || '').slice(0, 7), Code: i.incidentCode, Zone: i.zoneName, Status: i.workflowStatus }))),
    },
    {
      id: 'zone_dist',
      title: '3. توزيع الإصابات حسب المناطق',
      count: new Set(filtInc.map((i) => i.zoneName)).size,
      runPdf: () => {
        const m = new Map<string, number>();
        filtInc.forEach((i) => m.set(i.zoneName, (m.get(i.zoneName) || 0) + 1));
        printOfficialReport({
          title: 'توزيع الإصابات حسب مناطق المصنع',
          referenceNo: `RPT-ZONE-${new Date().getFullYear()}`,
          columns: ['المنطقة', 'عدد الإصابات'],
          rows: Array.from(m.entries()),
        });
      },
      runXls: () => {
        const m = new Map<string, number>();
        filtInc.forEach((i) => m.set(i.zoneName, (m.get(i.zoneName) || 0) + 1));
        exportToExcel('GOODIES-Zone-Distribution', 'Zones', Array.from(m.entries()).map(([Zone, Count]) => ({ Zone, Count })));
      },
    },
    {
      id: 'station_eff',
      title: '4. تقرير كفاءة المحطات',
      count: filtStations.length,
      runPdf: () =>
        printOfficialReport({
          title: 'تقرير كفاءة محطات المكافحة',
          referenceNo: `RPT-STEFF-${new Date().getFullYear()}`,
          columns: ['الكود', 'المنطقة', 'الحالة', 'آخر فحص', 'الإصابات'],
          rows: filtStations.map((s) => [s.stationCode, s.zoneName, STATION_STATUS_META[s.status].labelAr, s.lastInspectionDate || '—', s.incidentCount || 0]),
        }),
      runXls: () =>
        exportToExcel('GOODIES-Station-Efficiency', 'Stations', filtStations.map((s) => ({ Code: s.stationCode, Zone: s.zoneName, Status: s.status, LastCheck: s.lastInspectionDate || '' }))),
    },
    {
      id: 'visits_rpt',
      title: '5. تقرير الزيارات',
      count: filtVisits.length,
      runPdf: () =>
        printOfficialReport({
          title: 'سجل وتقرير زيارات شركة بافلي',
          referenceNo: `RPT-VIS-${new Date().getFullYear()}`,
          columns: ['رقم الزيارة', 'التاريخ', 'المهندس', 'المحطات المفحوصة', 'الحالة'],
          rows: filtVisits.map((v) => [v.visitCode, v.scheduledDate, v.engineerName || '—', (v.inspectedRecords || []).length, v.status]),
        }),
      runXls: () =>
        exportToExcel('GOODIES-Visits-Report', 'Visits', filtVisits.map((v) => ({ Code: v.visitCode, Date: v.scheduledDate, Status: v.status, Engineer: v.engineerName || '' }))),
    },
    {
      id: 'pavly_perf',
      title: '6. تقرير أداء شركة بافلي',
      count: evaluations.length,
      runPdf: () =>
        printOfficialReport({
          title: 'تقرير أداء شركة بافلي لمكافحة الآفات',
          referenceNo: `RPT-PERF-${new Date().getFullYear()}`,
          columns: ['الكود', 'الفترة', 'النوع', 'الدرجة %'],
          rows: evaluations.map((e) => [e.evalCode, e.periodLabel, e.periodType, `${e.totalScore}%`]),
        }),
      runXls: () =>
        exportToExcel('GOODIES-Pavly-Performance', 'Performance', evaluations.map((e) => ({ Code: e.evalCode, Period: e.periodLabel, Score: e.totalScore }))),
    },
    {
      id: 'legal_docs',
      title: '7. تقرير المستندات القانونية',
      count: documents.filter((d) => d.category === 'legal' || d.category === 'contract').length,
      runPdf: () => {
        const docs = documents.filter((d) => d.category === 'legal' || d.category === 'contract');
        printOfficialReport({
          title: 'تقرير المستندات القانونية والتعاقدية',
          referenceNo: `RPT-LEG-${new Date().getFullYear()}`,
          columns: ['الكود', 'اسم المستند', 'الإصدار', 'الصلاحية', 'الاعتماد'],
          rows: docs.map((d) => [d.docCode, d.title, `v${d.version}`, formatValidityStatus(d.expiryDate).label, d.reviewStatus]),
        });
      },
      runXls: () =>
        exportToExcel('GOODIES-Legal-Docs', 'Legal', documents.filter((d) => d.category === 'legal' || d.category === 'contract').map((d) => ({ Code: d.docCode, Title: d.title, Expiry: d.expiryDate || '', Status: d.reviewStatus }))),
    },
    {
      id: 'training_certs',
      title: '8. تقرير شهادات تدريب الأفراد',
      count: pavlyTeam.reduce((acc, m) => acc + (m.certificates || []).length, 0),
      runPdf: () => {
        const rows: (string | number)[][] = [];
        pavlyTeam.forEach((m) => (m.certificates || []).forEach((c) => rows.push([m.fullName, c.title, c.issuer, formatValidityStatus(c.expiryDate).label])));
        printOfficialReport({ title: 'تقرير شهادات تدريب فريق بافلي', referenceNo: `RPT-TRN-${new Date().getFullYear()}`, columns: ['الاسم', 'الشهادة', 'الجهة', 'الصلاحية'], rows });
      },
      runXls: () => {
        const rows: Record<string, unknown>[] = [];
        pavlyTeam.forEach((m) => (m.certificates || []).forEach((c) => rows.push({ Member: m.fullName, Certificate: c.title, Issuer: c.issuer, Expiry: c.expiryDate || '' })));
        exportToExcel('GOODIES-Training-Certs', 'Training', rows);
      },
    },
    {
      id: 'uninspected',
      title: '9. تقرير المحطات غير المفحوصة',
      count: filtStations.filter((s) => !s.lastInspectionDate).length,
      runPdf: () => {
        const list = filtStations.filter((s) => !s.lastInspectionDate || s.status === 'missing' || s.status === 'disabled');
        printOfficialReport({ title: 'تقرير المحطات غير المفحوصة / الموقوفة', referenceNo: `RPT-UNIN-${new Date().getFullYear()}`, columns: ['الكود', 'المنطقة', 'الحالة'], rows: list.map((s) => [s.stationCode, s.zoneName, STATION_STATUS_META[s.status].labelAr]) });
      },
      runXls: () =>
        exportToExcel('GOODIES-Uninspected-Stations', 'Uninspected', filtStations.filter((s) => !s.lastInspectionDate || s.status === 'missing').map((s) => ({ Code: s.stationCode, Zone: s.zoneName, Status: s.status }))),
    },
    {
      id: 'open_capa',
      title: '10. الإجراءات التصحيحية المفتوحة',
      count: capas.filter((c) => c.status !== 'closed').length,
      runPdf: () => {
        const list = capas.filter((c) => c.status !== 'closed');
        printOfficialReport({ title: 'تقرير الإجراءات التصحيحية المفتوحة CAPA', referenceNo: `RPT-CAPA-${new Date().getFullYear()}`, columns: ['الكود', 'المسؤول', 'الموعد النهائي', 'الحالة', 'الوصف'], rows: list.map((c) => [c.capaCode, c.responsible, c.deadline || '—', c.status, c.description]) });
      },
      runXls: () =>
        exportToExcel('GOODIES-Open-CAPA', 'CAPA', capas.filter((c) => c.status !== 'closed').map((c) => ({ Code: c.capaCode, Responsible: c.responsible, Deadline: c.deadline || '', Status: c.status }))),
    },
    {
      id: 'trends',
      title: '11. تقرير الاتجاهات والتكرار',
      count: filtInc.filter((i) => i.isRecurring).length,
      runPdf: () => {
        const list = filtInc.filter((i) => i.isRecurring);
        printOfficialReport({ title: 'تقرير الإصابات المتكررة والاتجاهات', referenceNo: `RPT-TRND-${new Date().getFullYear()}`, columns: ['الكود', 'المنطقة', 'الآفة', 'التاريخ'], rows: list.map((i) => [i.incidentCode, i.zoneName, PEST_TYPE_LABELS[i.pestType].ar, (i.discoveredAt || '').slice(0, 10)]), notes: aiTrend || undefined });
      },
      runXls: () =>
        exportToExcel('GOODIES-Recurring-Trends', 'Trends', filtInc.filter((i) => i.isRecurring).map((i) => ({ Code: i.incidentCode, Zone: i.zoneName, Pest: i.pestType }))),
    },
    {
      id: 'contractor_eval',
      title: '12. تقرير تقييم شركة مكافحة الآفات',
      count: evaluations.length,
      runPdf: () =>
        printOfficialReport({ title: 'تقييم شركة بافلي المعتمد', referenceNo: `RPT-CEV-${new Date().getFullYear()}`, columns: ['الكود', 'الفترة', 'النتيجة', 'المُقيّم'], rows: evaluations.map((e) => [e.evalCode, e.periodLabel, `${e.totalScore}%`, e.evaluatedByName || '—']) }),
      runXls: () =>
        exportToExcel('GOODIES-Contractor-Evaluation', 'Eval', evaluations.map((e) => ({ Code: e.evalCode, Period: e.periodLabel, Score: e.totalScore }))),
    },
  ];

  const runAiTrend = async () => {
    setAiBusy(true);
    try {
      const res = await generateAiSummary('trend_analysis', {
        totalStations: stations.length,
        totalIncidents: filtInc.length,
        recurringCount: filtInc.filter((i) => i.isRecurring).length,
        byZone: filtInc.reduce((acc, i) => {
          acc[i.zoneName] = (acc[i.zoneName] || 0) + 1;
          return acc;
        }, {} as Record<string, number>),
        byPest: filtInc.reduce((acc, i) => {
          acc[i.pestType] = (acc[i.pestType] || 0) + 1;
          return acc;
        }, {} as Record<string, number>),
      });
      setAiTrend(res.text);
      notify('success', 'تم تحليل الاتجاهات واكتشاف المناطق عالية الخطورة');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر التحليل');
    } finally {
      setAiBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="مركز التقارير والتحليلات"
        titleEn="Reporting & Analytics Center"
        subtitle="إصدار 12 تقريراً رسمياً بشعار GOODIES EGYPT CHTURA وترويسة معتمدة بصيغ PDF وExcel."
        action={
          <button type="button" disabled={aiBusy} onClick={runAiTrend} className={btnPrimaryCls}>
            <Sparkles className="h-4 w-4" />
            {aiBusy ? 'جاري التحليل...' : 'تحليل الاتجاهات بـ AI'}
          </button>
        }
      />

      <div className="panel-3d grid grid-cols-1 gap-3 rounded-xl p-4 sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-[#475569]">من تاريخ</label>
          <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-[#475569]">إلى تاريخ</label>
          <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className={inputCls} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-bold text-[#475569]">تصفية بالمنطقة</label>
          <input value={zoneFilter} onChange={(e) => setZoneFilter(e.target.value)} placeholder="كل المناطق..." className={inputCls} />
        </div>
      </div>

      {aiTrend && (
        <div className="panel-3d rounded-xl p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-extrabold text-[#111318]">
            <BarChart3 className="h-4 w-4" /> ملخص تحليل الاتجاهات وتكرار الإصابات (استرشادي للمراجعة البشرية)
          </div>
          <p className="text-sm leading-relaxed text-[#334155] whitespace-pre-wrap">{aiTrend}</p>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {reportCards.map((r) => (
          <div key={r.id} className="panel-3d flex flex-col justify-between rounded-xl p-5 gap-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#111318]">{r.title}</h3>
              <div className="mt-1 font-mono text-xs text-[#64748B] tabular-nums">{r.count} سجل ضمن الفلترة الحالية</div>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={r.runPdf} className={`${btnPrimaryCls} flex-1 py-2 text-xs`}>
                <Printer className="h-3.5 w-3.5" /> PDF
              </button>
              <button type="button" onClick={r.runXls} className={`${btnSecondaryCls} flex-1 py-2 text-xs`}>
                <Download className="h-3.5 w-3.5" /> Excel
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function NotificationsView() {
  const {
    notifications,
    incidents,
    documents,
    contractor,
    pavlyTeam,
    visits,
    capas,
    userProfile,
    navigate,
  } = useIpm();

  // Real-time automated compliance alerts synthesized directly from live DB state
  const autoAlerts = useMemo(() => {
    const list: { id: string; severity: 'critical' | 'high' | 'medium'; title: string; detail: string; module: 'incidents' | 'legal_docs' | 'contractor' | 'team' | 'visits' | 'capa' }[] = [];

    incidents
      .filter((i) => i.workflowStatus !== 'closed')
      .forEach((i) => {
        list.push({
          id: `auto-inc-${i.id}`,
          severity: i.severity === 'critical' ? 'critical' : 'high',
          title: `إصابة مفتوحة: ${i.incidentCode}`,
          detail: `${PEST_TYPE_LABELS[i.pestType].ar} في ${i.zoneName} (${i.isRecurring ? 'متكررة' : 'نشطة'})`,
          module: 'incidents',
        });
      });

    documents.forEach((d) => {
      if (d.reviewStatus === 'pending_review') {
        list.push({
          id: `auto-docrev-${d.id}`,
          severity: 'medium',
          title: `مستند بانتظار المراجعة: ${d.docCode}`,
          detail: d.title,
          module: 'legal_docs',
        });
      }
      const days = daysUntil(d.expiryDate);
      if (days !== null && days <= 90) {
        list.push({
          id: `auto-docexp-${d.id}`,
          severity: days <= 7 ? 'critical' : days <= 30 ? 'high' : 'medium',
          title: days < 0 ? `مستند منتهي الصلاحية: ${d.docCode}` : `مستند قارب على الانتهاء (${days} يوم): ${d.docCode}`,
          detail: d.title,
          module: 'legal_docs',
        });
      }
    });

    if (contractor?.contractEnd) {
      const days = daysUntil(contractor.contractEnd);
      if (days !== null && days <= 90) {
        list.push({
          id: 'auto-contract',
          severity: days <= 30 ? 'critical' : 'high',
          title: days < 0 ? 'انتهى عقد شركة بافلي' : `عقد شركة بافلي ينتهي خلال ${days} يوم`,
          detail: contractor.legalName,
          module: 'contractor',
        });
      }
    }

    pavlyTeam.forEach((m) => {
      if (m.approvalStatus === 'pending') {
        list.push({
          id: `auto-pm-${m.id}`,
          severity: 'medium',
          title: `عضو فريق غير معتمد: ${m.fullName}`,
          detail: 'لا يُسمح بإسناد مهام له قبل الاعتماد.',
          module: 'team',
        });
      }
      (m.certificates || []).forEach((c) => {
        const d = daysUntil(c.expiryDate);
        if (d !== null && d <= 30) {
          list.push({
            id: `auto-cert-${m.id}-${c.id}`,
            severity: d < 0 ? 'critical' : 'high',
            title: d < 0 ? `شهادة منتهية: ${m.fullName}` : `شهادة تنتهي خلال ${d} يوم: ${m.fullName}`,
            detail: c.title,
            module: 'team',
          });
        }
      });
    });

    visits
      .filter((v) => v.status === 'overdue')
      .forEach((v) => {
        list.push({
          id: `auto-vis-${v.id}`,
          severity: 'high',
          title: `زيارة متأخرة: ${v.visitCode}`,
          detail: `تاريخ مجدول: ${v.scheduledDate}`,
          module: 'visits',
        });
      });

    capas
      .filter((c) => c.status !== 'closed' && (daysUntil(c.deadline) ?? 99) < 0)
      .forEach((c) => {
        list.push({
          id: `auto-capa-${c.id}`,
          severity: 'critical',
          title: `تأخر إجراء تصحيحي: ${c.capaCode}`,
          detail: c.description,
          module: 'capa',
        });
      });

    return list;
  }, [incidents, documents, contractor, pavlyTeam, visits, capas]);

  const markRead = async (notifId: string) => {
    if (!userProfile) return;
    await updateDoc(doc(db, 'notifications', notifId), {
      readByUids: arrayUnion(userProfile.uid),
    });
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="مركز التنبيهات والإشعارات"
        titleEn="Notifications & Compliance Alerts"
        subtitle="رصد تلقائي للإصابات المفتوحة، انتهاء التراخيص والعقود والشهادات (90/60/30/7 يوم)، والزيارات أو الإجراءات المتأخرة."
      />

      <div className="space-y-3">
        <h2 className="text-sm font-extrabold text-[#111318]">التنبيهات التلقائية النشطة ({autoAlerts.length})</h2>
        {autoAlerts.length === 0 ? (
          <div className="panel-3d rounded-xl p-6 text-center text-sm text-[#15803D] font-bold">
            ممتاز! لا توجد تنبيهات مخاطر أو مستندات منتهية حالياً.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {autoAlerts.map((a) => (
              <div
                key={a.id}
                className="panel-3d flex items-start justify-between gap-3 rounded-xl p-4"
              >
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    className={`mt-0.5 h-5 w-5 shrink-0 ${a.severity === 'critical' ? 'text-[#991B1B]' : a.severity === 'high' ? 'text-[#DC2626]' : 'text-[#D97706]'}`}
                  />
                  <div>
                    <div className="text-sm font-bold text-[#111318]">{a.title}</div>
                    <div className="mt-0.5 text-xs text-[#475569]">{a.detail}</div>
                  </div>
                </div>
                <button type="button" onClick={() => navigate(a.module)} className={btnSecondaryCls}>
                  فتح
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="space-y-3 pt-4">
        <h2 className="text-sm font-extrabold text-[#111318]">سجل الإشعارات المسجلة ({notifications.length})</h2>
        {notifications.length === 0 ? (
          <div className="panel-3d rounded-xl p-6 text-center text-xs text-[#64748B]">
            <Bell className="mx-auto mb-2 h-6 w-6" /> لا توجد إشعارات مسجلة بعد.
          </div>
        ) : (
          <div className="space-y-2">
            {notifications.map((n) => {
              const isRead = userProfile ? (n.readByUids || []).includes(userProfile.uid) : false;
              return (
                <div key={n.id} className={`panel-3d flex items-center justify-between gap-3 rounded-xl px-4 py-3 ${isRead ? 'opacity-65' : ''}`}>
                  <div>
                    <div className="text-sm font-bold text-[#111318]">{n.title}</div>
                    <div className="text-xs text-[#475569]">{n.message}</div>
                  </div>
                  {!isRead && (
                    <button type="button" onClick={() => markRead(n.id)} className={btnSecondaryCls}>
                      <Check className="h-3.5 w-3.5" /> تمت القراءة
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
