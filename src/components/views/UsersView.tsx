import {
  Check,
  Edit3,
  Info,
  KeyRound,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Shield,
  ShieldCheck,
  Sliders,
  X,
} from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  listUsers,
  saveRolePermissions,
  saveUserByAdmin,
  updateUserAccess,
  updateUserCustomPermissions,
  updateUserPassword,
} from '../../lib/firestoreService';
import { formatDateTime } from '../../lib/format';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type PermissionKey,
  type PermissionLevel,
  type RolePermissionsConfig,
  type UserProfile,
  type UserRole,
  type UserStatus,
} from '../../types/models';
import {
  Button,
  Field,
  Modal,
  SectionHeader,
  SelectInput,
  SkeletonRows,
  TextInput,
} from '../ui/Primitives';

interface ControllerDefinition {
  key: PermissionKey;
  name: string;
  description: string;
  type: 'crud' | 'view_or_none' | 'full_or_none' | 'admin_only';
}

interface RolePermissionsTableProps {
  permissions: RolePermissionsConfig;
  editable?: boolean;
  onPermissionChange?: (
    role: 'manager' | 'coordinator' | 'viewer',
    key: PermissionKey,
    level: PermissionLevel
  ) => void;
}

export function RolePermissionsTable({
  permissions,
  editable = false,
  onPermissionChange,
}: RolePermissionsTableProps) {
  const { t } = useApp();

  const controllers: ControllerDefinition[] = [
    {
      key: 'users',
      name: t('navUsers'),
      description: 'Account creation, role assignments, activation, password reset',
      type: 'admin_only',
    },
    {
      key: 'companies',
      name: t('navCompanies') + ' & ' + t('navContacts'),
      description: 'Add, edit, link companies and contacts, sync directory',
      type: 'crud',
    },
    {
      key: 'events',
      name: t('navEvents'),
      description: 'Create events, yearly editions, participant registrations, attendance',
      type: 'crud',
    },
    {
      key: 'finance',
      name: t('navFinance'),
      description: 'Seva commitments, record payments, pending balances, receipts',
      type: 'crud',
    },
    {
      key: 'lists',
      name: t('navLists'),
      description: 'Custom dynamic lists, typed field schemas, entry management',
      type: 'crud',
    },
    {
      key: 'archive',
      name: t('navArchive'),
      description: 'Import Excel / CSV workbooks, map columns, legacy row search',
      type: 'crud',
    },
    {
      key: 'reports',
      name: t('navReports'),
      description: 'Executive KPIs, company & event spotlight analytics, charts',
      type: 'view_or_none',
    },
    {
      key: 'export',
      name: t('exportLabel') + ' & ' + t('print'),
      description: 'CSV, Excel (.xlsx), formatted PDF documents, and print sheets',
      type: 'view_or_none',
    },
    {
      key: 'deletion',
      name: t('permDeleteAccess'),
      description: 'Permanent record deletion across all system modules',
      type: 'full_or_none',
    },
  ];

  const renderBadge = (level: PermissionLevel, isDeletion = false) => {
    if (level === 'full') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
          <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
          <span>{isDeletion ? t('levelAllowed') : t('levelFull')}</span>
        </span>
      );
    }
    if (level === 'manage') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700">
          <Check className="h-3.5 w-3.5 text-indigo-600 shrink-0" />
          <span>{t('levelManage')}</span>
        </span>
      );
    }
    if (level === 'view') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-700">
          <span>{t('levelView')}</span>
        </span>
      );
    }
    return <span className="text-xs text-slate-400 font-mono">—</span>;
  };

  const renderEditor = (
    role: 'manager' | 'coordinator' | 'viewer',
    key: PermissionKey,
    type: ControllerDefinition['type']
  ) => {
    const currentLevel = permissions[role]?.[key] ?? 'none';

    if (type === 'admin_only') {
      return (
        <select
          value={currentLevel}
          onChange={(e) => onPermissionChange?.(role, key, e.target.value as PermissionLevel)}
          className="w-full text-xs rounded-md border border-slate-200 bg-white px-2 py-1 focus:ring-1 focus:ring-indigo-500"
        >
          <option value="none">{t('levelNone')}</option>
          <option value="full">{t('levelFull')}</option>
        </select>
      );
    }

    if (type === 'crud') {
      return (
        <select
          value={currentLevel}
          onChange={(e) => onPermissionChange?.(role, key, e.target.value as PermissionLevel)}
          className="w-full text-xs rounded-md border border-slate-200 bg-white px-2 py-1 focus:ring-1 focus:ring-indigo-500"
        >
          <option value="manage">{t('levelManage')}</option>
          <option value="view">{t('levelView')}</option>
          <option value="none">{t('levelNone')}</option>
        </select>
      );
    }

    if (type === 'view_or_none') {
      return (
        <select
          value={currentLevel}
          onChange={(e) => onPermissionChange?.(role, key, e.target.value as PermissionLevel)}
          className="w-full text-xs rounded-md border border-slate-200 bg-white px-2 py-1 focus:ring-1 focus:ring-indigo-500"
        >
          <option value="full">{t('levelFull')}</option>
          <option value="none">{t('levelNone')}</option>
        </select>
      );
    }

    // full_or_none (deletion)
    return (
      <select
        value={currentLevel}
        onChange={(e) => onPermissionChange?.(role, key, e.target.value as PermissionLevel)}
        className="w-full text-xs rounded-md border border-slate-200 bg-white px-2 py-1 focus:ring-1 focus:ring-indigo-500"
      >
        <option value="none">{t('levelBlocked')}</option>
        <option value="full">{t('levelAllowed')}</option>
      </select>
    );
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden shadow-xs">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
              <th className="px-4 py-3 min-w-[200px]">{t('permFeature')}</th>
              <th className="px-4 py-3 min-w-[140px] font-bold text-slate-900">
                <span className="flex items-center gap-1.5">
                  <Lock className="h-3 w-3 text-slate-400" />
                  <span>{t('roleAdmin')}</span>
                </span>
              </th>
              <th className="px-4 py-3 min-w-[150px]">{t('roleManager')}</th>
              <th className="px-4 py-3 min-w-[150px]">{t('roleCoordinator')}</th>
              <th className="px-4 py-3 min-w-[150px]">{t('roleViewer')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {controllers.map((c) => {
              const isDeletion = c.key === 'deletion';
              return (
                <tr key={c.key} className="hover:bg-slate-50/60 transition-colors">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500">{c.description}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                      <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                      <span>{isDeletion ? t('levelAllowed') : t('levelFull')}</span>
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {editable
                      ? renderEditor('manager', c.key, c.type)
                      : renderBadge(permissions.manager[c.key], isDeletion)}
                  </td>
                  <td className="px-4 py-3">
                    {editable
                      ? renderEditor('coordinator', c.key, c.type)
                      : renderBadge(permissions.coordinator[c.key], isDeletion)}
                  </td>
                  <td className="px-4 py-3">
                    {editable
                      ? renderEditor('viewer', c.key, c.type)
                      : renderBadge(permissions.viewer[c.key], isDeletion)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function UsersView() {
  const { profile, isAdmin, rolePermissions, updateRolePermissionsState, notify, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);

  // Role Permissions Matrix State
  const [matrixModalOpen, setMatrixModalOpen] = useState(false);
  const [matrixEditing, setMatrixEditing] = useState(false);
  const [draftRolePermissions, setDraftRolePermissions] =
    useState<RolePermissionsConfig>(rolePermissions);
  const [savingMatrix, setSavingMatrix] = useState(false);

  // Add User Modal State
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('manager');
  const [newStatus, setNewStatus] = useState<UserStatus>('active');

  // Change Password Modal State
  const [pwdModalOpen, setPwdModalOpen] = useState(false);
  const [targetUserForPwd, setTargetUserForPwd] = useState<UserProfile | null>(null);
  const [updatedPassword, setUpdatedPassword] = useState('');

  // Per-User Permissions Modal State
  const [userPermsModalOpen, setUserPermsModalOpen] = useState(false);
  const [targetUserForPerms, setTargetUserForPerms] = useState<UserProfile | null>(null);
  const [customOverrideActive, setCustomOverrideActive] = useState(false);
  const [userDraftPerms, setUserDraftPerms] = useState<Partial<Record<PermissionKey, PermissionLevel>>>({});
  const [savingUserPerms, setSavingUserPerms] = useState(false);

  // Keep draft in sync with active permissions when not editing
  useEffect(() => {
    if (!matrixEditing) {
      setDraftRolePermissions(rolePermissions);
    }
  }, [rolePermissions, matrixEditing]);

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

  const handleUpdateRoleStatus = async (
    target: UserProfile,
    nextRole: UserRole,
    nextStatus: UserStatus
  ) => {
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

  // Matrix Edit Handlers
  const handleRolePermChange = (
    role: 'manager' | 'coordinator' | 'viewer',
    key: PermissionKey,
    level: PermissionLevel
  ) => {
    setDraftRolePermissions((prev) => ({
      ...prev,
      [role]: {
        ...prev[role],
        [key]: level,
      },
    }));
  };

  const handleSaveMatrix = async () => {
    if (!profile) return;
    setSavingMatrix(true);
    try {
      await saveRolePermissions(draftRolePermissions, profile);
      updateRolePermissionsState(draftRolePermissions);
      notify(t('savedSuccess'), 'success');
      setMatrixEditing(false);
      setMatrixModalOpen(false);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save permissions failed', 'error');
    } finally {
      setSavingMatrix(false);
    }
  };

  const handleResetMatrixDefaults = () => {
    setDraftRolePermissions(DEFAULT_ROLE_PERMISSIONS);
  };

  // User Custom Permissions Handlers
  const handleOpenUserPermsModal = (u: UserProfile) => {
    setTargetUserForPerms(u);
    const hasCustom = Boolean(u.customPermissions && Object.keys(u.customPermissions).length > 0);
    setCustomOverrideActive(hasCustom);
    setUserDraftPerms(u.customPermissions || {});
    setUserPermsModalOpen(true);
  };

  const handleSaveUserPerms = async () => {
    if (!profile || !targetUserForPerms) return;
    setSavingUserPerms(true);
    try {
      const payload = customOverrideActive ? userDraftPerms : null;
      await updateUserCustomPermissions(targetUserForPerms.uid, payload, profile);
      notify(t('savedSuccess'), 'success');
      setUserPermsModalOpen(false);
      setTargetUserForPerms(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save user permissions failed', 'error');
    } finally {
      setSavingUserPerms(false);
    }
  };

  const handleResetUserPermsToRole = async () => {
    if (!profile || !targetUserForPerms) return;
    setSavingUserPerms(true);
    try {
      await updateUserCustomPermissions(targetUserForPerms.uid, null, profile);
      notify(t('savedSuccess'), 'success');
      setCustomOverrideActive(false);
      setUserDraftPerms({});
      setUserPermsModalOpen(false);
      setTargetUserForPerms(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Reset failed', 'error');
    } finally {
      setSavingUserPerms(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <SectionHeader title={t('roleMatrixTitle')} subtitle={t('roleMatrixSubtitle')} />
        <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="rounded-lg bg-indigo-600/10 p-2 text-indigo-700">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <div className="text-xs text-slate-500">Your Current Account Role</div>
              <div className="text-sm font-semibold text-indigo-900 capitalize">
                {profile?.role
                  ? t(`role${profile.role.charAt(0).toUpperCase() + profile.role.slice(1)}` as any)
                  : 'Viewer'}{' '}
                · {profile?.displayName}
              </div>
            </div>
          </div>
          <span className="text-xs text-slate-500 sm:text-right">{t('adminOnlyNotice')}</span>
        </div>
        <RolePermissionsTable permissions={rolePermissions} />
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
                const hasCustomPerms = Boolean(
                  u.customPermissions && Object.keys(u.customPermissions).length > 0
                );
                return (
                  <tr key={u.uid} className="h-14 hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span>{u.displayName}</span>
                        {isSelf && (
                          <span className="text-xs font-normal text-indigo-700">· You</span>
                        )}
                        {hasCustomPerms && (
                          <span className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] font-medium bg-amber-50 text-amber-800 border border-amber-200">
                            <Sliders className="h-2.5 w-2.5" />
                            <span>{t('customPermissions')}</span>
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-700 bg-slate-50/50 rounded">
                      {u.userId}
                    </td>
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
                        onChange={(e) =>
                          void handleUpdateRoleStatus(u, u.role, e.target.value as UserStatus)
                        }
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
                      <div className="inline-flex items-center gap-1.5 justify-end">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenUserPermsModal(u)}
                          title={t('userPermissions')}
                          className="px-2"
                        >
                          <Sliders className="h-3.5 w-3.5 text-indigo-700" />
                          <span className="hidden md:inline">{t('userPermissions')}</span>
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => {
                            setTargetUserForPwd(u);
                            setUpdatedPassword('');
                            setPwdModalOpen(true);
                          }}
                          className="px-2"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-slate-500" />
                          <span className="hidden md:inline">{t('changePassword')}</span>
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Embedded Role Permissions & Access Matrix Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5 space-y-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-indigo-700 shrink-0" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{t('roleMatrixTitle')}</h2>
              <p className="text-xs text-slate-500">{t('roleMatrixSubtitle')}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {matrixEditing ? (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleResetMatrixDefaults}
                  disabled={savingMatrix}
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('resetDefaultPermissions')}</span>
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setDraftRolePermissions(rolePermissions);
                    setMatrixEditing(false);
                  }}
                  disabled={savingMatrix}
                >
                  <X className="h-3.5 w-3.5" />
                  <span>{t('cancel')}</span>
                </Button>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={handleSaveMatrix}
                  disabled={savingMatrix}
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{savingMatrix ? t('saving') : t('savePermissions')}</span>
                </Button>
              </>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setDraftRolePermissions(rolePermissions);
                  setMatrixEditing(true);
                }}
              >
                <Edit3 className="h-3.5 w-3.5" />
                <span>{t('editPermissions')}</span>
              </Button>
            )}
          </div>
        </div>

        {matrixEditing && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900 flex items-start gap-2">
            <Info className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">{t('rolePermissionsEditTitle')}</div>
              <div>{t('lockedAdminHelp')}</div>
            </div>
          </div>
        )}

        <RolePermissionsTable
          permissions={matrixEditing ? draftRolePermissions : rolePermissions}
          editable={matrixEditing}
          onPermissionChange={handleRolePermChange}
        />
      </div>

      {/* Role Permissions Matrix Modal (Full-Screen/Modal View) */}
      <Modal
        open={matrixModalOpen}
        title={t('roleMatrixTitle')}
        subtitle={t('roleMatrixSubtitle')}
        onClose={() => setMatrixModalOpen(false)}
        maxWidth="max-w-4xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <span className="text-xs text-slate-500 hidden sm:inline">{t('lockedAdminHelp')}</span>
            <Button variant="primary" onClick={() => setMatrixModalOpen(false)}>
              {t('close')}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 leading-relaxed">
            ConnectSphere Role-Based Access Control (RBAC) architecture allows you to customize
            what each role can create, edit, view, export, or delete across all system controllers.
          </p>
          <RolePermissionsTable permissions={rolePermissions} />
        </div>
      </Modal>

      {/* Per-User Permissions Editor Modal */}
      <Modal
        open={userPermsModalOpen}
        title={`${t('userPermissions')} — ${targetUserForPerms?.displayName || ''}`}
        subtitle={`Login ID: ${targetUserForPerms?.userId || ''} · Base Role: ${
          targetUserForPerms?.role
            ? t(`role${targetUserForPerms.role.charAt(0).toUpperCase() + targetUserForPerms.role.slice(1)}` as any)
            : ''
        }`}
        onClose={() => setUserPermsModalOpen(false)}
        maxWidth="max-w-2xl"
        footer={
          <div className="flex items-center justify-between w-full flex-wrap gap-2">
            {customOverrideActive ? (
              <Button
                variant="secondary"
                size="sm"
                onClick={handleResetUserPermsToRole}
                disabled={savingUserPerms}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>{t('inheritFromRole')}</span>
              </Button>
            ) : (
              <span className="text-xs text-slate-500">{t('inheritFromRole')}</span>
            )}
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                onClick={() => setUserPermsModalOpen(false)}
                disabled={savingUserPerms}
              >
                {t('cancel')}
              </Button>
              <Button
                variant="primary"
                onClick={handleSaveUserPerms}
                disabled={savingUserPerms}
              >
                {savingUserPerms ? t('saving') : t('save')}
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold text-slate-900">{t('customOverrideMode')}</div>
                <div className="text-xs text-slate-500">
                  {customOverrideActive
                    ? 'Individual controller permissions override this user\'s default role.'
                    : 'This user is currently using standard permissions from their assigned role.'}
                </div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={customOverrideActive}
                  onChange={(e) => {
                    const active = e.target.checked;
                    setCustomOverrideActive(active);
                    if (active && targetUserForPerms) {
                      // Initialize user draft with current role permissions as starting point
                      const baseRole = targetUserForPerms.role as 'admin' | 'manager' | 'coordinator' | 'viewer';
                      const base = rolePermissions[baseRole] || DEFAULT_ROLE_PERMISSIONS.viewer;
                      setUserDraftPerms(targetUserForPerms.customPermissions || { ...base });
                    }
                  }}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-slate-200 peer-focus:outline-hidden rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
              </label>
            </div>
          </div>

          {customOverrideActive && (
            <div className="space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                {t('userPermissionsEditTitle')}
              </div>
              <div className="rounded-lg border border-slate-200 divide-y divide-slate-100 overflow-hidden">
                {[
                  {
                    key: 'companies' as PermissionKey,
                    name: `${t('navCompanies')} & ${t('navContacts')}`,
                    options: ['manage', 'view', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'events' as PermissionKey,
                    name: t('navEvents'),
                    options: ['manage', 'view', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'finance' as PermissionKey,
                    name: t('navFinance'),
                    options: ['manage', 'view', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'lists' as PermissionKey,
                    name: t('navLists'),
                    options: ['manage', 'view', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'archive' as PermissionKey,
                    name: t('navArchive'),
                    options: ['manage', 'view', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'reports' as PermissionKey,
                    name: t('navReports'),
                    options: ['full', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'export' as PermissionKey,
                    name: `${t('exportLabel')} & ${t('print')}`,
                    options: ['full', 'none'] as PermissionLevel[],
                  },
                  {
                    key: 'deletion' as PermissionKey,
                    name: t('permDeleteAccess'),
                    options: ['none', 'full'] as PermissionLevel[],
                  },
                ].map((item) => {
                  const currentVal =
                    userDraftPerms[item.key] ??
                    rolePermissions[
                      (targetUserForPerms?.role as 'admin' | 'manager' | 'coordinator' | 'viewer') || 'viewer'
                    ]?.[item.key] ??
                    'none';

                  return (
                    <div
                      key={item.key}
                      className="flex items-center justify-between px-3.5 py-2.5 text-xs hover:bg-slate-50 transition-colors"
                    >
                      <span className="font-medium text-slate-800">{item.name}</span>
                      <select
                        value={currentVal}
                        onChange={(e) =>
                          setUserDraftPerms((prev) => ({
                            ...prev,
                            [item.key]: e.target.value as PermissionLevel,
                          }))
                        }
                        className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs focus:ring-1 focus:ring-indigo-500 font-medium"
                      >
                        {item.options.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt === 'full'
                              ? item.key === 'deletion'
                                ? t('levelAllowed')
                                : t('levelFull')
                              : opt === 'manage'
                              ? t('levelManage')
                              : opt === 'view'
                              ? t('levelView')
                              : item.key === 'deletion'
                              ? t('levelBlocked')
                              : t('levelNone')}
                          </option>
                        ))}
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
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

