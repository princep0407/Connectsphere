import { KeyRound, Plus, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { listUsers, saveUserByAdmin, updateUserAccess, updateUserPassword } from '../../lib/firestoreService';
import { formatDateTime } from '../../lib/format';
import type { UserProfile, UserRole, UserStatus } from '../../types/models';
import { Button, EmptyState, Field, Modal, SectionHeader, SelectInput, SkeletonRows, TextInput } from '../ui/Primitives';

export function UsersView() {
  const { profile, isAdmin, notify, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [savingUid, setSavingUid] = useState<string | null>(null);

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
      <div className="space-y-5">
        <SectionHeader title={t('usersTitle')} subtitle={t('usersSubtitle')} />
        <EmptyState
          icon={<ShieldCheck className="h-5 w-5" />}
          title={t('usersTitle')}
          description={t('adminOnlyNotice')}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('usersTitle')}
        subtitle={t('usersSubtitle')}
        actions={
          <Button variant="primary" size="sm" onClick={() => setAddModalOpen(true)}>
            <Plus className="h-4 w-4" />
            {t('addUser')}
          </Button>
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
