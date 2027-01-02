import { Check, Info, KeyRound, Plus, Shield, ShieldCheck, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { listUsers, saveUserByAdmin, updateUserAccess, updateUserPassword } from '../../lib/firestoreService';
import { formatDateTime } from '../../lib/format';
import type { UserProfile, UserRole, UserStatus } from '../../types/models';
import { Button, EmptyState, Field, Modal, SectionHeader, SelectInput, SkeletonRows, TextInput } from '../ui/Primitives';

interface ControllerPermission {
  key: string;
  name: string;
  description: string;
  admin: string;
  manager: string;
  coordinator: string;
  viewer: string;
}

export function RolePermissionsTable() {
  const { t } = useApp();

  const permissions: ControllerPermission[] = [
    {
      key: 'users',
      name: t('navUsers'),
      description: 'Account creation, role assignments, activation, password reset',
      admin: t('permAccessFull'),
      manager: t('permAccessNone'),
      coordinator: t('permAccessNone'),
      viewer: t('permAccessNone'),
    },
    {
      key: 'companies',
      name: t('navCompanies') + ' & ' + t('navContacts'),
      description: 'Add, edit, link companies and contacts, sync directory',
      admin: t('permAccessFull'),
      manager: t('permAccessManage'),
      coordinator: t('permAccessViewExport'),
      viewer: t('permAccessViewExport'),
    },
    {
      key: 'events',
      name: t('navEvents'),
      description: 'Create events, yearly editions, participant registrations, attendance',
      admin: t('permAccessFull'),
      manager: t('permAccessManage'),
      coordinator: t('permAccessManage'),
      viewer: t('permAccessViewExport'),
    },
    {
      key: 'finance',
      name: t('navFinance'),
      description: 'Seva commitments, record payments, pending balances, receipts',
      admin: t('permAccessFull'),
      manager: t('permAccessManage'),
      coordinator: t('permAccessViewExport'),
      viewer: t('permAccessViewExport'),
    },
    {
      key: 'lists',
      name: t('navLists'),
      description: 'Custom dynamic lists, typed field schemas, entry management',
      admin: t('permAccessFull'),
      manager: t('permAccessManage'),
      coordinator: t('permAccessManage'),
      viewer: t('permAccessViewExport'),
    },
    {
      key: 'archive',
      name: t('navArchive'),
      description: 'Import Excel / CSV workbooks, map columns, legacy row search',
      admin: t('permAccessFull'),
      manager: t('permAccessManage'),
      coordinator: t('permAccessViewExport'),
      viewer: t('permAccessViewExport'),
    },
    {
      key: 'reports',
      name: t('navReports'),
      description: 'Executive KPIs, company & event spotlight analytics, charts',
      admin: t('permAccessFull'),
      manager: t('permAccessFull'),
      coordinator: t('permAccessFull'),
      viewer: t('permAccessFull'),
    },
    {
      key: 'export',
      name: t('exportLabel') + ' & ' + t('print'),
      description: 'CSV, Excel (.xlsx), formatted PDF documents, and print sheets',
      admin: t('permAccessFull'),
      manager: t('permAccessFull'),
      coordinator: t('permAccessFull'),
      viewer: t('permAccessFull'),
    },
    {
      key: 'deletion',
      name: t('permDeleteAccess'),
      description: 'Permanent record deletion across all system modules',
      admin: t('permAccessFull'),
      manager: t('permAccessNone'),
      coordinator: t('permAccessNone'),
      viewer: t('permAccessNone'),
    },
  ];

  const renderBadge = (val: string) => {
    if (val === t('permAccessFull')) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
          <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>{val}</span>
        </span>
      );
    }
    if (val === t('permAccessManage')) {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700">
          <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          <span>{val}</span>
        </span>
      );
    }
    if (val === t('permAccessViewExport')) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-slate-600">
          <span>{val}</span>
        </span>
      );
    }
    return <span className="text-xs text-slate-400 font-mono">—</span>;
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
              <th className="px-4 py-3 min-w-[200px]">{t('permFeature')}</th>
              <th className="px-4 py-3 min-w-[130px] font-bold text-slate-900">{t('roleAdmin')}</th>
              <th className="px-4 py-3 min-w-[140px]">{t('roleManager')}</th>
              <th className="px-4 py-3 min-w-[140px]">{t('roleCoordinator')}</th>
              <th className="px-4 py-3 min-w-[130px]">{t('roleViewer')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {permissions.map((p) => (
              <tr key={p.key} className="hover:bg-slate-50/60 transition-colors">
                <td className="px-4 py-3">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">{p.description}</div>
                </td>
                <td className="px-4 py-3">{renderBadge(p.admin)}</td>
                <td className="px-4 py-3">{renderBadge(p.manager)}</td>
                <td className="px-4 py-3">{renderBadge(p.coordinator)}</td>
                <td className="px-4 py-3">{renderBadge(p.viewer)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UsersView() {
  const { profile, isAdmin, notify, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  const [matrixModalOpen, setMatrixModalOpen] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('manager');
  const [newStatus, setNewStatus] = useState<UserStatus>('active');

  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [targetUserForPwd, setTargetUserForPwd] = useState<UserProfile | null>(null);
  const [updatedPassword, setUpdatedPassword] = useState('');

  const load = useCallback(async () => {
    if (!isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setUsers(await listUsers());
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpdateRoleStatus = async (target: UserProfile, nextRole: UserRole, nextStatus: UserStatus) => {
    if (!profile) return;
    setSavingUid(target.uid);
    try {
      await updateUserAccess(target, nextRole, nextStatus, profile);
      notify(t('savedSuccess'), 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    } finally {
      setSavingUid(null);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !newUserId.trim() || !newPassword || !newDisplayName.trim()) return;
    try {
      await saveUserByAdmin(
        {
          userId: newUserId.trim(),
          password: newPassword,
          displayName: newDisplayName.trim(),
          role: newRole,
          status: newStatus,
        },
        profile
      );
      notify(t('savedSuccess'), 'success');
      setAddModalOpen(false);
      setNewUserId('');
      setNewPassword('');
      setNewDisplayName('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to create user', 'error');
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !targetUserForPwd || !updatedPassword) return;
    try {
      await updateUserPassword(targetUserForPwd.uid, updatedPassword, profile);
      notify(t('savedSuccess'), 'success');
      setPwdModalOpen(false);
      setTargetUserForPwd(null);
      setUpdatedPassword('');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Password update failed', 'error');
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <SectionHeader
          title={t('roleMatrixTitle')}
          subtitle={t('roleMatrixSubtitle')}
        />
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-indigo-600/10 p-2 text-indigo-700">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Your Current Account Role</div>
              <div className="text-sm font-semibold text-indigo-900 capitalize">
                {profile?.role ? t(`role${profile.role.charAt(0).toUpperCase() + profile.role.slice(1)}` as any) : 'Viewer'} · {profile?.displayName}
              </div>
            </div>
          </div>
          <span className="text-xs text-slate-500 sm:text-right">
            {t('adminOnlyNotice')}
          </span>
        </div>
        <RolePermissionsTable />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('usersTitle')}
        subtitle={t('usersSubtitle')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setMatrixModalOpen(true)}>
              <ShieldCheck className="h-4 w-4 text-indigo-700" />
              <span>{t('roleMatrixTitle')}</span>
            </Button>
            <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
              <Plus className="h-4 w-4" />
              <span>{t('addUser')}</span>
            </Button>
          </>
        }
      />

      {loading ? (
        <SkeletonRows rows={4} cols={5} />
      ) : (
        <div className="rounded-xl border border-slate-200 bg-white overflow-x-auto shadow-sm">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-3">{t('userName')}</th>
                <th className="px-4 py-3">{t('userId')}</th>
                <th className="px-4 py-3">{t('userRole')}</th>
                <th className="px-4 py-3">{t('userStatus')}</th>
                <th className="px-4 py-3">{t('lastUpdated')}</th>
                <th className="px-4 py-3 text-right">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.uid === profile?.uid;
                return (
                  <tr key={u.uid} className="h-14 hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      {u.displayName}
                      {isSelf && <span className="ml-2 text-xs font-normal text-indigo-700">· You</span>}
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-700 bg-slate-50/50 rounded">{u.userId}</td>
                    <td className="px-4 py-3 min-w-[140px]">
                      <SelectInput
                        value={u.role}
                        disabled={isSelf || savingUid === u.uid}
                        onChange={(e) =>
                          void handleUpdateRoleStatus(
                            u,
                            e.target.value as UserRole,
                            u.status === 'pending' && e.target.value !== 'pending' ? 'active' : u.status
                          )
                        }
                        className="py-1.5 text-xs"
                      >
                        <option value="admin">{t('roleAdmin')}</option>
                        <option value="manager">{t('roleManager')}</option>
                        <option value="coordinator">{t('roleCoordinator')}</option>
                        <option value="viewer">{t('roleViewer')}</option>
                        <option value="pending">{t('rolePending')}</option>
                      </SelectInput>
                    </td>
                    <td className="px-4 py-3 min-w-[125px]">
                      <SelectInput
                        value={u.status}
                        disabled={isSelf || savingUid === u.uid}
                        onChange={(e) => void handleUpdateRoleStatus(u, u.role, e.target.value as UserStatus)}
                        className="py-1.5 text-xs"
                      >
                        <option value="active">{t('statusActive')}</option>
                        <option value="pending">{t('statusPending')}</option>
                        <option value="disabled">{t('statusDisabled')}</option>
                      </SelectInput>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono font-tabular text-slate-500 whitespace-nowrap">
                      {formatDateTime(u.updatedAt)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setTargetUserForPwd(u);
                          setUpdatedPassword('');
                          setPwdModalOpen(true);
                        }}
                      >
                        <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                        <span className="hidden sm:inline">{t('changePassword')}</span>
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Embedded Role Permissions & Access Guide */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-indigo-700 shrink-0" />
            <h2 className="text-sm font-semibold text-slate-900">{t('roleMatrixTitle')}</h2>
          </div>
          <span className="text-xs text-slate-500">4 Active System Roles (Admin · Manager · Coordinator · Viewer)</span>
        </div>
        <p className="text-xs text-slate-500">
          {t('roleMatrixSubtitle')}
        </p>
        <RolePermissionsTable />
      </div>

      {/* Role Permissions Matrix Modal */}
      <Modal
        open={matrixModalOpen}
        title={t('roleMatrixTitle')}
        subtitle={t('roleMatrixSubtitle')}
        onClose={() => setMatrixModalOpen(false)}
        maxWidth="max-w-4xl"
        footer={
          <Button variant="primary" onClick={() => setMatrixModalOpen(false)}>
            {t('close')}
          </Button>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            ConnectSphere enforces a 4-tier Role-Based Access Control (RBAC) architecture. Every action and database mutation is validated both on the client controllers and server-side Firestore security rules.
          </p>
          <RolePermissionsTable />
        </div>
      </Modal>

      {/* Add User Modal */}
      <Modal
        open={addModalOpen}
        title={t('addUser')}
        onClose={() => setAddModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setAddModalOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" onClick={handleCreateUser}>
              {t('save')}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateUser} className="space-y-4">
          <Field label={t('userName')} required>
            <TextInput
              required
              placeholder="e.g. Rahul Patel"
              value={newDisplayName}
              onChange={(e) => setNewDisplayName(e.target.value)}
            />
          </Field>
          <Field label={t('userId')} required hint="Unique login ID (e.g. rahul)">
            <TextInput
              required
              placeholder="e.g. rahul"
              value={newUserId}
              onChange={(e) => setNewUserId(e.target.value)}
              className="font-mono"
            />
          </Field>
          <Field label={t('password')} required>
            <TextInput
              type="password"
              required
              placeholder="••••••••"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="font-mono"
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label={t('userRole')}>
              <SelectInput value={newRole} onChange={(e) => setNewRole(e.target.value as UserRole)}>
                <option value="admin">{t('roleAdmin')}</option>
                <option value="manager">{t('roleManager')}</option>
                <option value="coordinator">{t('roleCoordinator')}</option>
                <option value="viewer">{t('roleViewer')}</option>
              </SelectInput>
            </Field>
            <Field label={t('userStatus')}>
              <SelectInput value={newStatus} onChange={(e) => setNewStatus(e.target.value as UserStatus)}>
                <option value="active">{t('statusActive')}</option>
                <option value="pending">{t('statusPending')}</option>
                <option value="disabled">{t('statusDisabled')}</option>
              </SelectInput>
            </Field>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal
        open={pwdModalOpen}
        title={`${t('changePassword')} — ${targetUserForPwd?.displayName || ''}`}
        onClose={() => setPwdModalOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPwdModalOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" onClick={handlePasswordReset}>
              {t('save')}
            </Button>
          </>
        }
      >
        <form onSubmit={handlePasswordReset} className="space-y-4">
          <Field label={t('newPassword')} required>
            <TextInput
              type="password"
              required
              placeholder="Enter new secure password"
              value={updatedPassword}
              onChange={(e) => setUpdatedPassword(e.target.value)}
              className="font-mono"
            />
          </Field>
        </form>
      </Modal>
    </div>
  );
}
