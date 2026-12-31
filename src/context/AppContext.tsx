import { collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { getTranslations, type TranslationKey } from '../lib/i18n';
import type { Language, UserProfile } from '../types/models';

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
  canManageDirectoryAndFinance: boolean;
  canManageEventsAndLists: boolean;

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

  const isActive = profile?.status === 'active';
  const isAdmin = Boolean(isActive && profile?.role === 'admin');
  const canManageDirectoryAndFinance = Boolean(
    isActive && (profile?.role === 'admin' || profile?.role === 'manager')
  );
  const canManageEventsAndLists = Boolean(
    isActive &&
      (profile?.role === 'admin' || profile?.role === 'manager' || profile?.role === 'coordinator')
  );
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
      canManageDirectoryAndFinance,
      canManageEventsAndLists,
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
      canManageDirectoryAndFinance,
      canManageEventsAndLists,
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
