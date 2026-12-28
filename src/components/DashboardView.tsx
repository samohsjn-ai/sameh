import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  Database,
  FileText,
  FolderCog,
  HardHat,
  Map as MapIcon,
  Scale,
  ScanLine,
  Settings,
  ShieldAlert,
  TrendingUp,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useIpm } from '../contexts/IpmContext';
import {
  PEST_TYPE_LABELS,
  STATION_STATUS_META,
  canManageSystem,
  daysUntil,
  type ModuleKey,
} from '../types/ipm';
import { seedStarterWorkspace } from '../services/db';

interface FolderDef {
  key: ModuleKey;
  titleAr: string;
  titleEn: string;
  icon: React.ComponentType<{ className?: string }>;
  accent: 'gold' | 'crimson' | 'sky' | 'emerald' | 'amber' | 'indigo' | 'slate';
  count?: number;
  alertCount?: number;
}

const CHART_COLORS = ['#111318', '#4B5563', '#64748B', '#D97706', '#DC2626', '#0284C7'];

export function DashboardView() {
  const {
    maps,
    stations,
    trapScans,
    incidents,
    visits,
    pavlyTeam,
    documents,
    capas,
    evaluations,
    notifications,
    navigate,
    userProfile,
    isDatabaseEmpty,
    notify,
    unreadNotificationsCount,
  } = useIpm();
  const [seeding, setSeeding] = useState(false);

  const metrics = useMemo(() => {
    const rodent = stations.filter((s) => s.category === 'rodent').length;
    const flying = stations.filter((s) => s.category === 'flying').length;
    const crawling = stations.filter((s) => s.category === 'crawling').length;

    const openInc = incidents.filter((i) => i.workflowStatus !== 'closed').length;
    const closedInc = incidents.filter((i) => i.workflowStatus === 'closed').length;
    const recurringInc = incidents.filter((i) => i.isRecurring).length;

    const completedVisits = visits.filter((v) => v.status === 'completed').length;
    const scheduledVisits = visits.filter((v) => v.status === 'scheduled' || v.status === 'in_progress').length;
    const overdueVisits = visits.filter((v) => v.status === 'overdue').length;

    const approvedMembers = pavlyTeam.filter((m) => m.approvalStatus === 'approved').length;

    let validCerts = 0;
    let expiredCerts = 0;
    pavlyTeam.forEach((m) => {
      (m.certificates || []).forEach((c) => {
        const d = daysUntil(c.expiryDate);
        if (d !== null && d < 0) expiredCerts++;
        else validCerts++;
      });
    });

    const legalDocs = documents.filter((d) => d.category === 'legal' || d.category === 'contract');
    let validLegal = 0;
    let expiredLegal = 0;
    legalDocs.forEach((d) => {
      const days = daysUntil(d.expiryDate);
      if (days !== null && days < 0) expiredLegal++;
      else validLegal++;
    });

    const activeStations = stations.filter((s) => s.status === 'active').length;
    const stationRate = stations.length > 0 ? Math.round((activeStations / stations.length) * 100) : 0;
    const visitTotal = completedVisits + overdueVisits;
    const visitRate = visitTotal > 0 ? Math.round((completedVisits / visitTotal) * 100) : 100;
    const compliance =
      stations.length === 0 && visits.length === 0
        ? 0
        : Math.round(stationRate * 0.6 + visitRate * 0.4);

    return {
      totalStations: stations.length,
      rodent,
      flying,
      crawling,
      totalIncidents: incidents.length,
      openInc,
      closedInc,
      recurringInc,
      completedVisits,
      scheduledVisits,
      overdueVisits,
      approvedMembers,
      validCerts,
      expiredCerts,
      validLegal,
      expiredLegal,
      compliance,
      openCapas: capas.filter((c) => c.status !== 'closed').length,
      recurrenceRate: incidents.length > 0 ? Math.round((recurringInc / incidents.length) * 100) : 0,
    };
  }, [stations, incidents, visits, pavlyTeam, documents, capas]);

  // Chart data derived purely from live Firestore records
  const incidentsByMonth = useMemo(() => {
    const map = new Map<string, { month: string; open: number; closed: number; total: number }>();
    incidents.forEach((inc) => {
      const key = (inc.discoveredAt || '').slice(0, 7) || 'غير محدد';
      const entry = map.get(key) || { month: key, open: 0, closed: 0, total: 0 };
      entry.total += 1;
      if (inc.workflowStatus === 'closed') entry.closed += 1;
      else entry.open += 1;
      map.set(key, entry);
    });
    return Array.from(map.values()).sort((a, b) => a.month.localeCompare(b.month));
  }, [incidents]);

  const incidentsByZone = useMemo(() => {
    const map = new Map<string, number>();
    incidents.forEach((inc) => {
      const z = inc.zoneName || 'غير محدد';
      map.set(z, (map.get(z) || 0) + 1);
    });
    return Array.from(map.entries())
      .map(([zone, count]) => ({ zone, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);
  }, [incidents]);

  const incidentsByPest = useMemo(() => {
    const map = new Map<string, number>();
    incidents.forEach((inc) => {
      const label = PEST_TYPE_LABELS[inc.pestType]?.ar || inc.pestType;
      map.set(label, (map.get(label) || 0) + 1);
    });
    return Array.from(map.entries()).map(([name, value]) => ({ name, value }));
  }, [incidents]);

  const stationStatusData = useMemo(() => {
    return (Object.keys(STATION_STATUS_META) as (keyof typeof STATION_STATUS_META)[]).map((st) => ({
      name: STATION_STATUS_META[st].labelAr,
      count: stations.filter((s) => s.status === st).length,
      color: STATION_STATUS_META[st].color,
    }));
  }, [stations]);

  const visitPerformanceData = useMemo(() => {
    return [
      { name: 'منفذة', count: metrics.completedVisits, color: '#16A34A' },
      { name: 'مجدولة', count: metrics.scheduledVisits, color: '#0284C7' },
      { name: 'متأخرة', count: metrics.overdueVisits, color: '#DC2626' },
    ];
  }, [metrics]);

  const periodComparisonData = useMemo(() => {
    const now = new Date();
    const curMonth = now.toISOString().slice(0, 7);
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevMonth = prevDate.toISOString().slice(0, 7);
    const countFor = (m: string) => ({
      month: m,
      incidents: incidents.filter((i) => (i.discoveredAt || '').startsWith(m)).length,
      closed: incidents.filter((i) => (i.discoveredAt || '').startsWith(m) && i.workflowStatus === 'closed').length,
      visits: visits.filter((v) => (v.scheduledDate || '').startsWith(m) && v.status === 'completed').length,
    });
    return [countFor(prevMonth), countFor(curMonth)];
  }, [incidents, visits]);

  const folders: FolderDef[] = [
    { key: 'maps', titleAr: 'خرائط المصنع التفاعلية', titleEn: 'Interactive Factory Maps', icon: MapIcon, accent: 'sky', count: maps.length },
    { key: 'stations', titleAr: 'إدارة محطات المكافحة', titleEn: 'Pest Stations Management', icon: Activity, accent: 'emerald', count: stations.length },
    { key: 'trap_scanner', titleAr: 'ماسح المصائد الذكي AI', titleEn: 'AI Vision & OCR Trap Scanner', icon: ScanLine, accent: 'gold', count: trapScans.length, alertCount: trapScans.filter((s) => s.reviewStatus === 'pending_review').length },
    { key: 'incidents', titleAr: 'رصد وإدارة الإصابات', titleEn: 'Pest Infestation Monitoring', icon: ShieldAlert, accent: 'crimson', count: incidents.length, alertCount: metrics.openInc },
    { key: 'contractor', titleAr: 'إدارة شركة بافلي', titleEn: 'Pavly Contractor Management', icon: Building2, accent: 'gold' },
    { key: 'team', titleAr: 'فريق بافلي والتدريب', titleEn: 'Pavly Team & Training', icon: HardHat, accent: 'amber', count: pavlyTeam.length, alertCount: metrics.expiredCerts },
    { key: 'engineers', titleAr: 'مهندسو الجودة', titleEn: 'Quality Engineers', icon: UserCheck, accent: 'indigo' },
    { key: 'visits', titleAr: 'إدارة ومتابعة الزيارات', titleEn: 'Visit Management', icon: ClipboardCheck, accent: 'emerald', count: visits.length, alertCount: metrics.overdueVisits },
    { key: 'legal_docs', titleAr: 'العقود والمستندات القانونية', titleEn: 'Legal & Contract Documents', icon: Scale, accent: 'gold', count: documents.filter((d) => d.category === 'legal' || d.category === 'contract').length, alertCount: metrics.expiredLegal },
    { key: 'technical_docs', titleAr: 'الوثائق الفنية والتقارير', titleEn: 'Technical Documents', icon: FileText, accent: 'slate', count: documents.filter((d) => d.category === 'technical' || d.category === 'reports' || d.category === 'training').length },
    { key: 'capa', titleAr: 'الإجراءات التصحيحية CAPA', titleEn: 'Corrective Actions – CAPA', icon: Wrench, accent: 'amber', count: capas.length, alertCount: metrics.openCapas },
    { key: 'evaluations', titleAr: 'تقييم أداء شركة بافلي', titleEn: 'Contractor Performance', icon: TrendingUp, accent: 'sky', count: evaluations.length },
    { key: 'reports', titleAr: 'التقارير والتحليلات', titleEn: 'Reports & Analytics', icon: BarChart3, accent: 'indigo' },
    { key: 'notifications', titleAr: 'التنبيهات والإشعارات', titleEn: 'Notifications', icon: Bell, accent: 'crimson', count: notifications.length, alertCount: unreadNotificationsCount },
    { key: 'settings', titleAr: 'إعدادات النظام والصلاحيات', titleEn: 'System Settings', icon: Settings, accent: 'slate' },
  ];

  const handleSeed = async () => {
    if (!userProfile) return;
    setSeeding(true);
    try {
      await seedStarterWorkspace(userProfile);
      notify('success', 'تم تهيئة بيانات المصنع الأولية (وضع تجريبي) بنجاح');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر تحميل البيانات الأولية');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      {/* Executive Obsidian Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#0F1218] text-white shadow-xl border border-white/10">
        <img
          src="/src/assets/images/goodies_hero_facility_1798457154966.jpg"
          alt="GOODIES EGYPT CHTURA"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover opacity-25"
        />
        <div className="relative z-10 flex flex-col gap-6 p-6 md:flex-row md:items-center md:justify-between md:p-8">
          <div className="flex flex-col sm:flex-row sm:items-center gap-5 max-w-3xl">
            <div className="shrink-0 self-start sm:self-center rounded-full p-1 bg-gradient-to-b from-[#E7C666]/65 via-[#9C7622]/25 to-[#E7C666]/55 shadow-[0_0_40px_-6px_rgba(212,175,55,0.45)]">
              <img
                src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
                alt="GOODIES EGYPT CHTURA — Pest Control"
                className="h-24 w-24 md:h-28 md:w-28 rounded-full object-cover"
              />
            </div>
            <div>
              <div className="text-xs font-semibold text-[#E5C76B]" dir="ltr">
                GOODIES EGYPT CHTURA · INTEGRATED PEST MANAGEMENT
              </div>
              <h1 className="mt-2 text-2xl font-extrabold leading-snug md:text-3xl">
                لوحة القيادة التنفيذية لنظام مكافحة الآفات
              </h1>
              <p className="mt-2 text-sm text-[#CBD5E1]">
                مؤشرات مباشرة ومربوطة بقاعدة البيانات المركزية لتغطية المحطات، الإصابات، الزيارات، الوثائق القانونية، وأداء شركة بافلي.
              </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => navigate('maps')}
                className="inline-flex items-center gap-2 rounded-lg bg-white px-4 py-2.5 text-sm font-bold text-[#111318] transition-transform hover:scale-[1.02]"
              >
                <MapIcon className="h-4 w-4" />
                فتح خرائط المصنع التفاعلية
              </button>
              <button
                type="button"
                onClick={() => navigate('incidents')}
                className="inline-flex items-center gap-2 rounded-lg border border-white/25 bg-white/10 px-4 py-2.5 text-sm font-bold text-white backdrop-blur-xs transition-colors hover:bg-white/20"
              >
                <AlertTriangle className="h-4 w-4" />
                تسجيل إصابة جديدة
              </button>
            </div>
            </div>
          </div>

          <div className="shrink-0 rounded-xl border border-white/15 bg-black/45 px-6 py-4 backdrop-blur-sm text-center">
            <div className="text-xs text-[#CBD5E1]">نسبة الالتزام ببرنامج المكافحة</div>
            <div className="mt-1 font-mono text-4xl font-bold tabular-nums text-white">
              {metrics.compliance}%
            </div>
            <div className="mt-1 text-[11px] text-[#94A3B8]">
              {metrics.totalStations} محطة · {metrics.completedVisits} زيارة منفذة
            </div>
          </div>
        </div>
      </section>

      {/* Optional Empty DB Starter Prompt */}
      {isDatabaseEmpty && (
        <section className="panel-3d flex flex-col items-start justify-between gap-4 rounded-xl p-5 md:flex-row md:items-center">
          <div className="flex items-start gap-3">
            <div className="icon-cube-3d flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-extrabold text-[#111318]">قاعدة البيانات جاهزة وبدون سجلات حالياً</h2>
              <p className="mt-0.5 text-xs text-[#4B5563]">
                يمكنك البدء بإدخال بيانات المصنع الفعلية مباشرة، أو تحميل بيانات تهيئة أولية تجريبية منفصلة لاستكشاف الخرائط التفاعلية والمحطات فوراً.
              </p>
            </div>
          </div>
          {canManageSystem(userProfile?.role) && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeed}
              className="inline-flex shrink-0 items-center gap-2 rounded-lg bg-[#111318] px-4 py-2.5 text-xs font-bold text-white transition-colors hover:bg-[#232732] disabled:opacity-50"
            >
              <FolderCog className="h-4 w-4" />
              {seeding ? 'جاري التهيئة...' : 'تحميل بيانات تهيئة أولية (تجريبي)'}
            </button>
          )}
        </section>
      )}

      {/* Main Live KPI Grid */}
      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#111318]">المؤشرات الرئيسية المباشرة</h2>
          <span className="text-xs text-[#64748B]">تتحدث تلقائياً من قاعدة البيانات</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {[
            { label: 'إجمالي محطات المكافحة', val: metrics.totalStations, sub: `قوارض ${metrics.rodent} · طائرة ${metrics.flying} · زاحفة ${metrics.crawling}`, tone: 'text-[#111318]' },
            { label: 'محطات القوارض', val: metrics.rodent, sub: 'Rodent Stations', tone: 'text-[#1F2937]' },
            { label: 'مصائد الحشرات الطائرة', val: metrics.flying, sub: 'ILTs & Flying', tone: 'text-[#0369A1]' },
            { label: 'محطات الحشرات الزاحفة', val: metrics.crawling, sub: 'Crawling Points', tone: 'text-[#B45309]' },
            { label: 'الإصابات المسجلة', val: metrics.totalIncidents, sub: `مفتوحة ${metrics.openInc} · مغلقة ${metrics.closedInc}`, tone: metrics.openInc > 0 ? 'text-[#DC2626]' : 'text-[#111318]' },
            { label: 'الإصابات المتكررة', val: metrics.recurringInc, sub: `معدل التكرار ${metrics.recurrenceRate}%`, tone: metrics.recurringInc > 0 ? 'text-[#B45309]' : 'text-[#111318]' },
            { label: 'الزيارات المنفذة / المجدولة', val: `${metrics.completedVisits} / ${metrics.scheduledVisits}`, sub: `متأخرة: ${metrics.overdueVisits}`, tone: metrics.overdueVisits > 0 ? 'text-[#DC2626]' : 'text-[#15803D]' },
            { label: 'أفراد بافلي المعتمدين', val: metrics.approvedMembers, sub: `من إجمالي ${pavlyTeam.length} فني`, tone: 'text-[#111318]' },
            { label: 'الشهادات التدريبية', val: metrics.validCerts, sub: `سارية · منتهية: ${metrics.expiredCerts}`, tone: metrics.expiredCerts > 0 ? 'text-[#DC2626]' : 'text-[#15803D]' },
            { label: 'المستندات القانونية والعقود', val: metrics.validLegal, sub: `سارية · منتهية: ${metrics.expiredLegal}`, tone: metrics.expiredLegal > 0 ? 'text-[#DC2626]' : 'text-[#15803D]' },
          ].map((k) => (
            <div key={k.label} className="kpi-3d rounded-xl p-4">
              <div className="text-xs font-semibold text-[#64748B] truncate">{k.label}</div>
              <div className={`mt-2 font-mono text-2xl font-bold tabular-nums ${k.tone}`}>{k.val}</div>
              <div className="mt-1 text-[11px] text-[#64748B] truncate">{k.sub}</div>
            </div>
          ))}
        </div>
      </section>

      {/* 14 Uniform 3D Metallic Folders */}
      <section className="perspective-stage">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-extrabold text-[#111318]">الأقسام الرئيسية للنظام (15 مجلد تشغيلي)</h2>
          <span className="text-xs text-[#64748B]">اضغط على أي مجلد للدخول</span>
        </div>
        <div className="grid grid-cols-1 gap-x-5 gap-y-7 pt-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {folders.map((folder) => {
            const Icon = folder.icon;
            return (
              <button
                key={folder.key}
                type="button"
                onClick={() => navigate(folder.key)}
                className="group folder-3d flex h-[164px] w-full flex-col justify-between rounded-2xl p-4 text-right focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div
                    data-accent={folder.accent}
                    className="icon-cube-3d flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-white"
                  >
                    <Icon className="h-7 w-7 stroke-[2.2]" />
                  </div>
                  <div className="flex flex-col items-end gap-1 font-mono text-[11px] tabular-nums">
                    {typeof folder.count === 'number' && (
                      <span className="font-bold text-[#111318]">{folder.count} سجل</span>
                    )}
                    {typeof folder.alertCount === 'number' && folder.alertCount > 0 && (
                      <span className="font-bold text-[#DC2626]">{folder.alertCount} تنبيه</span>
                    )}
                  </div>
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold text-[#111318] truncate">{folder.titleAr}</div>
                  <div className="mt-0.5 font-display text-[11px] font-semibold text-[#64748B] truncate" dir="ltr">
                    {folder.titleEn}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Interactive Analytics Charts */}
      <section className="space-y-4">
        <h2 className="text-base font-extrabold text-[#111318]">التحليلات والرسوم البيانية التفاعلية</h2>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Monthly Incidents */}
          <div className="panel-3d rounded-xl p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111318]">معدلات الإصابات شهرياً</h3>
            <div className="h-64 w-full">
              {incidentsByMonth.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#64748B]">لا توجد إصابات مسجلة لعرض الاتجاه الشهري</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={incidentsByMonth}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line type="monotone" dataKey="total" name="إجمالي" stroke="#111318" strokeWidth={2.5} />
                    <Line type="monotone" dataKey="open" name="مفتوحة" stroke="#DC2626" strokeWidth={2} />
                    <Line type="monotone" dataKey="closed" name="مغلقة" stroke="#16A34A" strokeWidth={2} />
                  </LineChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Incidents by Zone */}
          <div className="panel-3d rounded-xl p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111318]">توزيع الإصابات حسب مناطق المصنع</h3>
            <div className="h-64 w-full">
              {incidentsByZone.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#64748B]">لا توجد إصابات مسجلة حسب المناطق</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={incidentsByZone}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis dataKey="zone" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="عدد الإصابات" fill="#1F2937" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Incidents by Pest Type */}
          <div className="panel-3d rounded-xl p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111318]">توزيع الإصابات حسب نوع الآفة</h3>
            <div className="h-64 w-full">
              {incidentsByPest.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#64748B]">لا توجد بيانات إصابات للعرض</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={incidentsByPest} dataKey="value" nameKey="name" cx="50%" cy="50%" innerRadius={52} outerRadius={86} label>
                      {incidentsByPest.map((entry, idx) => (
                        <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Station Efficiency & Status */}
          <div className="panel-3d rounded-xl p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111318]">كفاءة وحالة محطات المكافحة</h3>
            <div className="h-64 w-full">
              {stations.length === 0 ? (
                <div className="flex h-full items-center justify-center text-xs text-[#64748B]">أضف محطات لعرض توزيع الكفاءة والحالة</div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={stationStatusData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="count" name="عدد المحطات" radius={[4, 4, 0, 0]}>
                      {stationStatusData.map((entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </div>

          {/* Pavly Visit Execution */}
          <div className="panel-3d rounded-xl p-5">
            <h3 className="mb-3 text-sm font-bold text-[#111318]">أداء شركة بافلي في تنفيذ الزيارات</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={visitPerformanceData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                  <YAxis type="category" dataKey="name" width={70} tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Bar dataKey="count" name="عدد الزيارات" radius={[0, 4, 4, 0]}>
                    {visitPerformanceData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Period Comparison */}
          <div className="panel-3d rounded-xl p-5">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#111318]">مقارنة الإصابات والزيارات بين الفترات</h3>
              <span className="font-mono text-xs font-bold text-[#B45309]">معدل التكرار: {metrics.recurrenceRate}%</span>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={periodComparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E5E7EB" />
                  <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="incidents" name="إصابات مسجلة" fill="#DC2626" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="closed" name="إصابات مغلقة" fill="#16A34A" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="visits" name="زيارات منفذة" fill="#111318" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>

      {/* Subtle brand footer */}
      <footer className="border-t border-[#D8DCE3] pt-4 text-center text-xs text-[#64748B]">
        GOODIES EGYPT CHTURA · Integrated Pest Control Management System (IPM)
      </footer>
    </div>
  );
}
