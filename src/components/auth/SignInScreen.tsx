import {
  Clock,
  Eye,
  EyeOff,
  Languages,
  Lock,
  ShieldOff,
  User,
} from 'lucide-react';
import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { BrandMark, Button } from '../ui/Primitives';

const HERO_IMAGE = '/src/assets/images/signin_office_architecture_1798712893217.jpg';

export function SignInScreen() {
  const { loginWithUserId, authError, lang, setLang, t } = useApp();
  const [imgFailed, setImgFailed] = useState(false);
  const [userIdInput, setUserIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [mobileBotOpen, setMobileBotOpen] = useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState<'bot' | 'features'>('bot');

  const isGu = lang === 'gu';

  const handleFillDemo = (uid: string, pass: string) => {
    setUserIdInput(uid);
    setPasswordInput(pass);
    if (mobileBotOpen) {
      setMobileBotOpen(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userIdInput.trim() || !passwordInput) return;
    setLoading(true);
    try {
      await loginWithUserId(userIdInput, passwordInput);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 flex flex-col justify-between p-4 sm:p-8 font-sans">
      {/* Top Bar with Logo & Language Switcher */}
      <div className="flex items-center justify-between max-w-md mx-auto w-full pt-4">
        <div className="flex items-center gap-3">
          <div className="rounded-xl bg-indigo-600/30 p-2.5 border border-indigo-400/30 backdrop-blur-md shadow-lg">
            <BrandMark size={30} />
          </div>
          <span className="text-lg font-bold tracking-tight text-white">
            {t('appName')}
          </span>
        </div>

        {/* Language Selector */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setLangMenuOpen(!langMenuOpen)}
            className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 backdrop-blur-md px-3.5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-white/20 transition-all cursor-pointer"
          >
            <Languages className="h-4 w-4 text-indigo-300" />
            <span>{lang === 'en' ? 'English' : 'ગુજરાતી'}</span>
          </button>

          {langMenuOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setLangMenuOpen(false)}
                aria-hidden="true"
              />
              <div className="absolute right-0 mt-2 w-36 rounded-xl border border-slate-200 bg-white py-1 shadow-lg z-50 animate-fadeIn">
                <button
                  type="button"
                  onClick={() => {
                    setLang('en');
                    setLangMenuOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    lang === 'en'
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLang('gu');
                    setLangMenuOpen(false);
                  }}
                  className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                    lang === 'gu'
                      ? 'bg-indigo-50 text-indigo-700 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  ગુજરાતી
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Central Sign-In Card */}
      <div className="mx-auto w-full max-w-md py-6 my-auto">
        <div className="rounded-2xl border border-white/10 bg-white/95 backdrop-blur-xl p-6 sm:p-8 shadow-2xl shadow-indigo-950/50 space-y-5">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t('loginUserId')}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <User className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  required
                  placeholder="e.g. admin"
                  value={userIdInput}
                  onChange={(e) => setUserIdInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-hidden focus:ring-2 focus:ring-indigo-600/20 transition-all font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-700">
                {t('loginPassword')}
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400">
                  <Lock className="h-4 w-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="••••••••"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-hidden focus:ring-2 focus:ring-indigo-600/20 transition-all font-mono"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                  aria-label="Toggle password visibility"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-indigo-700 text-white py-3 text-sm font-semibold hover:bg-indigo-800 shadow-lg shadow-indigo-700/25 transition-all duration-200 cursor-pointer disabled:opacity-50 mt-2"
            >
              {loading ? t('loading') : t('signInWithEmailPass')}
            </button>
          </form>

          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-start gap-2">
              <ShieldOff className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
              <span>{authError}</span>
            </div>
          )}
        </div>
      </div>

      <div className="h-6" />
    </div>
  );
}


export function PendingAccessScreen() {
  const { profile, logOut, t, lang, setLang } = useApp();
  const isDisabled = profile?.status === 'disabled';

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex flex-col">
      <header className="h-14 sm:h-16 border-b border-slate-200 bg-white px-4 sm:px-8 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={28} />
          <span className="text-sm font-semibold text-slate-900 truncate">{t('appName')}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'gu' : 'en')}
            className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white cursor-pointer whitespace-nowrap"
          >
            <Languages className="h-3.5 w-3.5 text-indigo-700" />
            <span>{lang === 'en' ? 'ગુજરાતી' : 'English'}</span>
          </button>
          <Button variant="secondary" size="sm" onClick={() => void logOut()}>
            {t('signOut')}
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-5 sm:p-8 text-center space-y-5 shadow-xl shadow-slate-200/50">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-700">
            {isDisabled ? <ShieldOff className="h-6 w-6 text-red-600" /> : <Clock className="h-6 w-6 text-amber-600 animate-spin" style={{ animationDuration: '6s' }} />}
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900">
              {isDisabled ? t('disabledTitle') : t('pendingTitle')}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isDisabled ? t('disabledDesc') : t('pendingDesc')}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 px-4 py-2.5 text-xs text-slate-700 font-mono">
            ID: {profile?.userId}
          </div>
        </div>
      </main>
    </div>
  );
}
