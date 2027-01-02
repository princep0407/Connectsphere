import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getRolePermissions } from '../lib/firestoreService';
import { getTranslations, type TranslationKey } from '../lib/i18n';
import {
  DEFAULT_ROLE_PERMISSIONS,
  type Language,
  type PermissionKey,
  type PermissionLevel,
  type RolePermissionsConfig,
  type UserProfile,
} from '../types/models';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'error' | 'info';
}

export interface ConfirmState {
  title: string;
  description: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}

interface AppContextValue {
  authReady: boolean;
  profile: UserProfile | null;
  authError: string | null;
  loginWithUserId: (userId: string, pass: string) => Promise<void>;
  logOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;

  isActiveMember: boolean;
  isAdmin: boolean;
  canManageUsers: boolean;
  canManageCompanies: boolean;
  canManageContacts: boolean;
  canManageEvents: boolean;
  canManageFinance: boolean;
  canManageLists: boolean;
  canManageArchive: boolean;
  canDelete: boolean;
  canExport: boolean;
  canViewReports: boolean;
  canManageDirectoryAndFinance: boolean;
  canManageEventsAndLists: boolean;

  rolePermissions: RolePermissionsConfig;
  updateRolePermissionsState: (next: RolePermissionsConfig) => void;
  hasPermission: (key: PermissionKey, requiredLevel?: 'view' | 'manage' | 'full') => boolean;

  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: TranslationKey) => string;

  toasts: ToastItem[];
  notify: (message: string, tone?: 'success' | 'error' | 'info') => void;
  dismissToast: (id: string) => void;

  confirmState: ConfirmState | null;
  confirmAction: (state: ConfirmState) => void;
  closeConfirm: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const LANG_STORAGE_KEY = 'connectsphere_lang';
const SESSION_UID_KEY = 'connectsphere_session_uid';

async function ensureDefaultAdmin(): Promise<void> {
  try {
    const q = query(collection(db, 'users'), where('userId', '==', 'admin'), limit(1));
    const snap = await getDocs(q);
    if (snap.empty) {
      const adminUid = 'usr_admin';
      const adminPayload = {
        uid: adminUid,
        userId: 'admin',
        password: 'admin123',
        displayName: 'System Administrator',
        role: 'admin',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', adminUid), adminPayload, { merge: true });
      await setDoc(doc(db, 'admins', adminUid), {
        uid: adminUid,
        email: 'admin',
        grantedAt: serverTimestamp(),
      }, { merge: true });
    }
  } catch (err) {
    console.warn('Ensure default admin skipped:', err);
  }
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionsConfig>(DEFAULT_ROLE_PERMISSIONS);

  const [lang, setLangState] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem(LANG_STORAGE_KEY);
      return saved === 'gu' ? 'gu' : 'en';
    } catch {
      return 'en';
    }
  });

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(LANG_STORAGE_KEY, next);
    } catch {
      // ignore
    }
    document.documentElement.lang = next === 'gu' ? 'gu' : 'en';
  }, []);

  const notify = useCallback((message: string, tone: 'success' | 'error' | 'info' = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const confirmAction = useCallback((state: ConfirmState) => {
    setConfirmState(state);
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmState(null);
  }, []);

  const loadSession = useCallback(async () => {
    try {
      await ensureDefaultAdmin();
      try {
        const perms = await getRolePermissions();
        setRolePermissions(perms);
      } catch (pErr) {
        console.warn('Role permissions load warning:', pErr);
      }

      const storedUid = localStorage.getItem(SESSION_UID_KEY);
      if (!storedUid) {
        setProfile(null);
        setAuthReady(true);
        return;
      }
      const uSnap = await getDoc(doc(db, 'users', storedUid));
      if (uSnap.exists()) {
        const data = uSnap.data() as UserProfile;
        if (data.status === 'active') {
          setProfile(data);
        } else {
          localStorage.removeItem(SESSION_UID_KEY);
          setProfile(null);
        }
      } else {
        localStorage.removeItem(SESSION_UID_KEY);
        setProfile(null);
      }
    } catch (err) {
      console.error('Failed to load session:', err);
      setProfile(null);
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void loadSession();
  }, [loadSession]);

  const loginWithUserId = useCallback(async (userIdInput: string, passInput: string) => {
    setAuthError(null);
    const cleanId = userIdInput.trim().toLowerCase();
    if (!cleanId || !passInput) {
      setAuthError('Please enter both User ID and Password.');
      return;
    }
    try {
      await ensureDefaultAdmin();
      const q = query(collection(db, 'users'), where('userId', '==', cleanId), limit(1));
      const snap = await getDocs(q);
      if (snap.empty) {
        setAuthError('Invalid User ID or Password.');
        return;
      }
      const userDoc = snap.docs[0];
      const userData = userDoc.data() as UserProfile & { password?: string };

      if (userData.password !== passInput) {
        setAuthError('Invalid User ID or Password.');
        return;
      }

      if (userData.status === 'disabled') {
        setAuthError('Your account has been disabled by administrator.');
        return;
      }

      localStorage.setItem(SESSION_UID_KEY, userData.uid);
      setProfile(userData);
      setAuthError(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, 'users/login');
    }
  }, []);

  const logOut = useCallback(async () => {
    try {
      localStorage.removeItem(SESSION_UID_KEY);
    } catch {
      // ignore
    }
    setProfile(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!profile) return;
    try {
      const snap = await getDoc(doc(db, 'users', profile.uid));
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      }
    } catch (err) {
      console.error('Refresh profile error:', err);
    }
  }, [profile]);

  const dict = useMemo(() => getTranslations(lang), [lang]);
  const t = useCallback((key: TranslationKey) => dict[key] ?? key, [dict]);

  const updateRolePermissionsState = useCallback((next: RolePermissionsConfig) => {
    setRolePermissions(next);
  }, []);

  const hasPermission = useCallback(
    (key: PermissionKey, requiredLevel: 'view' | 'manage' | 'full' = 'view'): boolean => {
      if (!profile || profile.status !== 'active') return false;
      if (profile.role === 'admin') return true;

      let level: PermissionLevel | undefined = profile.customPermissions?.[key];
      if (!level) {
        const role = profile.role as 'admin' | 'manager' | 'coordinator' | 'viewer';
        level = rolePermissions[role]?.[key] ?? 'none';
      }

      if (level === 'none') return false;
      if (requiredLevel === 'view') {
        return level === 'view' || level === 'manage' || level === 'full';
      }
      if (requiredLevel === 'manage') {
        return level === 'manage' || level === 'full';
      }
      if (requiredLevel === 'full') {
        return level === 'full';
      }
      return false;
    },
    [profile, rolePermissions]
  );

  const isActive = profile?.status === 'active';
  const isAdmin = Boolean(isActive && profile?.role === 'admin');
  const canManageUsers = Boolean(isActive && (isAdmin || hasPermission('users', 'full')));
  const canManageCompanies = Boolean(isActive && hasPermission('companies', 'manage'));
  const canManageContacts = Boolean(isActive && hasPermission('companies', 'manage'));
  const canManageEvents = Boolean(isActive && hasPermission('events', 'manage'));
  const canManageFinance = Boolean(isActive && hasPermission('finance', 'manage'));
  const canManageLists = Boolean(isActive && hasPermission('lists', 'manage'));
  const canManageArchive = Boolean(isActive && hasPermission('archive', 'manage'));
  const canDelete = Boolean(isActive && (isAdmin || hasPermission('deletion', 'full')));
  const canExport = Boolean(isActive && (isAdmin || hasPermission('export', 'view')));
  const canViewReports = Boolean(isActive && (isAdmin || hasPermission('reports', 'view')));

  const canManageDirectoryAndFinance = Boolean(canManageCompanies || canManageFinance);
  const canManageEventsAndLists = Boolean(canManageEvents || canManageLists);
  const isActiveMember = Boolean(
    isActive &&
      (profile?.role === 'admin' ||
        profile?.role === 'manager' ||
        profile?.role === 'coordinator' ||
        profile?.role === 'viewer')
  );

  const value: AppContextValue = useMemo(
    () => ({
      authReady,
      profile,
      authError,
      loginWithUserId,
      logOut,
      refreshProfile,
      isActiveMember,
      isAdmin,
      canManageUsers,
      canManageCompanies,
      canManageContacts,
      canManageEvents,
      canManageFinance,
      canManageLists,
      canManageArchive,
      canDelete,
      canExport,
      canViewReports,
      canManageDirectoryAndFinance,
      canManageEventsAndLists,
      rolePermissions,
      updateRolePermissionsState,
      hasPermission,
      lang,
      setLang,
      t,
      toasts,
      notify,
      dismissToast,
      confirmState,
      confirmAction,
      closeConfirm,
    }),
    [
      authReady,
      profile,
      authError,
      loginWithUserId,
      logOut,
      refreshProfile,
      isActiveMember,
      isAdmin,
      canManageUsers,
      canManageCompanies,
      canManageContacts,
      canManageEvents,
      canManageFinance,
      canManageLists,
      canManageArchive,
      canDelete,
      canExport,
      canViewReports,
      canManageDirectoryAndFinance,
      canManageEventsAndLists,
      rolePermissions,
      updateRolePermissionsState,
      hasPermission,
      lang,
      setLang,
      t,
      toasts,
      notify,
      dismissToast,
      confirmState,
      confirmAction,
      closeConfirm,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
