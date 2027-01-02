import {
  ArrowLeft,
  CalendarDays,
  Download,
  Pencil,
  Plus,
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
import { formatDate, formatINR, formatNumberIN } from '../../lib/format';
import { pdfINR } from '../../lib/pdfExport';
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
  ColumnExportModal,
  type ColumnExportRequest,
  type ExportColumnDef,
  type ExportPrintFormat,
} from '../ui/ColumnExportModal';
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
  startDate: '',
  endDate: '',
  location: '',
  description: '',
  remark: '',
  status: '' as EventStatus,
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
  const { profile, isAdmin, canDelete, canManageEventsAndLists, notify, confirmAction, t } = useApp();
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
  const [selectedEventNameKey, setSelectedEventNameKey] = useState<string | null>(null);
  const [yearSearch, setYearSearch] = useState('');
  const [regs, setRegs] = useState<EventRegistration[]>([]);
  const [regsLoading, setRegsLoading] = useState(false);
  const [regSearch, setRegSearch] = useState('');
  const [regFilterMode, setRegFilterMode] = useState<'all' | 'participated' | 'invited' | 'yajman'>('all');
  const [regModal, setRegModal] = useState(false);
  const [regForm, setRegForm] = useState(EMPTY_REG);
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);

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
        if (hit) {
          setSelectedEventNameKey(hit.name.trim().toLowerCase());
          setActiveEvent(hit);
        }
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

  const activeEventYear = useCallback(
    (ev: EventRecord) => ev.year || (ev.startDate ? ev.startDate.slice(0, 4) : ''),
    []
  );

  const filteredEvents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((ev) => {
      if (statusFilter !== 'all' && (ev.status || '') !== statusFilter) return false;
      if (!q) return true;
      const participantLabels = getEventParticipantLabels(ev.id);
      return [ev.name, ev.year, ev.location, ev.description, ev.remark, ev.startDate, ...participantLabels]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [events, getEventParticipantLabels, search, statusFilter]);

  const eventGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        name: string;
        editions: EventRecord[];
      }
    >();
    for (const ev of filteredEvents) {
      const key = ev.name.trim().toLowerCase();
      if (!key) continue;
      const existing = map.get(key);
      if (existing) {
        existing.editions.push(ev);
      } else {
        map.set(key, { key, name: ev.name.trim(), editions: [ev] });
      }
    }

    return Array.from(map.values())
      .map((grp) => {
        const editions = [...grp.editions].sort((a, b) => {
          const ya = Number(activeEventYear(a) || 0);
          const yb = Number(activeEventYear(b) || 0);
          if (yb !== ya) return yb - ya;
          return (b.startDate || '').localeCompare(a.startDate || '');
        });

        const years = Array.from(
          new Set(editions.map((ev) => activeEventYear(ev)).filter(Boolean))
        );

        const seenNames = new Set<string>();
        const participantLabels: string[] = [];
        let totalParticipants = 0;
        let totalSeva = 0;

        for (const ev of editions) {
          const labels = getEventParticipantLabels(ev.id);
          totalParticipants += Math.max(labels.length, ev.registrationCount);
          for (const lbl of labels) {
            const lk = lbl.toLowerCase();
            if (!seenNames.has(lk)) {
              seenNames.add(lk);
              participantLabels.push(lbl);
            }
          }
          const evCmts = commitmentsByEvent.get(ev.id) ?? [];
          for (const cm of evCmts) {
            totalSeva += Number(cm.committedAmount || 0);
          }
        }

        return {
          key: grp.key,
          name: editions[0]?.name || grp.name,
          editions,
          years,
          totalParticipants,
          totalSeva,
          participantLabels,
          latestStatus: (editions[0]?.status ?? '') as EventStatus,
        };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [activeEventYear, commitmentsByEvent, filteredEvents, getEventParticipantLabels]);

  const uniqueEventNames = useMemo(() => {
    const map = new Map<string, string>();
    for (const ev of events) {
      const k = ev.name.trim().toLowerCase();
      if (k && !map.has(k)) map.set(k, ev.name.trim());
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [events]);

  const selectedGroupEditions = useMemo(() => {
    if (!selectedEventNameKey) return [];
    const q = yearSearch.trim().toLowerCase();
    return events
      .filter((ev) => {
        if (ev.name.trim().toLowerCase() !== selectedEventNameKey) return false;
        if (statusFilter !== 'all' && (ev.status || '') !== statusFilter) return false;
        if (!q) return true;
        const participantLabels = getEventParticipantLabels(ev.id);
        return [activeEventYear(ev), ev.location, ev.description, ev.remark, ev.startDate, ...participantLabels]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .sort((a, b) => {
        const ya = Number(activeEventYear(a) || 0);
        const yb = Number(activeEventYear(b) || 0);
        if (yb !== ya) return yb - ya;
        return (b.startDate || '').localeCompare(a.startDate || '');
      });
  }, [activeEventYear, events, getEventParticipantLabels, selectedEventNameKey, statusFilter, yearSearch]);

  const selectedGroupDisplayName = useMemo(() => {
    if (!selectedEventNameKey) return '';
    const hit = events.find((ev) => ev.name.trim().toLowerCase() === selectedEventNameKey);
    return hit ? hit.name : selectedEventNameKey;
  }, [events, selectedEventNameKey]);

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
      const savedId = await saveEvent(eventForm, profile);
      notify(t('savedSuccess'), 'success');
      setEventModal(false);
      await load();
      const nextKey = eventForm.name.trim().toLowerCase();
      if (activeEvent && activeEvent.id === savedId) {
        setActiveEvent((prev) =>
          prev
            ? {
                ...prev,
                name: eventForm.name.trim(),
                year: eventForm.year?.trim() || undefined,
                startDate: eventForm.startDate || undefined,
                endDate: eventForm.endDate || undefined,
                location: eventForm.location.trim(),
                description: eventForm.description?.trim() || '',
                remark: eventForm.remark?.trim() || '',
                status: eventForm.status,
              }
            : null
        );
        setSelectedEventNameKey(nextKey);
      }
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
        const k = ev.name.trim().toLowerCase();
        const hasOtherEditions = events.some((x) => x.id !== ev.id && x.name.trim().toLowerCase() === k);
        if (!hasOtherEditions && selectedEventNameKey === k) {
          setSelectedEventNameKey(null);
        }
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

  const statusText = (s?: EventStatus) =>
    s === 'active' ? t('statusActive') : s === 'completed' ? t('statusCompleted') : s === 'upcoming' ? t('statusUpcoming') : '';

  const statusColor = (s?: EventStatus) =>
    s === 'active' ? 'text-emerald-700' : s === 'completed' ? 'text-slate-500' : s === 'upcoming' ? 'text-indigo-700' : 'text-slate-400';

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

    type CombinedEventRow = {
      eventName: string;
      year: string;
      categoryRole: string;
      name: string;
      company: string;
      mobile: string;
      sevaTitle: string;
      sankalp: number | '';
      deposit: number | '';
      pending: number | '';
      mode: string;
      receiverOrAttendance: string;
      notesOrStatus: string;
    };

    const allCombinedRows: CombinedEventRow[] = [
      ...regs.map((r) => ({
        eventName: activeEvent.name,
        year: evYear,
        categoryRole: isYajmanRole(r.roleTag)
          ? 'Yajman'
          : isInviteeRole(r.roleTag)
          ? 'Invitee'
          : r.roleTag || 'Participant',
        name: r.contactName,
        company: r.companyName || '',
        mobile: r.mobile || '',
        sevaTitle: '',
        sankalp: '' as const,
        deposit: '' as const,
        pending: '' as const,
        mode: '',
        receiverOrAttendance: r.attendanceStatus,
        notesOrStatus: r.notes || '',
      })),
      ...eventCommitments.map((cm) => ({
        eventName: activeEvent.name,
        year: evYear,
        categoryRole: 'Seva Donor',
        name: cm.contactName || '',
        company: cm.companyName || '',
        mobile: '',
        sevaTitle: cm.title,
        sankalp: cm.committedAmount,
        deposit: cm.receivedAmount,
        pending: cm.balanceAmount,
        mode: modeText(cm.lastPaymentMode),
        receiverOrAttendance: cm.receiverName || '',
        notesOrStatus: cm.status,
      })),
    ];

    const allDetailCols: ExportColumnDef<CombinedEventRow>[] = [
      { key: 'eventName', label: 'Event', defaultSelected: false, value: (r) => r.eventName },
      { key: 'year', label: 'Year', defaultSelected: false, value: (r) => r.year },
      { key: 'categoryRole', label: 'Category / Role', value: (r) => r.categoryRole },
      { key: 'name', label: 'Name', value: (r) => r.name || '-' },
      { key: 'company', label: 'Company', value: (r) => r.company || '-' },
      { key: 'mobile', label: 'Mobile', value: (r) => r.mobile || '-' },
      { key: 'sevaTitle', label: 'Seva Title', value: (r) => r.sevaTitle || '-' },
      {
        key: 'sankalp',
        label: 'Sankalp (INR)',
        rightAlign: true,
        value: (r) => r.sankalp,
        pdfValue: (r) => (r.sankalp !== '' ? pdfINR(Number(r.sankalp)) : '-'),
        footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.sankalp || 0), 0)),
      },
      {
        key: 'deposit',
        label: 'Deposit (INR)',
        rightAlign: true,
        value: (r) => r.deposit,
        pdfValue: (r) => (r.deposit !== '' ? pdfINR(Number(r.deposit)) : '-'),
        footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.deposit || 0), 0)),
      },
      {
        key: 'pending',
        label: 'Pending (INR)',
        rightAlign: true,
        value: (r) => r.pending,
        pdfValue: (r) => (r.pending !== '' ? pdfINR(Number(r.pending)) : '-'),
        footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.pending || 0), 0)),
      },
      { key: 'mode', label: 'Mode', defaultSelected: false, value: (r) => r.mode || '-' },
      { key: 'receiverOrAttendance', label: 'Receiver / Attendance', value: (r) => r.receiverOrAttendance || '-' },
      { key: 'notesOrStatus', label: 'Notes / Status', defaultSelected: false, value: (r) => r.notesOrStatus || '-' },
    ];

    const openDetailExportAll = (format: ExportPrintFormat) => {
      setExportReq({
        storageKey: 'event_detail_all',
        title: `${activeEvent.name} - Participants & Seva`,
        subtitle: [evYear ? `Year: ${evYear}` : '', activeEvent.location].filter(Boolean).join(' | '),
        filename: `event_${evSlug}_${evYear || 'all'}_complete`,
        initialFormat: format,
        sections: [
          {
            id: 'event_all',
            title: 'Participants & Seva',
            sheetName: activeEvent.name.slice(0, 31),
            columns: allDetailCols,
            rows: allCombinedRows,
          },
        ],
      });
    };

    const handleExportSeva = () => {
      setExportReq({
        storageKey: 'event_detail_seva',
        title: `${activeEvent.name} - Seva List`,
        subtitle: [evYear ? `Year: ${evYear}` : '', activeEvent.location].filter(Boolean).join(' | '),
        filename: `event_${evSlug}_${evYear || 'all'}_seva`,
        initialFormat: 'csv',
        sections: [
          {
            id: 'event_seva',
            title: 'Event Seva',
            sheetName: 'Event Seva',
            columns: [
              { key: 'eventName', label: 'Event', defaultSelected: false, value: () => activeEvent.name },
              { key: 'year', label: 'Year', defaultSelected: false, value: () => evYear },
              { key: 'company', label: 'Company', value: (cm) => cm.companyName || '' },
              { key: 'contact', label: 'Contact', value: (cm) => cm.contactName || '' },
              { key: 'title', label: 'Seva Title', value: (cm) => cm.title },
              {
                key: 'sankalp',
                label: 'Sankalp (INR)',
                rightAlign: true,
                value: (cm) => cm.committedAmount,
                pdfValue: (cm) => pdfINR(cm.committedAmount),
                footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.committedAmount || 0), 0)),
              },
              {
                key: 'deposit',
                label: 'Deposit (INR)',
                rightAlign: true,
                value: (cm) => cm.receivedAmount,
                pdfValue: (cm) => pdfINR(cm.receivedAmount),
                footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.receivedAmount || 0), 0)),
              },
              {
                key: 'pending',
                label: 'Pending (INR)',
                rightAlign: true,
                value: (cm) => cm.balanceAmount,
                pdfValue: (cm) => pdfINR(cm.balanceAmount),
                footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.balanceAmount || 0), 0)),
              },
              { key: 'mode', label: 'Mode', value: (cm) => modeText(cm.lastPaymentMode) },
              { key: 'receiver', label: 'Receiver Name', value: (cm) => cm.receiverName || '' },
              { key: 'status', label: 'Status', value: (cm) => cm.status },
            ] as ExportColumnDef<Commitment>[],
            rows: eventCommitments,
          },
        ],
      });
    };

    const regSubsetCols: ExportColumnDef<EventRegistration>[] = [
      { key: 'eventName', label: 'Event', defaultSelected: false, value: () => activeEvent.name },
      { key: 'year', label: 'Year', defaultSelected: false, value: () => evYear },
      { key: 'name', label: 'Name', value: (r) => r.contactName },
      { key: 'company', label: 'Company', value: (r) => r.companyName || '' },
      { key: 'mobile', label: 'Mobile', value: (r) => r.mobile || '' },
      { key: 'role', label: 'Role', value: (r) => r.roleTag || '' },
      { key: 'attendance', label: 'Attendance', value: (r) => r.attendanceStatus },
      { key: 'notes', label: 'Notes', value: (r) => r.notes || '' },
    ];

    const handleExportYajman = () => {
      setExportReq({
        storageKey: 'event_detail_regs',
        title: `${activeEvent.name} - Yajman List`,
        subtitle: [evYear ? `Year: ${evYear}` : '', activeEvent.location].filter(Boolean).join(' | '),
        filename: `event_${evSlug}_${evYear || 'all'}_yajman`,
        initialFormat: 'csv',
        sections: [{ id: 'regs', title: 'Yajman', sheetName: 'Yajman', columns: regSubsetCols, rows: yajmanRegs }],
      });
    };

    const handleExportInvitees = () => {
      setExportReq({
        storageKey: 'event_detail_regs',
        title: `${activeEvent.name} - Invitees List`,
        subtitle: [evYear ? `Year: ${evYear}` : '', activeEvent.location].filter(Boolean).join(' | '),
        filename: `event_${evSlug}_${evYear || 'all'}_invitees`,
        initialFormat: 'csv',
        sections: [{ id: 'regs', title: 'Invitees', sheetName: 'Invitees', columns: regSubsetCols, rows: inviteeRegs }],
      });
    };

    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 no-print">
          <Button variant="ghost" size="sm" onClick={() => setActiveEvent(null)} className="max-w-full">
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{selectedEventNameKey ? activeEvent.name : t('back')}</span>
          </Button>
          {selectedEventNameKey && (
            <button
              type="button"
              onClick={() => {
                setActiveEvent(null);
                setSelectedEventNameKey(null);
              }}
              className="text-xs text-slate-500 hover:text-indigo-700 cursor-pointer whitespace-nowrap"
            >
              {t('navEvents')}
            </button>
          )}
        </div>

        <SectionHeader
          title={activeEvent.name}
          subtitle={[
            evYear ? `${t('eventYear')} ${evYear}` : '',
            activeEvent.startDate ? formatDate(activeEvent.startDate) : '',
            activeEvent.endDate ? `→ ${formatDate(activeEvent.endDate)}` : '',
            activeEvent.location,
            statusText(activeEvent.status),
          ]
            .filter(Boolean)
            .join(' · ')}
          actions={
            <>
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
            onCsv={() => openDetailExportAll('csv')}
            onExcel={() => openDetailExportAll('excel')}
            onPdf={() => openDetailExportAll('pdf')}
            onPrint={() => openDetailExportAll('print')}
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
          <div className="inline-flex items-center max-w-full rounded-md border border-slate-200 bg-white p-0.5 text-xs overflow-x-auto">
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
        <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
      </div>
    );
  }

  const eventsDirectoryColumns: ExportColumnDef<EventRecord>[] = [
    { key: 'name', label: 'Event Name', value: (ev) => ev.name },
    { key: 'year', label: 'Year', value: (ev) => activeEventYear(ev) },
    { key: 'startDate', label: 'Start Date', value: (ev) => (ev.startDate ? formatDate(ev.startDate) : '-') },
    { key: 'endDate', label: 'End Date', defaultSelected: false, value: (ev) => (ev.endDate ? formatDate(ev.endDate) : '') },
    { key: 'location', label: 'Location', value: (ev) => ev.location || '-' },
    { key: 'status', label: 'Status', value: (ev) => ev.status || '-' },
    {
      key: 'count',
      label: 'Total Participants',
      rightAlign: true,
      value: (ev) => Math.max(getEventParticipantLabels(ev.id).length, ev.registrationCount),
    },
    {
      key: 'whoParticipated',
      label: 'Who Participated / Invited Names',
      value: (ev) => getEventParticipantLabels(ev.id).join(', ') || '-',
    },
    { key: 'description', label: 'Description', defaultSelected: false, value: (ev) => ev.description || '' },
    { key: 'remark', label: 'Remark', defaultSelected: false, value: (ev) => ev.remark || '' },
  ];

  const openEventsDirectoryExport = (format: ExportPrintFormat, rowsToExport = filteredEvents, titleOverride?: string) => {
    setExportReq({
      storageKey: 'events_directory',
      title: titleOverride || 'Events Directory',
      subtitle: `Total Records: ${rowsToExport.length}`,
      filename: titleOverride ? `${titleOverride.replace(/\s+/g, '_').toLowerCase()}_years` : 'connectsphere_events',
      initialFormat: format,
      sections: [
        {
          id: 'events',
          title: titleOverride || 'Events',
          sheetName: (titleOverride || 'Events').slice(0, 31),
          columns: eventsDirectoryColumns,
          rows: rowsToExport,
        },
      ],
    });
  };

  // Level 2: Year-Wise Editions for a Selected Event Name
  const renderYearWiseView = () => {
    const groupSevaTotal = selectedGroupEditions.reduce(
      (sum, ev) =>
        sum + (commitmentsByEvent.get(ev.id) ?? []).reduce((s, cm) => s + Number(cm.committedAmount || 0), 0),
      0
    );
    const groupParticipantsTotal = selectedGroupEditions.reduce(
      (sum, ev) => sum + Math.max(getEventParticipantLabels(ev.id).length, ev.registrationCount),
      0
    );

    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 no-print">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setSelectedEventNameKey(null);
              setYearSearch('');
            }}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('back')}
          </Button>
        </div>

        <SectionHeader
          title={selectedGroupDisplayName}
          subtitle={[
            `${selectedGroupEditions.length} ${t('yearsCount')}`,
            `${formatNumberIN(groupParticipantsTotal)} ${t('participants')}`,
            groupSevaTotal > 0 ? `${t('totalSevaLabel')}: ${formatINR(groupSevaTotal)}` : '',
          ]
            .filter(Boolean)
            .join(' · ')}
          actions={
            <>
              <ExportGroup
                label={t('exportLabel')}
                onCsv={() => openEventsDirectoryExport('csv', selectedGroupEditions, selectedGroupDisplayName)}
                onExcel={() => openEventsDirectoryExport('excel', selectedGroupEditions, selectedGroupDisplayName)}
                onPdf={() => openEventsDirectoryExport('pdf', selectedGroupEditions, selectedGroupDisplayName)}
                onPrint={() => openEventsDirectoryExport('print', selectedGroupEditions, selectedGroupDisplayName)}
                disabled={selectedGroupEditions.length === 0}
              />
              {canManageEventsAndLists && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => {
                    setEventForm({
                      ...EMPTY_EVENT,
                      name: selectedGroupDisplayName,
                      year: String(new Date().getFullYear()),
                    });
                    setEventModal(true);
                  }}
                >
                  <Plus className="h-3.5 w-3.5" />
                  {t('addEventYear')}
                </Button>
              )}
            </>
          }
        />

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <TextInput
              value={yearSearch}
              onChange={(e) => setYearSearch(e.target.value)}
              placeholder={`${t('search')} ${t('eventYear').toLowerCase()}, ${t('location').toLowerCase()}...`}
              className="pl-9"
            />
          </div>
          <div className="inline-flex items-center max-w-full overflow-x-auto rounded-md border border-slate-200 bg-white p-0.5 text-xs">
            {(['all', 'upcoming', 'active', 'completed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                  statusFilter === st ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {st === 'all' ? t('all') : statusText(st)}
              </button>
            ))}
          </div>
        </div>

        {selectedGroupEditions.length === 0 ? (
          <EmptyState
            icon={<CalendarDays className="h-5 w-5" />}
            title={t('noMatches')}
            description={t('emptyEvents')}
          />
        ) : (
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  <th className="px-4 py-2.5">{t('eventYear')}</th>
                  <th className="px-4 py-2.5">{t('startDate')}</th>
                  <th className="px-4 py-2.5">{t('location')}</th>
                  <th className="px-4 py-2.5">{t('whoParticipated')}</th>
                  <th className="px-4 py-2.5">{t('status')}</th>
                  <th className="px-4 py-2.5 text-right">{t('participants')}</th>
                  <th className="px-4 py-2.5 text-right">{t('totalSevaLabel')}</th>
                  <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {selectedGroupEditions.map((ev) => {
                  const labels = getEventParticipantLabels(ev.id);
                  const previewNames = labels.slice(0, 3).join(', ');
                  const evSeva = (commitmentsByEvent.get(ev.id) ?? []).reduce(
                    (s, cm) => s + Number(cm.committedAmount || 0),
                    0
                  );
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => setActiveEvent(ev)}
                      className="h-11 hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-semibold font-mono font-tabular text-indigo-700">
                          {activeEventYear(ev) || '—'}
                        </div>
                        {ev.remark && (
                          <div className="text-xs text-slate-500 truncate max-w-[220px]">{ev.remark}</div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-xs font-mono font-tabular text-slate-600 whitespace-nowrap">
                        {ev.startDate ? formatDate(ev.startDate) : '—'}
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
                        {statusText(ev.status) || '—'}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-700">
                        {formatNumberIN(Math.max(labels.length, ev.registrationCount))}
                      </td>
                      <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                        {evSeva > 0 ? formatINR(evSeva) : '—'}
                      </td>
                      <td
                        className="px-4 py-2.5 text-right whitespace-nowrap no-print"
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
                                  startDate: ev.startDate || '',
                                  endDate: ev.endDate || '',
                                  location: ev.location,
                                  description: ev.description || '',
                                  remark: ev.remark || '',
                                  status: ev.status ?? '',
                                });
                                setEventModal(true);
                              }}
                              className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                              aria-label={t('edit')}
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                          )}
                          {canDelete && (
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
      </div>
    );
  };

  // Level 1: Events Directory (Grouped by Event Name) & Level 2 (Year-Wise)
  return (
    <div className="space-y-5">
      {selectedEventNameKey ? (
        renderYearWiseView()
      ) : (
        <>
          <SectionHeader
            title={t('eventsTitle')}
            subtitle={t('eventsSubtitle')}
            actions={
              <>
                <ExportGroup
                  label={t('exportLabel')}
                  onCsv={() => openEventsDirectoryExport('csv')}
                  onExcel={() => openEventsDirectoryExport('excel')}
                  onPdf={() => openEventsDirectoryExport('pdf')}
                  onPrint={() => openEventsDirectoryExport('print')}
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
            <div className="inline-flex items-center max-w-full overflow-x-auto rounded-md border border-slate-200 bg-white p-0.5 text-xs">
              {(['all', 'upcoming', 'active', 'completed'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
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
          ) : eventGroups.length === 0 ? (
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
                    <th className="px-4 py-2.5">{t('whoParticipated')}</th>
                    <th className="px-4 py-2.5">{t('status')}</th>
                    <th className="px-4 py-2.5 text-right">{t('participants')}</th>
                    <th className="px-4 py-2.5 text-right">{t('totalSevaLabel')}</th>
                    <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eventGroups.map((grp) => {
                    const previewNames = grp.participantLabels.slice(0, 3).join(', ');
                    return (
                      <tr
                        key={grp.key}
                        onClick={() => {
                          setSelectedEventNameKey(grp.key);
                          setYearSearch('');
                        }}
                        className="h-11 hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-4 py-2.5">
                          <div className="font-medium text-slate-900">{grp.name}</div>
                          <div className="text-xs text-slate-500">
                            {grp.editions.length} {t('yearsCount')}
                          </div>
                        </td>
                        <td className="px-4 py-2.5 text-xs font-mono font-tabular text-indigo-700 whitespace-nowrap">
                          {grp.years.join(', ') || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-700 max-w-[280px]">
                          {grp.participantLabels.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="truncate">
                              {previewNames}
                              {grp.participantLabels.length > 3 && (
                                <span className="ml-1 text-indigo-700 font-medium">
                                  +{grp.participantLabels.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className={`px-4 py-2.5 text-xs font-medium ${statusColor(grp.latestStatus)}`}>
                          {statusText(grp.latestStatus) || '—'}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-700">
                          {formatNumberIN(grp.totalParticipants)}
                        </td>
                        <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                          {grp.totalSeva > 0 ? formatINR(grp.totalSeva) : '—'}
                        </td>
                        <td
                          className="px-4 py-2.5 text-right whitespace-nowrap no-print"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1">
                            {canManageEventsAndLists && (
                              <button
                                type="button"
                                onClick={() => {
                                  setEventForm({
                                    ...EMPTY_EVENT,
                                    name: grp.name,
                                    year: String(new Date().getFullYear()),
                                  });
                                  setEventModal(true);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-indigo-700 hover:bg-indigo-50 cursor-pointer"
                                title={t('addEventYear')}
                              >
                                <Plus className="h-3.5 w-3.5" />
                                {t('addEventYear')}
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
        </>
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
                list="existing-event-names"
                value={eventForm.name}
                onChange={(e) => setEventForm({ ...eventForm, name: e.target.value })}
              />
              <datalist id="existing-event-names">
                {uniqueEventNames.map((nm) => (
                  <option key={nm} value={nm} />
                ))}
              </datalist>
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
              <option value="">—</option>
              <option value="upcoming">{t('statusUpcoming')}</option>
              <option value="active">{t('statusActive')}</option>
              <option value="completed">{t('statusCompleted')}</option>
            </SelectInput>
          </Field>
          <Field label={t('startDate')}>
            <TextInput
              type="date"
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
      <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
    </div>
  );
}
