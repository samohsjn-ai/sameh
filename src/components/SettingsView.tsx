import React, { useEffect, useState } from 'react';
import {
  Database,
  Download,
  History,
  Shield,
  Trash2,
  Users,
} from 'lucide-react';
import { collection, doc, getDocs, limit, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from '../services/firebase';
import { clearDemoRecords, logAuditEvent, seedStarterWorkspace } from '../services/db';
import { useIpm } from '../contexts/IpmContext';
import {
  ROLE_LABELS,
  canManageSystem,
  type AuditLogEntry,
  type UserProfile,
  type UserRole,
} from '../types/ipm';
import { PageHeader, btnDangerCls, btnPrimaryCls, btnSecondaryCls, inputCls } from './shared/UiKit';

export function SettingsView() {
  const {
    userProfile,
    maps,
    stations,
    incidents,
    contractor,
    pavlyTeam,
    qualityEngineers,
    visits,
    documents,
    capas,
    evaluations,
    hasAnyDemoData,
    notify,
  } = useIpm();

  const isAdmin = userProfile?.role === 'super_admin';
  const isManager = canManageSystem(userProfile?.role);

  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isManager) return;
    getDocs(query(collection(db, 'users'), limit(60)))
      .then((snap) => setUsersList(snap.docs.map((d) => d.data() as UserProfile)))
      .catch(() => {});
    getDocs(query(collection(db, 'auditLogs'), orderBy('timestamp', 'desc'), limit(60)))
      .then((snap) => setAuditLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) }))))
      .catch(() => {});
  }, [isManager]);

  const handleChangeRole = async (target: UserProfile, nextRole: UserRole) => {
    if (!isAdmin || !userProfile) return;
    await updateDoc(doc(db, 'users', target.uid), {
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    setUsersList((prev) => prev.map((u) => (u.uid === target.uid ? { ...u, role: nextRole } : u)));
    await logAuditEvent({
      action: 'CHANGE_ROLE',
      entityType: 'users',
      entityId: target.uid,
      summary: `تعديل صلاحية المستخدم ${target.email} إلى ${nextRole}`,
      actor: userProfile,
    });
    notify('success', `تم تحديث صلاحية ${target.displayName}`);
  };

  const handleDownloadBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      system: 'GOODIES EGYPT CHTURA IPM',
      maps,
      stations,
      incidents,
      contractor,
      pavlyTeam,
      qualityEngineers,
      visits,
      documents,
      capas,
      evaluations,
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `GOODIES-IPM-Backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('success', 'تم تنزيل نسخة احتياطية كاملة بصيغة JSON');
  };

  const handleSeed = async () => {
    if (!userProfile) return;
    setBusy(true);
    try {
      await seedStarterWorkspace(userProfile);
      notify('success', 'تم تحميل البيانات الأولية التجريبية بنجاح');
    } finally {
      setBusy(false);
    }
  };

  const handleClearDemo = async () => {
    if (!userProfile) return;
    setBusy(true);
    try {
      const removed = await clearDemoRecords(userProfile);
      notify('success', `تم حذف ${removed} سجل تجريبي بنجاح`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        titleAr="إعدادات النظام والصلاحيات"
        titleEn="System Settings, RBAC & Audit Trail"
        subtitle="إدارة حسابات المستخدمين والصلاحيات، النسخ الاحتياطي، سجل التعديلات (Audit Trail)، وفصل البيانات التجريبية."
      />

      {/* Current User Card */}
      <div className="panel-3d rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="icon-cube-3d flex h-12 w-12 items-center justify-center rounded-xl text-white">
            <Shield className="h-6 w-6" />
          </div>
          <div>
            <div className="text-base font-extrabold text-[#111318]">{userProfile?.displayName}</div>
            <div className="text-xs text-[#64748B]" dir="ltr">{userProfile?.email}</div>
          </div>
        </div>
        <div className="text-sm font-bold text-[#111318]">
          {userProfile ? ROLE_LABELS[userProfile.role] : '—'}
        </div>
      </div>

      {/* Backup & Demo Mode */}
      <div className="panel-3d rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2 text-sm font-extrabold text-[#111318]">
          <Database className="h-4 w-4" /> النسخ الاحتياطي والبيانات الأولية (Demo Mode المنفصل)
        </div>
        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={handleDownloadBackup} className={btnPrimaryCls}>
            <Download className="h-4 w-4" /> تنزيل نسخة احتياطية JSON
          </button>
          {isManager && (
            <button type="button" disabled={busy} onClick={handleSeed} className={btnSecondaryCls}>
              تحميل بيانات تهيئة أولية (تجريبية)
            </button>
          )}
          {isManager && hasAnyDemoData && (
            <button type="button" disabled={busy} onClick={handleClearDemo} className={btnDangerCls}>
              <Trash2 className="h-4 w-4" /> حذف جميع السجلات التجريبية
            </button>
          )}
        </div>
      </div>

      {/* User Management (RBAC) */}
      {isManager && (
        <div className="panel-3d rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#E2E6EC] bg-[#F8F9FB] px-5 py-3 text-sm font-extrabold text-[#111318]">
            <Users className="h-4 w-4" /> إدارة المستخدمين والصلاحيات ({usersList.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-right text-sm">
              <thead className="border-b border-[#ECEEF2] text-xs font-bold text-[#475569]">
                <tr>
                  <th className="px-4 py-3">الاسم</th>
                  <th className="px-4 py-3">البريد الإلكتروني</th>
                  <th className="px-4 py-3">الدور الحالي</th>
                  <th className="px-4 py-3">تعديل الصلاحية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEF2]">
                {usersList.map((u) => (
                  <tr key={u.uid}>
                    <td className="px-4 py-3 font-bold text-[#111318]">{u.displayName}</td>
                    <td className="px-4 py-3 font-mono text-xs" dir="ltr">{u.email}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{ROLE_LABELS[u.role]}</td>
                    <td className="px-4 py-3">
                      {isAdmin && u.uid !== userProfile?.uid ? (
                        <select
                          value={u.role}
                          onChange={(e) => handleChangeRole(u, e.target.value as UserRole)}
                          className={`${inputCls} py-1 text-xs`}
                        >
                          {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                            <option key={r} value={r}>{ROLE_LABELS[r]}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-[#64748B]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Immutable Audit Trail */}
      {isManager && (
        <div className="panel-3d rounded-xl overflow-hidden">
          <div className="flex items-center gap-2 border-b border-[#E2E6EC] bg-[#F8F9FB] px-5 py-3 text-sm font-extrabold text-[#111318]">
            <History className="h-4 w-4" /> سجل المراجعة والتعديلات (Audit Trail) — غير قابل للتعديل أو الحذف
          </div>
          <div className="max-h-96 overflow-y-auto divide-y divide-[#ECEEF2]">
            {auditLogs.length === 0 ? (
              <div className="p-6 text-center text-xs text-[#64748B]">لا توجد حركات مسجلة بعد.</div>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-xs">
                  <div>
                    <span className="font-mono font-bold text-[#111318]" dir="ltr">{log.action}</span>
                    <span className="mx-2 text-[#CBD5E1]">·</span>
                    <span className="text-[#334155]">{log.summary}</span>
                  </div>
                  <div className="text-[#64748B]">
                    {log.actorName} ({log.actorRole || '—'})
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
