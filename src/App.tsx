/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { PendingAccessScreen, SignInScreen } from './components/auth/SignInScreen';
import { AppShell } from './components/layout/AppShell';
import { QuickSearchModal } from './components/layout/QuickSearchModal';
import { ConfirmModal, ErrorBoundary, ToastHost } from './components/ui/Primitives';
import { CompaniesView } from './components/views/CompaniesView';
import { ContactsView } from './components/views/ContactsView';
import { DashboardView } from './components/views/DashboardView';
import { DynamicListsView } from './components/views/DynamicListsView';
import { EventsView } from './components/views/EventsView';
import { FinanceView } from './components/views/FinanceView';
import { LegacyArchiveView } from './components/views/LegacyArchiveView';
import { ReportsView } from './components/views/ReportsView';
import { UsersView } from './components/views/UsersView';
import { AppProvider, useApp } from './context/AppContext';
import type { NavSection } from './types/models';

function ConnectSphereApp() {
  const { authReady, profile, isActiveMember, isAdmin } = useApp();
  const [section, setSection] = useState<NavSection>('dashboard');
  const [focusId, setFocusId] = useState<string | undefined>(undefined);
  const [searchOpen, setSearchOpen] = useState(false);

  const handleNavigate = (next: NavSection, recordId?: string) => {
    setSection(next);
    setFocusId(recordId);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-sm text-slate-500">Loading ConnectSphere...</div>
      </div>
    );
  }

  if (!profile) {
    return <SignInScreen />;
  }

  if (!isActiveMember) {
    return <PendingAccessScreen />;
  }

  return (
    <AppShell
      activeSection={section}
      onSelectSection={(s) => handleNavigate(s, undefined)}
      onOpenSearch={() => setSearchOpen(true)}
    >
      {section === 'dashboard' && <DashboardView onNavigate={(s) => handleNavigate(s)} />}
      {section === 'companies' && <CompaniesView focusId={focusId} />}
      {section === 'contacts' && <ContactsView focusId={focusId} />}
      {section === 'events' && <EventsView focusId={focusId} />}
      {section === 'lists' && <DynamicListsView focusId={focusId} />}
      {section === 'finance' && <FinanceView focusId={focusId} />}
      {section === 'archive' && <LegacyArchiveView />}
      {section === 'reports' && <ReportsView onNavigate={handleNavigate} />}
      {section === 'users' && (isAdmin ? <UsersView /> : <DashboardView onNavigate={(s) => handleNavigate(s)} />)}

      <QuickSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        onNavigate={handleNavigate}
      />
      <ConfirmModal />
      <ToastHost />
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <ConnectSphereApp />
      </AppProvider>
    </ErrorBoundary>
  );
}
