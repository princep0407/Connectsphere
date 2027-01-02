import { Building2, CalendarDays, ExternalLink, Link2, MapPin, Pencil, Plus, Search, Trash2, Unlink, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  createCompanyContactLink,
  deleteCompany,
  deleteCompanyContactLink,
  listAllEventRegistrations,
  listCommitments,
  listCompanies,
  listCompanyContactLinks,
  listContacts,
  listEvents,
  saveCompany,
  syncMissingCompaniesToContacts,
} from '../../lib/firestoreService';
import { formatDate, formatINR, getCompanyReferences, normalizePhone, safeMapsUrl } from '../../lib/format';
import {
  type AttendanceStatus,
  type Commitment,
  type Company,
  type CompanyContactLink,
  type CompanyOwner,
  type CompanyReference,
  type Contact,
  type EventRecord,
  type EventRegistration,
  FIELD_LIMITS,
  type PaymentMode,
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

const EMPTY_FORM = {
  id: undefined as string | undefined,
  name: '',
  category: '',
  registrationNo: '',
  gstNo: '',
  address: '',
  city: '',
  state: 'Gujarat',
  pincode: '',
  phone: '',
  email: '',
  website: '',
  notes: '',
  owners: [{ name: '', phone: '' }] as CompanyOwner[],
  references: [{ name: '', phone: '' }] as CompanyReference[],
  mapLink: '',
};

export function CompaniesView({ focusId }: { focusId?: string }) {
  const { profile, isAdmin, canDelete, canManageDirectoryAndFinance, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [links, setLinks] = useState<CompanyContactLink[]>([]);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [registrations, setRegistrations] = useState<EventRegistration[]>([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Company | null>(null);
  const [linkContactId, setLinkContactId] = useState('');
  const [linkDesignation, setLinkDesignation] = useState('');
  const [linkPrimary, setLinkPrimary] = useState(false);
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);
  const syncedOnceRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [c, ct, lk, cm, ev] = await Promise.all([
        listCompanies(),
        listContacts(),
        listCompanyContactLinks(),
        listCommitments(),
        listEvents(),
      ]);
      const regs = await listAllEventRegistrations(ev);

      let finalContacts = ct;
      let finalLinks = lk;
      if (canManageDirectoryAndFinance && profile && !syncedOnceRef.current) {
        syncedOnceRef.current = true;
        const didSync = await syncMissingCompaniesToContacts(c, ct, lk, profile);
        if (didSync) {
          const [ct2, lk2] = await Promise.all([listContacts(), listCompanyContactLinks()]);
          finalContacts = ct2;
          finalLinks = lk2;
        }
      }

      setCompanies(c);
      setContacts(finalContacts);
      setLinks(finalLinks);
      setCommitments(cm);
      setEvents(ev);
      setRegistrations(regs);

      if (focusId) {
        const hit = c.find((x) => x.id === focusId);
        if (hit) setSelected(hit);
      } else {
        setSelected((prev) => (prev ? c.find((x) => x.id === prev.id) ?? null : null));
      }
    } finally {
      setLoading(false);
    }
  }, [canManageDirectoryAndFinance, focusId, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    companies.forEach((c) => c.category && set.add(c.category));
    return Array.from(set).sort();
  }, [companies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return companies.filter((c) => {
      if (categoryFilter !== 'all' && c.category !== categoryFilter) return false;
      if (!q) return true;
      const ownerText = (c.owners ?? []).flatMap((o) => [o.name, o.phone]);
      const refText = getCompanyReferences(c).flatMap((r) => [r.name, r.phone]);
      return [
        c.name,
        c.category,
        c.city,
        c.state,
        c.phone,
        c.email,
        c.gstNo,
        c.registrationNo,
        ...ownerText,
        ...refText,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [companies, search, categoryFilter]);

  const linksByCompany = useMemo(() => {
    const map = new Map<string, CompanyContactLink[]>();
    for (const l of links) {
      const arr = map.get(l.companyId) ?? [];
      arr.push(l);
      map.set(l.companyId, arr);
    }
    return map;
  }, [links]);

  const openCreate = () => {
    setForm({
      ...EMPTY_FORM,
      owners: [{ name: '', phone: '' }],
      references: [{ name: '', phone: '' }],
    });
    setFormOpen(true);
  };

  const openEdit = (c: Company) => {
    const existingRefs = getCompanyReferences(c);
    setForm({
      id: c.id,
      name: c.name,
      category: c.category,
      registrationNo: c.registrationNo || '',
      gstNo: c.gstNo || '',
      address: c.address || '',
      city: c.city,
      state: c.state,
      pincode: c.pincode || '',
      phone: c.phone || '',
      email: c.email || '',
      website: c.website || '',
      notes: c.notes || '',
      owners: c.owners && c.owners.length > 0 ? c.owners.map((o) => ({ ...o })) : [{ name: '', phone: '' }],
      references: existingRefs.length > 0 ? existingRefs.map((r) => ({ ...r })) : [{ name: '', phone: '' }],
      mapLink: c.mapLink || '',
    });
    setFormOpen(true);
  };

  const addOwnerRow = () => {
    if (form.owners.length >= FIELD_LIMITS.OWNERS_MAX) return;
    setForm((prev) => ({
      ...prev,
      owners: [...prev.owners, { name: '', phone: '' }],
    }));
  };

  const updateOwnerRow = (idx: number, patch: Partial<CompanyOwner>) => {
    setForm((prev) => ({
      ...prev,
      owners: prev.owners.map((o, i) => (i === idx ? { ...o, ...patch } : o)),
    }));
  };

  const removeOwnerRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      owners: prev.owners.length <= 1 ? [{ name: '', phone: '' }] : prev.owners.filter((_, i) => i !== idx),
    }));
  };

  const addReferenceRow = () => {
    if (form.references.length >= FIELD_LIMITS.REFERENCES_MAX) return;
    setForm((prev) => ({
      ...prev,
      references: [...prev.references, { name: '', phone: '' }],
    }));
  };

  const updateReferenceRow = (idx: number, patch: Partial<CompanyReference>) => {
    setForm((prev) => ({
      ...prev,
      references: prev.references.map((r, i) => (i === idx ? { ...r, ...patch } : r)),
    }));
  };

  const removeReferenceRow = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      references:
        prev.references.length <= 1 ? [{ name: '', phone: '' }] : prev.references.filter((_, i) => i !== idx),
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !form.name.trim()) return;
    setSaving(true);
    try {
      await saveCompany(form, profile);
      notify(t('savedSuccess'), 'success');
      setFormOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (c: Company) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${c.name} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteCompany(c.id, c.name, profile);
        notify(t('deletedSuccess'), 'success');
        if (selected?.id === c.id) setSelected(null);
        await load();
      },
    });
  };

  const handleLinkContact = async () => {
    if (!profile || !selected || !linkContactId) return;
    const ct = contacts.find((x) => x.id === linkContactId);
    if (!ct) return;
    try {
      await createCompanyContactLink(
        {
          companyId: selected.id,
          companyName: selected.name,
          contactId: ct.id,
          contactName: ct.fullName,
          designation: linkDesignation,
          isPrimary: linkPrimary,
        },
        profile
      );
      setLinkContactId('');
      setLinkDesignation('');
      setLinkPrimary(false);
      notify(t('savedSuccess'), 'success');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Link failed', 'error');
    }
  };

  const handleUnlink = async (linkId: string) => {
    await deleteCompanyContactLink(linkId);
    notify(t('deletedSuccess'), 'info');
    await load();
  };

  const companyExportColumns: ExportColumnDef<Company>[] = [
    { key: 'name', label: 'Company Name', value: (c) => c.name },
    { key: 'category', label: 'Category', value: (c) => c.category || '-' },
    {
      key: 'owners',
      label: 'Owners',
      value: (c) =>
        (c.owners ?? [])
          .filter((o) => o.name || o.phone)
          .map((o) => [o.name, o.phone].filter(Boolean).join(' - '))
          .join('; '),
    },
    {
      key: 'references',
      label: 'References',
      value: (c) =>
        getCompanyReferences(c)
          .map((r) => [r.name, r.phone].filter(Boolean).join(' - '))
          .join('; '),
    },
    { key: 'registrationNo', label: 'Registration No', defaultSelected: false, value: (c) => c.registrationNo || '' },
    { key: 'gstNo', label: 'GST No', defaultSelected: false, value: (c) => c.gstNo || '' },
    { key: 'phone', label: 'Phone', value: (c) => c.phone || '' },
    { key: 'email', label: 'Email', value: (c) => c.email || '' },
    { key: 'address', label: 'Address', defaultSelected: false, value: (c) => c.address || '' },
    { key: 'city', label: 'City', value: (c) => c.city || '' },
    { key: 'state', label: 'State', value: (c) => c.state || '' },
    { key: 'pincode', label: 'PIN', defaultSelected: false, value: (c) => c.pincode || '' },
    { key: 'website', label: 'Website', defaultSelected: false, value: (c) => c.website || '' },
    { key: 'mapLink', label: 'Google Maps Link', defaultSelected: false, value: (c) => c.mapLink || '' },
    {
      key: 'linkedContacts',
      label: 'Linked Contacts',
      rightAlign: true,
      value: (c) => (linksByCompany.get(c.id) ?? []).length,
    },
    { key: 'notes', label: 'Notes', defaultSelected: false, value: (c) => c.notes || '' },
  ];

  const openCompaniesExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'companies_directory',
      title: 'Companies Directory',
      subtitle: `Total Companies: ${filtered.length}`,
      filename: 'connectsphere_companies',
      initialFormat: format,
      sections: [
        {
          id: 'companies',
          title: 'Companies',
          sheetName: 'Companies',
          columns: companyExportColumns,
          rows: filtered,
        },
      ],
    });
  };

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

  const statusText = (s: Commitment['status']) =>
    s === 'completed' ? t('statusCompleted') : s === 'partial' ? t('statusPartial') : t('statusPending');

  const statusColor = (s: Commitment['status']) =>
    s === 'completed' ? 'text-emerald-700' : s === 'partial' ? 'text-indigo-700' : 'text-amber-700';

  const attText = (a: AttendanceStatus) => {
    switch (a) {
      case 'confirmed': return t('statusConfirmed');
      case 'attended': return t('statusAttended');
      case 'cancelled': return t('statusCancelled');
      default: return t('statusRegistered');
    }
  };

  const attColor = (a: AttendanceStatus) => {
    switch (a) {
      case 'attended': return 'text-emerald-700 bg-emerald-50 border-emerald-200';
      case 'confirmed': return 'text-indigo-700 bg-indigo-50 border-indigo-200';
      case 'cancelled': return 'text-red-700 bg-red-50 border-red-200';
      default: return 'text-amber-700 bg-amber-50 border-amber-200';
    }
  };

  const eventMap = useMemo(() => {
    const map = new Map<string, EventRecord>();
    events.forEach((ev) => map.set(ev.id, ev));
    return map;
  }, [events]);

  const getCompanyRegs = useCallback(
    (comp: Company) => {
      const compLinks = linksByCompany.get(comp.id) ?? [];
      const linkedContactIds = new Set(compLinks.map((l) => l.contactId));
      const compNameLower = comp.name.trim().toLowerCase();
      const peopleNames = new Set(
        [...(comp.owners ?? []), ...getCompanyReferences(comp)]
          .map((p) => p.name.trim().toLowerCase())
          .filter(Boolean)
      );
      const peoplePhones = new Set(
        [...(comp.owners ?? []), ...getCompanyReferences(comp)]
          .map((p) => normalizePhone(p.phone || ''))
          .filter((p) => p.length >= 6)
      );

      return registrations.filter((reg) => {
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
      });
    },
    [linksByCompany, registrations]
  );

  const getCompanyEventCount = useCallback(
    (comp: Company) => {
      const ids = new Set<string>();
      getCompanyRegs(comp).forEach((r) => ids.add(r.eventId));
      const compNameLower = comp.name.trim().toLowerCase();
      commitments.forEach((cm) => {
        if (
          cm.eventId &&
          (cm.companyId === comp.id || (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower))
        ) {
          ids.add(cm.eventId);
        }
      });
      return ids.size;
    },
    [commitments, getCompanyRegs]
  );

  const selectedLinks = selected ? linksByCompany.get(selected.id) ?? [] : [];
  const selectedCommitments = useMemo(() => {
    if (!selected) return [];
    const compNameLower = selected.name.trim().toLowerCase();
    return commitments.filter(
      (cm) =>
        cm.companyId === selected.id ||
        (!cm.companyId && cm.companyName?.trim().toLowerCase() === compNameLower)
    );
  }, [commitments, selected]);

  const selectedEventInvites = useMemo(() => {
    if (!selected) return [];
    const regRows = getCompanyRegs(selected).map((reg) => ({
      key: `reg_${reg.id}`,
      eventId: reg.eventId,
      event: eventMap.get(reg.eventId),
      fallbackEventName: '',
      personName: reg.contactName || '—',
      mobile: reg.mobile || '',
      roleLabel: reg.roleTag || t('participants'),
      statusLabel: attText(reg.attendanceStatus),
      statusClass: attColor(reg.attendanceStatus),
      notes: reg.notes || '—',
    }));

    const regEventIds = new Set(regRows.map((r) => r.eventId));
    const sevaEventRows = selectedCommitments
      .filter((cm) => cm.eventId && !regEventIds.has(cm.eventId))
      .map((cm) => ({
        key: `cmt_${cm.id}`,
        eventId: cm.eventId as string,
        event: eventMap.get(cm.eventId as string),
        fallbackEventName: cm.eventName || '',
        personName: cm.contactName || selected.owners?.[0]?.name || selected.name,
        mobile: '',
        roleLabel: `${t('roleFilterSeva')} · ${cm.title}`,
        statusLabel: t('filterParticipated'),
        statusClass: 'text-emerald-700 bg-emerald-50 border-emerald-200',
        notes: cm.notes || '—',
      }));

    return [...regRows, ...sevaEventRows];
  }, [attText, eventMap, getCompanyRegs, selected, selectedCommitments, t]);

  const selectedUniqueEventCount = useMemo(() => {
    return selected ? getCompanyEventCount(selected) : 0;
  }, [getCompanyEventCount, selected]);

  const selectedSevaTotals = useMemo(
    () =>
      selectedCommitments.reduce(
        (acc, cm) => ({
          committed: acc.committed + Number(cm.committedAmount || 0),
          received: acc.received + Number(cm.receivedAmount || 0),
          balance: acc.balance + Number(cm.balanceAmount || 0),
        }),
        { committed: 0, received: 0, balance: 0 }
      ),
    [selectedCommitments]
  );
  const selectedMapsUrl = selected
    ? safeMapsUrl(
        selected.mapLink,
        [selected.address, selected.city, selected.state, selected.pincode].filter(Boolean).join(', ')
      )
    : null;
  const formMapsUrl = safeMapsUrl(
    form.mapLink,
    [form.address, form.city, form.state, form.pincode].filter(Boolean).join(', ')
  );

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('companiesTitle')}
        subtitle={t('companiesSubtitle')}
        actions={
          <>
            <ExportGroup
              label={t('exportLabel')}
              onCsv={() => openCompaniesExport('csv')}
              onExcel={() => openCompaniesExport('excel')}
              onPdf={() => openCompaniesExport('pdf')}
              onPrint={() => openCompaniesExport('print')}
              disabled={filtered.length === 0}
            />
            {canManageDirectoryAndFinance && (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                {t('addCompany')}
              </Button>
            )}
          </>
        }
      />

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t('search')} ${t('navCompanies').toLowerCase()}...`}
            className="pl-9"
          />
        </div>
        <SelectInput
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="sm:w-52"
        >
          <option value="all">{t('all')} {t('category')}</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </SelectInput>
        <div className="text-xs text-slate-500 font-mono font-tabular sm:ml-auto">
          {filtered.length} / {companies.length}
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <SkeletonRows rows={6} cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Building2 className="h-5 w-5" />}
          title={companies.length === 0 ? t('noDataYet') : t('noMatches')}
          description={t('emptyCompanies')}
          action={
            canManageDirectoryAndFinance && companies.length === 0 ? (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                {t('addCompany')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">{t('companyName')}</th>
                <th className="px-4 py-2.5">{t('companyOwners')}</th>
                <th className="px-4 py-2.5">{t('category')}</th>
                <th className="px-4 py-2.5">{t('city')}</th>
                <th className="px-4 py-2.5">{t('phone')}</th>
                <th className="px-4 py-2.5 text-right">{t('eventsInvited')}</th>
                <th className="px-4 py-2.5 text-right">{t('linkedContacts')}</th>
                <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((c) => {
                const count = (linksByCompany.get(c.id) ?? []).length;
                const eventInviteCount = getCompanyEventCount(c);
                const ownerList = c.owners ?? [];
                const firstOwner = ownerList[0];
                const refList = getCompanyReferences(c);
                const firstRef = refList[0];
                return (
                  <tr
                    key={c.id}
                    className="h-11 hover:bg-slate-50 cursor-pointer"
                    onClick={() => setSelected(c)}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{c.name}</div>
                      {(c.gstNo || c.email || firstRef) && (
                        <div className="text-xs text-slate-500 truncate max-w-[260px]">
                          {[
                            c.gstNo,
                            c.email,
                            firstRef
                              ? `Ref: ${firstRef.name || firstRef.phone}${refList.length > 1 ? ` +${refList.length - 1}` : ''}`
                              : '',
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700">
                      {firstOwner ? (
                        <div>
                          <div className="font-medium text-slate-800 truncate max-w-[180px]">
                            {firstOwner.name || '—'}
                            {ownerList.length > 1 && (
                              <span className="ml-1 font-normal text-slate-500">
                                +{ownerList.length - 1}
                              </span>
                            )}
                          </div>
                          {firstOwner.phone && (
                            <div className="text-[11px] font-mono font-tabular text-slate-500">
                              {firstOwner.phone}
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">{c.category || '—'}</td>
                    <td className="px-4 py-2.5 text-xs text-slate-600">
                      {[c.city, c.state].filter(Boolean).join(', ') || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700 font-mono font-tabular whitespace-nowrap">
                      {c.phone || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-indigo-700 font-mono font-tabular font-medium">
                      {eventInviteCount}
                    </td>
                    <td className="px-4 py-2.5 text-right text-xs text-slate-700 font-mono font-tabular">
                      {count}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right whitespace-nowrap no-print"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        {(() => {
                          const rowMapsUrl = safeMapsUrl(
                            c.mapLink,
                            [c.address, c.city, c.state, c.pincode].filter(Boolean).join(', ')
                          );
                          return rowMapsUrl ? (
                            <a
                              href={rowMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1.5 rounded text-slate-500 hover:bg-indigo-50 hover:text-indigo-700"
                              title={t('openInMaps')}
                              aria-label={t('openInMaps')}
                            >
                              <MapPin className="h-3.5 w-3.5" />
                            </a>
                          ) : null;
                        })()}
                        {canManageDirectoryAndFinance && (
                          <button
                            type="button"
                            onClick={() => openEdit(c)}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                            aria-label={t('edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(c)}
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

      {/* Company Create / Edit Modal */}
      <Modal
        open={formOpen}
        title={form.id ? t('editCompany') : t('addCompany')}
        onClose={() => setFormOpen(false)}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" type="submit" form="company-form" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </>
        }
      >
        <form id="company-form" onSubmit={handleSave} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2">
            <Field label={t('companyName')} required>
              <TextInput
                required
                maxLength={FIELD_LIMITS.NAME}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t('category')}>
            <TextInput
              maxLength={FIELD_LIMITS.CATEGORY}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="Manufacturing, Trust, Trading..."
            />
          </Field>
          <Field label={t('phone')}>
            <TextInput
              maxLength={FIELD_LIMITS.PHONE}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
            />
          </Field>
          <Field label={t('registrationNo')}>
            <TextInput
              maxLength={FIELD_LIMITS.REG_NO}
              value={form.registrationNo}
              onChange={(e) => setForm({ ...form, registrationNo: e.target.value })}
            />
          </Field>
          <Field label={t('gstNo')}>
            <TextInput
              maxLength={FIELD_LIMITS.GST_NO}
              value={form.gstNo}
              onChange={(e) => setForm({ ...form, gstNo: e.target.value })}
            />
          </Field>
          <Field label={t('email')}>
            <TextInput
              type="email"
              maxLength={FIELD_LIMITS.EMAIL}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </Field>
          <Field label={t('website')}>
            <TextInput
              maxLength={FIELD_LIMITS.WEBSITE}
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('address')}>
              <TextInput
                maxLength={FIELD_LIMITS.ADDRESS}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t('city')}>
            <TextInput
              maxLength={FIELD_LIMITS.CITY_STATE}
              value={form.city}
              onChange={(e) => setForm({ ...form, city: e.target.value })}
            />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label={t('state')}>
              <TextInput
                maxLength={FIELD_LIMITS.CITY_STATE}
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
              />
            </Field>
            <Field label={t('pincode')}>
              <TextInput
                maxLength={FIELD_LIMITS.PINCODE}
                value={form.pincode}
                onChange={(e) => setForm({ ...form, pincode: e.target.value })}
              />
            </Field>
          </div>
          <div className="sm:col-span-2 border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {t('companyOwners')} ({form.owners.length}/{FIELD_LIMITS.OWNERS_MAX})
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={addOwnerRow}
                disabled={form.owners.length >= FIELD_LIMITS.OWNERS_MAX}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addOwner')}
              </Button>
            </div>
            <div className="space-y-2">
              {form.owners.map((owner, idx) => (
                <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <TextInput
                      placeholder={`${t('ownerName')} ${idx + 1}`}
                      maxLength={FIELD_LIMITS.CONTACT_NAME}
                      value={owner.name}
                      onChange={(e) => updateOwnerRow(idx, { name: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <TextInput
                      type="tel"
                      placeholder={t('ownerPhone')}
                      maxLength={FIELD_LIMITS.PHONE}
                      value={owner.phone}
                      onChange={(e) => updateOwnerRow(idx, { phone: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeOwnerRow(idx)}
                      className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      aria-label={t('delete')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 border-t border-slate-200 pt-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {t('companyReferences')} ({form.references.length}/{FIELD_LIMITS.REFERENCES_MAX})
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={addReferenceRow}
                disabled={form.references.length >= FIELD_LIMITS.REFERENCES_MAX}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addReference')}
              </Button>
            </div>
            <div className="space-y-2">
              {form.references.map((ref, idx) => (
                <div key={idx} className="grid sm:grid-cols-12 gap-2 items-center">
                  <div className="sm:col-span-6">
                    <TextInput
                      placeholder={`${t('referenceName')} ${idx + 1}`}
                      maxLength={FIELD_LIMITS.CONTACT_NAME}
                      value={ref.name}
                      onChange={(e) => updateReferenceRow(idx, { name: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-5">
                    <TextInput
                      type="tel"
                      placeholder={t('referencePhone')}
                      maxLength={FIELD_LIMITS.PHONE}
                      value={ref.phone}
                      onChange={(e) => updateReferenceRow(idx, { phone: e.target.value })}
                    />
                  </div>
                  <div className="sm:col-span-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => removeReferenceRow(idx)}
                      className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                      aria-label={t('delete')}
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="sm:col-span-2 border-t border-slate-200 pt-4">
            <Field label={t('googleMapsLink')}>
              <div className="flex items-center gap-2">
                <TextInput
                  maxLength={600}
                  value={form.mapLink}
                  onChange={(e) => setForm({ ...form, mapLink: e.target.value })}
                  placeholder="https://maps.google.com/..."
                />
                {formMapsUrl && (
                  <a
                    href={formMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-indigo-700 hover:bg-indigo-50 whitespace-nowrap shrink-0"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {t('openInMaps')}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </Field>
          </div>

          <div className="sm:col-span-2">
            <Field label={t('notes')}>
              <TextArea
                rows={3}
                maxLength={FIELD_LIMITS.NOTES}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
              />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Company Detail, Event Invitations, Seva & Linked Contacts Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected?.name || ''}
        subtitle={selected ? [selected.category, selected.city, selected.state].filter(Boolean).join(' · ') : ''}
        onClose={() => setSelected(null)}
        maxWidth="max-w-4xl"
        footer={
          <>
            {selected && canManageDirectoryAndFinance && (
              <Button variant="secondary" onClick={() => { openEdit(selected); setSelected(null); }}>
                <Pencil className="h-3.5 w-3.5" />
                {t('edit')}
              </Button>
            )}
            <Button variant="primary" onClick={() => setSelected(null)}>
              {t('close')}
            </Button>
          </>
        }
      >
        {selected && (
          <div className="space-y-6">
            {/* At-a-Glance Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-px border border-slate-200 rounded-lg bg-slate-200 overflow-hidden">
              <div className="bg-slate-50/80 p-3 min-w-0">
                <div className="text-[11px] text-slate-500">{t('eventsInvited')}</div>
                <div className="mt-0.5 text-base font-semibold font-mono font-tabular text-indigo-700">
                  {selectedUniqueEventCount}
                </div>
              </div>
              <div className="bg-slate-50/80 p-3 min-w-0">
                <div className="text-[11px] text-slate-500">{t('sevaRecordsCount')}</div>
                <div className="mt-0.5 text-base font-semibold font-mono font-tabular text-slate-900">
                  {selectedCommitments.length}
                </div>
              </div>
              <div className="bg-slate-50/80 p-3 min-w-0">
                <div className="text-[11px] text-slate-500">{t('committedAmount')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-emerald-700 break-words">
                  {formatINR(selectedSevaTotals.committed)}
                </div>
              </div>
              <div className="bg-slate-50/80 p-3 min-w-0">
                <div className="text-[11px] text-slate-500">{t('balanceAmount')}</div>
                <div className="mt-0.5 text-sm sm:text-base font-semibold font-mono font-tabular text-amber-700 break-words">
                  {formatINR(selectedSevaTotals.balance)}
                </div>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">{t('phone')}</div>
                <div className="mt-0.5 font-mono font-tabular text-slate-900">{selected.phone || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('email')}</div>
                <div className="mt-0.5 text-slate-900 break-all">{selected.email || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('registrationNo')} / {t('gstNo')}</div>
                <div className="mt-0.5 font-mono text-xs text-slate-900">
                  {[selected.registrationNo, selected.gstNo].filter(Boolean).join(' · ') || '—'}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('website')}</div>
                <div className="mt-0.5 text-slate-900 break-all">{selected.website || '—'}</div>
              </div>
              <div className="sm:col-span-2 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <div className="text-xs text-slate-500">{t('address')}</div>
                  <div className="mt-0.5 text-slate-900">
                    {[selected.address, selected.city, selected.state, selected.pincode].filter(Boolean).join(', ') || '—'}
                  </div>
                </div>
                {selectedMapsUrl && (
                  <a
                    href={selectedMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 whitespace-nowrap shrink-0 self-start"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    {t('openInMaps')}
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              {selected.notes && (
                <div className="sm:col-span-2">
                  <div className="text-xs text-slate-500">{t('notes')}</div>
                  <div className="mt-0.5 text-slate-700 whitespace-pre-wrap">{selected.notes}</div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('companyOwners')} ({(selected.owners ?? []).length})
              </h3>
              {(selected.owners ?? []).length === 0 ? (
                <p className="text-xs text-slate-500">{t('noOwnersAdded')}</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {(selected.owners ?? []).map((owner, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="text-sm font-medium text-slate-900">
                        {owner.name || '—'}
                      </div>
                      <div className="text-xs font-mono font-tabular text-slate-700">
                        {owner.phone || '—'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-2.5">
              {(() => {
                const refs = getCompanyReferences(selected);
                return (
                  <>
                    <h3 className="text-sm font-semibold text-slate-900">
                      {t('companyReferences')} ({refs.length})
                    </h3>
                    {refs.length === 0 ? (
                      <p className="text-xs text-slate-500">{t('noReferencesAdded')}</p>
                    ) : (
                      <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                        {refs.map((ref, idx) => (
                          <div key={idx} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                            <div className="text-sm font-medium text-slate-900">
                              {ref.name || '—'}
                            </div>
                            <div className="text-xs font-mono font-tabular text-slate-700">
                              {ref.phone || '—'}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                );
              })()}
            </div>

            {/* Event Invitations & Participation History */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <CalendarDays className="h-4 w-4 text-indigo-700" />
                  {t('companyEventsHistory')} ({selectedEventInvites.length})
                </h3>
              </div>

              {selectedEventInvites.length === 0 ? (
                <p className="text-xs text-slate-500">{t('noEventInvites')}</p>
              ) : (
                <div className="rounded-md border border-slate-200 overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                        <th className="px-3 py-2">{t('eventName')}</th>
                        <th className="px-3 py-2">{t('location')}</th>
                        <th className="px-3 py-2">{t('invitedPerson')}</th>
                        <th className="px-3 py-2">{t('invitedAs')}</th>
                        <th className="px-3 py-2">{t('attendance')}</th>
                        <th className="px-3 py-2">{t('notes')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedEventInvites.map((row) => {
                        const evYear = row.event
                          ? row.event.year || (row.event.startDate ? row.event.startDate.slice(0, 4) : '')
                          : '';
                        return (
                          <tr key={row.key} className="hover:bg-slate-50">
                            <td className="px-3 py-2 whitespace-nowrap">
                              <div className="font-medium text-slate-900">
                                {row.event?.name || row.fallbackEventName || '—'}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {[evYear, row.event?.startDate ? formatDate(row.event.startDate) : '']
                                  .filter(Boolean)
                                  .join(' · ') || '—'}
                              </div>
                            </td>
                            <td className="px-3 py-2 text-slate-600">{row.event?.location || '—'}</td>
                            <td className="px-3 py-2">
                              <div className="font-medium text-slate-800">{row.personName}</div>
                              {row.mobile && (
                                <div className="text-[10px] font-mono text-slate-500">{row.mobile}</div>
                              )}
                            </td>
                            <td className="px-3 py-2 text-indigo-700 font-medium whitespace-nowrap">
                              {row.roleLabel}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap">
                              <span className={`inline-block rounded border px-2 py-0.5 text-[11px] font-medium ${row.statusClass}`}>
                                {row.statusLabel}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-slate-600 max-w-[200px] truncate">
                              {row.notes}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Company Seva & Event History */}
            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('companySevaHistory')} ({selectedCommitments.length})
                </h3>
              </div>

              {selectedCommitments.length === 0 ? (
                <p className="text-xs text-slate-500">{t('noSevaHistory')}</p>
              ) : (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-px border border-slate-200 rounded-md bg-slate-200 overflow-hidden text-left sm:text-center">
                    <div className="bg-slate-50 p-2.5 min-w-0">
                      <div className="text-[11px] text-slate-500">{t('committedAmount')}</div>
                      <div className="mt-0.5 text-xs font-semibold font-mono font-tabular text-slate-900 break-words">
                        {formatINR(selectedSevaTotals.committed)}
                      </div>
                    </div>
                    <div className="bg-slate-50 p-2.5 min-w-0">
                      <div className="text-[11px] text-slate-500">{t('receivedAmount')}</div>
                      <div className="mt-0.5 text-xs font-semibold font-mono font-tabular text-emerald-700 break-words">
                        {formatINR(selectedSevaTotals.received)}
                      </div>
                    </div>
                    <div className="bg-slate-50 p-2.5 min-w-0">
                      <div className="text-[11px] text-slate-500">{t('balanceAmount')}</div>
                      <div className="mt-0.5 text-xs font-semibold font-mono font-tabular text-amber-700 break-words">
                        {formatINR(selectedSevaTotals.balance)}
                      </div>
                    </div>
                  </div>
                  <div className="rounded-md border border-slate-200 overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                          <th className="px-3 py-2">{t('navEvents')}</th>
                          <th className="px-3 py-2">{t('commitmentTitle')}</th>
                          <th className="px-3 py-2 text-right">{t('committedAmount')}</th>
                          <th className="px-3 py-2 text-right">{t('receivedAmount')}</th>
                          <th className="px-3 py-2 text-right">{t('balanceAmount')}</th>
                          <th className="px-3 py-2">{t('paymentMode')}</th>
                          <th className="px-3 py-2">{t('receiverName')}</th>
                          <th className="px-3 py-2">{t('status')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedCommitments.map((cm) => (
                          <tr key={cm.id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {cm.eventName || '—'}
                              {cm.dueDate && (
                                <div className="text-[10px] font-mono text-slate-400">
                                  {formatDate(cm.dueDate)}
                                </div>
                              )}
                            </td>
                            <td className="px-3 py-2 font-medium text-slate-900">{cm.title}</td>
                            <td className="px-3 py-2 text-right font-mono font-tabular text-slate-900 whitespace-nowrap">
                              {formatINR(cm.committedAmount)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-tabular text-emerald-700 whitespace-nowrap">
                              {formatINR(cm.receivedAmount)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-tabular text-amber-700 whitespace-nowrap">
                              {formatINR(cm.balanceAmount)}
                            </td>
                            <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                              {modeText(cm.lastPaymentMode)}
                            </td>
                            <td className="px-3 py-2 text-slate-700 whitespace-nowrap">
                              {cm.receiverName || '—'}
                            </td>
                            <td className={`px-3 py-2 font-medium whitespace-nowrap ${statusColor(cm.status)}`}>
                              {statusText(cm.status)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-slate-900">
                  {t('linkedContacts')} ({selectedLinks.length})
                </h3>
              </div>

              {selectedLinks.length === 0 ? (
                <p className="text-xs text-slate-500">{t('noDataYet')}</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {selectedLinks.map((lk) => {
                    const ct = contacts.find((x) => x.id === lk.contactId);
                    return (
                      <div key={lk.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900">
                            {lk.contactName}
                            {lk.isPrimary && (
                              <span className="ml-2 text-xs font-normal text-indigo-700">
                                · {t('primaryContact')}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">
                            {[lk.designation, ct?.mobile, ct?.email].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </div>
                        {canManageDirectoryAndFinance && (
                          <button
                            type="button"
                            onClick={() => void handleUnlink(lk.id)}
                            className="p-1.5 rounded text-slate-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                            title={t('unlink')}
                          >
                            <Unlink className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {canManageDirectoryAndFinance && contacts.length > 0 && (
                <div className="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700">{t('linkContact')}</div>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <SelectInput
                      value={linkContactId}
                      onChange={(e) => setLinkContactId(e.target.value)}
                    >
                      <option value="">{t('linkContact')}...</option>
                      {contacts.map((ct) => (
                        <option key={ct.id} value={ct.id}>
                          {ct.fullName} {ct.mobile ? `(${ct.mobile})` : ''}
                        </option>
                      ))}
                    </SelectInput>
                    <TextInput
                      placeholder={t('designation')}
                      value={linkDesignation}
                      onChange={(e) => setLinkDesignation(e.target.value)}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={linkPrimary}
                        onChange={(e) => setLinkPrimary(e.target.checked)}
                        className="rounded border-slate-300 text-indigo-700"
                      />
                      <span>{t('primaryContact')}</span>
                    </label>
                    <Button
                      variant="primary"
                      size="sm"
                      disabled={!linkContactId}
                      onClick={() => void handleLinkContact()}
                    >
                      <Link2 className="h-3.5 w-3.5" />
                      {t('link')}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
      <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
    </div>
  );
}
