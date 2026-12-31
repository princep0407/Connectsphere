import {
  AlertCircle,
  Archive,
  ArrowRight,
  Building2,
  CalendarDays,
  ListChecks,
  Plus,
  Users,
  Wallet,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { getFriendlyFirestoreError } from '../../lib/firebase';
import {
  fetchDashboardCounts,
  fetchRecentActivity,
  listCommitments,
  listEvents,
  listLegacyBatches,
} from '../../lib/firestoreService';
import { formatDate, formatDateTime, formatINR, formatNumberIN } from '../../lib/format';
import type { ActivityLog, Commitment, EventRecord, NavSection } from '../../types/models';
import { Button, SectionHeader, SkeletonRows } from '../ui/Primitives';

export function DashboardView({
  onNavigate,
}: {
  onNavigate: (section: NavSection) => void;
}) {
  const { t, canManageDirectoryAndFinance, canManageEventsAndLists } = useApp();
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [counts, setCounts] = useState({
    companies: 0,
    contacts: 0,
    events: 0,
    lists: 0,
    archiveRows: 0,
  });
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [activity, setActivity] = useState<ActivityLog[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [cmRes, evRes, batRes, actRes] = await Promise.allSettled([
        listCommitments(),
        listEvents(),
        listLegacyBatches(),
        fetchRecentActivity(10),
      ]);

      const errors: unknown[] = [];
      let evList: EventRecord[] = [];
      let batCount: number | undefined;
      let archiveRows = 0;

      if (cmRes.status === 'fulfilled') {
        setCommitments(cmRes.value);
      } else {
        errors.push(cmRes.reason);
      }

      if (evRes.status === 'fulfilled') {
        evList = evRes.value;
        setEvents(evRes.value);
      } else {
        errors.push(evRes.reason);
      }

      if (batRes.status === 'fulfilled') {
        batCount = batRes.value.length;
        archiveRows = batRes.value.reduce((sum, b) => sum + Number(b.rowCount || 0), 0);
      } else {
        errors.push(batRes.reason);
      }

      if (actRes.status === 'fulfilled') {
        setActivity(actRes.value);
      } else {
        errors.push(actRes.reason);
      }

      // Reuse already-fetched events and batches lengths to avoid duplicate count RPCs
      try {
        const c = await fetchDashboardCounts({
          events: evRes.status === 'fulfilled' ? evList.length : undefined,
          archiveBatches: batCount,
        });
        setCounts({
          companies: c.companies,
          contacts: c.contacts,
          events: c.events,
          lists: c.lists,
          archiveRows: batRes.status === 'fulfilled' ? archiveRows : c.archiveBatches,
        });
      } catch (countErr) {
        errors.push(countErr);
        setCounts((prev) => ({
          ...prev,
          events: evRes.status === 'fulfilled' ? evList.length : prev.events,
          archiveRows: batRes.status === 'fulfilled' ? archiveRows : prev.archiveRows,
        }));
      }

      if (errors.length > 0) {
        setLoadError(getFriendlyFirestoreError(errors[0]));
      }
    } catch (err) {
      setLoadError(getFriendlyFirestoreError(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totalCommitted = commitments.reduce((s, c) => s + Number(c.committedAmount || 0), 0);
  const totalReceived = commitments.reduce((s, c) => s + Number(c.receivedAmount || 0), 0);
  const totalPending = commitments.reduce((s, c) => s + Number(c.balanceAmount || 0), 0);
  const collectionPct = totalCommitted > 0 ? Math.min(100, Math.round((totalReceived / totalCommitted) * 100)) : 0;

  const activeEvents = events.filter((e) => e.status !== 'completed').slice(0, 5);

  const kpis = [
    { label: t('kpiCompanies'), value: formatNumberIN(counts.companies), section: 'companies' as NavSection, icon: <Building2 className="h-4 w-4 text-slate-400" /> },
    { label: t('kpiContacts'), value: formatNumberIN(counts.contacts), section: 'contacts' as NavSection, icon: <Users className="h-4 w-4 text-slate-400" /> },
    { label: t('kpiEvents'), value: formatNumberIN(counts.events), section: 'events' as NavSection, icon: <CalendarDays className="h-4 w-4 text-slate-400" /> },
    { label: t('kpiArchiveRows'), value: formatNumberIN(counts.archiveRows), section: 'archive' as NavSection, icon: <Archive className="h-4 w-4 text-slate-400" /> },
  ];

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('dashTitle')}
        subtitle={t('dashSubtitle')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => void load()}>
              {t('refresh')}
            </Button>
            {canManageDirectoryAndFinance && (
              <Button variant="primary" size="sm" onClick={() => onNavigate('companies')}>
                <Plus className="h-3.5 w-3.5" />
                {t('addCompany')}
              </Button>
            )}
          </>
        }
      />

      {loadError && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <AlertCircle className="h-4 w-4 text-amber-700 shrink-0" />
            <span>{loadError}</span>
          </span>
          <Button variant="secondary" size="sm" onClick={() => void load()}>
            {t('refresh')}
          </Button>
        </div>
      )}

      {/* Primary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border border-slate-200 bg-slate-200 rounded-lg overflow-hidden">
        {kpis.map((item) => (
          <button
            key={item.label}
            type="button"
            onClick={() => onNavigate(item.section)}
            className="bg-white p-3.5 sm:p-5 text-left hover:bg-slate-50 transition-colors cursor-pointer group min-w-0"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="truncate">{item.label}</span>
              <span className="shrink-0">{item.icon}</span>
            </div>
            <div className="mt-2 sm:mt-2.5 text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 font-mono font-tabular truncate">
              {loading ? '—' : item.value}
            </div>
            <div className="mt-1 sm:mt-1.5 inline-flex items-center gap-1 text-xs text-indigo-700 opacity-80 group-hover:opacity-100">
              <span>{t('view')}</span>
              <ArrowRight className="h-3 w-3" />
            </div>
          </button>
        ))}
      </div>

      {/* Financial Overview Bar + Quick Actions */}
      <div className="grid lg:grid-cols-12 gap-4 sm:gap-6 items-start">
        <div className="lg:col-span-8 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t('financialSummary')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('finance')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer"
            >
              {t('navFinance')} →
            </button>
          </div>

          <div className="grid sm:grid-cols-3 gap-4 pt-1">
            <div>
              <div className="text-xs text-slate-500">{t('kpiCommitted')}</div>
              <div className="mt-1 text-lg font-semibold text-slate-900 font-mono font-tabular">
                {loading ? '—' : formatINR(totalCommitted)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">{t('kpiReceived')}</div>
              <div className="mt-1 text-lg font-semibold text-emerald-700 font-mono font-tabular">
                {loading ? '—' : formatINR(totalReceived)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">{t('kpiPending')}</div>
              <div className="mt-1 text-lg font-semibold text-amber-700 font-mono font-tabular">
                {loading ? '—' : formatINR(totalPending)}
              </div>
            </div>
          </div>

          <div className="space-y-1.5 pt-2">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t('collectionProgress')}</span>
              <span className="font-mono font-tabular text-slate-700 font-medium">{collectionPct}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-700 transition-all duration-300"
                style={{ width: `${collectionPct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">{t('quickActions')}</h2>
          <div className="divide-y divide-slate-100">
            {[
              { label: t('addCompany'), section: 'companies' as NavSection, icon: <Building2 className="h-4 w-4" />, show: canManageDirectoryAndFinance },
              { label: t('addContact'), section: 'contacts' as NavSection, icon: <Users className="h-4 w-4" />, show: canManageDirectoryAndFinance },
              { label: t('addEvent'), section: 'events' as NavSection, icon: <CalendarDays className="h-4 w-4" />, show: canManageEventsAndLists },
              { label: t('createList'), section: 'lists' as NavSection, icon: <ListChecks className="h-4 w-4" />, show: canManageEventsAndLists },
              { label: t('addCommitment'), section: 'finance' as NavSection, icon: <Wallet className="h-4 w-4" />, show: canManageDirectoryAndFinance },
              { label: t('importWorkbook'), section: 'archive' as NavSection, icon: <Archive className="h-4 w-4" />, show: canManageDirectoryAndFinance },
            ].map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => onNavigate(action.section)}
                className="w-full flex items-center justify-between py-2.5 text-sm text-slate-700 hover:text-indigo-700 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <span className="text-slate-400">{action.icon}</span>
                  <span>{action.label}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 text-slate-300" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Split: Active Events & Recent Activity */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">{t('upcomingEvents')}</h2>
            <button
              type="button"
              onClick={() => onNavigate('events')}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 cursor-pointer"
            >
              {t('all')} →
            </button>
          </div>
          {loading ? (
            <SkeletonRows rows={3} cols={3} />
          ) : activeEvents.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-5 py-8 text-center text-xs text-slate-500">
              {t('emptyEvents')}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                    <th className="px-4 py-2.5">{t('eventName')}</th>
                    <th className="px-4 py-2.5">{t('startDate')}</th>
                    <th className="px-4 py-2.5 text-right">{t('participants')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {activeEvents.map((ev) => (
                    <tr
                      key={ev.id}
                      onClick={() => onNavigate('events')}
                      className="h-10 hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 truncate max-w-[220px]">{ev.name}</div>
                        <div className="text-xs text-slate-500 truncate max-w-[220px]">{ev.location}</div>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 font-mono font-tabular whitespace-nowrap">
                        {formatDate(ev.startDate)}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs text-slate-700 font-mono font-tabular">
                        {formatNumberIN(ev.registrationCount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">{t('recentActivity')}</h2>
          {loading ? (
            <SkeletonRows rows={4} cols={2} />
          ) : activity.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-white px-5 py-8 text-center text-xs text-slate-500">
              {t('noActivityYet')}
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white divide-y divide-slate-100">
              {activity.map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 sm:gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{item.title}</div>
                    <div className="text-xs text-slate-500 truncate">
                      {item.entityType} · {item.action} · {item.actorName}
                    </div>
                  </div>
                  <span className="text-[11px] text-slate-400 font-mono font-tabular whitespace-nowrap shrink-0">
                    {formatDateTime(item.createdAt)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
