import React, { Component, useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Building2,
  ClipboardCheck,
  FileText,
  HardHat,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  Moon,
  Scale,
  ScanLine,
  Search,
  Settings,
  ShieldAlert,
  Sun,
  TrendingUp,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { IpmProvider, useIpm } from './contexts/IpmContext';
import { LoginScreen } from './components/LoginScreen';
import { DashboardView } from './components/DashboardView';
import { MapsView } from './components/MapsView';
import { StationsView } from './components/StationsView';
import { TrapScannerView } from './components/TrapScannerView';
import { IncidentsView } from './components/IncidentsView';
import { ContractorView, PavlyTeamView } from './components/ContractorTeamView';
import { QualityEngineersView, VisitsView } from './components/EngineersVisitsView';
import { DocumentsView } from './components/DocumentsView';
import { CapaView, EvaluationsView } from './components/CapaEvaluationsView';
import { NotificationsView, ReportsView } from './components/ReportsNotificationsView';
import { SettingsView } from './components/SettingsView';
import { ToastContainer } from './components/shared/UiKit';
import { ROLE_LABELS, type ModuleKey } from './types/ipm';

class ErrorBoundary extends Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-[#F2F3F5] p-6">
          <div className="panel-3d max-w-md rounded-2xl p-6 text-center space-y-3">
            <h1 className="text-lg font-extrabold text-[#111318]">حدث خطأ غير متوقع في الواجهة</h1>
            <p className="text-xs text-[#64748B] font-mono break-all" dir="ltr">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="rounded-lg bg-[#111318] px-4 py-2 text-xs font-bold text-white"
            >
              إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

const NAV_ITEMS: { key: ModuleKey; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'dashboard', label: 'لوحة القيادة الرئيسية', icon: LayoutDashboard },
  { key: 'maps', label: 'خرائط المصنع التفاعلية', icon: Map },
  { key: 'stations', label: 'إدارة المحطات و QR', icon: Activity },
  { key: 'trap_scanner', label: 'ماسح المصائد الذكي (AI)', icon: ScanLine },
  { key: 'incidents', label: 'رصد الإصابات', icon: ShieldAlert },
  { key: 'contractor', label: 'شركة بافلي', icon: Building2 },
  { key: 'team', label: 'فريق بافلي والتدريب', icon: HardHat },
  { key: 'engineers', label: 'مهندسو الجودة', icon: UserCheck },
  { key: 'visits', label: 'الزيارات والتقارير', icon: ClipboardCheck },
  { key: 'legal_docs', label: 'العقود والقانونية', icon: Scale },
  { key: 'technical_docs', label: 'الوثائق الفنية', icon: FileText },
  { key: 'capa', label: 'الإجراءات التصحيحية', icon: Wrench },
  { key: 'evaluations', label: 'تقييم أداء بافلي', icon: TrendingUp },
  { key: 'reports', label: 'التقارير والتحليلات', icon: BarChart3 },
  { key: 'notifications', label: 'التنبيهات والإشعارات', icon: Bell },
  { key: 'settings', label: 'إعدادات النظام', icon: Settings },
];

function AppShell() {
  const {
    authReady,
    firebaseUser,
    userProfile,
    activeModule,
    navigate,
    logout,
    unreadNotificationsCount,
    stations,
    incidents,
    documents,
    setFocusedStationId,
  } = useIpm();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = window.localStorage.getItem('goodies-ipm-theme');
      if (saved === 'dark' || saved === 'light') return saved;
    } catch {
      // ignore storage errors
    }
    return 'light';
  });

  useEffect(() => {
    const isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem('goodies-ipm-theme', theme);
    } catch {
      // ignore storage errors
    }
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#060709] text-white">
        <div className="text-center space-y-4">
          <div className="mx-auto flex h-32 w-32 items-center justify-center rounded-full p-1 bg-gradient-to-b from-[#E7C666]/60 to-[#9C7622]/25 shadow-[0_0_50px_-8px_rgba(212,175,55,0.4)]">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
              alt="GOODIES EGYPT CHTURA — Pest Control"
              className="h-full w-full rounded-full object-cover"
            />
          </div>
          <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-[#D4AF37]/25 border-t-[#D4AF37]" />
          <div className="text-sm font-semibold text-[#E2E8F0]">جاري تجهيز نظام GOODIES IPM...</div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !userProfile) {
    return <LoginScreen />;
  }

  // Global quick search across stations, incidents, documents
  const q = searchTerm.trim().toLowerCase();
  const searchResults = q
    ? [
        ...stations
          .filter((s) => s.stationCode.toLowerCase().includes(q) || s.zoneName.toLowerCase().includes(q))
          .slice(0, 4)
          .map((s) => ({
            id: `s-${s.id}`,
            title: `محطة ${s.stationCode}`,
            sub: s.zoneName,
            onClick: () => {
              setFocusedStationId(s.id);
              navigate('maps');
              setSearchOpen(false);
              setSearchTerm('');
            },
          })),
        ...incidents
          .filter((i) => i.incidentCode.toLowerCase().includes(q) || i.zoneName.toLowerCase().includes(q))
          .slice(0, 4)
          .map((i) => ({
            id: `i-${i.id}`,
            title: `بلاغ ${i.incidentCode}`,
            sub: i.zoneName,
            onClick: () => {
              navigate('incidents');
              setSearchOpen(false);
              setSearchTerm('');
            },
          })),
        ...documents
          .filter((d) => d.title.toLowerCase().includes(q) || d.docCode.toLowerCase().includes(q))
          .slice(0, 4)
          .map((d) => ({
            id: `d-${d.id}`,
            title: `${d.docCode} — ${d.title}`,
            sub: d.category,
            onClick: () => {
              navigate(d.category === 'legal' || d.category === 'contract' ? 'legal_docs' : 'technical_docs');
              setSearchOpen(false);
              setSearchTerm('');
            },
          })),
      ]
    : [];

  const renderModule = () => {
    switch (activeModule) {
      case 'dashboard': return <DashboardView />;
      case 'maps': return <MapsView />;
      case 'stations': return <StationsView />;
      case 'trap_scanner': return <TrapScannerView />;
      case 'incidents': return <IncidentsView />;
      case 'contractor': return <ContractorView />;
      case 'team': return <PavlyTeamView />;
      case 'engineers': return <QualityEngineersView />;
      case 'visits': return <VisitsView />;
      case 'legal_docs': return <DocumentsView mode="legal" />;
      case 'technical_docs': return <DocumentsView mode="technical" />;
      case 'capa': return <CapaView />;
      case 'evaluations': return <EvaluationsView />;
      case 'reports': return <ReportsView />;
      case 'notifications': return <NotificationsView />;
      case 'settings': return <SettingsView />;
      default: return <DashboardView />;
    }
  };

  return (
    <div className="min-h-screen bg-[#F2F3F5] flex">
      {/* Desktop Obsidian Sidebar */}
      <aside className="hidden lg:flex lg:w-[264px] lg:flex-col lg:shrink-0 metallic-surface text-white border-l border-white/10 no-print sticky top-0 h-screen">
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
          <img
            src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
            alt="GOODIES Pest Control"
            className="h-12 w-12 rounded-full border border-[#D4AF37]/50 object-cover shrink-0 shadow-[0_0_16px_rgba(212,175,55,0.22)]"
          />
          <div className="min-w-0">
            <div className="font-display text-sm font-extrabold tracking-wide text-white truncate" dir="ltr">
              GOODIES IPM
            </div>
            <div className="text-[11px] text-[#E5C76B]/90 truncate">Egypt Chtura</div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeModule === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`group flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                  active
                    ? 'bg-gradient-to-l from-white to-[#ECEEF2] text-[#111318] font-bold shadow-md'
                    : 'text-[#CBD5E1] hover:bg-white/10 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <span className={`sidebar-icon-3d ${active ? 'sidebar-icon-3d-active' : ''}`}>
                    <Icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="truncate">{item.label}</span>
                </span>
                {item.key === 'notifications' && unreadNotificationsCount > 0 && (
                  <span className={`font-mono text-[10px] font-bold ${active ? 'text-[#DC2626]' : 'text-[#FCA5A5]'}`}>
                    {unreadNotificationsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3 space-y-2">
          <div className="px-2 text-[11px]">
            <div className="font-bold text-white truncate">{userProfile.displayName}</div>
            <div className="text-[#94A3B8] truncate">{ROLE_LABELS[userProfile.role]}</div>
          </div>
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-[#E2E8F0] hover:bg-white/15"
          >
            <LogOut className="h-3.5 w-3.5" /> تسجيل الخروج
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden bg-black/60 backdrop-blur-xs" onClick={() => setMobileMenuOpen(false)}>
          <aside className="w-[270px] max-w-[85vw] metallic-surface text-white h-full flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
              <div className="flex items-center gap-2.5">
                <img
                  src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
                  alt="GOODIES Pest Control"
                  className="h-9 w-9 rounded-full border border-[#D4AF37]/50 object-cover shrink-0"
                />
                <span className="font-display text-sm font-extrabold" dir="ltr">GOODIES IPM</span>
              </div>
              <button type="button" onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-white/80 hover:text-white">
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-0.5">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeModule === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      navigate(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold ${
                      active ? 'bg-white text-[#111318] font-bold shadow-md' : 'text-[#CBD5E1] hover:bg-white/10'
                    }`}
                  >
                    <span className={`sidebar-icon-3d ${active ? 'sidebar-icon-3d-active' : ''}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-white/10 p-3 space-y-2">
              <button
                type="button"
                onClick={toggleTheme}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-[#FDE68A]"
              >
                {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {theme === 'dark' ? 'التحويل إلى الوضع النهاري' : 'التحويل إلى الوضع الليلي'}
              </button>
              <button type="button" onClick={logout} className="flex w-full items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-white">
                <LogOut className="h-4 w-4" /> تسجيل الخروج
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[#D8DCE3] bg-white/95 px-4 py-3 backdrop-blur-xs md:px-6 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#CFD4DD] text-[#111318] lg:hidden shrink-0"
              aria-label="القائمة"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="relative flex-1 min-w-[160px] max-w-md">
              <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
              <input
                value={searchTerm}
                onFocus={() => setSearchOpen(true)}
                onBlur={() => setTimeout(() => setSearchOpen(false), 180)}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setSearchOpen(true);
                }}
                placeholder="بحث شامل: محطة، بلاغ، مستند..."
                className="w-full rounded-lg border border-[#CFD4DD] bg-[#F8F9FB] py-2 pr-9 pl-3 text-xs text-[#111318] outline-none focus:border-[#111318] focus:bg-white"
              />
              {searchOpen && searchResults.length > 0 && (
                <div className="absolute right-0 top-11 z-40 w-full rounded-xl border border-[#D4D8E0] bg-white shadow-xl divide-y divide-[#ECEEF2]">
                  {searchResults.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onMouseDown={r.onClick}
                      className="flex w-full items-center justify-between px-3 py-2 text-right text-xs hover:bg-[#F3F4F6]"
                    >
                      <span className="font-bold text-[#111318] truncate">{r.title}</span>
                      <span className="text-[#64748B] shrink-0 mr-2">{r.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#CFD4DD] bg-white px-2.5 sm:px-3 text-xs font-bold text-[#111318] shadow-xs transition-all hover:border-[#D4AF37] hover:text-[#B48A28] whitespace-nowrap"
              aria-label={theme === 'dark' ? 'التحويل إلى الوضع النهاري' : 'التحويل إلى الوضع الليلي'}
              title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'}
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-4 w-4 text-[#F59E0B]" />
                  <span className="hidden sm:inline">نهاري</span>
                </>
              ) : (
                <>
                  <Moon className="h-4 w-4 text-[#1E293B]" />
                  <span className="hidden sm:inline">ليلي</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('notifications')}
              className="relative inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#CFD4DD] bg-white text-[#111318] hover:bg-[#111318] hover:text-white transition-colors"
              aria-label="التنبيهات"
            >
              <Bell className="h-4 w-4" />
              {unreadNotificationsCount > 0 && (
                <span className="absolute -top-1 -left-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#DC2626] px-1 font-mono text-[10px] font-bold text-white">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => navigate('settings')}
              className="hidden sm:inline-flex items-center gap-2 rounded-lg border border-[#CFD4DD] bg-[#F8F9FB] px-3 py-1.5 text-xs font-bold text-[#111318] hover:bg-[#ECEEF2] whitespace-nowrap"
            >
              <span className="truncate max-w-[140px]">{userProfile.displayName}</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 md:p-6">
          {renderModule()}
        </main>
      </div>
      <ToastContainer />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <IpmProvider>
        <AppShell />
      </IpmProvider>
    </ErrorBoundary>
  );
}
