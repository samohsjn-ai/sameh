import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Eye,
  FileText,
  Plus,
  RefreshCw,
  Scale,
  Search,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { deleteStoredFile, fetchStoredFileDataUrl, fileToDataUrl, uploadFilePersistent } from '../services/storage';
import { ocrDocumentFile } from '../services/ai';
import { generateHumanCode, logAuditEvent, newRecordId } from '../services/db';
import { useIpm } from '../contexts/IpmContext';
import {
  DOC_SUBCATEGORIES,
  canManageSystem,
  formatValidityStatus,
  type ControlledDocument,
  type DocumentCategory,
} from '../types/ipm';
import {
  EmptyState,
  FieldLabel,
  FilePreviewModal,
  Modal,
  PageHeader,
  btnDangerCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
} from './shared/UiKit';

interface EssentialDocDef {
  title: string;
  category: DocumentCategory;
  subCategory: string;
}

const ESSENTIAL_DOCS: Record<'legal' | 'technical', EssentialDocDef[]> = {
  legal: [
    { title: 'العقد الأساسي لمكافحة الآفات (Pavly)', category: 'contract', subCategory: 'العقد الأساسي' },
    { title: 'ترخيص مزاولة المهنة', category: 'legal', subCategory: 'ترخيص مزاولة المهنة' },
    { title: 'السجل التجاري', category: 'legal', subCategory: 'السجل التجاري' },
    { title: 'البطاقة الضريبية', category: 'legal', subCategory: 'البطاقة الضريبية' },
    { title: 'شهادة التأمينات الاجتماعية', category: 'legal', subCategory: 'التأمينات الاجتماعية' },
  ],
  technical: [
    { title: 'خطة مكافحة الآفات المعتمدة (IPM Plan)', category: 'technical', subCategory: 'خطة مكافحة الآفات' },
    { title: 'برنامج وجدول الزيارات السنوي', category: 'technical', subCategory: 'برنامج الزيارات' },
    { title: 'قائمة المواد والمبيدات المعتمدة', category: 'technical', subCategory: 'قائمة المواد والمبيدات' },
    { title: 'نشرات بيانات السلامة (SDS)', category: 'technical', subCategory: 'نشرات بيانات السلامة SDS' },
    { title: 'شهادات تسجيل المواد والمبيدات', category: 'technical', subCategory: 'شهادات تسجيل المواد' },
    { title: 'شهادات تدريب أفراد شركة بافلي', category: 'training', subCategory: 'شهادات تدريب أفراد بافلي' },
  ],
};

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentsView({ mode }: { mode: 'legal' | 'technical' }) {
  const { documents, userProfile, notify } = useIpm();
  const isManager = canManageSystem(userProfile?.role);
  const canUpload =
    userProfile?.role === 'super_admin' ||
    userProfile?.role === 'quality_manager' ||
    userProfile?.role === 'quality_engineer' ||
    userProfile?.role === 'contractor_manager';
  const allowedCats: DocumentCategory[] =
    mode === 'legal' ? ['contract', 'legal'] : ['technical', 'training', 'reports'];

  const [selectedCat, setSelectedCat] = useState<string>('all');
  const [searchQ, setSearchQ] = useState('');
  const [uploadOpen, setUploadOpen] = useState(false);
  const [replaceDoc, setReplaceDoc] = useState<ControlledDocument | null>(null);
  const [previewDoc, setPreviewDoc] = useState<ControlledDocument | null>(null);

  const [category, setCategory] = useState<DocumentCategory>(allowedCats[0]);
  const [subCategory, setSubCategory] = useState(DOC_SUBCATEGORIES[allowedCats[0]][0]);
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [ocrSummary, setOcrSummary] = useState('');
  const [ocrBusy, setOcrBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filtered = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return documents.filter((d) => {
      if (!allowedCats.includes(d.category)) return false;
      if (selectedCat !== 'all' && d.category !== selectedCat) return false;
      if (
        q &&
        !d.title.toLowerCase().includes(q) &&
        !d.docCode.toLowerCase().includes(q) &&
        !(d.issuer || '').toLowerCase().includes(q) &&
        !(d.fileName || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [documents, allowedCats, selectedCat, searchQ]);

  const essentialList = ESSENTIAL_DOCS[mode];

  const matchEssentialDoc = (item: EssentialDocDef) => {
    return documents.find(
      (d) =>
        d.category === item.category &&
        (d.subCategory === item.subCategory || d.title.includes(item.subCategory))
    );
  };

  const resetModalForm = () => {
    setReplaceDoc(null);
    setTitle('');
    setIssuer('');
    setIssueDate('');
    setExpiryDate('');
    setFile(null);
    setOcrSummary('');
    setUploadProgress(0);
    setUploadError(null);
  };

  const openUploadForEssential = (item: EssentialDocDef) => {
    resetModalForm();
    setCategory(item.category);
    setSubCategory(item.subCategory);
    setTitle(item.title);
    setUploadOpen(true);
  };

  const pickFile = (picked: File | null) => {
    setUploadError(null);
    if (!picked) {
      setFile(null);
      return;
    }
    const maxBytes = 8 * 1024 * 1024;
    const isPdf = picked.type === 'application/pdf' || picked.name.toLowerCase().endsWith('.pdf');
    const isImg = picked.type.startsWith('image/');
    if (!isPdf && !isImg) {
      setUploadError('يرجى اختيار ملف بصيغة PDF أو صورة (JPG / PNG / WEBP).');
      return;
    }
    if (picked.size > maxBytes) {
      setUploadError('حجم الملف يتجاوز الحد المسموح (8 ميجابايت). يرجى ضغط ملف PDF قبل الرفع.');
      return;
    }
    setFile(picked);
    if (!title.trim() && !replaceDoc) {
      setTitle(picked.name.replace(/\.[^.]+$/, ''));
    }
  };

  const handleOcr = async () => {
    if (!file) return;
    setOcrBusy(true);
    setUploadError(null);
    try {
      const { dataUrl, mimeType } = await fileToDataUrl(file, 1400);
      const res = await ocrDocumentFile(dataUrl, mimeType, category);
      if (res.title && !replaceDoc) setTitle(res.title);
      if (res.issuer) setIssuer(res.issuer);
      if (res.issueDate) setIssueDate(res.issueDate);
      if (res.expiryDate) setExpiryDate(res.expiryDate);
      if (res.summary) setOcrSummary(`${res.summary}\n${res.advisoryNotice || ''}`);
      notify('success', 'تم استخراج بيانات ملف PDF بـ OCR — يرجى المراجعة قبل الاعتماد');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'فشل قراءة OCR';
      setUploadError(msg);
      notify('error', msg);
    } finally {
      setOcrBusy(false);
    }
  };

  const handleUploadNew = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setUploadError(null);

    if (!replaceDoc && !file) {
      setUploadError('يرجى اختيار ملف PDF أو صورة للوثيقة قبل الحفظ.');
      return;
    }

    setSaving(true);
    setUploadProgress(0);
    try {
      let fileMeta = { fileId: '', fileName: '', mimeType: '', sizeBytes: 0 };
      if (file) {
        const up = await uploadFilePersistent(file, `doc_${category}`, 1500, (pct) => {
          setUploadProgress(pct);
        });
        fileMeta = up;
      }

      if (replaceDoc) {
        const prevVersions = [
          ...(replaceDoc.previousVersions || []),
          {
            version: replaceDoc.version,
            fileId: replaceDoc.fileId || '',
            fileName: replaceDoc.fileName || '',
            uploadedAt: replaceDoc.uploadedAt || new Date().toISOString(),
            uploadedByName: replaceDoc.uploadedByName || '',
          },
        ];
        await updateDoc(doc(db, 'documents', replaceDoc.id), {
          version: replaceDoc.version + 1,
          previousVersions: prevVersions,
          fileId: fileMeta.fileId || replaceDoc.fileId || '',
          fileName: fileMeta.fileName || replaceDoc.fileName || '',
          mimeType: fileMeta.mimeType || replaceDoc.mimeType || '',
          fileSize: fileMeta.sizeBytes || replaceDoc.fileSize || 0,
          issueDate: issueDate || replaceDoc.issueDate || '',
          expiryDate: expiryDate || replaceDoc.expiryDate || '',
          reviewStatus: isManager ? 'approved' : 'pending_review',
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'REPLACE_DOCUMENT',
          entityType: 'documents',
          entityId: replaceDoc.id,
          entityRef: replaceDoc.docCode,
          summary: `استبدال المستند ${replaceDoc.docCode} بالإصدار v${replaceDoc.version + 1}`,
          actor: userProfile,
        });
        notify('success', `تم رفع الإصدار الجديد v${replaceDoc.version + 1} مع الاحتفاظ بالسجل السابق`);
      } else {
        const id = newRecordId('doc');
        const code = generateHumanCode('DOC');
        const finalTitle = (title.trim() || file?.name.replace(/\.[^.]+$/, '') || code).slice(0, 190);
        await setDoc(doc(db, 'documents', id), {
          docCode: code,
          title: finalTitle,
          category,
          subCategory,
          issuer: issuer.trim(),
          issueDate,
          expiryDate,
          uploadedAt: new Date().toISOString(),
          uploadedByUid: userProfile.uid,
          uploadedByName: userProfile.displayName,
          reviewStatus: 'pending_review',
          reviewNotes: '',
          version: 1,
          fileId: fileMeta.fileId,
          fileName: fileMeta.fileName,
          mimeType: fileMeta.mimeType,
          fileSize: fileMeta.sizeBytes,
          previousVersions: [],
          ocrSummary: ocrSummary.slice(0, 2900),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await logAuditEvent({
          action: 'UPLOAD_DOCUMENT',
          entityType: 'documents',
          entityId: id,
          entityRef: code,
          summary: `رفع وثيقة جديدة ${code}: ${finalTitle} (${fileMeta.fileName || 'بدون مرفق'})`,
          actor: userProfile,
        });
        notify('success', `تم رفع الوثيقة ${code} بنجاح (بانتظار مراجعة واعتماد مدير الجودة)`);
      }

      setUploadOpen(false);
      resetModalForm();
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'تعذر رفع الوثيقة — تحقق من الصلاحيات وحجم الملف.';
      setUploadError(msg);
      notify('error', msg);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        handleFirestoreError(error, OperationType.WRITE, 'documents');
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDirectDownload = async (d: ControlledDocument) => {
    if (!d.fileId) return;
    try {
      const res = await fetchStoredFileDataUrl(d.fileId);
      if (!res) {
        notify('error', 'لم يتم العثور على ملف PDF المرفق.');
        return;
      }
      const a = document.createElement('a');
      a.href = res.dataUrl;
      a.download = d.fileName || res.name || `${d.docCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      notify('error', 'تعذر تحميل الملف حالياً.');
    }
  };

  const handleReview = async (d: ControlledDocument, status: 'approved' | 'rejected') => {
    if (!userProfile) return;
    try {
      await updateDoc(doc(db, 'documents', d.id), {
        reviewStatus: status,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: status === 'approved' ? 'APPROVE_DOC' : 'REJECT_DOC',
        entityType: 'documents',
        entityId: d.id,
        entityRef: d.docCode,
        summary: `${status === 'approved' ? 'اعتماد' : 'رفض'} المستند ${d.docCode}`,
        actor: userProfile,
      });
      notify('success', status === 'approved' ? 'تم اعتماد المستند رسمياً' : 'تم رفض المستند');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `documents/${d.id}`);
    }
  };

  const handleDelete = async (d: ControlledDocument) => {
    if (!userProfile) return;
    try {
      await deleteDoc(doc(db, 'documents', d.id));
      if (d.fileId) await deleteStoredFile(d.fileId);
      await logAuditEvent({
        action: 'DELETE_DOCUMENT',
        entityType: 'documents',
        entityId: d.id,
        entityRef: d.docCode,
        summary: `حذف المستند ${d.docCode}: ${d.title}`,
        actor: userProfile,
      });
      notify('success', `تم حذف المستند ${d.docCode}`);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `documents/${d.id}`);
    }
  };

  const catLabel = (c: DocumentCategory) =>
    c === 'contract'
      ? 'العقود'
      : c === 'legal'
        ? 'القانونية والتراخيص'
        : c === 'training'
          ? 'شهادات التدريب'
          : c === 'technical'
            ? 'الوثائق الفنية'
            : 'التقارير والمراسلات';

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr={mode === 'legal' ? 'العقود والمستندات القانونية' : 'الوثائق الفنية والتقارير'}
        titleEn={mode === 'legal' ? 'Contractor Legal & Contract Documents' : 'Technical Documents & Correspondence'}
        subtitle="رفع ومعاينة الوثائق الأساسية بصيغة PDF (حتى 8 ميجابايت)، استخراج البيانات بـ OCR، إدارة الإصدارات، وتنبيهات الصلاحية."
        action={
          canUpload ? (
            <button
              type="button"
              onClick={() => {
                resetModalForm();
                setCategory(allowedCats[0]);
                setSubCategory(DOC_SUBCATEGORIES[allowedCats[0]][0]);
                setUploadOpen(true);
              }}
              className={btnPrimaryCls}
            >
              <Upload className="h-4 w-4" /> رفع وثيقة PDF
            </button>
          ) : undefined
        }
      />

      {/* Essential Core Documents Quick Checklist */}
      <section className="panel-3d rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-[#111318]">
              {mode === 'legal' ? 'الوثائق القانونية الأساسية المطلوبة (PDF)' : 'الوثائق الفنية الأساسية المطلوبة (PDF)'}
            </h2>
            <p className="text-[11px] text-[#64748B]">
              اضغط «رفع PDF» أمام أي وثيقة لرفعها بسرعة مع تعبئة التصنيف والعنوان تلقائياً.
            </p>
          </div>
          <span className="font-mono text-xs font-bold text-[#475569]">
            {essentialList.filter((it) => Boolean(matchEssentialDoc(it))).length} / {essentialList.length} مرفوعة
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {essentialList.map((item) => {
            const existing = matchEssentialDoc(item);
            return (
              <div
                key={item.title}
                className="flex items-center justify-between gap-2 rounded-xl border border-[#E2E6EC] bg-[#F8F9FB] px-3 py-2.5"
              >
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-[#111318]">{item.title}</div>
                  <div className="mt-0.5 text-[11px] font-semibold">
                    {!existing && <span className="text-[#64748B]">غير مرفوع بعد</span>}
                    {existing && existing.reviewStatus === 'approved' && (
                      <span className="text-[#15803D]">مرفوع ومعتمد (v{existing.version})</span>
                    )}
                    {existing && existing.reviewStatus === 'pending_review' && (
                      <span className="text-[#B45309]">مرفوع — بانتظار الاعتماد</span>
                    )}
                    {existing && existing.reviewStatus === 'rejected' && (
                      <span className="text-[#DC2626]">مرفوض — يحتاج استبدال</span>
                    )}
                  </div>
                </div>

                {existing?.fileId ? (
                  <button
                    type="button"
                    onClick={() => setPreviewDoc(existing)}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#CFD4DD] bg-white px-2.5 py-1.5 text-[11px] font-bold text-[#111318] hover:bg-[#111318] hover:text-white"
                    title="معاينة PDF"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    معاينة
                  </button>
                ) : (
                  canUpload && (
                    <button
                      type="button"
                      onClick={() => openUploadForEssential(item)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#111318] px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-[#232732] dark:bg-[#D4AF37] dark:text-[#090B10]"
                    >
                      <Upload className="h-3 w-3" />
                      رفع PDF
                    </button>
                  )
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="panel-3d flex flex-wrap items-center gap-3 rounded-xl p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-2.5 h-4 w-4 text-[#64748B]" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="بحث برقم المستند أو الاسم أو اسم ملف PDF أو الجهة..."
            className={`${inputCls} pr-9`}
          />
        </div>
        <select value={selectedCat} onChange={(e) => setSelectedCat(e.target.value)} className={`${inputCls} w-auto`}>
          <option value="all">جميع التصنيفات</option>
          {allowedCats.map((c) => (
            <option key={c} value={c}>
              {catLabel(c)}
            </option>
          ))}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={mode === 'legal' ? Scale : FileText}
          title="لا توجد مستندات في هذا القسم بعد"
          description="ارفع العقود والتراخيص أو الوثائق الفنية ونشرات SDS بصيغة PDF مع حفظ جميع الإصدارات وتنبيهات الانتهاء."
          action={
            canUpload ? (
              <button
                type="button"
                onClick={() => {
                  resetModalForm();
                  setUploadOpen(true);
                }}
                className={btnPrimaryCls}
              >
                <Plus className="h-4 w-4" /> رفع أول وثيقة PDF
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="panel-3d overflow-x-auto rounded-xl">
          <table className="w-full min-w-[840px] text-right text-sm">
            <thead className="border-b border-[#E2E6EC] bg-[#F8F9FB] text-xs font-bold text-[#475569]">
              <tr>
                <th className="px-4 py-3">الكود</th>
                <th className="px-4 py-3">اسم المستند والملف</th>
                <th className="px-4 py-3">التصنيف</th>
                <th className="px-4 py-3">الإصدار</th>
                <th className="px-4 py-3">الصلاحية</th>
                <th className="px-4 py-3">حالة المراجعة</th>
                <th className="px-4 py-3">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECEEF2]">
              {filtered.map((d) => {
                const v = formatValidityStatus(d.expiryDate);
                const isPdfFile =
                  d.mimeType?.includes('pdf') || (d.fileName || '').toLowerCase().endsWith('.pdf');
                return (
                  <tr key={d.id} className="hover:bg-[#F8F9FB]">
                    <td className="px-4 py-3 font-mono font-bold text-[#111318]" dir="ltr">
                      {d.docCode}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-[#111318]">{d.title}</span>
                        {isPdfFile && (
                          <span className="rounded bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#B91C1C]">
                            PDF
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        {d.issuer || '—'} · {d.subCategory || ''}
                        {d.fileSize ? ` · ${formatFileSize(d.fileSize)}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">{catLabel(d.category)}</td>
                    <td className="px-4 py-3 font-mono text-xs">v{d.version}</td>
                    <td className={`px-4 py-3 text-xs font-bold ${v.textClass}`}>{v.label}</td>
                    <td
                      className={`px-4 py-3 text-xs font-bold ${
                        d.reviewStatus === 'approved'
                          ? 'text-[#15803D]'
                          : d.reviewStatus === 'rejected'
                            ? 'text-[#DC2626]'
                            : 'text-[#B45309]'
                      }`}
                    >
                      {d.reviewStatus === 'approved'
                        ? 'معتمد'
                        : d.reviewStatus === 'rejected'
                          ? 'مرفوض'
                          : 'بانتظار الاعتماد'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {d.fileId && (
                          <>
                            <button
                              type="button"
                              onClick={() => setPreviewDoc(d)}
                              className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white"
                              title="معاينة PDF"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDirectDownload(d)}
                              className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white"
                              title="تحميل الملف"
                            >
                              <Download className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                        {canUpload && (
                          <button
                            type="button"
                            onClick={() => {
                              resetModalForm();
                              setReplaceDoc(d);
                              setTitle(d.title);
                              setCategory(d.category);
                              setSubCategory(d.subCategory || '');
                              setIssueDate(d.issueDate || '');
                              setExpiryDate(d.expiryDate || '');
                              setUploadOpen(true);
                            }}
                            className="rounded border border-[#CFD4DD] bg-white p-1.5 hover:bg-[#111318] hover:text-white"
                            title="استبدال بنسخة أحدث"
                          >
                            <RefreshCw className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {isManager && d.reviewStatus === 'pending_review' && (
                          <button
                            type="button"
                            onClick={() => handleReview(d, 'approved')}
                            className="rounded bg-[#111318] px-2 py-1 text-[11px] font-bold text-white hover:bg-[#16A34A]"
                          >
                            <CheckCircle2 className="inline h-3 w-3 ml-1" />
                            اعتماد
                          </button>
                        )}
                        {isManager && (
                          <button type="button" onClick={() => handleDelete(d)} className={btnDangerCls} title="حذف">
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

      {/* Upload / Replace Modal */}
      <Modal
        open={uploadOpen}
        onClose={() => {
          if (!saving) setUploadOpen(false);
        }}
        title={replaceDoc ? `رفع إصدار أحدث لـ ${replaceDoc.docCode} (v${replaceDoc.version + 1})` : 'رفع وثيقة أساسية (PDF)'}
      >
        <form onSubmit={handleUploadNew} className="space-y-4">
          {/* Drag & Drop PDF Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              pickFile(e.dataTransfer.files?.[0] || null);
            }}
            className={`rounded-xl border-2 border-dashed p-4 transition-colors space-y-3 ${
              isDragging
                ? 'border-[#D4AF37] bg-[#FFFBEB]'
                : 'border-[#CFD4DD] bg-[#F8F9FB]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-extrabold text-[#111318]">
                ملف الوثيقة (PDF مفضّل — حتى 8 ميجابايت، أو JPG / PNG)
              </div>
              <button type="button" disabled={ocrBusy || !file} onClick={handleOcr} className={btnSecondaryCls}>
                <Sparkles className="h-4 w-4" />
                {ocrBusy ? 'جاري OCR...' : 'قراءة البيانات بـ OCR'}
              </button>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-lg border border-[#E2E6EC] bg-white px-4 py-5 text-center hover:border-[#111318]">
              <FileText className={`h-7 w-7 ${file ? 'text-[#B91C1C]' : 'text-[#64748B]'}`} />
              {file ? (
                <>
                  <div className="font-mono text-xs font-bold text-[#111318]" dir="ltr">
                    {file.name}
                  </div>
                  <div className="text-[11px] text-[#15803D] font-semibold">
                    جاهز للرفع · {formatFileSize(file.size)} — اضغط لاختيار ملف آخر
                  </div>
                </>
              ) : (
                <>
                  <div className="text-xs font-bold text-[#334155]">اضغط لاختيار ملف PDF أو اسحبه وأفلته هنا</div>
                  <div className="text-[11px] text-[#64748B]">يدعم العقود، التراخيص، السجل التجاري، نشرات SDS، والشهادات</div>
                </>
              )}
              <input
                type="file"
                accept="application/pdf,.pdf,image/jpeg,image/png,image/webp,image/*"
                className="sr-only"
                onChange={(e) => {
                  pickFile(e.target.files?.[0] || null);
                  e.target.value = '';
                }}
              />
            </label>

            {saving && uploadProgress > 0 && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] font-bold text-[#334155]">
                  <span>جاري رفع وحفظ ملف PDF في قاعدة البيانات السحابية...</span>
                  <span className="font-mono">{uploadProgress}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[#E2E6EC]">
                  <div
                    className="h-full bg-[#111318] dark:bg-[#D4AF37] transition-all duration-200"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="flex items-start gap-2 rounded-lg border border-[#FECACA] bg-[#FEF2F2] p-2.5 text-xs font-semibold text-[#B91C1C]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {!replaceDoc && (
              <>
                <div>
                  <FieldLabel required>التصنيف الرئيسي</FieldLabel>
                  <select
                    value={category}
                    onChange={(e) => {
                      const c = e.target.value as DocumentCategory;
                      setCategory(c);
                      setSubCategory(DOC_SUBCATEGORIES[c][0]);
                    }}
                    className={inputCls}
                  >
                    {allowedCats.map((c) => (
                      <option key={c} value={c}>
                        {catLabel(c)}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <FieldLabel>التصنيف الفرعي</FieldLabel>
                  <select value={subCategory} onChange={(e) => setSubCategory(e.target.value)} className={inputCls}>
                    {DOC_SUBCATEGORIES[category].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel required>اسم المستند</FieldLabel>
                  <input required value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
                </div>
                <div className="sm:col-span-2">
                  <FieldLabel>الجهة الصادرة</FieldLabel>
                  <input value={issuer} onChange={(e) => setIssuer(e.target.value)} className={inputCls} />
                </div>
              </>
            )}
            <div>
              <FieldLabel>تاريخ الإصدار</FieldLabel>
              <input type="date" value={issueDate} onChange={(e) => setIssueDate(e.target.value)} className={inputCls} />
            </div>
            <div>
              <FieldLabel>تاريخ الانتهاء</FieldLabel>
              <input type="date" value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={inputCls} />
            </div>
          </div>

          {ocrSummary && (
            <div className="rounded-lg border border-[#CBD5E1] bg-white p-3 text-xs whitespace-pre-wrap text-[#334155]">
              {ocrSummary}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button type="button" disabled={saving} onClick={() => setUploadOpen(false)} className={btnSecondaryCls}>
              إلغاء
            </button>
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              {saving ? `جاري الرفع (${uploadProgress}%)...` : 'حفظ ورفع الوثيقة'}
            </button>
          </div>
        </form>
      </Modal>

      <FilePreviewModal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        fileId={previewDoc?.fileId}
        title={previewDoc?.title || ''}
      />
    </div>
  );
}
