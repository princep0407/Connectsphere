import {
  ArrowLeft,
  CalendarDays,
  Download,
  Pencil,
  Plus,
  Printer,
  Search,
  Trash2,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  deleteEvent,
  deleteEventRegistration,
  listAllEventRegistrations,
  listCommitments,
  listCompanies,
  listContacts,
  listEventRegistrations,
  listEvents,
  saveEvent,
  saveEventRegistration,
} from '../../lib/firestoreService';
import { exportToCSV, exportToExcel, formatDate, formatINR, formatNumberIN, todayISO } from '../../lib/format';
import { exportGenericTablePdf } from '../../lib/pdfExport';
import type {
  AttendanceStatus,
  Commitment,
  Company,
  Contact,
  EventRecord,
  EventRegistration,
  EventStatus,
  PaymentMode,
} from '../../types/models';
import {
  Button,
  EmptyState,
  ExportGroup,
  Field,
  Modal,
  SectionHeader,
  SelectInput,
  SkeletonRows,
  TextArea,
  TextInput,
} from '../ui/Primitives';

const EMPTY_EVENT = {
  id: undefined as string | undefined,
  name: '',
  year: String(new Date().getFullYear()),
  startDate: todayISO(),
  endDate: '',
  location: '',
  description: '',
  remark: '',
  status: 'upcoming' as EventStatus,
};

const EMPTY_REG = {
  id: undefined as string | undefined,
  contactId: '',
  contactName: '',
  companyId: '',
  companyName: '',
  mobile: '',
  roleTag: 'Invitee',
  attendanceStatus: 'registered' as AttendanceStatus,
  notes: '',
};

export function EventsView({ focusId }: { focusId?: string }) {
  const { profile, isAdmin, canManageEventsAndLists, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [allRegs, setAllRegs] = useState<EventRegistration[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | EventStatus>('all');

  const [eventModal, setEventModal] = useState(false);
  const [eventForm, setEventForm] = useState(EMPTY_EVENT);
  const [saving, setSaving] = useState(false);

  const [activeEvent, setActiveEvent] = useState<EventRecord | null>(null);
  const [regs, setRegs] = useState<EventRegistration[]>([]);
  const [regsLoading, setRegsLoading] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const [regFilterMode, setRegFilterMode] = useState<'all' | 'participated' | 'invited' | 'yajman'>('all');
  const [regModal, setRegModal] = useState(false);
  const [regForm, setRegForm] = useState(EMPTY_REG);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ev, ct, cp, cm] = await Promise.all([
        listEvents(),
        listContacts(),
        listCompanies(),
        listCommitments(),
      ]);
      const regsList = await listAllEventRegistrations(ev);
      setEvents(ev);
      setContacts(ct);
      setCompanies(cp);
      setCommitments(cm);
      setAllRegs(regsList);
      if (focusId) {
        const hit = ev.find((x) => x.id === focusId);
        if (hit) setActiveEvent(hit);
      }
    } finally {
      setLoading(false);
    }
  }, [focusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadRegs = useCallback(async (eventId: string) => {
    setRegsLoading(true);
    try {
      setRegs(await listEventRegistrations(eventId));
    } finally {
      setRegsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeEvent) {
      void loadRegs(activeEvent.id);
    }
  }, [activeEvent, loadRegs]);

  const regsByEvent = useMemo(() => {
    const map = new Map<string, EventRegistration[]>();
    for (const r of allRegs) {
      const arr = map.get(r.eventId) ?? [];
      arr.push(r);
      map.set(r.eventId, arr);
    }
    return map;
  }, [allRegs]);

  const commitmentsByEvent = useMemo(() => {
    const map = new Map<string, Commitment[]>();
    for (const cm of commitments) {
      if (!cm.eventId) continue;
      const arr = map.get(cm.eventId) ?? [];
      arr.push(cm);
      map.set(cm.eventId, arr);
    }
    return map;
  }, [commitments]);

  const getEventParticipantLabels = useCallback(
    (eventId: string) => {
      const evRegs = regsByEvent.get(eventId) ?? [];
      const evCmts = commitmentsByEvent.get(eventId) ?? [];
      const sortedRegs = [...evRegs].sort((a, b) => {
        const score = (s: AttendanceStatus) => (s === 'attended' ? 0 : s === 'confirmed' ? 1 : 2);
        return score(a.attendanceStatus) - score(b.attendanceStatus);
      });
      const seen = new Set<string>();
      const labels: string[] = [];
      for (const r of sortedRegs) {
        if (r.attendanceStatus === 'cancelled') continue;
        const label = [r.contactName, r.companyName ? `(${r.companyName})` : ''].filter(Boolean).join(' ');
        const key = label.toLowerCase();
        if (label && !seen.has(key)) {
          seen.add(key);
          labels.push(label);
        }
      }
      for (const cm of evCmts) {
        const label = [cm.contactName || cm.companyName, cm.contactName && cm.companyName ? `(${cm.companyName})` : '']
          .filter(Boolean)
          .join(' ');
        const key = label.toLowerCase();
        if (label && !seen.has(key)) {
          seen.add(key);
          labels.push(label);
        }
      }
      return labels;
    },
    [commitmentsByEvent, regsByEvent]
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (statusFilter !== 'all' && ev.status !== statusFilter) return false;
      if (!q) return true;
      const participantLabels = getEventParticipantLabels(ev.id);
      return [ev.name, ev.year, ev.location, ev.description, ev.remark, ev.startDate, ...participantLabels]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [events, getEventParticipantLabels, search, statusFilter]);

  const filteredRegs = useMemo(() => {
    const q = regSearch.trim().toLowerCase();
    return regs.filter((r) => {
      if (regFilterMode === 'participated' && r.attendanceStatus !== 'attended') return false;
      if (regFilterMode === 'invited') {
        const rt = (r.roleTag ?? '').toLowerCase();
        const isInv = rt.includes('invite') || rt.includes('guest') || rt.includes('આમંત્રિત') || r.attendanceStatus === 'registered' || r.attendanceStatus === 'confirmed';
        if (!isInv) return false;
      }
      if (regFilterMode === 'yajman') {
        const rt = (r.roleTag ?? '').toLowerCase();
        if (!rt.includes('yajman') && !rt.includes('યજમાન')) return false;
      }
      if (!q) return true;
      return [r.contactName, r.companyName, r.mobile, r.roleTag, r.attendanceStatus]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [regFilterMode, regSearch, regs]);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !eventForm.name.trim()) return;
    setSaving(true);
    try {
      await saveEvent(eventForm, profile);
      notify(t('savedSuccess'), 'success');
      setEventModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = (ev: EventRecord) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${ev.name} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteEvent(ev.id, ev.name, profile);
        notify(t('deletedSuccess'), 'success');
        if (activeEvent?.id === ev.id) setActiveEvent(null);
        await load();
      },
    });
  };

  const handleSelectContact = (contactId: string) => {
    const ct = contacts.find((c) => c.id === contactId);
    setRegForm((prev) => ({
      ...prev,
      contactId,
      contactName: ct ? ct.fullName : prev.contactName,
      mobile: ct ? ct.mobile : prev.mobile,
    }));
  };

  const handleSelectCompany = (companyId: string) => {
    const cp = companies.find((c) => c.id === companyId);
    setRegForm((prev) => ({
      ...prev,
      companyId,
      companyName: cp ? cp.name : prev.companyName,
    }));
  };

  const handleSaveReg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeEvent || !regForm.contactName.trim()) return;
    setSaving(true);
    try {
      await saveEventRegistration(activeEvent.id, regForm, profile);
      notify(t('savedSuccess'), 'success');
      setRegModal(false);
      await Promise.all([loadRegs(activeEvent.id), load()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteReg = (r: EventRegistration) => {
    if (!activeEvent) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${r.contactName} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteEventRegistration(activeEvent.id, r.id);
        notify(t('deletedSuccess'), 'success');
        await Promise.all([loadRegs(activeEvent.id), load()]);
      },
    });
  };

  const statusText = (s: EventStatus) =>
    s === 'active' ? t('statusActive') : s === 'completed' ? t('statusCompleted') : t('statusUpcoming');

  const statusColor = (s: EventStatus) =>
    s === 'active' ? 'text-emerald-700' : s === 'completed' ? 'text-slate-500' : 'text-indigo-700';

  const attText = (s: AttendanceStatus) =>
    s === 'attended'
      ? t('statusAttended')
      : s === 'confirmed'
      ? t('statusConfirmed')
      : s === 'cancelled'
      ? t('statusCancelled')
      : t('statusRegistered');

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

  const cmtStatusText = (s: Commitment['status']) =>
    s === 'completed' ? t('statusCompleted') : s === 'partial' ? t('statusPartial') : t('statusPending');

  const cmtStatusColor = (s: Commitment['status']) =>
    s === 'completed' ? 'text-emerald-700' : s === 'partial' ? 'text-indigo-700' : 'text-amber-700';

  const activeEventYear = (ev: EventRecord) => ev.year || (ev.startDate ? ev.startDate.slice(0, 4) : '');

  const eventCommitments = useMemo(
    () => (activeEvent ? commitments.filter((cm) => cm.eventId === activeEvent.id) : []),
    [commitments, activeEvent]
  );

  const eventSevaTotals = useMemo(
    () =>
      eventCommitments.reduce(
        (acc, cm) => ({
          committed: acc.committed + Number(cm.committedAmount || 0),
          received: acc.received + Number(cm.receivedAmount || 0),
          balance: acc.balance + Number(cm.balanceAmount || 0),
        }),
        { committed: 0, received: 0, balance: 0 }
      ),
    [eventCommitments]
  );

  const isYajmanRole = (roleTag?: string) => {
    const r = (roleTag ?? '').toLowerCase();
    return r.includes('yajman') || r.includes('યજમાન');
  };

  const isInviteeRole = (roleTag?: string) => {
    const r = (roleTag ?? '').toLowerCase();
    return r.includes('invite') || r.includes('guest') || r.includes('આમંત્રિત');
  };

  // Event Detail / Participants View
  if (activeEvent) {
    const evSlug = activeEvent.name.replace(/\s+/g, '_');
    const evYear = activeEventYear(activeEvent);
    const yajmanRegs = regs.filter((r) => isYajmanRole(r.roleTag));
    const inviteeRegs = regs.filter((r) => isInviteeRole(r.roleTag));

    const allExportHeaders = [
      'Event',
      'Year',
      'Category / Role',
      'Name',
      'Company',
      'Mobile',
      'Seva Title',
      'Sankalp (INR)',
      'Deposit (INR)',
      'Pending (INR)',
      'Mode',
      'Receiver / Attendance',
      'Notes / Status',
    ];

    const buildAllExportRows = (): (string | number)[][] => [
      ...regs.map((r) => [
        activeEvent.name,
        evYear,
        isYajmanRole(r.roleTag)
          ? 'Yajman'
          : isInviteeRole(r.roleTag)
          ? 'Invitee'
          : r.roleTag || 'Participant',
        r.contactName,
        r.companyName || '',
        r.mobile || '',
        '',
        '',
        '',
        '',
        '',
        r.attendanceStatus,
        r.notes || '',
      ]),
      ...eventCommitments.map((cm) => [
        activeEvent.name,
        evYear,
        'Seva Donor',
        cm.contactName || '',
        cm.companyName || '',
        '',
        cm.title,
        cm.committedAmount,
        cm.receivedAmount,
        cm.balanceAmount,
        modeText(cm.lastPaymentMode),
        cm.receiverName || '',
        cm.status,
      ]),
    ];

    const handleExportAll = () => {
      exportToCSV(`event_${evSlug}_${evYear || 'all'}_complete`, allExportHeaders, buildAllExportRows());
      notify(t('exportedSuccess'), 'info');
    };

    const handleExportAllExcel = () => {
      exportToExcel(`event_${evSlug}_${evYear || 'all'}_complete`, activeEvent.name, allExportHeaders, buildAllExportRows());
      notify(t('excelExportedSuccess'), 'info');
    };

    const handleExportAllPdf = () => {
      exportGenericTablePdf({
        title: `${activeEvent.name} - Participants & Seva`,
        subtitle: [evYear ? `Year: ${evYear}` : '', activeEvent.location].filter(Boolean).join(' | '),
        headers: allExportHeaders,
        rows: buildAllExportRows(),
        filename: `event_${evSlug}_${evYear || 'all'}_complete`,
      });
      notify(t('pdfExportedSuccess'), 'info');
    };

    const handleExportSeva = () => {
      exportToCSV(
        `event_${evSlug}_${evYear || 'all'}_seva`,
        ['Event', 'Year', 'Company', 'Contact', 'Seva Title', 'Sankalp (INR)', 'Deposit (INR)', 'Pending (INR)', 'Mode', 'Receiver Name', 'Status'],
        eventCommitments.map((cm) => [
          activeEvent.name,
          evYear,
          cm.companyName || '',
          cm.contactName || '',
          cm.title,
          cm.committedAmount,
          cm.receivedAmount,
          cm.balanceAmount,
          modeText(cm.lastPaymentMode),
          cm.receiverName || '',
          cm.status,
        ])
      );
      notify(t('exportedSuccess'), 'info');
    };

    const handleExportYajman = () => {
      exportToCSV(
        `event_${evSlug}_${evYear || 'all'}_yajman`,
        ['Event', 'Year', 'Name', 'Company', 'Mobile', 'Role', 'Attendance', 'Notes'],
        yajmanRegs.map((r) => [
          activeEvent.name,
          evYear,
          r.contactName,
          r.companyName || '',
          r.mobile || '',
          r.roleTag || '',
          r.attendanceStatus,
          r.notes || '',
        ])
      );
      notify(t('exportedSuccess'), 'info');
    };

    const handleExportInvitees = () => {
      exportToCSV(
        `event_${evSlug}_${evYear || 'all'}_invitees`,
        ['Event', 'Year', 'Name', 'Company', 'Mobile', 'Role', 'Attendance', 'Notes'],
        inviteeRegs.map((r) => [
          activeEvent.name,
          evYear,
          r.contactName,
          r.companyName || '',
          r.mobile || '',
          r.roleTag || '',
          r.attendanceStatus,
          r.notes || '',
        ])
      );
      notify(t('exportedSuccess'), 'info');
    };

    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 no-print">
          <Button variant="ghost" size="sm" onClick={() => setActiveEvent(null)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('back')}
          </Button>
        </div>

        <SectionHeader
          title={activeEvent.name}
          subtitle={[
            evYear ? `${t('eventYear')} ${evYear}` : '',
            formatDate(activeEvent.startDate),
            activeEvent.endDate ? `→ ${formatDate(activeEvent.endDate)}` : '',
            activeEvent.location,
            statusText(activeEvent.status),
          ]
            .filter(Boolean)
            .join(' · ')}
          actions={
            <>
              <Button variant="secondary" size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                {t('print')}
              </Button>
              {canManageEventsAndLists && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setRegForm(EMPTY_REG);
                    setRegModal(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('addParticipant')}
                </Button>
              )}
            </>
          }
        />

        {(activeEvent.description || activeEvent.remark) && (
          <div className="space-y-1 max-w-3xl">
            {activeEvent.description && (
              <p className="text-sm text-slate-600">{activeEvent.description}</p>
            )}
            {activeEvent.remark && (
              <p className="text-xs text-slate-500">
                <span className="font-medium text-slate-700">{t('eventRemark')}:</span> {activeEvent.remark}
              </p>
            )}
          </div>
        )}

        {/* Event-wise Export Bar */}
        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 no-print">
          <ExportGroup
            label={t('exportAllList')}
            count={regs.length + eventCommitments.length}
            onCsv={handleExportAll}
            onExcel={handleExportAllExcel}
            onPdf={handleExportAllPdf}
            disabled={regs.length === 0 && eventCommitments.length === 0}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportSeva}
            disabled={eventCommitments.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportSevaList')} ({eventCommitments.length})
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportYajman}
            disabled={yajmanRegs.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportYajmanList')} ({yajmanRegs.length})
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleExportInvitees}
            disabled={inviteeRegs.length === 0}
          >
            <Download className="h-3.5 w-3.5" />
            {t('exportInviteeList')} ({inviteeRegs.length})
          </Button>
        </div>

        <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center no-print">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <TextInput
              value={regSearch}
              onChange={(e) => setRegSearch(e.target.value)}
              placeholder={`${t('search')} ${t('participants').toLowerCase()}...`}
              className="pl-9"
            />
          </div>
          <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs overflow-x-auto">
            {(
              [
                { id: 'all', label: t('all') },
                { id: 'participated', label: t('filterParticipated') },
                { id: 'invited', label: t('filterInvited') },
                { id: 'yajman', label: t('roleFilterYajman') },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRegFilterMode(opt.id)}
                className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  regFilterMode === opt.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="text-xs text-slate-500 font-mono font-tabular lg:ml-auto">
            {filteredRegs.length} {t('participants')}
          </div>
        </div>

        {regsLoading ? (
          <SkeletonRows rows={5} cols={5} />
        ) : filteredRegs.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title={t('noDataYet')}
            description={t('emptyEvents')}
          />
        ) : (
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="px-4 py-2.5">{t('fullName')}</th>
                  <th className="px-4 py-2.5">{t('companyName')}</th>
                  <th className="px-4 py-2.5">{t('mobile')}</th>
                  <th className="px-4 py-2.5">{t('roleTag')}</th>
                  <th className="px-4 py-2.5">{t('attendance')}</th>
                  <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRegs.map((r) => (
                  <tr key={r.id} className="h-11 hover:bg-slate-50">
                    <td className="px-4 py-2.5 font-medium text-slate-900">{r.contactName}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{r.companyName || '—'}</td>
                    <td className="px-4 py-2.5 text-xs font-mono font-tabular text-slate-700">
                      {r.mobile || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{r.roleTag || '—'}</td>
                    <td className="px-4 py-2.5 text-xs font-medium text-slate-700">
                      {attText(r.attendanceStatus)}
                    </td>
                    <td className="px-4 py-2.5 text-right whitespace-nowrap no-print">
                      {canManageEventsAndLists && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setRegForm({
                                id: r.id,
                                contactId: r.contactId || '',
                                contactName: r.contactName,
                                companyId: r.companyId || '',
                                companyName: r.companyName || '',
                                mobile: r.mobile || '',
                                roleTag: r.roleTag || '',
                                attendanceStatus: r.attendanceStatus,
                                notes: r.notes || '',
                              });
                              setRegModal(true);
                            }}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                            aria-label={t('edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteReg(r)}
                            className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            aria-label={t('delete')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Event Seva Summary */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {t('navFinance')} ({eventCommitments.length})
            </h3>
          </div>
          {eventCommitments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 bg-white px-4 py-6 text-center text-xs text-slate-500">
              {t('noSevaHistory')}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 bg-white rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
                <div className="p-3.5">
                  <div className="text-[11px] text-slate-500">{t('committedAmount')}</div>
                  <div className="mt-0.5 text-base font-semibold font-mono font-tabular text-slate-900">
                    {formatINR(eventSevaTotals.committed)}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] text-slate-500">{t('receivedAmount')}</div>
                  <div className="mt-0.5 text-base font-semibold font-mono font-tabular text-emerald-700">
                    {formatINR(eventSevaTotals.received)}
                  </div>
                </div>
                <div className="p-3.5">
                  <div className="text-[11px] text-slate-500">{t('balanceAmount')}</div>
                  <div className="mt-0.5 text-base font-semibold font-mono font-tabular text-amber-700">
                    {formatINR(eventSevaTotals.balance)}
                  </div>
                </div>
              </div>
              <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                      <th className="px-4 py-2.5">{t('companyName')}</th>
                      <th className="px-4 py-2.5">{t('commitmentTitle')}</th>
                      <th className="px-4 py-2.5 text-right">{t('committedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('receivedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('balanceAmount')}</th>
                      <th className="px-4 py-2.5">{t('paymentMode')}</th>
                      <th className="px-4 py-2.5">{t('receiverName')}</th>
                      <th className="px-4 py-2.5">{t('status')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {eventCommitments.map((cm) => (
                      <tr key={cm.id} className="h-11 hover:bg-slate-50">
                        <td className="px-4 py-2.5 text-xs font-medium text-slate-900">
                          {cm.companyName || cm.contactName || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700">{cm.title}</td>
                        <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                          {formatINR(cm.committedAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-emerald-700 whitespace-nowrap">
                          {formatINR(cm.receivedAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-amber-700 whitespace-nowrap">
                          {formatINR(cm.balanceAmount)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          {modeText(cm.lastPaymentMode)}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700 whitespace-nowrap">
                          {cm.receiverName || '—'}
                        </td>
                        <td className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap ${cmtStatusColor(cm.status)}`}>
                          {cmtStatusText(cm.status)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* Participant Modal */}
        <Modal
          open={regModal}
          title={regForm.id ? t('edit') : t('addParticipant')}
          onClose={() => setRegModal(false)}
          maxWidth="max-w-xl"
          footer={
            <>
              <Button variant="secondary" onClick={() => setRegModal(false)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" type="submit" form="reg-form" disabled={saving}>
                {saving ? t('saving') : t('save')}
              </Button>
            </>
          }
        >
          <form id="reg-form" onSubmit={handleSaveReg} className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <Field label={t('navContacts')}>
                <SelectInput
                  value={regForm.contactId}
                  onChange={(e) => handleSelectContact(e.target.value)}
                >
                  <option value="">Select existing contact (optional)</option>
                  {contacts.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.fullName} {ct.mobile ? `(${ct.mobile})` : ''}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label={t('fullName')} required>
              <TextInput
                required
                value={regForm.contactName}
                onChange={(e) => setRegForm({ ...regForm, contactName: e.target.value })}
              />
            </Field>
            <Field label={t('mobile')}>
              <TextInput
                value={regForm.mobile}
                onChange={(e) => setRegForm({ ...regForm, mobile: e.target.value })}
              />
            </Field>
            <div className="sm:col-span-2">
              <Field label={t('companyName')}>
                <SelectInput
                  value={regForm.companyId}
                  onChange={(e) => handleSelectCompany(e.target.value)}
                >
                  <option value="">Select company (optional)</option>
                  {companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </SelectInput>
              </Field>
            </div>
            <Field label={t('roleTag')}>
              <TextInput
                list="event-role-suggestions"
                placeholder="Yajman, Seva, Invitee, Volunteer..."
                value={regForm.roleTag}
                onChange={(e) => setRegForm({ ...regForm, roleTag: e.target.value })}
              />
              <datalist id="event-role-suggestions">
                <option value="Yajman" />
                <option value="Seva" />
                <option value="Invitee" />
                <option value="Volunteer" />
                <option value="Delegate" />
                <option value="Host" />
              </datalist>
            </Field>
            <Field label={t('attendance')}>
              <SelectInput
                value={regForm.attendanceStatus}
                onChange={(e) =>
                  setRegForm({ ...regForm, attendanceStatus: e.target.value as AttendanceStatus })
                }
              >
                <option value="registered">{t('statusRegistered')}</option>
                <option value="confirmed">{t('statusConfirmed')}</option>
                <option value="attended">{t('statusAttended')}</option>
                <option value="cancelled">{t('statusCancelled')}</option>
              </SelectInput>
            </Field>
            <div className="sm:col-span-2">
              <Field label={t('notes')}>
                <TextArea
                  rows={2}
                  value={regForm.notes}
                  onChange={(e) => setRegForm({ ...regForm, notes: e.target.value })}
                />
              </Field>
            </div>
          </form>
        </Modal>
      </div>
    );
  }

  // Events Directory
  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('eventsTitle')}
        subtitle={t('eventsSubtitle')}
        actions={
          <>
            <ExportGroup
              label={t('exportLabel')}
              onCsv={() => {
                exportToCSV(
                  'connectsphere_events',
                  ['Event Name', 'Year', 'Start Date', 'End Date', 'Location', 'Status', 'Total Participants', 'Who Participated / Invited Names', 'Description', 'Remark'],
                  filteredEvents.map((ev) => {
                    const labels = getEventParticipantLabels(ev.id);
                    return [
                      ev.name,
                      activeEventYear(ev),
                      ev.startDate,
                      ev.endDate || '',
                      ev.location,
                      ev.status,
                      Math.max(labels.length, ev.registrationCount),
                      labels.join('; '),
                      ev.description || '',
                      ev.remark || '',
                    ];
                  })
                );
                notify(t('exportedSuccess'), 'info');
              }}
              onExcel={() => {
                exportToExcel(
                  'connectsphere_events',
                  'Events',
                  ['Event Name', 'Year', 'Start Date', 'End Date', 'Location', 'Status', 'Total Participants', 'Who Participated / Invited Names', 'Description', 'Remark'],
                  filteredEvents.map((ev) => {
                    const labels = getEventParticipantLabels(ev.id);
                    return [
                      ev.name,
                      activeEventYear(ev),
                      ev.startDate,
                      ev.endDate || '',
                      ev.location,
                      ev.status,
                      Math.max(labels.length, ev.registrationCount),
                      labels.join('; '),
                      ev.description || '',
                      ev.remark || '',
                    ];
                  })
                );
                notify(t('excelExportedSuccess'), 'info');
              }}
              onPdf={() => {
                exportGenericTablePdf({
                  title: 'Events Directory',
                  subtitle: `Total Events: ${filteredEvents.length}`,
                  headers: ['Event Name', 'Year', 'Start Date', 'Location', 'Who Participated', 'Status', 'Count'],
                  rows: filteredEvents.map((ev) => {
                    const labels = getEventParticipantLabels(ev.id);
                    return [
                      ev.name,
                      activeEventYear(ev),
                      formatDate(ev.startDate),
                      ev.location,
                      labels.join(', '),
                      ev.status,
                      Math.max(labels.length, ev.registrationCount),
                    ];
                  }),
                  filename: 'connectsphere_events',
                });
                notify(t('pdfExportedSuccess'), 'info');
              }}
              disabled={filteredEvents.length === 0}
            />
            {canManageEventsAndLists && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEventForm(EMPTY_EVENT);
                  setEventModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addEvent')}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t('search')} ${t('navEvents').toLowerCase()}...`}
            className="pl-9"
          />
        </div>
        <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5 text-xs">
          {(['all', 'upcoming', 'active', 'completed'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap ${
                statusFilter === st ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? t('all') : statusText(st)}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={5} cols={4} />
      ) : filteredEvents.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title={events.length === 0 ? t('noDataYet') : t('noMatches')}
          description={t('emptyEvents')}
          action={
            canManageEventsAndLists && events.length === 0 ? (
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  setEventForm(EMPTY_EVENT);
                  setEventModal(true);
                }}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addEvent')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">{t('eventName')}</th>
                <th className="px-4 py-2.5">{t('eventYear')}</th>
                <th className="px-4 py-2.5">{t('startDate')}</th>
                <th className="px-4 py-2.5">{t('location')}</th>
                <th className="px-4 py-2.5">{t('whoParticipated')}</th>
                <th className="px-4 py-2.5">{t('status')}</th>
                <th className="px-4 py-2.5 text-right">{t('participants')}</th>
                <th className="px-4 py-2.5 text-right">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredEvents.map((ev) => {
                const labels = getEventParticipantLabels(ev.id);
                const previewNames = labels.slice(0, 3).join(', ');
                return (
                <tr
                  key={ev.id}
                  onClick={() => setActiveEvent(ev)}
                  className="h-11 hover:bg-slate-50 cursor-pointer"
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{ev.name}</div>
                    {ev.remark && (
                      <div className="text-xs text-slate-500 truncate max-w-[260px]">{ev.remark}</div>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono font-tabular text-slate-700 whitespace-nowrap">
                    {activeEventYear(ev) || '—'}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono font-tabular text-slate-600 whitespace-nowrap">
                    {formatDate(ev.startDate)}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600">{ev.location || '—'}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-700 max-w-[280px]">
                    {labels.length === 0 ? (
                      <span className="text-slate-400">—</span>
                    ) : (
                      <div className="truncate">
                        {previewNames}
                        {labels.length > 3 && (
                          <span className="ml-1 text-indigo-700 font-medium">+{labels.length - 3}</span>
                        )}
                      </div>
                    )}
                  </td>
                  <td className={`px-4 py-2.5 text-xs font-medium ${statusColor(ev.status)}`}>
                    {statusText(ev.status)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-700">
                    {formatNumberIN(Math.max(labels.length, ev.registrationCount))}
                  </td>
                  <td
                    className="px-4 py-2.5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      {canManageEventsAndLists && (ev.status !== 'completed' || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => {
                            setEventForm({
                              id: ev.id,
                              name: ev.name,
                              year: activeEventYear(ev),
                              startDate: ev.startDate,
                              endDate: ev.endDate || '',
                              location: ev.location,
                              description: ev.description || '',
                              remark: ev.remark || '',
                              status: ev.status,
                            });
                            setEventModal(true);
                          }}
                          className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                          aria-label={t('edit')}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => handleDeleteEvent(ev)}
                          className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          aria-label={t('delete')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Event Modal */}
      <Modal
        open={eventModal}
        title={eventForm.id ? t('editEvent') : t('addEvent')}
        onClose={() => setEventModal(false)}
        maxWidth="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setEventModal(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" type="submit" form="event-form" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </>
        }
      >
        <form id="event-form" onSubmit={handleSaveEvent} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label={t('eventName')} required>
              <TextInput
                required
                value={eventForm.name}
                onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t('eventYear')} required>
            <TextInput
              type="text"
              inputMode="numeric"
              maxLength={10}
              required
              placeholder="2026"
              value={eventForm.year}
              onChange={(e) => setEventForm({ ...eventForm, year: e.target.value })}
            />
          </Field>
          <Field label={t('status')}>
            <SelectInput
              value={eventForm.status}
              onChange={(e) => setEventForm({ ...eventForm, status: e.target.value as EventStatus })}
            >
              <option value="upcoming">{t('statusUpcoming')}</option>
              <option value="active">{t('statusActive')}</option>
              <option value="completed">{t('statusCompleted')}</option>
            </SelectInput>
          </Field>
          <Field label={t('startDate')} required>
            <TextInput
              type="date"
              required
              value={eventForm.startDate}
              onChange={(e) => setEventForm({ ...eventForm, startDate: e.target.value })}
            />
          </Field>
          <Field label={t('endDate')}>
            <TextInput
              type="date"
              value={eventForm.endDate}
              onChange={(e) => setEventForm({ ...eventForm, endDate: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('location')}>
              <TextInput
                value={eventForm.location}
                onChange={(e) => setEventForm({ ...eventForm, location: e.target.value })}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('description')}>
              <TextArea
                rows={2}
                value={eventForm.description}
                onChange={(e) => setEventForm({ ...eventForm, description: e.target.value })}
              />
            </Field>
          </div>
          <div className="sm:col-span-2">
            <Field label={t('eventRemark')}>
              <TextArea
                rows={2}
                value={eventForm.remark}
                onChange={(e) => setEventForm({ ...eventForm, remark: e.target.value })}
                placeholder="Special remarks, notes, or arrangements..."
              />
            </Field>
          </div>
        </form>
      </Modal>
    </div>
  );
}
