import { Download, Printer } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../../context/AppContext';
import {
  listCommitments,
  listCompanies,
  listContacts,
  listDynamicLists,
  listEventRegistrations,
  listEvents,
  listLegacyBatches,
} from '../../lib/firestoreService';
import { exportToCSV, formatINR, formatNumberIN } from '../../lib/format';
import type {
  Commitment,
  Company,
  Contact,
  DynamicList,
  EventRecord,
  EventRegistration,
  LegacyBatch,
  PaymentMode,
} from '../../types/models';
import { Button, SectionHeader, SelectInput, SkeletonRows } from '../ui/Primitives';

export function ReportsView() {
  const { notify, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [lists, setLists] = useState<DynamicList[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [batches, setBatches] = useState<LegacyBatch[]>([]);
  const [allRegs, setAllRegs] = useState<EventRegistration[]>([]);
  const [yearFilter, setYearFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'seva' | 'yajman' | 'invitee'>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, ct, ev, ls, cm, bt] = await Promise.all([
        listCompanies(),
        listContacts(),
        listEvents(),
        listDynamicLists(),
        listCommitments(),
        listLegacyBatches(),
      ]);
      const regLists = await Promise.all(ev.map((e) => listEventRegistrations(e.id)));
      setCompanies(c);
      setContacts(ct);
      setEvents(ev);
      setLists(ls);
      setCommitments(cm);
      setBatches(bt);
      setAllRegs(regLists.flat());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const financeSummary = useMemo(() => {
    const committed = commitments.reduce((s, x) => s + Number(x.committedAmount || 0), 0);
    const received = commitments.reduce((s, x) => s + Number(x.receivedAmount || 0), 0);
    const balance = commitments.reduce((s, x) => s + Number(x.balanceAmount || 0), 0);
    const rate = committed > 0 ? Math.round((received / committed) * 100) : 0;

    const byStatus = [
      {
        name: t('statusPending'),
        value: commitments.filter((x) => x.status === 'pending').reduce((s, x) => s + x.balanceAmount, 0),
        color: '#D97706',
      },
      {
        name: t('statusPartial'),
        value: commitments.filter((x) => x.status === 'partial').reduce((s, x) => s + x.receivedAmount, 0),
        color: '#4338CA',
      },
      {
        name: t('statusCompleted'),
        value: commitments.filter((x) => x.status === 'completed').reduce((s, x) => s + x.receivedAmount, 0),
        color: '#15803D',
      },
    ];

    return { committed, received, balance, rate, byStatus };
  }, [commitments, t]);

  const eventChartData = useMemo(() => {
    return events.slice(0, 8).map((ev) => ({
      name: ev.name.length > 18 ? `${ev.name.slice(0, 18)}…` : ev.name,
      participants: ev.registrationCount,
    }));
  }, [events]);

  const companyByCategory = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of companies) {
      const key = c.category || 'Uncategorized';
      map.set(key, (map.get(key) ?? 0) + 1);
    }
    return Array.from(map.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }, [companies]);

  const archiveRowsTotal = batches.reduce((s, b) => s + Number(b.rowCount || 0), 0);

  const eventYearOf = (ev?: EventRecord) => (ev ? ev.year || (ev.startDate ? ev.startDate.slice(0, 4) : '') : '');

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    events.forEach((ev) => {
      const y = eventYearOf(ev);
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [events]);

  const eventsForYear = useMemo(() => {
    if (yearFilter === 'all') return events;
    return events.filter((ev) => eventYearOf(ev) === yearFilter);
  }, [events, yearFilter]);

  const modeText = (m?: PaymentMode | string) => {
    switch (m) {
      case 'cash': return t('modeCash');
      case 'online': return t('modeOnline');
      case 'upi': return t('modeUpi');
      case 'bank_transfer': return t('modeBank');
      case 'cheque': return t('modeCheque');
      case 'other': return t('modeOther');
      default: return '—';
    }
  };

  const eventWiseRows = useMemo(() => {
    const eventMap = new Map<string, EventRecord>();
    events.forEach((e) => eventMap.set(e.id, e));

    type Row = {
      key: string;
      eventName: string;
      year: string;
      category: 'seva' | 'yajman' | 'invitee' | 'other';
      categoryLabel: string;
      nameOrCompany: string;
      mobile: string;
      sankalp: number | null;
      deposit: number | null;
      pending: number | null;
      mode: string;
      receiverName: string;
      status: string;
    };

    const rows: Row[] = [];

    for (const cm of commitments) {
      if (!cm.eventId) continue;
      const ev = eventMap.get(cm.eventId);
      const yr = eventYearOf(ev);
      if (yearFilter !== 'all' && yr !== yearFilter) continue;
      if (eventFilter !== 'all' && cm.eventId !== eventFilter) continue;
      if (roleFilter !== 'all' && roleFilter !== 'seva') continue;
      rows.push({
        key: `cm_${cm.id}`,
        eventName: ev?.name || cm.eventName || '—',
        year: yr,
        category: 'seva',
        categoryLabel: t('roleFilterSeva'),
        nameOrCompany: [cm.companyName, cm.contactName].filter(Boolean).join(' · ') || cm.title,
        mobile: '',
        sankalp: cm.committedAmount,
        deposit: cm.receivedAmount,
        pending: cm.balanceAmount,
        mode: modeText(cm.lastPaymentMode),
        receiverName: cm.receiverName || '',
        status: cm.status,
      });
    }

    for (const r of allRegs) {
      const ev = eventMap.get(r.eventId);
      const yr = eventYearOf(ev);
      if (yearFilter !== 'all' && yr !== yearFilter) continue;
      if (eventFilter !== 'all' && r.eventId !== eventFilter) continue;
      const rt = (r.roleTag ?? '').toLowerCase();
      const isYajman = rt.includes('yajman') || rt.includes('યજમાન');
      const isInvitee = rt.includes('invite') || rt.includes('guest') || rt.includes('આમંત્રિત');
      const cat: Row['category'] = isYajman ? 'yajman' : isInvitee ? 'invitee' : 'other';
      if (roleFilter !== 'all' && roleFilter !== cat) continue;
      rows.push({
        key: `rg_${r.id}`,
        eventName: ev?.name || '—',
        year: yr,
        category: cat,
        categoryLabel: isYajman
          ? t('roleFilterYajman')
          : isInvitee
          ? t('roleFilterInvitee')
          : r.roleTag || t('participants'),
        nameOrCompany: [r.contactName, r.companyName].filter(Boolean).join(' · '),
        mobile: r.mobile || '',
        sankalp: null,
        deposit: null,
        pending: null,
        mode: '—',
        receiverName: '',
        status: r.attendanceStatus,
      });
    }

    return rows.sort((a, b) => (b.year || '').localeCompare(a.year || '') || a.eventName.localeCompare(b.eventName));
  }, [allRegs, commitments, eventFilter, events, roleFilter, t, yearFilter]);

  const handleExportEventWise = () => {
    exportToCSV(
      `event_wise_${roleFilter}_${yearFilter}`,
      ['Event', 'Year', 'Category / Role', 'Name / Company', 'Mobile', 'Sankalp (INR)', 'Deposit (INR)', 'Pending (INR)', 'Mode', 'Receiver Name', 'Status'],
      eventWiseRows.map((row) => [
        row.eventName,
        row.year,
        row.categoryLabel,
        row.nameOrCompany,
        row.mobile,
        row.sankalp ?? '',
        row.deposit ?? '',
        row.pending ?? '',
        row.mode === '—' ? '' : row.mode,
        row.receiverName,
        row.status,
      ])
    );
    notify(t('exportedSuccess'), 'info');
  };

  const handleExportSummary = () => {
    exportToCSV(
      'connectsphere_summary_report',
      ['Section', 'Metric', 'Value'],
      [
        ['Directory', 'Companies', companies.length],
        ['Directory', 'Contacts', contacts.length],
        ['Operations', 'Events', events.length],
        ['Operations', 'Dynamic Lists', lists.length],
        ['Archive', 'Imported Workbooks', batches.length],
        ['Archive', 'Archived Rows', archiveRowsTotal],
        ['Finance', 'Total Committed (INR)', financeSummary.committed],
        ['Finance', 'Total Received (INR)', financeSummary.received],
        ['Finance', 'Pending Balance (INR)', financeSummary.balance],
        ['Finance', 'Collection Rate (%)', financeSummary.rate],
      ]
    );
    notify(t('exportedSuccess'), 'info');
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <SectionHeader title={t('reportsTitle')} subtitle={t('reportsSubtitle')} />
        <SkeletonRows rows={6} cols={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <SectionHeader
        title={t('reportsTitle')}
        subtitle={t('reportsSubtitle')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={handleExportSummary}>
              <Download className="h-3.5 w-3.5" />
              {t('exportCsv')}
            </Button>
            <Button variant="primary" size="sm" onClick={() => window.print()}>
              <Printer className="h-3.5 w-3.5" />
              {t('print')}
            </Button>
          </>
        }
      />

      {/* Executive Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 bg-white rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200 print-break-inside-avoid">
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiCommitted')}</div>
          <div className="mt-1 text-lg font-semibold font-mono font-tabular text-slate-900">
            {formatINR(financeSummary.committed)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiReceived')}</div>
          <div className="mt-1 text-lg font-semibold font-mono font-tabular text-emerald-700">
            {formatINR(financeSummary.received)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiPending')}</div>
          <div className="mt-1 text-lg font-semibold font-mono font-tabular text-amber-700">
            {formatINR(financeSummary.balance)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('collectionRate')}</div>
          <div className="mt-1 text-lg font-semibold font-mono font-tabular text-indigo-700">
            {financeSummary.rate}%
          </div>
        </div>
      </div>

      {/* Charts */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 print-break-inside-avoid">
          <h2 className="text-sm font-semibold text-slate-900">{t('financeByStatus')}</h2>
          {commitments.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              {t('noDataYet')}
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financeSummary.byStatus} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip formatter={(val) => formatINR(Number(val))} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {financeSummary.byStatus.map((entry, index) => (
                      <Cell key={index} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 bg-white p-5 space-y-3 print-break-inside-avoid">
          <h2 className="text-sm font-semibold text-slate-900">{t('eventsBreakdown')}</h2>
          {eventChartData.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-xs text-slate-400">
              {t('noDataYet')}
            </div>
          ) : (
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={eventChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748B' }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="participants" name={t('participants')} fill="#4338CA" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Directory & Category Tables */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <h2 className="text-sm font-semibold text-slate-900">{t('reportDirectory')}</h2>
          </div>
          <table className="w-full text-sm">
            <tbody className="divide-y divide-slate-100">
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('kpiCompanies')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(companies.length)}
                </td>
              </tr>
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('kpiContacts')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(contacts.length)}
                </td>
              </tr>
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('kpiEvents')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(events.length)}
                </td>
              </tr>
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('navLists')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(lists.length)}
                </td>
              </tr>
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('importedBatches')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(batches.length)}
                </td>
              </tr>
              <tr className="h-10">
                <td className="px-4 text-slate-600">{t('archivedRows')}</td>
                <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                  {formatNumberIN(archiveRowsTotal)}
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <h2 className="text-sm font-semibold text-slate-900">{t('category')}</h2>
          </div>
          {companyByCategory.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">{t('noDataYet')}</div>
          ) : (
            <table className="w-full text-sm">
              <tbody className="divide-y divide-slate-100">
                {companyByCategory.slice(0, 10).map((row) => (
                  <tr key={row.category} className="h-10">
                    <td className="px-4 text-slate-700">{row.category}</td>
                    <td className="px-4 text-right font-mono font-tabular font-medium text-slate-900">
                      {formatNumberIN(row.count)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Event-Wise Seva, Invitee & Yajman History & Export */}
      <div className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">{t('eventWiseExportTitle')}</h2>
          <Button
            variant="primary"
            size="sm"
            onClick={handleExportEventWise}
            disabled={eventWiseRows.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportCsv')} ({eventWiseRows.length})
          </Button>
        </div>

        <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center no-print">
          <SelectInput
            value={yearFilter}
            onChange={(e) => {
              setYearFilter(e.target.value);
              setEventFilter('all');
            }}
            className="lg:w-36"
          >
            <option value="all">{t('allYears')}</option>
            {availableYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </SelectInput>
          <SelectInput
            value={eventFilter}
            onChange={(e) => setEventFilter(e.target.value)}
            className="lg:w-64"
          >
            <option value="all">{t('all')} {t('navEvents')}</option>
            {eventsForYear.map((ev) => (
              <option key={ev.id} value={ev.id}>
                {ev.name} {eventYearOf(ev) ? `(${eventYearOf(ev)})` : ''}
              </option>
            ))}
          </SelectInput>
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs lg:ml-auto overflow-x-auto">
            {(
              [
                { id: 'all', label: t('all') },
                { id: 'seva', label: t('roleFilterSeva') },
                { id: 'yajman', label: t('roleFilterYajman') },
                { id: 'invitee', label: t('roleFilterInvitee') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRoleFilter(opt.id)}
                className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  roleFilter === opt.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {eventWiseRows.length === 0 ? (
          <div className="px-4 py-8 text-center text-xs text-slate-400">{t('noMatches')}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/50 text-left text-xs font-medium text-slate-500">
                  <th className="px-4 py-2.5">{t('eventName')}</th>
                  <th className="px-4 py-2.5">{t('eventYear')}</th>
                  <th className="px-4 py-2.5">{t('category')}</th>
                  <th className="px-4 py-2.5">{t('fullName')} / {t('companyName')}</th>
                  <th className="px-4 py-2.5">{t('mobile')}</th>
                  <th className="px-4 py-2.5 text-right">{t('committedAmount')}</th>
                  <th className="px-4 py-2.5 text-right">{t('receivedAmount')}</th>
                  <th className="px-4 py-2.5 text-right">{t('balanceAmount')}</th>
                  <th className="px-4 py-2.5">{t('paymentMode')}</th>
                  <th className="px-4 py-2.5">{t('receiverName')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {eventWiseRows.slice(0, 100).map((row) => (
                  <tr key={row.key} className="h-10 hover:bg-slate-50">
                    <td className="px-4 py-2 text-xs font-medium text-slate-900 whitespace-nowrap">
                      {row.eventName}
                    </td>
                    <td className="px-4 py-2 text-xs font-mono font-tabular text-slate-600 whitespace-nowrap">
                      {row.year || '—'}
                    </td>
                    <td className="px-4 py-2 text-xs text-indigo-700 font-medium whitespace-nowrap">
                      {row.categoryLabel}
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-800">{row.nameOrCompany || '—'}</td>
                    <td className="px-4 py-2 text-xs font-mono font-tabular text-slate-600 whitespace-nowrap">
                      {row.mobile || '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                      {row.sankalp !== null ? formatINR(row.sankalp) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-emerald-700 whitespace-nowrap">
                      {row.deposit !== null ? formatINR(row.deposit) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-amber-700 whitespace-nowrap">
                      {row.pending !== null ? formatINR(row.pending) : '—'}
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-600 whitespace-nowrap">{row.mode}</td>
                    <td className="px-4 py-2 text-xs text-slate-700 whitespace-nowrap">
                      {row.receiverName || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
