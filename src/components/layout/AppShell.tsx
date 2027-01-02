import {
  Archive,
  BarChart3,
  Building2,
  CalendarDays,
  Languages,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import type { TranslationKey } from '../../lib/i18n';
import type { NavSection } from '../../types/models';
import { BrandMark } from '../ui/Primitives';

interface NavGroup {
  labelKey: TranslationKey;
  items: { id: NavSection; labelKey: TranslationKey; icon: React.ReactNode; adminOnly?: boolean }[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    labelKey: 'navGroupOverview',
    items: [
      { id: 'dashboard', labelKey: 'navDashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
      { id: 'reports', labelKey: 'navReports', icon: <BarChart3 className="h-4 w-4" /> },
    ],
  },
  {
    labelKey: 'navGroupDirectory',
    items: [
      { id: 'companies', labelKey: 'navCompanies', icon: <Building2 className="h-4 w-4" /> },
      { id: 'contacts', labelKey: 'navContacts', icon: <Users className="h-4 w-4" /> },
    ],
  },
  {
    labelKey: 'navGroupOperations',
    items: [
      { id: 'events', labelKey: 'navEvents', icon: <CalendarDays className="h-4 w-4" /> },
      { id: 'lists', labelKey: 'navLists', icon: <ListChecks className="h-4 w-4" /> },
    ],
  },
  {
    labelKey: 'navGroupFinanceArchive',
    items: [
      { id: 'finance', labelKey: 'navFinance', icon: <Wallet className="h-4 w-4" /> },
      { id: 'archive', labelKey: 'navArchive', icon: <Archive className="h-4 w-4" /> },
    ],
  },
  {
    labelKey: 'navGroupAdmin',
    items: [
      { id: 'users', labelKey: 'navUsers', icon: <ShieldCheck className="h-4 w-4" />, adminOnly: true },
    ],
  },
];

const SECTION_LABEL_KEYS: Record<NavSection, TranslationKey> = {
  dashboard: 'navDashboard',
  companies: 'navCompanies',
  contacts: 'navContacts',
  events: 'navEvents',
  lists: 'navLists',
  finance: 'navFinance',
  archive: 'navArchive',
  reports: 'navReports',
  users: 'navUsers',
};

export function AppShell({
  activeSection,
  onSelectSection,
  onOpenSearch,
  children,
}: {
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  onOpenSearch: () => void;
  children: React.ReactNode;
}) {
  const { profile, isAdmin, logOut, lang, setLang, t } = useApp();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenSearch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenSearch]);

  const roleLabel =
    profile?.role === 'admin'
      ? t('roleAdmin')
      : profile?.role === 'manager'
      ? t('roleManager')
      : profile?.role === 'coordinator'
      ? t('roleCoordinator')
      : t('roleViewer');

  const navContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between px-4 border-b border-slate-200">
        <button
          type="button"
          onClick={() => {
            onSelectSection('dashboard');
            setMobileOpen(false);
          }}
          className="flex items-center gap-2.5 cursor-pointer"
        >
          <BrandMark size={26} />
          <span className="text-sm font-semibold tracking-tight text-slate-900 whitespace-nowrap">
            {t('appName')}
          </span>
        </button>
        <button
          type="button"
          className="lg:hidden rounded-md p-1 text-slate-500 hover:bg-slate-100 cursor-pointer"
          onClick={() => setMobileOpen(false)}
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Main navigation">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.labelKey} className="space-y-1">
              <div className="px-2.5 pb-1 text-[11px] font-medium text-slate-400">
                {t(group.labelKey)}
              </div>
              {visibleItems.map((item) => {
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-indigo-50 text-indigo-800 font-medium'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <span className={active ? 'text-indigo-700' : 'text-slate-400'}>{item.icon}</span>
                    <span className="truncate">{t(item.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          );
        })}
      </nav>

      <div className="border-t border-slate-200 p-3 space-y-2.5">
        <div className="flex items-center gap-2.5 px-2">
          {profile?.photoURL ? (
            <img
              src={profile.photoURL}
              alt={profile.displayName}
              referrerPolicy="no-referrer"
              className="h-8 w-8 rounded-full border border-slate-200 object-cover shrink-0"
            />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-800 shrink-0">
              {(profile?.displayName || 'U').slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs font-semibold text-slate-900">
              {profile?.displayName}
            </div>
            <div className="truncate text-[11px] text-slate-500">
              {roleLabel} · INR
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void logOut()}
          className="w-full flex items-center gap-2 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
        >
          <LogOut className="h-3.5 w-3.5 text-slate-400" />
          <span>{t('signOut')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[100dvh] bg-slate-50 flex overflow-x-clip app-screen-shell">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-[248px] shrink-0 border-r border-slate-200 bg-white sticky top-0 h-screen no-print">
        {navContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div className="w-[272px] max-w-[85vw] bg-white border-r border-slate-200 h-[100dvh] shadow-lg">
            {navContent}
          </div>
          <button
            type="button"
            className="flex-1 bg-slate-900/35"
            aria-label="Close menu"
            onClick={() => setMobileOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-14 border-b border-slate-200 bg-white/95 backdrop-blur px-3 sm:px-6 flex items-center justify-between gap-2 sm:gap-4 no-print">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              className="lg:hidden rounded-md min-h-[40px] min-w-[40px] flex items-center justify-center text-slate-600 hover:bg-slate-100 cursor-pointer shrink-0"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 whitespace-nowrap">{t('appName')}</span>
              <span className="hidden sm:inline text-slate-300">/</span>
              <span className="font-medium text-slate-900 truncate">
                {t(SECTION_LABEL_KEYS[activeSection])}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onOpenSearch}
              aria-label={t('quickSearch')}
              className="flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-slate-50 min-h-[38px] min-w-[38px] sm:min-w-0 sm:min-h-0 px-2.5 py-1.5 text-xs text-slate-500 hover:bg-white hover:border-slate-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t('quickSearch')}</span>
              <kbd className="hidden md:inline rounded bg-white border border-slate-200 px-1 py-0.5 text-[10px] font-mono text-slate-400">
                Ctrl K
              </kbd>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen(!langMenuOpen)}
                className="flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-white hover:border-slate-300 transition-colors cursor-pointer"
              >
                <Languages className="h-3.5 w-3.5 text-indigo-700" />
                <span>{lang === 'en' ? 'EN' : 'ગુજરાતી'}</span>
              </button>

              {langMenuOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setLangMenuOpen(false)} aria-hidden="true" />
                  <div className="absolute right-0 mt-2 w-32 rounded-lg border border-slate-200 bg-white py-1 shadow-lg z-50">
                    <button
                      type="button"
                      onClick={() => {
                        setLang('en');
                        setLangMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        lang === 'en' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      English (EN)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLang('gu');
                        setLangMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                        lang === 'gu' ? 'bg-indigo-50 text-indigo-700 font-semibold' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      ગુજરાતી (GU)
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1320px] min-w-0 mx-auto px-3 sm:px-6 py-4 sm:py-6 print-surface">
          {children}
        </main>
      </div>
    </div>
  );
}
