import { Building2, CalendarDays, CheckCircle2, Clock, Eye, EyeOff, Languages, Lock, ShieldOff, User } from 'lucide-react';
import { useState } from 'react';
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
    <div className="min-h-[100dvh] bg-slate-50 grid lg:grid-cols-12 items-stretch overflow-x-clip">
      {/* Left Architectural Visual Panel */}
      <div className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-slate-900">
        {!imgFailed && (
          <img
            src={HERO_IMAGE}
            alt="ConnectSphere executive atrium"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 h-full w-full object-cover scale-105 animate-pulse transition-transform duration-1000"
            style={{ animationDuration: '8s' }}
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(135deg, rgba(15,23,42,0.85) 0%, rgba(30,27,75,0.78) 50%, rgba(15,23,42,0.92) 100%)',
          }}
        />
        <div className="relative z-10 flex flex-col justify-between p-10 text-white h-full w-full">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-indigo-600/30 p-2 border border-indigo-400/30 backdrop-blur-md shadow-lg">
              <BrandMark size={30} />
            </div>
            <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-white via-indigo-100 to-indigo-300 bg-clip-text text-transparent">
              {t('appName')}
            </span>
          </div>

          <div className="space-y-8 my-auto">
            <div className="space-y-3">
              <div className="inline-flex items-center gap-2 rounded-full bg-indigo-500/20 border border-indigo-400/30 px-3 py-1 text-xs font-medium text-indigo-200">
                <span className="h-2 w-2 rounded-full bg-indigo-400 animate-ping" />
                Enterprise Unified Cloud Platform
              </div>
              <h2 className="text-3xl font-bold tracking-tight leading-snug text-balance">
                {t('tagline')}
              </h2>
              <p className="text-sm text-slate-300 leading-relaxed max-w-md">{t('subTagline')}</p>
            </div>

            <div className="grid gap-4 pt-6 border-t border-white/15 text-xs">
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-indigo-600/20 p-2 text-indigo-300 border border-indigo-400/20 shrink-0">
                  <Building2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">{t('featureCloudTitle')}</div>
                  <div className="text-slate-300 mt-0.5">{t('featureCloudDesc')}</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-indigo-600/20 p-2 text-indigo-300 border border-indigo-400/20 shrink-0">
                  <CalendarDays className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">{t('featureEventsTitle')}</div>
                  <div className="text-slate-300 mt-0.5">{t('featureEventsDesc')}</div>
                </div>
              </div>
              <div className="flex items-start gap-3">
                <div className="rounded-lg bg-indigo-600/20 p-2 text-indigo-300 border border-indigo-400/20 shrink-0">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
                <div>
                  <div className="font-semibold text-white">{t('featureFinanceTitle')}</div>
                  <div className="text-slate-300 mt-0.5">{t('featureFinanceDesc')}</div>
                </div>
              </div>
            </div>
          </div>

          <div className="text-xs text-slate-400 flex items-center justify-between pt-4 border-t border-white/10">
            <span>ConnectSphere Security Core</span>
            <span>v2.5 · Enterprise Edition</span>
          </div>
        </div>
      </div>

      {/* Right Login Panel with Stylish UI & UX Animation */}
      <div className="lg:col-span-7 flex flex-col justify-between p-4 sm:p-10 lg:p-12 bg-gradient-to-br from-slate-50 via-indigo-50/30 to-slate-100">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 lg:hidden">
            <BrandMark size={28} />
            <span className="text-base font-semibold tracking-tight text-slate-900">
              {t('appName')}
            </span>
          </div>
          <div className="hidden lg:block" />

          {/* Language Selector with Clickable Globe / Languages Icon */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setLangMenuOpen(!langMenuOpen)}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/90 backdrop-blur-md px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition-all cursor-pointer"
            >
              <Languages className="h-4 w-4 text-indigo-700" />
              <span>{lang === 'en' ? 'English' : 'ગુજરાતી'}</span>
            </button>

            {langMenuOpen && (
              <>
                <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} aria-hidden="true" />
                <div className="absolute right-0 mt-2 w-36 rounded-xl border border-slate-200 bg-white py-1 shadow-lg z-50 animate-fadeIn">
                  <button
                    type="button"
                    onClick={() => {
                      setLang('en');
                      setLangMenuOpen(false);
                    }}
                    className={`w-full text-left px-4 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      lang === 'en' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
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
                      lang === 'gu' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    ગુજરાતી
                  </button>
                </div>
              </>
            )}
          </div>
        </div>

        <div className="mx-auto w-full max-w-md py-6 sm:py-8 space-y-5 sm:space-y-6 animate-fadeIn">
          <div className="space-y-2 text-center lg:text-left">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
              {t('signInTitle')}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">{t('signInSubtitle')}</p>
          </div>

          <div className="rounded-2xl border border-slate-200/80 bg-white/90 backdrop-blur-xl p-5 sm:p-7 shadow-xl shadow-slate-200/50 space-y-5 transition-all duration-300">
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 transition-all font-mono"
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
                    className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-10 py-2.5 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/20 transition-all font-mono"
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
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
                {authError}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-500 pt-6">
          <span className="font-semibold text-slate-700">ConnectSphere</span>
          <span>English · ગુજરાતી · INR (₹)</span>
        </div>
      </div>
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
