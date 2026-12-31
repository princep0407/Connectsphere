import { Building2, CalendarDays, ExternalLink, Filter, Search, Users, X } from 'lucide-react';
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
  listAllEventRegistrations,
  listCommitments,
  listCompanies,
  listCompanyContactLinks,
  listContacts,
  listDynamicLists,
  listEvents,
  listLegacyBatches,
} from '../../lib/firestoreService';
import {
  formatDate,
  formatINR,
  formatNumberIN,
  getCompanyReferences,
  normalizePhone,
} from '../../lib/format';
import { pdfINR } from '../../lib/pdfExport';
import type {
  AttendanceStatus,
  Commitment,
  Company,
  CompanyContactLink,
  Contact,
  DynamicList,
  EventRecord,
  EventRegistration,
  LegacyBatch,
  NavSection,
  PaymentMode,
} from '../../types/models';
import {
  ColumnExportModal,
  type ColumnExportRequest,
  type ExportColumnDef,
  type ExportPrintFormat,
  type ExportSectionRequest,
} from '../ui/ColumnExportModal';
import { Button, ExportGroup, SectionHeader, SelectInput, SkeletonRows, TextInput } from '../ui/Primitives';

export function ReportsView({
  onNavigate,
}: {
  onNavigate?: (section: NavSection, recordId?: string) => void;
}) {
  const { t } = useApp();
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [links, setLinks] = useState<CompanyContactLink[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [lists, setLists] = useState<DynamicList[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [batches, setBatches] = useState<LegacyBatch[]>([]);
  const [allRegs, setAllRegs] = useState<EventRegistration[]>([]);

  const [activeTab, setActiveTab] = useState<'all' | 'events' | 'companies'>('all');
  const [yearFilter, setYearFilter] = useState('all');
  const [eventFilter, setEventFilter] = useState('all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [roleFilter, setRoleFilter] = useState<'all' | 'seva' | 'yajman' | 'invitee'>('all');
  const [spotlightMode, setSpotlightMode] = useState<'all' | 'participated' | 'invited' | 'seva'>('all');

  const [companySearch, setCompanySearch] = useState('');
  const [companyCatFilter, setCompanyCatFilter] = useState('all');
  const [onlyActiveCompanies, setOnlyActiveCompanies] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, ct, lk, ev, ls, cm, bt] = await Promise.all([
        listCompanies(),
        listContacts(),
        listCompanyContactLinks(),
        listEvents(),
        listDynamicLists(),
        listCommitments(),
        listLegacyBatches(),
      ]);
      const regs = await listAllEventRegistrations(ev);
      setCompanies(c);
      setContacts(ct);
      setLinks(lk);
      setEvents(ev);
      setLists(ls);
      setCommitments(cm);
      setBatches(bt);
      setAllRegs(regs);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const eventMap = useMemo(() => {
    const map = new Map<string, EventRecord>();
    events.forEach((ev) => map.set(ev.id, ev));
    return map;
  }, [events]);

  const companyMap = useMemo(() => {
    const map = new Map<string, Company>();
    companies.forEach((c) => map.set(c.id, c));
    return map;
  }, [companies]);

  const linksByCompany = useMemo(() => {
    const map = new Map<string, CompanyContactLink[]>();
    for (const lk of links) {
      const arr = map.get(lk.companyId) ?? [];
      arr.push(lk);
      map.set(lk.companyId, arr);
    }
    return map;
  }, [links]);

  const doesRegMatchCompany = useCallback(
    (reg: EventRegistration, comp: Company) => {
      const compLinks = linksByCompany.get(comp.id) ?? [];
      const linkedContactIds = new Set(compLinks.map((l) => l.contactId));
      const compNameLower = comp.name.trim().toLowerCase();
      const owners = (comp.owners ?? []).filter((o) => o.name || o.phone);
      const refs = getCompanyReferences(comp);
      const peopleNames = new Set(
        [...owners, ...refs].map((p) => p.name.trim().toLowerCase()).filter(Boolean)
      );
      const peoplePhones = new Set(
        [...owners, ...refs].map((p) => normalizePhone(p.phone || '')).filter((p) => p.length >= 6)
      );

      if (reg.companyId === comp.id) return true;
      if (reg.companyName && reg.companyName.trim().toLowerCase() === compNameLower) return true;
      if (reg.contactId && linkedContactIds.has(reg.contactId)) return true;
      if (!reg.companyId && reg.contactName && peopleNames.has(reg.contactName.trim().toLowerCase())) {
        return true;
      }
      const regPhone = normalizePhone(reg.mobile || '');
      if (!reg.companyId && regPhone.length >= 6 && peoplePhones.has(regPhone)) {
        return true;
      }
      return false;
    },
    [linksByCompany]
  );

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
    return events.slice(0, 8).map((ev) => {
      const evRegs = allRegs.filter((r) => r.eventId === ev.id && r.attendanceStatus !== 'cancelled');
      const attendedCount = evRegs.filter((r) => r.attendanceStatus === 'attended').length;
      const sevaCount = commitments.filter((cm) => cm.eventId === ev.id).length;
      return {
        name: ev.name.length > 18 ? `${ev.name.slice(0, 18)}…` : ev.name,
        participated: attendedCount + sevaCount,
        invited: evRegs.length || ev.registrationCount,
      };
    });
  }, [allRegs, commitments, events]);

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

  const eventYearOf = (ev?: EventRecord) =>
    ev ? ev.year || (ev.startDate ? ev.startDate.slice(0, 4) : '') : '';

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

  const attText = (a: AttendanceStatus) => {
    switch (a) {
      case 'confirmed': return t('statusConfirmed');
      case 'attended': return t('statusAttended');
      case 'cancelled': return t('statusCancelled');
      default: return t('statusRegistered');
    }
  };

  const attBadgeClass = (a: AttendanceStatus) => {
    switch (a) {
      case 'attended': return 'text-emerald-700 bg-emerald-50 border-emerald-200';
      case 'confirmed': return 'text-indigo-700 bg-indigo-50 border-indigo-200';
      case 'cancelled': return 'text-red-700 bg-red-50 border-red-200';
      default: return 'text-amber-700 bg-amber-50 border-amber-200';
    }
  };

  // ---------- PARTICULAR EVENT / COMPANY SPOTLIGHT ANALYTICS ----------
  const selectedEventObj = eventFilter !== 'all' ? eventMap.get(eventFilter) ?? null : null;
  const selectedCompanyObj = companyFilter !== 'all' ? companyMap.get(companyFilter) ?? null : null;
  const hasSpotlightFilter = Boolean(selectedEventObj || selectedCompanyObj);

  const spotlightData = useMemo(() => {
    if (!selectedEventObj && !selectedCompanyObj) return null;

    const regs = allRegs.filter((r) => {
      const ev = eventMap.get(r.eventId);
      if (yearFilter !== 'all' && eventYearOf(ev) !== yearFilter) return false;
      if (selectedEventObj && r.eventId !== selectedEventObj.id) return false;
      if (selectedCompanyObj && !doesRegMatchCompany(r, selectedCompanyObj)) return false;
      return true;
    });

    const cmts = commitments.filter((cm) => {
      if (yearFilter !== 'all' && cm.eventId) {
        const ev = eventMap.get(cm.eventId);
        if (eventYearOf(ev) !== yearFilter) return false;
      }
      if (selectedEventObj && cm.eventId !== selectedEventObj.id) return false;
      if (selectedCompanyObj) {
        const compNameLower = selectedCompanyObj.name.trim().toLowerCase();
        const matchesComp =
          cm.companyId === selectedCompanyObj.id ||
          (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower);
        if (!matchesComp) return false;
      }
      return true;
    });

    const attended = regs.filter((r) => r.attendanceStatus === 'attended').length;
    const confirmed = regs.filter((r) => r.attendanceStatus === 'confirmed').length;
    const registered = regs.filter((r) => r.attendanceStatus === 'registered').length;
    const cancelled = regs.filter((r) => r.attendanceStatus === 'cancelled').length;

    const uniqueCompanies = new Set<string>();
    const uniqueEvents = new Set<string>();
    regs.forEach((r) => {
      uniqueEvents.add(r.eventId);
      if (r.companyId) uniqueCompanies.add(r.companyId);
      else if (r.companyName?.trim()) uniqueCompanies.add(r.companyName.trim().toLowerCase());
    });
    cmts.forEach((cm) => {
      if (cm.eventId) uniqueEvents.add(cm.eventId);
      if (cm.companyId) uniqueCompanies.add(cm.companyId);
      else if (cm.companyName?.trim()) uniqueCompanies.add(cm.companyName.trim().toLowerCase());
    });

    const sankalp = cmts.reduce((s, x) => s + Number(x.committedAmount || 0), 0);
    const deposit = cmts.reduce((s, x) => s + Number(x.receivedAmount || 0), 0);
    const pending = cmts.reduce((s, x) => s + Number(x.balanceAmount || 0), 0);
    const rate = sankalp > 0 ? Math.round((deposit / sankalp) * 100) : 0;

    type SpotlightPersonRow = {
      key: string;
      kind: 'reg' | 'seva';
      isParticipated: boolean;
      isInvited: boolean;
      isSeva: boolean;
      personName: string;
      companyName: string;
      mobile: string;
      eventName: string;
      roleLabel: string;
      statusLabel: string;
      statusClass: string;
      notes: string;
    };

    const peopleRows: SpotlightPersonRow[] = [
      ...regs.map((r) => ({
        key: `reg_${r.id}`,
        kind: 'reg' as const,
        isParticipated: r.attendanceStatus === 'attended',
        isInvited: r.attendanceStatus !== 'cancelled',
        isSeva: false,
        personName: r.contactName,
        companyName: r.companyName || '',
        mobile: r.mobile || '',
        eventName: eventMap.get(r.eventId)?.name || '',
        roleLabel: r.roleTag || 'Invitee',
        statusLabel: attText(r.attendanceStatus),
        statusClass: attBadgeClass(r.attendanceStatus),
        notes: r.notes || '',
      })),
      ...cmts.map((cm) => ({
        key: `cmt_${cm.id}`,
        kind: 'seva' as const,
        isParticipated: true,
        isInvited: false,
        isSeva: true,
        personName: cm.contactName || cm.companyName || cm.title,
        companyName: cm.companyName || '',
        mobile: '',
        eventName: cm.eventName || eventMap.get(cm.eventId || '')?.name || '',
        roleLabel: cm.title ? `${t('roleFilterSeva')} · ${cm.title}` : t('roleFilterSeva'),
        statusLabel: `${t('filterParticipated')} (${formatINR(cm.committedAmount)})`,
        statusClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        notes: cm.notes || '',
      })),
    ];

    const filteredPeopleRows = peopleRows.filter((row) => {
      if (spotlightMode === 'participated') return row.isParticipated;
      if (spotlightMode === 'invited') return row.isInvited;
      if (spotlightMode === 'seva') return row.isSeva;
      return true;
    });

    const participatedTotal = peopleRows.filter((row) => row.isParticipated).length;

    return {
      regs,
      cmts,
      peopleRows,
      filteredPeopleRows,
      participatedTotal,
      attended,
      confirmed,
      registered,
      cancelled,
      uniqueCompaniesCount: uniqueCompanies.size,
      uniqueEventsCount: uniqueEvents.size,
      sankalp,
      deposit,
      pending,
      rate,
    };
  }, [allRegs, commitments, doesRegMatchCompany, eventMap, selectedCompanyObj, selectedEventObj, spotlightMode, t, yearFilter]);

  const buildScopeLabel = () => {
    const parts = [
      `Year: ${yearFilter === 'all' ? 'All Years' : yearFilter}`,
      `Event: ${selectedEventObj ? selectedEventObj.name : 'All Events'}`,
      `Company: ${selectedCompanyObj ? selectedCompanyObj.name : 'All Companies'}`,
    ];
    if (companyCatFilter !== 'all') parts.push(`Category: ${companyCatFilter}`);
    if (onlyActiveCompanies) parts.push('Active in Events/Seva Only');
    return parts.join(' | ');
  };

  type SpotlightPeopleItem = {
    personName: string;
    companyName: string;
    mobile: string;
    eventName: string;
    roleLabel: string;
    statusLabel: string;
    notes: string;
  };

  const getSpotlightSections = (): ExportSectionRequest[] => {
    if (!spotlightData) return [];
    const sections: ExportSectionRequest[] = [];
    const peopleCols: ExportColumnDef<SpotlightPeopleItem>[] = [
      { key: 'personName', label: 'Full Name', value: (r) => r.personName },
      { key: 'companyName', label: 'Company', value: (r) => r.companyName || '-' },
      { key: 'mobile', label: 'Mobile', value: (r) => r.mobile || '-' },
      { key: 'eventName', label: 'Event', value: (r) => r.eventName || '-' },
      { key: 'roleLabel', label: 'Role / Seva', value: (r) => r.roleLabel },
      { key: 'statusLabel', label: 'Attendance / Status', value: (r) => r.statusLabel },
      { key: 'notes', label: 'Notes', defaultSelected: false, value: (r) => r.notes || '' },
    ];
    sections.push({
      id: 'spotlight_people',
      title: `Participants & Invitees (${spotlightMode})`,
      sheetName: 'Participants & Invitees',
      columns: peopleCols,
      rows: spotlightData.filteredPeopleRows,
    });

    if (spotlightData.cmts.length > 0) {
      const sevaCols: ExportColumnDef<Commitment>[] = [
        {
          key: 'eventName',
          label: 'Event',
          value: (cm) => cm.eventName || eventMap.get(cm.eventId || '')?.name || '-',
        },
        {
          key: 'companyOrContact',
          label: 'Company / Contact',
          value: (cm) => cm.companyName || cm.contactName || '-',
        },
        { key: 'title', label: 'Seva Purpose', value: (cm) => cm.title },
        {
          key: 'sankalp',
          label: 'Sankalp (INR)',
          rightAlign: true,
          value: (cm) => Number(cm.committedAmount || 0),
          pdfValue: (cm) => pdfINR(Number(cm.committedAmount || 0)),
          footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.committedAmount || 0), 0)),
        },
        {
          key: 'deposit',
          label: 'Deposit (INR)',
          rightAlign: true,
          value: (cm) => Number(cm.receivedAmount || 0),
          pdfValue: (cm) => pdfINR(Number(cm.receivedAmount || 0)),
          footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.receivedAmount || 0), 0)),
        },
        {
          key: 'pending',
          label: 'Pending (INR)',
          rightAlign: true,
          value: (cm) => Number(cm.balanceAmount || 0),
          pdfValue: (cm) => pdfINR(Number(cm.balanceAmount || 0)),
          footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.balanceAmount || 0), 0)),
        },
        { key: 'mode', label: 'Mode', value: (cm) => modeText(cm.lastPaymentMode) },
        { key: 'receiverName', label: 'Receiver Name', value: (cm) => cm.receiverName || '-' },
        { key: 'status', label: 'Status', defaultSelected: false, value: (cm) => cm.status },
      ];
      sections.push({
        id: 'spotlight_seva',
        title: 'Seva History',
        sheetName: 'Seva History',
        columns: sevaCols,
        rows: spotlightData.cmts,
      });
    }
    return sections;
  };

  const openSpotlightExport = (format: ExportPrintFormat) => {
    if (!spotlightData) return;
    const slugEvent = selectedEventObj ? selectedEventObj.name.replace(/\s+/g, '_') : 'all_events';
    const slugComp = selectedCompanyObj ? selectedCompanyObj.name.replace(/\s+/g, '_') : 'all_companies';
    const titleTarget = [selectedEventObj?.name, selectedCompanyObj?.name].filter(Boolean).join(' | ');
    setExportReq({
      storageKey: 'reports_spotlight',
      title: `Particular Analytics: ${titleTarget}`,
      subtitle: buildScopeLabel(),
      filename: `analytics_${slugEvent}_${slugComp}`,
      initialFormat: format,
      executiveKpis: [
        {
          label: 'Participants / Total',
          value: `${formatNumberIN(spotlightData.participatedTotal)} / ${formatNumberIN(spotlightData.peopleRows.length)}`,
          sublabel: `Attended: ${spotlightData.attended} | Seva: ${spotlightData.cmts.length}`,
          tone: 'indigo',
        },
        {
          label: selectedCompanyObj ? 'Events Involved' : 'Companies Involved',
          value: formatNumberIN(selectedCompanyObj ? spotlightData.uniqueEventsCount : spotlightData.uniqueCompaniesCount),
          tone: 'slate',
        },
        {
          label: 'Total Sankalp',
          value: pdfINR(spotlightData.sankalp),
          sublabel: `Deposit: ${pdfINR(spotlightData.deposit)}`,
          tone: 'emerald',
        },
        {
          label: 'Pending Balance',
          value: pdfINR(spotlightData.pending),
          sublabel: `Collection Rate: ${spotlightData.rate}%`,
          tone: 'amber',
        },
      ],
      sections: getSpotlightSections(),
    });
  };

  // ---------- EVENT-WISE ANALYTICS ----------
  const eventAnalytics = useMemo(() => {
    return eventsForYear
      .filter((ev) => eventFilter === 'all' || ev.id === eventFilter)
      .map((ev) => {
        const evRegs = allRegs.filter((r) => {
          if (r.eventId !== ev.id) return false;
          if (selectedCompanyObj && !doesRegMatchCompany(r, selectedCompanyObj)) return false;
          return true;
        });
        const evCmts = commitments.filter((cm) => {
          if (cm.eventId !== ev.id) return false;
          if (selectedCompanyObj) {
            const compNameLower = selectedCompanyObj.name.trim().toLowerCase();
            return (
              cm.companyId === selectedCompanyObj.id ||
              (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower)
            );
          }
          return true;
        });

        let invitees = 0;
        let yajmans = 0;
        let attended = 0;
        const companyKeys = new Set<string>();
        const invitedNames: string[] = [];
        const invitedSeen = new Set<string>();
        const participatedNames: string[] = [];
        const participatedSeen = new Set<string>();

        const pushUnique = (list: string[], seen: Set<string>, rawLabel: string) => {
          const clean = rawLabel.trim();
          const key = clean.toLowerCase();
          if (clean && !seen.has(key)) {
            seen.add(key);
            list.push(clean);
          }
        };

        const sortedRegs = [...evRegs].sort((a, b) => {
          const score = (s: AttendanceStatus) => (s === 'attended' ? 0 : s === 'confirmed' ? 1 : 2);
          return score(a.attendanceStatus) - score(b.attendanceStatus);
        });

        for (const r of sortedRegs) {
          const label = [r.contactName, r.companyName ? `(${r.companyName})` : ''].filter(Boolean).join(' ');
          if (r.attendanceStatus !== 'cancelled') {
            pushUnique(invitedNames, invitedSeen, label);
          }
          const rt = (r.roleTag ?? '').toLowerCase();
          const isYajman = rt.includes('yajman') || rt.includes('યજમાન');
          if (isYajman) yajmans += 1;
          else if (rt.includes('invite') || rt.includes('guest') || rt.includes('આમંત્રિત')) invitees += 1;
          if (r.attendanceStatus === 'attended') {
            attended += 1;
            pushUnique(participatedNames, participatedSeen, label);
          } else if (isYajman && r.attendanceStatus !== 'cancelled') {
            pushUnique(participatedNames, participatedSeen, label);
          }
          if (r.companyId) companyKeys.add(r.companyId);
          else if (r.companyName?.trim()) companyKeys.add(r.companyName.trim().toLowerCase());
        }

        let sankalp = 0;
        let deposit = 0;
        let pending = 0;
        for (const cm of evCmts) {
          sankalp += Number(cm.committedAmount || 0);
          deposit += Number(cm.receivedAmount || 0);
          pending += Number(cm.balanceAmount || 0);
          const donorLabel = [
            cm.contactName || cm.companyName,
            cm.contactName && cm.companyName ? `(${cm.companyName})` : '',
          ]
            .filter(Boolean)
            .join(' ');
          pushUnique(participatedNames, participatedSeen, donorLabel);
          if (cm.companyId) companyKeys.add(cm.companyId);
          else if (cm.companyName?.trim()) companyKeys.add(cm.companyName.trim().toLowerCase());
        }

        const rate = sankalp > 0 ? Math.round((deposit / sankalp) * 100) : 0;
        const attendancePct = evRegs.length > 0 ? Math.round((attended / evRegs.length) * 100) : 0;

        return {
          event: ev,
          year: eventYearOf(ev),
          totalRegs: evRegs.length,
          invitees,
          yajmans,
          attended,
          attendancePct,
          companiesCount: companyKeys.size,
          participatedNames,
          invitedNames,
          sevaCount: evCmts.length,
          sankalp,
          deposit,
          pending,
          rate,
        };
      });
  }, [allRegs, commitments, doesRegMatchCompany, eventFilter, eventsForYear, selectedCompanyObj]);

  const eventFinanceChartData = useMemo(() => {
    return eventAnalytics.slice(0, 8).map((row) => ({
      name: row.event.name.length > 16 ? `${row.event.name.slice(0, 16)}…` : row.event.name,
      sankalp: row.sankalp,
      deposit: row.deposit,
    }));
  }, [eventAnalytics]);

  // ---------- COMPANY-WISE ANALYTICS ----------
  const companyCategories = useMemo(() => {
    const set = new Set<string>();
    companies.forEach((c) => c.category && set.add(c.category));
    return Array.from(set).sort();
  }, [companies]);

  const companyAnalyticsAll = useMemo(() => {
    return companies.map((comp) => {
      const compLinks = linksByCompany.get(comp.id) ?? [];
      const owners = (comp.owners ?? []).filter((o) => o.name || o.phone);
      const refs = getCompanyReferences(comp);

      const compRegs = allRegs.filter((reg) => {
        if (yearFilter !== 'all') {
          const ev = eventMap.get(reg.eventId);
          if (eventYearOf(ev) !== yearFilter) return false;
        }
        if (eventFilter !== 'all' && reg.eventId !== eventFilter) return false;
        return doesRegMatchCompany(reg, comp);
      });

      const compNameLower = comp.name.trim().toLowerCase();
      const compCmts = commitments.filter((cm) => {
        if (yearFilter !== 'all' && cm.eventId) {
          const ev = eventMap.get(cm.eventId);
          if (eventYearOf(ev) !== yearFilter) return false;
        }
        if (eventFilter !== 'all' && cm.eventId !== eventFilter) return false;
        return (
          cm.companyId === comp.id ||
          (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower)
        );
      });

      const eventIds = new Set<string>();
      const eventNames: string[] = [];
      const invitedNames: string[] = [];
      const participatedNames: string[] = [];
      let attendedCount = 0;

      for (const r of compRegs) {
        if (r.contactName && r.attendanceStatus !== 'cancelled') invitedNames.push(r.contactName);
        if (!eventIds.has(r.eventId)) {
          eventIds.add(r.eventId);
          const ev = eventMap.get(r.eventId);
          if (ev) eventNames.push(ev.name);
        }
        if (r.attendanceStatus === 'attended') {
          attendedCount += 1;
          if (r.contactName) participatedNames.push(r.contactName);
        }
      }

      for (const cm of compCmts) {
        const donorName = cm.contactName || owners[0]?.name || cm.companyName;
        if (donorName) participatedNames.push(donorName);
        if (cm.eventId && !eventIds.has(cm.eventId)) {
          eventIds.add(cm.eventId);
          const ev = eventMap.get(cm.eventId);
          if (ev) eventNames.push(ev.name);
          else if (cm.eventName) eventNames.push(cm.eventName);
        }
      }

      const sankalp = compCmts.reduce((s, x) => s + Number(x.committedAmount || 0), 0);
      const deposit = compCmts.reduce((s, x) => s + Number(x.receivedAmount || 0), 0);
      const pending = compCmts.reduce((s, x) => s + Number(x.balanceAmount || 0), 0);
      const rate = sankalp > 0 ? Math.round((deposit / sankalp) * 100) : 0;

      return {
        company: comp,
        ownersCount: owners.length,
        refsCount: refs.length,
        primaryOwner: owners[0]?.name || compLinks.find((l) => l.isPrimary)?.contactName || '',
        eventsInvitedCount: eventIds.size,
        registrationsCount: compRegs.length,
        attendedCount,
        eventNames,
        participatedNames: Array.from(new Set(participatedNames)),
        invitedNames: Array.from(new Set(invitedNames)),
        sevaCount: compCmts.length,
        sankalp,
        deposit,
        pending,
        rate,
      };
    });
  }, [allRegs, commitments, companies, doesRegMatchCompany, eventFilter, eventMap, linksByCompany, yearFilter]);

  const filteredCompanyAnalytics = useMemo(() => {
    const q = companySearch.trim().toLowerCase();
    return companyAnalyticsAll
      .filter((row) => {
        if (companyFilter !== 'all' && row.company.id !== companyFilter) return false;
        if (companyCatFilter !== 'all' && row.company.category !== companyCatFilter) return false;
        if (onlyActiveCompanies && row.eventsInvitedCount === 0 && row.sevaCount === 0) return false;
        if (!q) return true;
        const ownerText = (row.company.owners ?? []).flatMap((o) => [o.name, o.phone]);
        const refText = getCompanyReferences(row.company).flatMap((r) => [r.name, r.phone]);
        return [
          row.company.name,
          row.company.category,
          row.company.city,
          row.primaryOwner,
          ...row.eventNames,
          ...row.invitedNames,
          ...ownerText,
          ...refText,
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .sort((a, b) => b.sankalp - a.sankalp || b.eventsInvitedCount - a.eventsInvitedCount || a.company.name.localeCompare(b.company.name));
  }, [companyAnalyticsAll, companyCatFilter, companyFilter, companySearch, onlyActiveCompanies]);

  const companyAnalyticsTotals = useMemo(() => {
    return filteredCompanyAnalytics.reduce(
      (acc, r) => ({
        withEvents: acc.withEvents + (r.eventsInvitedCount > 0 ? 1 : 0),
        sankalp: acc.sankalp + r.sankalp,
        deposit: acc.deposit + r.deposit,
        pending: acc.pending + r.pending,
      }),
      { withEvents: 0, sankalp: 0, deposit: 0, pending: 0 }
    );
  }, [filteredCompanyAnalytics]);

  const topCompaniesChartData = useMemo(() => {
    return filteredCompanyAnalytics
      .filter((r) => r.sankalp > 0)
      .slice(0, 8)
      .map((r) => ({
        name: r.company.name.length > 16 ? `${r.company.name.slice(0, 16)}…` : r.company.name,
        sankalp: r.sankalp,
        deposit: r.deposit,
      }));
  }, [filteredCompanyAnalytics]);

  // ---------- EVENT-WISE DETAILED LOG ----------
  const eventWiseRows = useMemo(() => {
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
      if (selectedCompanyObj) {
        const compNameLower = selectedCompanyObj.name.trim().toLowerCase();
        const matchesComp =
          cm.companyId === selectedCompanyObj.id ||
          (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower);
        if (!matchesComp) continue;
      }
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
      if (selectedCompanyObj && !doesRegMatchCompany(r, selectedCompanyObj)) continue;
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
  }, [allRegs, commitments, doesRegMatchCompany, eventFilter, eventMap, roleFilter, selectedCompanyObj, t, yearFilter]);

  type EventAnalyticsRow = (typeof eventAnalytics)[number];
  type CompanyAnalyticsRow = (typeof filteredCompanyAnalytics)[number];
  type EventWiseLogRow = (typeof eventWiseRows)[number];
  type SummaryMetricRow = { section: string; metric: string; value: string | number };

  const eventAnalyticsColumns: ExportColumnDef<EventAnalyticsRow>[] = [
    { key: 'eventName', label: 'Event', value: (r) => r.event.name },
    { key: 'year', label: 'Year', value: (r) => r.year || '-' },
    { key: 'startDate', label: 'Start Date', defaultSelected: false, value: (r) => formatDate(r.event.startDate) },
    { key: 'location', label: 'Location', value: (r) => r.event.location || '-' },
    { key: 'status', label: 'Status', defaultSelected: false, value: (r) => r.event.status || '-' },
    { key: 'whoParticipated', label: 'Who Participated (Names)', value: (r) => r.participatedNames.join(', ') || '-' },
    {
      key: 'participatedCount',
      label: 'Participated Count',
      rightAlign: true,
      defaultSelected: false,
      value: (r) => r.participatedNames.length,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.participatedNames.length, 0)),
    },
    { key: 'invitedNames', label: 'Invited Names', value: (r) => r.invitedNames.join(', ') || '-' },
    {
      key: 'totalInvited',
      label: 'Total Invited',
      rightAlign: true,
      value: (r) => r.totalRegs,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.totalRegs, 0)),
    },
    {
      key: 'invitees',
      label: 'Invitees',
      rightAlign: true,
      defaultSelected: false,
      value: (r) => r.invitees,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.invitees, 0)),
    },
    {
      key: 'yajmans',
      label: 'Yajmans',
      rightAlign: true,
      value: (r) => r.yajmans,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.yajmans, 0)),
    },
    {
      key: 'attended',
      label: 'Attended',
      rightAlign: true,
      value: (r) => r.attended,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.attended, 0)),
    },
    { key: 'attendancePct', label: 'Attendance %', rightAlign: true, defaultSelected: false, value: (r) => `${r.attendancePct}%` },
    {
      key: 'companies',
      label: 'Companies',
      rightAlign: true,
      value: (r) => r.companiesCount,
    },
    {
      key: 'sevaCount',
      label: 'Seva Count',
      rightAlign: true,
      value: (r) => r.sevaCount,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.sevaCount, 0)),
    },
    {
      key: 'sankalp',
      label: 'Sankalp (INR)',
      rightAlign: true,
      value: (r) => r.sankalp,
      pdfValue: (r) => pdfINR(r.sankalp),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.sankalp, 0)),
    },
    {
      key: 'deposit',
      label: 'Deposit (INR)',
      rightAlign: true,
      value: (r) => r.deposit,
      pdfValue: (r) => pdfINR(r.deposit),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.deposit, 0)),
    },
    {
      key: 'pending',
      label: 'Pending (INR)',
      rightAlign: true,
      value: (r) => r.pending,
      pdfValue: (r) => pdfINR(r.pending),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.pending, 0)),
    },
    { key: 'rate', label: 'Collection %', rightAlign: true, value: (r) => `${r.rate}%` },
  ];

  const companyAnalyticsColumns: ExportColumnDef<CompanyAnalyticsRow>[] = [
    { key: 'company', label: 'Company', value: (r) => r.company.name },
    { key: 'category', label: 'Category', value: (r) => r.company.category || '-' },
    { key: 'city', label: 'City', value: (r) => r.company.city || '-' },
    { key: 'primaryOwner', label: 'Primary Owner', value: (r) => r.primaryOwner || '-' },
    { key: 'ownersCount', label: 'Owners Count', rightAlign: true, defaultSelected: false, value: (r) => r.ownersCount },
    { key: 'refsCount', label: 'References Count', rightAlign: true, defaultSelected: false, value: (r) => r.refsCount },
    {
      key: 'eventsCount',
      label: 'Events Invited',
      rightAlign: true,
      value: (r) => r.eventsInvitedCount,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.eventsInvitedCount, 0)),
    },
    { key: 'eventsList', label: 'Events List', value: (r) => r.eventNames.join(', ') || '-' },
    { key: 'participatedNames', label: 'Participated Names', value: (r) => r.participatedNames.join(', ') || '-' },
    { key: 'invitedNames', label: 'Invited Names', value: (r) => r.invitedNames.join(', ') || '-' },
    {
      key: 'attendance',
      label: 'Attended / Invited',
      rightAlign: true,
      value: (r) => (r.registrationsCount > 0 ? `${r.attendedCount}/${r.registrationsCount}` : '-'),
    },
    {
      key: 'sevaCount',
      label: 'Seva Count',
      rightAlign: true,
      value: (r) => r.sevaCount,
      footTotal: (rows) => String(rows.reduce((s, r) => s + r.sevaCount, 0)),
    },
    {
      key: 'sankalp',
      label: 'Total Sankalp (INR)',
      rightAlign: true,
      value: (r) => r.sankalp,
      pdfValue: (r) => pdfINR(r.sankalp),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.sankalp, 0)),
    },
    {
      key: 'deposit',
      label: 'Total Deposit (INR)',
      rightAlign: true,
      value: (r) => r.deposit,
      pdfValue: (r) => pdfINR(r.deposit),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.deposit, 0)),
    },
    {
      key: 'pending',
      label: 'Pending Balance (INR)',
      rightAlign: true,
      value: (r) => r.pending,
      pdfValue: (r) => pdfINR(r.pending),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + r.pending, 0)),
    },
    { key: 'rate', label: 'Collection %', rightAlign: true, value: (r) => (r.sevaCount > 0 ? `${r.rate}%` : '-') },
  ];

  const eventWiseLogColumns: ExportColumnDef<EventWiseLogRow>[] = [
    { key: 'eventName', label: 'Event', value: (r) => r.eventName },
    { key: 'year', label: 'Year', value: (r) => r.year || '-' },
    { key: 'categoryLabel', label: 'Category / Role', value: (r) => r.categoryLabel },
    { key: 'nameOrCompany', label: 'Invited / Donor Name & Company', value: (r) => r.nameOrCompany || '-' },
    { key: 'mobile', label: 'Mobile', value: (r) => r.mobile || '-' },
    {
      key: 'sankalp',
      label: 'Sankalp (INR)',
      rightAlign: true,
      value: (r) => (r.sankalp !== null ? r.sankalp : ''),
      pdfValue: (r) => (r.sankalp !== null ? pdfINR(r.sankalp) : '-'),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.sankalp || 0), 0)),
    },
    {
      key: 'deposit',
      label: 'Deposit (INR)',
      rightAlign: true,
      value: (r) => (r.deposit !== null ? r.deposit : ''),
      pdfValue: (r) => (r.deposit !== null ? pdfINR(r.deposit) : '-'),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.deposit || 0), 0)),
    },
    {
      key: 'pending',
      label: 'Pending (INR)',
      rightAlign: true,
      value: (r) => (r.pending !== null ? r.pending : ''),
      pdfValue: (r) => (r.pending !== null ? pdfINR(r.pending) : '-'),
      footTotal: (rows) => pdfINR(rows.reduce((s, r) => s + Number(r.pending || 0), 0)),
    },
    { key: 'mode', label: 'Mode', value: (r) => (r.mode === '—' ? '' : r.mode) },
    { key: 'receiverName', label: 'Receiver Name', value: (r) => r.receiverName || '-' },
    { key: 'status', label: 'Status', value: (r) => r.status },
  ];

  const openEventAnalyticsExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'reports_event_analytics',
      title: 'Event-Wise Analytics Report',
      subtitle: buildScopeLabel(),
      filename: `event_wise_analytics_${yearFilter}`,
      initialFormat: format,
      sections: [
        {
          id: 'event_analytics',
          title: 'Event-Wise Analytics',
          sheetName: 'Event Analytics',
          columns: eventAnalyticsColumns,
          rows: eventAnalytics,
        },
      ],
    });
  };

  const openCompanyAnalyticsExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'reports_company_analytics',
      title: 'Company-Wise Analytics Report',
      subtitle: buildScopeLabel(),
      filename: `company_wise_analytics_${yearFilter}`,
      initialFormat: format,
      executiveKpis: [
        {
          label: 'Total Companies',
          value: formatNumberIN(filteredCompanyAnalytics.length),
          sublabel: `${companyAnalyticsTotals.withEvents} in Events`,
          tone: 'slate',
        },
        {
          label: 'Total Sankalp',
          value: pdfINR(companyAnalyticsTotals.sankalp),
          tone: 'indigo',
        },
        {
          label: 'Total Deposit',
          value: pdfINR(companyAnalyticsTotals.deposit),
          tone: 'emerald',
        },
        {
          label: 'Pending Balance',
          value: pdfINR(companyAnalyticsTotals.pending),
          tone: 'amber',
        },
      ],
      sections: [
        {
          id: 'company_analytics',
          title: 'Company-Wise Analytics',
          sheetName: 'Company Analytics',
          columns: companyAnalyticsColumns,
          rows: filteredCompanyAnalytics,
        },
      ],
    });
  };

  const openEventWiseExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'reports_event_wise_log',
      title: 'Event-Wise Detailed Log (Seva, Yajman & Invitees)',
      subtitle: `${buildScopeLabel()} | Role Filter: ${roleFilter}`,
      filename: `event_wise_${roleFilter}_${yearFilter}`,
      initialFormat: format,
      sections: [
        {
          id: 'event_wise_log',
          title: 'Event-Wise Detailed Log',
          sheetName: 'Event Detailed Log',
          columns: eventWiseLogColumns,
          rows: eventWiseRows,
        },
      ],
    });
  };

  const openFullExport = (format: ExportPrintFormat) => {
    const summaryRows: SummaryMetricRow[] = [
      { section: 'Directory', metric: 'Companies', value: companies.length },
      { section: 'Directory', metric: 'Contacts', value: contacts.length },
      { section: 'Operations', metric: 'Events', value: events.length },
      { section: 'Operations', metric: 'Dynamic Lists', value: lists.length },
      { section: 'Archive', metric: 'Imported Workbooks', value: batches.length },
      { section: 'Archive', metric: 'Archived Rows', value: archiveRowsTotal },
      { section: 'Finance', metric: 'Total Committed (INR)', value: financeSummary.committed },
      { section: 'Finance', metric: 'Total Received (INR)', value: financeSummary.received },
      { section: 'Finance', metric: 'Pending Balance (INR)', value: financeSummary.balance },
      { section: 'Finance', metric: 'Collection Rate (%)', value: `${financeSummary.rate}%` },
    ];
    const summaryCols: ExportColumnDef<SummaryMetricRow>[] = [
      { key: 'section', label: 'Section', value: (r) => r.section },
      { key: 'metric', label: 'Metric', value: (r) => r.metric },
      {
        key: 'value',
        label: 'Value',
        rightAlign: true,
        value: (r) => r.value,
        pdfValue: (r) =>
          typeof r.value === 'number' && String(r.metric).includes('INR') ? pdfINR(r.value) : r.value,
      },
    ];

    const sections: ExportSectionRequest[] = [
      ...getSpotlightSections(),
      {
        id: 'summary',
        title: 'Executive Summary',
        sheetName: 'Summary',
        columns: summaryCols,
        rows: summaryRows,
      },
      {
        id: 'event_analytics',
        title: 'Event-Wise Analytics',
        sheetName: 'Event Analytics',
        columns: eventAnalyticsColumns,
        rows: eventAnalytics,
      },
      {
        id: 'company_analytics',
        title: 'Company-Wise Analytics',
        sheetName: 'Company Analytics',
        columns: companyAnalyticsColumns,
        rows: filteredCompanyAnalytics,
      },
    ];

    setExportReq({
      storageKey: 'reports_full',
      title: 'ConnectSphere Full Analytics Report',
      subtitle: buildScopeLabel(),
      filename: `connectsphere_full_analytics_${yearFilter}`,
      initialFormat: format,
      executiveKpis: [
        {
          label: 'Directory Scale',
          value: `${formatNumberIN(companies.length)} Co. | ${formatNumberIN(events.length)} Events`,
          sublabel: `${formatNumberIN(contacts.length)} Contacts | ${formatNumberIN(lists.length)} Lists`,
          tone: 'slate',
        },
        {
          label: 'Total Sankalp',
          value: pdfINR(financeSummary.committed),
          sublabel: `${formatNumberIN(commitments.length)} Seva Records`,
          tone: 'indigo',
        },
        {
          label: 'Total Deposit',
          value: pdfINR(financeSummary.received),
          sublabel: `Collection Rate: ${financeSummary.rate}%`,
          tone: 'emerald',
        },
        {
          label: 'Pending Balance',
          value: pdfINR(financeSummary.balance),
          tone: 'amber',
        },
      ],
      sections,
    });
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
          <ExportGroup
            label={t('exportLabel')}
            onCsv={() => openFullExport('csv')}
            onExcel={() => openFullExport('excel')}
            onPdf={() => openFullExport('pdf')}
            onPrint={() => openFullExport('print')}
          />
        }
      />

      {/* Analytics View Switcher + Particular Event & Company Selector */}
      <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex items-center max-w-full rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs overflow-x-auto">
            {(
              [
                { id: 'all', label: t('analyticsAll') },
                { id: 'events', label: t('eventWiseAnalytics') },
                { id: 'companies', label: t('companyWiseAnalytics') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  activeTab === tab.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Filter className="h-3.5 w-3.5 text-indigo-700" />
            <span>{t('particularAnalyticsHint')}</span>
          </div>
        </div>

        <div className="grid sm:grid-cols-12 gap-3 pt-1">
          <div className="sm:col-span-2">
            <SelectInput
              value={yearFilter}
              onChange={(e) => {
                setYearFilter(e.target.value);
                setEventFilter('all');
              }}
              aria-label={t('eventYear')}
            >
              <option value="all">{t('allYears')}</option>
              {availableYears.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="sm:col-span-5">
            <SelectInput
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              aria-label={t('eventName')}
            >
              <option value="all">{t('allEventsLabel')}</option>
              {eventsForYear.map((ev) => (
                <option key={ev.id} value={ev.id}>
                  {ev.name} {eventYearOf(ev) ? `(${eventYearOf(ev)})` : ''}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="sm:col-span-4">
            <SelectInput
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              aria-label={t('companyName')}
            >
              <option value="all">{t('allCompanies')}</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} {c.city ? `(${c.city})` : ''}
                </option>
              ))}
            </SelectInput>
          </div>
          <div className="sm:col-span-1 flex items-center">
            {hasSpotlightFilter && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEventFilter('all');
                  setCompanyFilter('all');
                }}
                className="w-full"
                title={t('clearFilters')}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* PARTICULAR EVENT & COMPANY SPOTLIGHT ANALYTICS */}
      {hasSpotlightFilter && spotlightData && (
        <section className="rounded-lg border-2 border-indigo-200 bg-white overflow-hidden print-break-inside-avoid">
          <div className="px-4 py-3 border-b border-indigo-100 bg-indigo-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-indigo-950 flex items-center gap-2">
                <Users className="h-4 w-4 text-indigo-700" />
                {t('particularAnalyticsTitle')}:{' '}
                <span className="text-indigo-700">
                  {[selectedEventObj?.name, selectedCompanyObj?.name].filter(Boolean).join(' · ')}
                </span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {selectedEventObj &&
                  [
                    eventYearOf(selectedEventObj),
                    selectedEventObj.startDate ? formatDate(selectedEventObj.startDate) : '',
                    selectedEventObj.location,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                {selectedEventObj && selectedCompanyObj ? ' — ' : ''}
                {selectedCompanyObj &&
                  [selectedCompanyObj.category, selectedCompanyObj.city, selectedCompanyObj.phone]
                    .filter(Boolean)
                    .join(' · ')}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 no-print">
              {selectedCompanyObj && onNavigate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('companies', selectedCompanyObj.id)}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {selectedCompanyObj.name}
                </Button>
              )}
              {selectedEventObj && onNavigate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onNavigate('events', selectedEventObj.id)}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  {selectedEventObj.name}
                </Button>
              )}
              <ExportGroup
                label={t('exportLabel')}
                onCsv={() => openSpotlightExport('csv')}
                onExcel={() => openSpotlightExport('excel')}
                onPdf={() => openSpotlightExport('pdf')}
                onPrint={() => openSpotlightExport('print')}
              />
            </div>
          </div>

          {/* Focused KPIs */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border-b border-slate-200 bg-slate-200">
            <div className="bg-white p-3.5 sm:p-4 min-w-0">
              <div className="text-xs text-slate-500">{t('participants')}</div>
              <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-indigo-700">
                {formatNumberIN(spotlightData.participatedTotal)}
                <span className="ml-1.5 text-xs font-normal text-slate-500">
                  / {formatNumberIN(spotlightData.peopleRows.length)}
                </span>
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 break-words">
                {t('statusAttended')}: {spotlightData.attended} · {t('roleFilterSeva')}: {spotlightData.cmts.length} · {t('filterInvited')}: {spotlightData.confirmed + spotlightData.registered}
              </div>
            </div>
            <div className="bg-white p-3.5 sm:p-4 min-w-0">
              <div className="text-xs text-slate-500">
                {selectedCompanyObj ? t('eventsInvited') : t('companiesParticipated')}
              </div>
              <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-slate-900">
                {formatNumberIN(selectedCompanyObj ? spotlightData.uniqueEventsCount : spotlightData.uniqueCompaniesCount)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">
                {t('sevaRecordsCount')}: {spotlightData.cmts.length}
              </div>
            </div>
            <div className="bg-white p-3.5 sm:p-4 min-w-0">
              <div className="text-xs text-slate-500">{t('committedAmount')}</div>
              <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-slate-900 break-words">
                {formatINR(spotlightData.sankalp)}
              </div>
              <div className="mt-0.5 text-[11px] text-emerald-700 font-medium break-words">
                {t('receivedAmount')}: {formatINR(spotlightData.deposit)}
              </div>
            </div>
            <div className="bg-white p-3.5 sm:p-4 min-w-0">
              <div className="text-xs text-slate-500">{t('balanceAmount')}</div>
              <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-amber-700 break-words">
                {formatINR(spotlightData.pending)}
              </div>
              <div className="mt-0.5 text-[11px] text-indigo-700 font-medium">
                {t('collectionRate')}: {spotlightData.rate}%
              </div>
            </div>
          </div>

          {/* Exact Participants & Invited Names Table */}
          <div className="p-3 sm:p-4 space-y-4">
            <div className="space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  {t('invitedPeopleList')} ({spotlightData.filteredPeopleRows.length})
                </h3>
                <div className="inline-flex items-center max-w-full rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs overflow-x-auto no-print">
                  {(
                    [
                      { id: 'all', label: `${t('all')} (${spotlightData.peopleRows.length})` },
                      {
                        id: 'participated',
                        label: `${t('filterParticipated')} (${spotlightData.participatedTotal})`,
                      },
                      {
                        id: 'invited',
                        label: `${t('filterInvited')} (${spotlightData.peopleRows.filter((r) => r.isInvited).length})`,
                      },
                      {
                        id: 'seva',
                        label: `${t('roleFilterSeva')} (${spotlightData.cmts.length})`,
                      },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSpotlightMode(opt.id)}
                      className={`px-2.5 py-1 rounded font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                        spotlightMode === opt.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              {spotlightData.filteredPeopleRows.length === 0 ? (
                <div className="rounded-md border border-dashed border-slate-200 px-4 py-4 text-center text-xs text-slate-500">
                  {t('noEventInvites')}
                </div>
              ) : (
                <div className="rounded-md border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                        <th className="px-3 py-2">{t('fullName')}</th>
                        <th className="px-3 py-2">{t('companyName')}</th>
                        <th className="px-3 py-2">{t('mobile')}</th>
                        <th className="px-3 py-2">{t('eventName')}</th>
                        <th className="px-3 py-2">{t('invitedAs')}</th>
                        <th className="px-3 py-2">{t('attendance')}</th>
                        <th className="px-3 py-2">{t('notes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {spotlightData.filteredPeopleRows.map((row) => (
                        <tr key={row.key} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-semibold text-slate-900">{row.personName}</td>
                          <td className="px-3 py-2 text-slate-700">{row.companyName || '—'}</td>
                          <td className="px-3 py-2 font-mono font-tabular text-slate-600">{row.mobile || '—'}</td>
                          <td className="px-3 py-2 text-slate-700">{row.eventName || '—'}</td>
                          <td className="px-3 py-2 text-indigo-700 font-medium">{row.roleLabel}</td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${row.statusClass}`}>
                              {row.statusLabel}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-slate-600">{row.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {spotlightData.cmts.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold text-slate-900 mb-2">
                  {t('companySevaHistory')} ({spotlightData.cmts.length})
                </h3>
                <div className="rounded-md border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                        <th className="px-3 py-2">{t('eventName')}</th>
                        <th className="px-3 py-2">{t('companyName')}</th>
                        <th className="px-3 py-2">{t('commitmentTitle')}</th>
                        <th className="px-3 py-2 text-right">{t('committedAmount')}</th>
                        <th className="px-3 py-2 text-right">{t('receivedAmount')}</th>
                        <th className="px-3 py-2 text-right">{t('balanceAmount')}</th>
                        <th className="px-3 py-2">{t('paymentMode')}</th>
                        <th className="px-3 py-2">{t('receiverName')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {spotlightData.cmts.map((cm) => (
                        <tr key={cm.id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 text-slate-700">{cm.eventName || eventMap.get(cm.eventId || '')?.name || '—'}</td>
                          <td className="px-3 py-2 text-slate-800 font-medium">{cm.companyName || cm.contactName || '—'}</td>
                          <td className="px-3 py-2 text-slate-900">{cm.title}</td>
                          <td className="px-3 py-2 text-right font-mono font-tabular text-slate-900">{formatINR(cm.committedAmount)}</td>
                          <td className="px-3 py-2 text-right font-mono font-tabular text-emerald-700">{formatINR(cm.receivedAmount)}</td>
                          <td className="px-3 py-2 text-right font-mono font-tabular text-amber-700">{formatINR(cm.balanceAmount)}</td>
                          <td className="px-3 py-2 text-slate-600">{modeText(cm.lastPaymentMode)}</td>
                          <td className="px-3 py-2 text-slate-700">{cm.receiverName || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Executive Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border border-slate-200 bg-slate-200 rounded-lg overflow-hidden print-break-inside-avoid">
        <div className="bg-white p-3.5 sm:p-4 min-w-0">
          <div className="text-xs text-slate-500">{t('kpiCommitted')}</div>
          <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-slate-900 break-words">
            {formatINR(financeSummary.committed)}
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-4 min-w-0">
          <div className="text-xs text-slate-500">{t('kpiReceived')}</div>
          <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-emerald-700 break-words">
            {formatINR(financeSummary.received)}
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-4 min-w-0">
          <div className="text-xs text-slate-500">{t('kpiPending')}</div>
          <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-amber-700 break-words">
            {formatINR(financeSummary.balance)}
          </div>
        </div>
        <div className="bg-white p-3.5 sm:p-4 min-w-0">
          <div className="text-xs text-slate-500">{t('collectionRate')}</div>
          <div className="mt-1 text-base sm:text-lg font-semibold font-mono font-tabular text-indigo-700">
            {financeSummary.rate}%
          </div>
        </div>
      </div>

      {/* Overview Charts & Directory Tables */}
      {activeTab === 'all' && !hasSpotlightFilter && (
        <>
          <div className="grid lg:grid-cols-2 gap-4 sm:gap-6">
            <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-5 space-y-3 min-w-0 print-break-inside-avoid">
              <h2 className="text-sm font-semibold text-slate-900">{t('financeByStatus')}</h2>
              {commitments.length === 0 ? (
                <div className="h-56 flex items-center justify-center text-xs text-slate-400">
                  {t('noDataYet')}
                </div>
              ) : (
                <div className="h-56 sm:h-60 w-full min-w-0">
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
                      <Bar dataKey="participated" name={t('filterParticipated')} fill="#15803D" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="invited" name={t('filterInvited')} fill="#4338CA" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>
          </div>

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
        </>
      )}

      {/* EVENT-WISE ANALYTICS SECTION */}
      {(activeTab === 'all' || activeTab === 'events') && (
        <section className="space-y-4 print-break-inside-avoid">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-indigo-700" />
                  {t('eventWiseAnalytics')} ({eventAnalytics.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{t('eventAnalyticsSubtitle')}</p>
              </div>
              <ExportGroup
                label={t('exportLabel')}
                onCsv={() => openEventAnalyticsExport('csv')}
                onExcel={() => openEventAnalyticsExport('excel')}
                onPdf={() => openEventAnalyticsExport('pdf')}
                onPrint={() => openEventAnalyticsExport('print')}
                disabled={eventAnalytics.length === 0}
              />
            </div>

            {eventFinanceChartData.length > 0 && (
              <div className="p-5 border-b border-slate-100">
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={eventFinanceChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip formatter={(val) => formatINR(Number(val))} />
                      <Legend />
                      <Bar dataKey="sankalp" name={t('committedAmount')} fill="#4338CA" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="deposit" name={t('receivedAmount')} fill="#15803D" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {eventAnalytics.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">{t('noDataYet')}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-left text-xs font-medium text-slate-500">
                      <th className="px-4 py-2.5">{t('eventName')}</th>
                      <th className="px-4 py-2.5">{t('whoParticipated')}</th>
                      <th className="px-4 py-2.5">{t('invitedNames')}</th>
                      <th className="px-4 py-2.5 text-right">{t('participants')}</th>
                      <th className="px-4 py-2.5 text-right">{t('yajmanCount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('attendedCount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('companiesParticipated')}</th>
                      <th className="px-4 py-2.5 text-right">{t('committedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('receivedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('balanceAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('collectionRate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {eventAnalytics.map((row) => (
                      <tr
                        key={row.event.id}
                        onClick={() => setEventFilter(row.event.id)}
                        className="h-11 hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900">{row.event.name}</span>
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigate('events', row.event.id);
                                }}
                                className="text-slate-400 hover:text-indigo-700 cursor-pointer"
                                title={row.event.name}
                              >
                                <ExternalLink className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {[row.year, row.event.startDate ? formatDate(row.event.startDate) : '', row.event.location]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-xs text-emerald-800 font-medium max-w-[240px]">
                          {row.participatedNames.length === 0 ? (
                            <span className="text-slate-400 font-normal">—</span>
                          ) : (
                            <div className="truncate">
                              {row.participatedNames.slice(0, 3).join(', ')}
                              {row.participatedNames.length > 3 && (
                                <span className="ml-1 text-emerald-700 font-semibold">
                                  +{row.participatedNames.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-700 max-w-[220px]">
                          {row.invitedNames.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="truncate">
                              {row.invitedNames.slice(0, 3).join(', ')}
                              {row.invitedNames.length > 3 && (
                                <span className="ml-1 text-indigo-700 font-medium">
                                  +{row.invitedNames.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-900">
                          {formatNumberIN(row.totalRegs)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-indigo-700">
                          {formatNumberIN(row.yajmans)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-emerald-700">
                          {formatNumberIN(row.attended)}
                          {row.totalRegs > 0 && (
                            <span className="ml-1 text-[10px] text-slate-400">({row.attendancePct}%)</span>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-800">
                          {formatNumberIN(row.companiesCount)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                          {formatINR(row.sankalp)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-emerald-700 whitespace-nowrap">
                          {formatINR(row.deposit)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-amber-700 whitespace-nowrap">
                          {formatINR(row.pending)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular font-semibold text-indigo-700">
                          {row.rate}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* COMPANY-WISE ANALYTICS SECTION */}
      {(activeTab === 'all' || activeTab === 'companies') && (
        <section className="space-y-4 print-break-inside-avoid">
          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Building2 className="h-4 w-4 text-indigo-700" />
                  {t('companyWiseAnalytics')} ({filteredCompanyAnalytics.length})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">{t('companyAnalyticsSubtitle')}</p>
              </div>
              <ExportGroup
                label={t('exportLabel')}
                onCsv={() => openCompanyAnalyticsExport('csv')}
                onExcel={() => openCompanyAnalyticsExport('excel')}
                onPdf={() => openCompanyAnalyticsExport('pdf')}
                onPrint={() => openCompanyAnalyticsExport('print')}
                disabled={filteredCompanyAnalytics.length === 0}
              />
            </div>

            {/* Company Analytics Filter Toolbar */}
            <div className="p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center no-print">
              <div className="relative flex-1 max-w-sm">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <TextInput
                  value={companySearch}
                  onChange={(e) => setCompanySearch(e.target.value)}
                  placeholder={`${t('search')} ${t('navCompanies').toLowerCase()}...`}
                  className="pl-9"
                />
              </div>
              <SelectInput
                value={companyCatFilter}
                onChange={(e) => setCompanyCatFilter(e.target.value)}
                className="lg:w-48"
              >
                <option value="all">{t('all')} {t('category')}</option>
                {companyCategories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </SelectInput>
              <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none lg:ml-auto">
                <input
                  type="checkbox"
                  checked={onlyActiveCompanies}
                  onChange={(e) => setOnlyActiveCompanies(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-700"
                />
                <span>{t('onlyActiveCompanies')}</span>
              </label>
            </div>

            {/* Filtered Company KPI Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-px border-b border-slate-200 bg-slate-200">
              <div className="bg-slate-50/70 p-3 sm:p-3.5 min-w-0">
                <div className="text-[11px] text-slate-500">{t('kpiCompanies')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-slate-900">
                  {formatNumberIN(filteredCompanyAnalytics.length)}
                  <span className="ml-1.5 text-[11px] font-normal text-indigo-700">
                    ({companyAnalyticsTotals.withEvents} in events)
                  </span>
                </div>
              </div>
              <div className="bg-slate-50/70 p-3 sm:p-3.5 min-w-0">
                <div className="text-[11px] text-slate-500">{t('committedAmount')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-slate-900 break-words">
                  {formatINR(companyAnalyticsTotals.sankalp)}
                </div>
              </div>
              <div className="bg-slate-50/70 p-3 sm:p-3.5 min-w-0">
                <div className="text-[11px] text-slate-500">{t('receivedAmount')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-emerald-700 break-words">
                  {formatINR(companyAnalyticsTotals.deposit)}
                </div>
              </div>
              <div className="bg-slate-50/70 p-3 sm:p-3.5 min-w-0">
                <div className="text-[11px] text-slate-500">{t('balanceAmount')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-amber-700 break-words">
                  {formatINR(companyAnalyticsTotals.pending)}
                </div>
              </div>
            </div>

            {topCompaniesChartData.length > 0 && (
              <div className="p-5 border-b border-slate-100">
                <h3 className="text-xs font-semibold text-slate-700 mb-3">{t('topCompaniesSeva')}</h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={topCompaniesChartData} margin={{ top: 8, right: 12, left: 0, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} />
                      <YAxis tick={{ fontSize: 11, fill: '#64748B' }} />
                      <Tooltip formatter={(val) => formatINR(Number(val))} />
                      <Legend />
                      <Bar dataKey="sankalp" name={t('committedAmount')} fill="#4338CA" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="deposit" name={t('receivedAmount')} fill="#15803D" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {filteredCompanyAnalytics.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">{t('noMatches')}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/50 text-left text-xs font-medium text-slate-500">
                      <th className="px-4 py-2.5">{t('companyName')}</th>
                      <th className="px-4 py-2.5">{t('ownersRefsCount')}</th>
                      <th className="px-4 py-2.5">{t('eventsInvited')}</th>
                      <th className="px-4 py-2.5">{t('participatedNames')}</th>
                      <th className="px-4 py-2.5">{t('invitedNames')}</th>
                      <th className="px-4 py-2.5 text-right">{t('attendedCount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('sevaRecordsCount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('committedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('receivedAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('balanceAmount')}</th>
                      <th className="px-4 py-2.5 text-right">{t('collectionRate')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCompanyAnalytics.map((row) => (
                      <tr
                        key={row.company.id}
                        onClick={() => setCompanyFilter(row.company.id)}
                        className="h-11 hover:bg-slate-50 cursor-pointer"
                      >
                        <td className="px-4 py-2">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-semibold text-slate-900">{row.company.name}</span>
                            {onNavigate && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onNavigate('companies', row.company.id);
                                }}
                                className="text-slate-400 hover:text-indigo-700 cursor-pointer"
                                title={row.company.name}
                              >
                                <ExternalLink className="h-3 w-3" />
                              </button>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {[row.company.category, row.company.city].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-700">
                          <div className="truncate max-w-[150px] font-medium">
                            {row.primaryOwner || '—'}
                          </div>
                          <div className="text-[10px] font-mono text-slate-500">
                            {row.ownersCount} O · {row.refsCount} R
                          </div>
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-700">
                          <div className="font-mono font-tabular font-semibold text-indigo-700">
                            {row.eventsInvitedCount}
                          </div>
                          {row.eventNames.length > 0 && (
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {row.eventNames.join(', ')}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-xs text-emerald-800 font-medium max-w-[200px]">
                          {row.participatedNames.length === 0 ? (
                            <span className="text-slate-400 font-normal">—</span>
                          ) : (
                            <div className="truncate">
                              {row.participatedNames.slice(0, 3).join(', ')}
                              {row.participatedNames.length > 3 && (
                                <span className="ml-1 text-emerald-700 font-semibold">
                                  +{row.participatedNames.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-700 max-w-[200px]">
                          {row.invitedNames.length === 0 ? (
                            <span className="text-slate-400">—</span>
                          ) : (
                            <div className="truncate">
                              {row.invitedNames.slice(0, 3).join(', ')}
                              {row.invitedNames.length > 3 && (
                                <span className="ml-1 text-indigo-700 font-medium">
                                  +{row.invitedNames.length - 3}
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-700 whitespace-nowrap">
                          {row.registrationsCount > 0 ? `${row.attendedCount} / ${row.registrationsCount}` : '—'}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-700">
                          {formatNumberIN(row.sevaCount)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                          {formatINR(row.sankalp)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-emerald-700 whitespace-nowrap">
                          {formatINR(row.deposit)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular text-amber-700 whitespace-nowrap">
                          {formatINR(row.pending)}
                        </td>
                        <td className="px-4 py-2 text-right text-xs font-mono font-tabular font-semibold text-indigo-700">
                          {row.sevaCount > 0 ? `${row.rate}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      )}

      {/* Event-Wise Seva, Invitee & Yajman History & Export */}
      {(activeTab === 'all' || activeTab === 'events') && (
        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden print-break-inside-avoid">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">{t('eventWiseExportTitle')}</h2>
            <ExportGroup
              label={t('exportLabel')}
              count={eventWiseRows.length}
              onCsv={() => openEventWiseExport('csv')}
              onExcel={() => openEventWiseExport('excel')}
              onPdf={() => openEventWiseExport('pdf')}
              onPrint={() => openEventWiseExport('print')}
              disabled={eventWiseRows.length === 0}
            />
          </div>

          <div className="p-3 sm:p-4 border-b border-slate-100 flex flex-col lg:flex-row gap-3 items-stretch lg:items-center no-print">
            <div className="inline-flex items-center max-w-full rounded-md border border-slate-200 bg-white p-0.5 text-xs lg:ml-auto overflow-x-auto">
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
                    <th className="px-4 py-2.5">{t('invitedPerson')} / {t('companyName')}</th>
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
      )}

      <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
    </div>
  );
}
