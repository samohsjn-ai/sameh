import { ShieldCheck, Lock, Map, ClipboardCheck, FileCheck2 } from 'lucide-react';
import { useIpm } from '../contexts/IpmContext';

export function LoginScreen() {
  const { loginWithGoogle, authError } = useIpm();

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#0E1014] text-white flex flex-col lg:flex-row">
      {/* Left Brand Showcase Panel */}
      <div className="relative flex-1 min-h-[340px] lg:min-h-screen overflow-hidden bg-[#060709] flex flex-col items-center justify-center p-8 lg:p-14">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at center, rgba(212,175,55,0.22) 0%, rgba(14,16,20,0.92) 48%, #060709 100%)',
          }}
        />
        <div className="relative z-10 flex flex-col items-center text-center max-w-xl">
          <div className="relative mb-6 rounded-full p-1.5 bg-gradient-to-b from-[#E7C666]/60 via-[#9C7622]/25 to-[#E7C666]/50 shadow-[0_0_80px_-10px_rgba(212,175,55,0.45)]">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
              alt="GOODIES EGYPT CHTURA — Pest Control"
              className="h-56 w-56 sm:h-72 sm:w-72 lg:h-80 lg:w-80 rounded-full object-cover shadow-2xl"
            />
          </div>
          <div className="text-xs font-semibold tracking-widest text-[#E5C76B]" dir="ltr">
            GOODIES EGYPT CHTURA · FOOD SAFETY &amp; IPM
          </div>
          <h1 className="mt-2.5 text-2xl font-extrabold leading-tight text-white sm:text-3xl lg:text-4xl">
            نظام إدارة مكافحة الآفات المتكامل
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#CBD5E1] lg:text-base">
            منصة صناعية مركزية لربط إدارة الجودة، مهندسي الجودة، وشركة بافلي لمكافحة الآفات
            مع خرائط المصنع التفاعلية، رموز QR، متابعة الإصابات، المستندات القانونية، والتحليل الذكي.
          </p>
          <div className="mt-7 grid grid-cols-1 gap-3 text-xs text-[#E2E8F0] sm:grid-cols-3 sm:gap-5">
            <div className="flex items-center justify-center gap-2">
              <Map className="h-4 w-4 text-[#D4AF37]" />
              <span>خرائط تفاعلية بالذكاء الاصطناعي</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <ClipboardCheck className="h-4 w-4 text-[#D4AF37]" />
              <span>زيارات وتقارير موثقة</span>
            </div>
            <div className="flex items-center justify-center gap-2">
              <FileCheck2 className="h-4 w-4 text-[#D4AF37]" />
              <span>رقابة المستندات وOCR</span>
            </div>
          </div>
        </div>
      </div>

      {/* Right Authentication Card */}
      <div className="flex w-full items-center justify-center bg-[#101217] px-6 py-12 lg:w-[460px] lg:border-r lg:border-[#D4AF37]/20">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-4">
            <img
              src="/assets/aistudio/WhatsApp_Image_2026-12-28_at_12.22.38_PM_5c509b7f.jpeg"
              alt="GOODIES Pest Control Logo"
              className="h-16 w-16 rounded-full border border-[#D4AF37]/50 object-cover shadow-[0_0_24px_rgba(212,175,55,0.28)]"
            />
            <div>
              <div className="font-display text-xl font-extrabold tracking-wide text-white" dir="ltr">
                GOODIES
              </div>
              <div className="text-xs text-[#D4AF37]/90">Pest Control Management System</div>
            </div>
          </div>

          <div className="folder-3d-dark rounded-2xl p-6">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#CBD5E1]">
              <Lock className="h-4 w-4 text-[#94A3B8]" />
              <span>بوابة الدخول الآمن متعددة الصلاحيات</span>
            </div>
            <p className="mb-6 text-xs leading-relaxed text-[#94A3B8]">
              يتطلب الوصول إلى سجلات المحطات والخرائط والإصابات تسجيل الدخول بحساب معتمد مع سجل مراجعة كامل (Audit Trail).
            </p>

            <button
              type="button"
              onClick={loginWithGoogle}
              className="flex w-full items-center justify-center gap-3 rounded-xl bg-white px-4 py-3 text-sm font-bold text-[#111318] shadow-lg transition-transform hover:scale-[1.01] active:scale-[0.99]"
            >
              <svg className="h-5 w-5" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z" />
                <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z" />
                <path fill="#FBBC05" d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z" />
                <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z" />
              </svg>
              <span>تسجيل الدخول بحساب Google</span>
            </button>

            {authError && (
              <div className="mt-4 rounded-lg border border-red-500/40 bg-red-950/50 p-3 text-xs text-red-200">
                {authError}
              </div>
            )}

            <div className="mt-6 flex items-start gap-2 border-t border-white/10 pt-4 text-[11px] text-[#94A3B8]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#CBD5E1]" />
              <span>
                يُطبق النظام مستويات صلاحيات RBAC: مدير النظام، مدير الجودة، مهندس الجودة، مدير شركة بافلي، فني الفريق، ومراجع.
              </span>
            </div>
          </div>

          <div className="mt-8 text-center text-[11px] text-[#64748B]">
            GOODIES EGYPT CHTURA · Integrated Pest Control Management System
          </div>
        </div>
      </div>
    </div>
  );
}
