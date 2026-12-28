import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Download,
  FileText,
  Image as ImageIcon,
  Info,
  X,
} from 'lucide-react';
import { dataUrlToBlobUrl, fetchStoredFileDataUrl } from '../../services/storage';
import { useIpm } from '../../contexts/IpmContext';

export function PageHeader({
  titleAr,
  titleEn,
  subtitle,
  action,
  hideBack = false,
}: {
  titleAr: string;
  titleEn: string;
  subtitle?: string;
  action?: React.ReactNode;
  hideBack?: boolean;
}) {
  const { goBack } = useIpm();
  return (
    <div className="mb-6 flex flex-col gap-4 border-b border-[#D8DCE3] pb-4 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-3">
        {!hideBack && (
          <button
            type="button"
            onClick={goBack}
            className="mt-0.5 inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-[#CFD4DD] bg-white px-3 py-2 text-xs font-semibold text-[#1A1D24] shadow-sm transition-all hover:bg-[#111318] hover:text-white whitespace-nowrap"
            aria-label="رجوع"
          >
            <ArrowRight className="h-4 w-4" />
            <span>رجوع</span>
          </button>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-2">
            <h1 className="text-xl font-extrabold text-[#111318] md:text-2xl">{titleAr}</h1>
            <span className="font-display text-xs font-semibold text-[#64748B] md:text-sm" dir="ltr">
              {titleEn}
            </span>
          </div>
          {subtitle && <p className="mt-1 text-sm text-[#4B5563]">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 shrink-0">{action}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  maxWidth = 'max-w-3xl',
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  maxWidth?: string;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0D11]/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className={`max-h-[92vh] w-full ${maxWidth} overflow-hidden rounded-xl border border-[#D4D8E0] bg-white shadow-2xl flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-[#E2E6EC] bg-[#F8F9FB] px-5 py-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-[#111318]">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#64748B]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D4D8E0] bg-white text-[#475569] transition-colors hover:bg-[#111318] hover:text-white"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function StoredImage({
  fileId,
  alt,
  className = 'h-32 w-full object-cover rounded-lg',
  fallbackLabel = 'صورة',
}: {
  fileId?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}) {
  const [src, setSrc] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    setFailed(false);
    if (!fileId) {
      setSrc(null);
      return;
    }
    fetchStoredFileDataUrl(fileId)
      .then((res) => {
        if (active) setSrc(res?.dataUrl || null);
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
    };
  }, [fileId]);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-[#ECEEF2] to-[#DFE3EA] text-[#64748B] ${className}`}
      >
        <ImageIcon className="h-5 w-5" />
        <span className="text-[11px]">{fallbackLabel}</span>
      </div>
    );
  }
  return <img src={src} alt={alt} referrerPolicy="no-referrer" className={className} />;
}

export function FilePreviewModal({
  open,
  onClose,
  fileId,
  title,
}: {
  open: boolean;
  onClose: () => void;
  fileId?: string;
  title: string;
}) {
  const [loading, setLoading] = useState(false);
  const [fileData, setFileData] = useState<{ dataUrl: string; mimeType: string; name: string } | null>(null);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !fileId) {
      setFileData(null);
      setPdfBlobUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
      return;
    }
    let active = true;
    let createdBlob: string | null = null;
    setLoading(true);
    setError(null);
    fetchStoredFileDataUrl(fileId)
      .then((res) => {
        if (!active) return;
        if (!res) {
          setError('لم يتم العثور على الملف المرفق في التخزين السحابي.');
        } else {
          setFileData(res);
          const looksLikePdf =
            res.mimeType?.includes('pdf') ||
            res.name?.toLowerCase().endsWith('.pdf') ||
            res.dataUrl.startsWith('data:application/pdf');
          if (looksLikePdf) {
            createdBlob = dataUrlToBlobUrl(res.dataUrl, 'application/pdf');
            setPdfBlobUrl(createdBlob);
          }
        }
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'تعذر تحميل الملف');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (createdBlob) URL.revokeObjectURL(createdBlob);
    };
  }, [open, fileId]);

  const isPdf = Boolean(
    fileData &&
      (fileData.mimeType?.includes('pdf') ||
        fileData.name?.toLowerCase().endsWith('.pdf') ||
        fileData.dataUrl.startsWith('data:application/pdf'))
  );
  const isImage = Boolean(fileData?.mimeType?.startsWith('image/') && !isPdf);

  return (
    <Modal open={open} onClose={onClose} title={`معاينة الملف: ${title}`} maxWidth="max-w-4xl">
      {loading && <div className="py-16 text-center text-sm text-[#64748B]">جاري تحميل الملف...</div>}
      {error && <div className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#B91C1C]">{error}</div>}
      {!loading && !error && fileData && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E6EC] pb-3 text-xs text-[#475569]">
            <span dir="ltr" className="truncate font-mono">{fileData.name}</span>
            <a
              href={pdfBlobUrl || fileData.dataUrl}
              download={fileData.name}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#111318] px-3 py-1.5 font-semibold text-white hover:bg-[#272B35]"
            >
              <Download className="h-3.5 w-3.5" />
              {isPdf ? 'تحميل ملف PDF' : 'تحميل النسخة'}
            </a>
          </div>
          {isPdf ? (
            <div className="space-y-2">
              <iframe
                src={pdfBlobUrl || fileData.dataUrl}
                title={title}
                className="h-[68vh] w-full rounded-lg border border-[#CBD5E1] bg-white"
              />
              <div className="text-center text-[11px] text-[#64748B]">
                إذا لم تظهر معاينة PDF داخل متصفح الهاتف، استخدم زر «تحميل ملف PDF» أعلاه لفتحه مباشرة.
              </div>
            </div>
          ) : isImage ? (
            <div className="flex justify-center rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] p-4">
              <img
                src={fileData.dataUrl}
                alt={title}
                referrerPolicy="no-referrer"
                className="max-h-[65vh] w-auto rounded object-contain"
              />
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-[#E2E6EC] bg-[#F8F9FB] py-12 text-[#475569]">
              <FileText className="h-10 w-10" />
              <p className="text-sm">هذا النوع من الملفات جاهز للتحميل والمعاينة على جهازك.</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="panel-3d flex flex-col items-center justify-center rounded-xl px-6 py-14 text-center">
      <div className="icon-cube-3d mb-4 flex h-14 w-14 items-center justify-center rounded-xl text-[#E5E7EB]">
        <Icon className="h-7 w-7" />
      </div>
      <h3 className="text-base font-bold text-[#111318]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[#64748B]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ToastContainer() {
  const { toasts, dismissToast } = useIpm();
  if (!toasts.length) return null;
  return (
    <div className="fixed bottom-4 left-4 z-[60] flex max-w-sm flex-col gap-2 no-print">
      {toasts.map((t) => {
        const Icon = t.kind === 'success' ? CheckCircle2 : t.kind === 'error' ? AlertCircle : Info;
        const tone =
          t.kind === 'success'
            ? 'bg-[#111318] text-white border-[#22C55E]'
            : t.kind === 'error'
              ? 'bg-[#7F1D1D] text-white border-[#EF4444]'
              : 'bg-[#1F2937] text-white border-[#64748B]';
        return (
          <div
            key={t.id}
            className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm shadow-xl ${tone}`}
          >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="flex-1 leading-snug">{t.text}</span>
            <button type="button" onClick={() => dismissToast(t.id)} className="opacity-70 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

export function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="mb-1 block text-xs font-bold text-[#334155]">
      {children}
      {required && <span className="mr-1 text-[#DC2626]">*</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-lg border border-[#CFD4DD] bg-white px-3 py-2 text-sm text-[#111318] outline-none transition-colors focus:border-[#111318] focus:ring-2 focus:ring-[#111318]/10 disabled:bg-[#F3F4F6] disabled:text-[#6B7280]';

export const btnPrimaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg bg-[#111318] px-4 py-2 text-sm font-bold text-white shadow-sm transition-all hover:bg-[#232732] dark:bg-[#D4AF37] dark:text-[#090B10] dark:hover:bg-[#E5C76B] disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnSecondaryCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[#CFD4DD] bg-white px-4 py-2 text-sm font-semibold text-[#1A1D24] transition-colors hover:bg-[#F3F4F6] dark:border-white/20 dark:bg-[#1B212E] dark:text-[#F1F5F9] dark:hover:bg-[#262E40] disabled:opacity-50 whitespace-nowrap shrink-0';

export const btnDangerCls =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs font-bold text-[#B91C1C] transition-colors hover:bg-[#DC2626] hover:text-white dark:border-red-500/40 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-600 dark:hover:text-white whitespace-nowrap shrink-0';
