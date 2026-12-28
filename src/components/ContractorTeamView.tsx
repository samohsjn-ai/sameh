import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileUp,
  HardHat,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
  AlertTriangle,
} from 'lucide-react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../services/firebase';
import { fileToDataUrl, uploadFilePersistent } from '../services/storage';
import { ocrDocumentFile } from '../services/ai';
import { logAuditEvent, newRecordId } from '../services/db';
import { exportToExcel, importExcelRows } from '../services/export';
import { useIpm } from '../contexts/IpmContext';
import {
  canManageSystem,
  formatValidityStatus,
  type ContractorProfile,
  type PavlyTeamMember,
  type TrainingCertificate,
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

export function ContractorView() {
  const { contractor, userProfile, notify } = useIpm();
  const editable = canManageSystem(userProfile?.role);

  const [form, setForm] = useState<ContractorProfile>(
    contractor || {
      legalName: 'شركة بافلي لمكافحة الآفات (Pavly Pest Control)',
      phone: '',
      email: '',
      address: '',
      accountManager: '',
      contractStart: '',
      contractEnd: '',
      scopeOfServices: '',
      agreedVisitsPerMonth: 8,
      servicesProvided: '',
      licenseNumber: '',
      licenseExpiry: '',
      status: 'active',
    }
  );
  const [saving, setSaving] = useState(false);

  React.useEffect(() => {
    if (contractor) setForm(contractor);
  }, [contractor]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    setSaving(true);
    try {
      await setDoc(doc(db, 'contractor', 'profile'), {
        legalName: form.legalName.trim(),
        phone: (form.phone || '').trim(),
        email: (form.email || '').trim(),
        address: (form.address || '').trim(),
        accountManager: (form.accountManager || '').trim(),
        contractStart: form.contractStart || '',
        contractEnd: form.contractEnd || '',
        scopeOfServices: (form.scopeOfServices || '').trim(),
        agreedVisitsPerMonth: Number(form.agreedVisitsPerMonth) || 0,
        servicesProvided: (form.servicesProvided || '').trim(),
        licenseNumber: (form.licenseNumber || '').trim(),
        licenseExpiry: form.licenseExpiry || '',
        status: form.status,
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'UPDATE_CONTRACTOR',
        entityType: 'contractor',
        entityId: 'profile',
        summary: 'تحديث الملف الرئيسي لشركة بافلي لمكافحة الآفات',
        actor: userProfile,
      });
      notify('success', 'تم حفظ ملف شركة بافلي بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'contractor/profile');
    } finally {
      setSaving(false);
    }
  };

  const contractValidity = formatValidityStatus(form.contractEnd);
  const licenseValidity = formatValidityStatus(form.licenseExpiry);

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="إدارة شركة بافلي"
        titleEn="Pest Control Contractor Management – Pavly"
        subtitle="الملف القانوني والتعاقدي الكامل لشركة بافلي المسؤولة عن تنفيذ برنامج مكافحة الآفات."
      />

      <div className="relative h-44 overflow-hidden rounded-2xl bg-[#111318] border border-white/10">
        <img
          src="/src/assets/images/pavly_safety_banner_1798457155891.jpg"
          alt="Pavly Food Safety Banner"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover opacity-50"
        />
        <div className="absolute inset-0 bg-gradient-to-l from-[#0E1014]/90 via-[#0E1014]/60 to-transparent flex items-center p-6 md:p-8 text-white">
          <div>
            <div className="text-xs font-semibold text-[#CBD5E1]">الشركة المتعاقدة</div>
            <h2 className="mt-1 text-xl font-extrabold md:text-2xl">{form.legalName}</h2>
            <div className="mt-2 flex flex-wrap gap-4 text-xs text-[#E2E8F0]">
              <span>العقد: {contractValidity.label}</span>
              <span>الترخيص: {licenseValidity.label}</span>
              <span>الزيارات المتفق عليها: {form.agreedVisitsPerMonth || 0} / شهر</span>
            </div>
          </div>
        </div>
      </div>

      <form onSubmit={handleSave} className="panel-3d rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <FieldLabel required>الاسم القانوني للشركة</FieldLabel>
            <input required disabled={!editable} value={form.legalName} onChange={(e) => setForm({ ...form, legalName: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>حالة التعاقد</FieldLabel>
            <select disabled={!editable} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as ContractorProfile['status'] })} className={inputCls}>
              <option value="active">ساري / نشط</option>
              <option value="expiring_soon">قارب على الانتهاء</option>
              <option value="expired">منتهي</option>
              <option value="suspended">موقوف</option>
            </select>
          </div>
          <div>
            <FieldLabel>المسؤول عن التعاقد</FieldLabel>
            <input disabled={!editable} value={form.accountManager || ''} onChange={(e) => setForm({ ...form, accountManager: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>رقم التواصل</FieldLabel>
            <input disabled={!editable} value={form.phone || ''} onChange={(e) => setForm({ ...form, phone: e.target.value })} className={inputCls} dir="ltr" />
          </div>
          <div>
            <FieldLabel>البريد الإلكتروني</FieldLabel>
            <input disabled={!editable} value={form.email || ''} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputCls} dir="ltr" />
          </div>
          <div className="lg:col-span-2">
            <FieldLabel>العنوان</FieldLabel>
            <input disabled={!editable} value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>عدد الزيارات المتفق عليها شهرياً</FieldLabel>
            <input disabled={!editable} type="number" min={0} value={form.agreedVisitsPerMonth || 0} onChange={(e) => setForm({ ...form, agreedVisitsPerMonth: Number(e.target.value) })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>بداية التعاقد</FieldLabel>
            <input disabled={!editable} type="date" value={form.contractStart || ''} onChange={(e) => setForm({ ...form, contractStart: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>نهاية التعاقد</FieldLabel>
            <input disabled={!editable} type="date" value={form.contractEnd || ''} onChange={(e) => setForm({ ...form, contractEnd: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>رقم الترخيص</FieldLabel>
            <input disabled={!editable} value={form.licenseNumber || ''} onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })} className={`${inputCls} font-mono`} dir="ltr" />
          </div>
          <div>
            <FieldLabel>انتهاء الترخيص</FieldLabel>
            <input disabled={!editable} type="date" value={form.licenseExpiry || ''} onChange={(e) => setForm({ ...form, licenseExpiry: e.target.value })} className={inputCls} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <FieldLabel>نطاق الخدمات المتفق عليها</FieldLabel>
            <textarea disabled={!editable} rows={3} value={form.scopeOfServices || ''} onChange={(e) => setForm({ ...form, scopeOfServices: e.target.value })} className={inputCls} />
          </div>
          <div>
            <FieldLabel>الخدمات المقدمة</FieldLabel>
            <textarea disabled={!editable} rows={3} value={form.servicesProvided || ''} onChange={(e) => setForm({ ...form, servicesProvided: e.target.value })} className={inputCls} />
          </div>
        </div>

        {editable && (
          <div className="flex justify-end border-t border-[#E2E6EC] pt-4">
            <button type="submit" disabled={saving} className={btnPrimaryCls}>
              <Save className="h-4 w-4" />
              {saving ? 'جاري الحفظ...' : 'حفظ بيانات الشركة'}
            </button>
          </div>
        )}
      </form>

      <div className="panel-3d rounded-xl p-4 text-xs text-[#475569] flex items-center gap-2">
        <Building2 className="h-4 w-4 text-[#111318]" />
        <span>يتم التحقق تلقائياً من تاريخ انتهاء العقد والترخيص وإصدار تنبيهات قبل الانتهاء بـ 90 و60 و30 و7 أيام.</span>
      </div>
    </div>
  );
}

export function PavlyTeamView() {
  const { pavlyTeam, userProfile, notify } = useIpm();
  const isManager = canManageSystem(userProfile?.role);

  const [addOpen, setAddOpen] = useState(false);
  const [certMember, setCertMember] = useState<PavlyTeamMember | null>(null);
  const [previewFile, setPreviewFile] = useState<{ fileId: string; title: string } | null>(null);

  const [fullName, setFullName] = useState('');
  const [employeeId, setEmployeeId] = useState('');
  const [jobTitle, setJobTitle] = useState('فني مكافحة آفات');
  const [phone, setPhone] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [joinDate, setJoinDate] = useState(new Date().toISOString().slice(0, 10));

  // Certificate + OCR state
  const [certTitle, setCertTitle] = useState('');
  const [certIssuer, setCertIssuer] = useState('');
  const [certDate, setCertDate] = useState('');
  const [certExpiry, setCertExpiry] = useState('');
  const [certFile, setCertFile] = useState<File | null>(null);
  const [ocrBusy, setOcrBusy] = useState(false);

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    const id = newRecordId('pm');
    try {
      await setDoc(doc(db, 'pavlyTeam', id), {
        fullName: fullName.trim(),
        employeeId: employeeId.trim(),
        jobTitle: jobTitle.trim(),
        phone: phone.trim(),
        specialty: specialty.trim(),
        joinDate,
        approvalStatus: isManager ? 'approved' : 'pending',
        certificates: [],
        createdByUid: userProfile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'CREATE_PAVLY_MEMBER',
        entityType: 'pavlyTeam',
        entityId: id,
        entityRef: employeeId,
        summary: `إضافة عضو فريق بافلي: ${fullName.trim()}`,
        actor: userProfile,
      });
      setAddOpen(false);
      setFullName('');
      setEmployeeId('');
      setPhone('');
      setSpecialty('');
      notify('success', 'تم إضافة عضو الفريق بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `pavlyTeam/${id}`);
    }
  };

  const handleImportExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !userProfile) return;
    try {
      const rows = await importExcelRows(file);
      let count = 0;
      for (const r of rows.slice(0, 50)) {
        const name = String(r.Name || r.fullName || r['الاسم'] || '').trim();
        if (!name) continue;
        const empId = String(r.EmployeeID || r.employeeId || r['الرقم التعريفي'] || `PVL-${Date.now().toString().slice(-4)}-${count}`).trim();
        await setDoc(doc(db, 'pavlyTeam', newRecordId('pm')), {
          fullName: name,
          employeeId: empId,
          jobTitle: String(r.JobTitle || r['الوظيفة'] || 'فني مكافحة آفات').trim(),
          phone: String(r.Phone || r['الهاتف'] || '').trim(),
          specialty: String(r.Specialty || r['التخصص'] || '').trim(),
          approvalStatus: 'pending',
          certificates: [],
          createdByUid: userProfile.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
      notify('success', `تم استيراد ${count} فرد من ملف Excel بنجاح (بانتظار اعتماد مدير الجودة)`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'تعذر قراءة ملف Excel');
    }
    e.target.value = '';
  };

  const handleOcrCert = async () => {
    if (!certFile) return;
    setOcrBusy(true);
    try {
      const { dataUrl, mimeType } = await fileToDataUrl(certFile, 1400);
      const res = await ocrDocumentFile(dataUrl, mimeType, 'training_certificate');
      if (res.title) setCertTitle(res.title);
      if (res.issuer) setCertIssuer(res.issuer);
      if (res.issueDate) setCertDate(res.issueDate);
      if (res.expiryDate) setCertExpiry(res.expiryDate);
      notify('success', 'تم استخراج بيانات الشهادة عبر OCR — يرجى المراجعة قبل الحفظ والاعتماد.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'فشل قراءة الشهادة بالذكاء الاصطناعي');
    } finally {
      setOcrBusy(false);
    }
  };

  const handleAddCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certMember || !userProfile) return;
    try {
      let fileId = '';
      let fileName = '';
      if (certFile) {
        const up = await uploadFilePersistent(certFile, 'training_cert', 1400);
        fileId = up.fileId;
        fileName = up.fileName;
      }
      const newCert: TrainingCertificate = {
        id: `cert-${Date.now()}`,
        title: certTitle.trim(),
        issuer: certIssuer.trim(),
        trainingDate: certDate,
        expiryDate: certExpiry,
        fileId,
        fileName,
        approved: isManager,
      };
      await updateDoc(doc(db, 'pavlyTeam', certMember.id), {
        certificates: [...(certMember.certificates || []), newCert],
        updatedAt: serverTimestamp(),
      });
      await logAuditEvent({
        action: 'ADD_CERT',
        entityType: 'pavlyTeam',
        entityId: certMember.id,
        summary: `إضافة شهادة "${certTitle}" للفني ${certMember.fullName}`,
        actor: userProfile,
      });
      setCertMember(null);
      setCertTitle('');
      setCertIssuer('');
      setCertDate('');
      setCertExpiry('');
      setCertFile(null);
      notify('success', 'تم إرفاق الشهادة التدريبية بنجاح');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `pavlyTeam/${certMember.id}`);
    }
  };

  const handleApproveMember = async (m: PavlyTeamMember, status: PavlyTeamMember['approvalStatus']) => {
    if (!userProfile) return;
    await updateDoc(doc(db, 'pavlyTeam', m.id), {
      approvalStatus: status,
      updatedAt: serverTimestamp(),
    });
    notify('success', `تم تحديث حالة اعتماد ${m.fullName}`);
  };

  const handleDeleteMember = async (m: PavlyTeamMember) => {
    await deleteDoc(doc(db, 'pavlyTeam', m.id));
    notify('success', `تم حذف ${m.fullName}`);
  };

  return (
    <div className="space-y-5">
      <PageHeader
        titleAr="فريق بافلي والشهادات التدريبية"
        titleEn="Pavly Team & Training"
        subtitle="بطاقات أفراد الشركة المتعاقدة، الاستيراد من Excel، قراءة الشهادات بـ OCR، ومتابعة الصلاحية والاعتماد."
        action={
          <>
            <label className={`${btnSecondaryCls} cursor-pointer`}>
              <FileUp className="h-4 w-4" />
              استيراد Excel
              <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportExcel} className="hidden" />
            </label>
            <button
              type="button"
              onClick={() =>
                exportToExcel(
                  'Pavly-Team',
                  'Team',
                  pavlyTeam.map((m) => ({
                    FullName: m.fullName,
                    EmployeeID: m.employeeId,
                    JobTitle: m.jobTitle,
                    Phone: m.phone || '',
                    Specialty: m.specialty || '',
                    Status: m.approvalStatus,
                    CertificatesCount: (m.certificates || []).length,
                  }))
                )
              }
              className={btnSecondaryCls}
            >
              تصدير Excel
            </button>
            <button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}>
              <Plus className="h-4 w-4" /> إضافة فني
            </button>
          </>
        }
      />

      {pavlyTeam.length === 0 ? (
        <EmptyState
          icon={HardHat}
          title="لا يوجد أفراد مسجلون لشركة بافلي"
          description="يمكنك إضافة أفراد الفريق يدوياً أو استيراد القائمة الكاملة عبر ملف Excel، مع رفع شهادات التدريب وقراءتها آلياً بـ OCR."
          action={<button type="button" onClick={() => setAddOpen(true)} className={btnPrimaryCls}><Plus className="h-4 w-4" /> إضافة أول فني</button>}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {pavlyTeam.map((m) => {
            const hasExpiredCert = (m.certificates || []).some((c) => {
              const v = formatValidityStatus(c.expiryDate);
              return v.status === 'expired';
            });
            return (
              <div key={m.id} className="panel-3d flex flex-col justify-between rounded-xl p-5 space-y-4">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-base font-extrabold text-[#111318]">{m.fullName}</h3>
                      <div className="text-xs text-[#64748B]">{m.jobTitle} · <span className="font-mono" dir="ltr">{m.employeeId}</span></div>
                    </div>
                    <span
                      className={`text-xs font-bold ${
                        m.approvalStatus === 'approved'
                          ? 'text-[#15803D]'
                          : m.approvalStatus === 'pending'
                            ? 'text-[#B45309]'
                            : 'text-[#DC2626]'
                      }`}
                    >
                      {m.approvalStatus === 'approved' ? 'معتمد' : m.approvalStatus === 'pending' ? 'بانتظار الاعتماد' : 'موقوف/منتهي'}
                    </span>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-[#475569]">
                    <div>التخصص: <strong className="text-[#111318]">{m.specialty || 'عام'}</strong></div>
                    <div>الهاتف: <strong className="font-mono text-[#111318]" dir="ltr">{m.phone || '—'}</strong></div>
                  </div>

                  {hasExpiredCert && (
                    <div className="mt-2 flex items-center gap-1.5 text-xs font-bold text-[#DC2626]">
                      <AlertTriangle className="h-3.5 w-3.5" /> توجد شهادة تدريب منتهية الصلاحية
                    </div>
                  )}

                  <div className="mt-4 border-t border-[#ECEEF2] pt-3">
                    <div className="mb-2 text-xs font-bold text-[#334155]">الشهادات التدريبية ({(m.certificates || []).length})</div>
                    {(m.certificates || []).length === 0 ? (
                      <div className="text-[11px] text-[#64748B]">لم تُرفع شهادات بعد — غير مؤهل لإسناد المهام الحرجة.</div>
                    ) : (
                      <div className="space-y-1.5">
                        {m.certificates!.map((c) => {
                          const v = formatValidityStatus(c.expiryDate);
                          return (
                            <div key={c.id} className="flex items-center justify-between gap-2 rounded border border-[#E2E6EC] bg-[#F8F9FB] px-2.5 py-1.5 text-[11px]">
                              <div className="min-w-0">
                                <div className="font-bold text-[#111318] truncate">{c.title}</div>
                                <div className={v.textClass}>{v.label}</div>
                              </div>
                              {c.fileId && (
                                <button
                                  type="button"
                                  onClick={() => setPreviewFile({ fileId: c.fileId!, title: c.title })}
                                  className="shrink-0 font-bold text-[#111318] underline"
                                >
                                  معاينة
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 border-t border-[#ECEEF2] pt-3">
                  <button type="button" onClick={() => setCertMember(m)} className={btnSecondaryCls}>
                    <Upload className="h-3.5 w-3.5" /> شهادة / OCR
                  </button>
                  {isManager && m.approvalStatus !== 'approved' && (
                    <button type="button" onClick={() => handleApproveMember(m, 'approved')} className={btnPrimaryCls}>
                      <CheckCircle2 className="h-3.5 w-3.5" /> اعتماد
                    </button>
                  )}
                  {isManager && (
                    <button type="button" onClick={() => handleDeleteMember(m)} className={btnDangerCls}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Member Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="إضافة فرد جديد لفريق بافلي">
        <form onSubmit={handleAddMember} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><FieldLabel required>الاسم بالكامل</FieldLabel><input required value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel required>الرقم التعريفي</FieldLabel><input required value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className={`${inputCls} font-mono`} dir="ltr" /></div>
            <div><FieldLabel required>الوظيفة</FieldLabel><input required value={jobTitle} onChange={(e) => setJobTitle(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>رقم التواصل</FieldLabel><input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputCls} dir="ltr" /></div>
            <div><FieldLabel>التخصص</FieldLabel><input value={specialty} onChange={(e) => setSpecialty(e.target.value)} className={inputCls} placeholder="قوارض / حشرات طائرة / سلامة غذاء" /></div>
            <div><FieldLabel>تاريخ الالتحاق</FieldLabel><input type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} className={inputCls} /></div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAddOpen(false)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>حفظ</button>
          </div>
        </form>
      </Modal>

      {/* Add Certificate + OCR Modal */}
      <Modal open={Boolean(certMember)} onClose={() => setCertMember(null)} title={certMember ? `رفع شهادة تدريب: ${certMember.fullName}` : ''}>
        <form onSubmit={handleAddCert} className="space-y-4">
          <div className="rounded-xl border border-[#D4D8E0] bg-[#F8F9FB] p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold">ملف الشهادة (PDF أو صورة)</span>
              <button type="button" disabled={ocrBusy || !certFile} onClick={handleOcrCert} className={btnSecondaryCls}>
                <Sparkles className="h-4 w-4" />
                {ocrBusy ? 'جاري قراءة OCR...' : 'قراءة تلقائية بـ OCR'}
              </button>
            </div>
            <input type="file" accept="application/pdf,.pdf,image/*" onChange={(e) => setCertFile(e.target.files?.[0] || null)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="sm:col-span-2"><FieldLabel required>اسم الشهادة</FieldLabel><input required value={certTitle} onChange={(e) => setCertTitle(e.target.value)} className={inputCls} /></div>
            <div className="sm:col-span-2"><FieldLabel required>جهة التدريب</FieldLabel><input required value={certIssuer} onChange={(e) => setCertIssuer(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>تاريخ التدريب</FieldLabel><input type="date" value={certDate} onChange={(e) => setCertDate(e.target.value)} className={inputCls} /></div>
            <div><FieldLabel>تاريخ انتهاء الشهادة</FieldLabel><input type="date" value={certExpiry} onChange={(e) => setCertExpiry(e.target.value)} className={inputCls} /></div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCertMember(null)} className={btnSecondaryCls}>إلغاء</button>
            <button type="submit" className={btnPrimaryCls}>إرفاق وحفظ الشهادة</button>
          </div>
        </form>
      </Modal>

      <FilePreviewModal
        open={Boolean(previewFile)}
        onClose={() => setPreviewFile(null)}
        fileId={previewFile?.fileId}
        title={previewFile?.title || ''}
      />
    </div>
  );
}
