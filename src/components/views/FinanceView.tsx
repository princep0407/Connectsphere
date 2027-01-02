import { IndianRupee, Pencil, Plus, Printer, Search, Trash2, Wallet, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  deleteCommitment,
  deletePayment,
  listCommitments,
  listCompanies,
  listContacts,
  listEvents,
  listPayments,
  recordPayment,
  saveCommitment,
} from '../../lib/firestoreService';
import { formatDate, formatINR, getCompanyReferences, todayISO } from '../../lib/format';
import { pdfINR } from '../../lib/pdfExport';
import type {
  Commitment,
  CommitmentStatus,
  Company,
  Contact,
  EventRecord,
  PaymentMode,
  PaymentRecord,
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

const EMPTY_CMT = {
  id: undefined as string | undefined,
  title: '',
  category: '',
  companyId: '',
  companyName: '',
  contactId: '',
  contactName: '',
  eventId: '',
  eventName: '',
  committedAmount: '',
  initialDeposit: '',
  initialPaymentMode: 'cash' as PaymentMode,
  initialReferenceNo: '',
  initialPaymentDate: todayISO(),
  receiverName: '',
  dueDate: '',
  notes: '',
};

const EMPTY_PAY = {
  amount: '',
  paymentDate: todayISO(),
  mode: 'online' as PaymentMode,
  referenceNo: '',
  receiverName: '',
  notes: '',
};

export function FinanceView({ focusId }: { focusId?: string }) {
  const { profile, isAdmin, canDelete, canManageDirectoryAndFinance, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [commitments, setCommitments] = useState<Commitment[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CommitmentStatus>('all');

  const [cmtModal, setCmtModal] = useState(false);
  const [cmtForm, setCmtForm] = useState(EMPTY_CMT);
  const [companyQuery, setCompanyQuery] = useState('');
  const [companyDropdownOpen, setCompanyDropdownOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Commitment | null>(null);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [payLoading, setPayLoading] = useState(false);
  const [payForm, setPayForm] = useState(EMPTY_PAY);
  const [receiptTarget, setReceiptTarget] = useState<{ commitment: Commitment; payment: PaymentRecord } | null>(null);
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cm, cp, ct, ev] = await Promise.all([
        listCommitments(),
        listCompanies(),
        listContacts(),
        listEvents(),
      ]);
      setCommitments(cm);
      setCompanies(cp);
      setContacts(ct);
      setEvents(ev);
      if (focusId) {
        const hit = cm.find((x) => x.id === focusId);
        if (hit) setSelected(hit);
      } else if (selected) {
        const updated = cm.find((x) => x.id === selected.id);
        if (updated) setSelected(updated);
      }
    } finally {
      setLoading(false);
    }
  }, [focusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadPayments = useCallback(async (commitmentId: string) => {
    setPayLoading(true);
    try {
      setPayments(await listPayments(commitmentId));
    } finally {
      setPayLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selected) {
      void loadPayments(selected.id);
    }
  }, [selected, loadPayments]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commitments.filter((cm) => {
      if (statusFilter !== 'all' && cm.status !== statusFilter) return false;
      if (!q) return true;
      return [
        cm.title,
        cm.category,
        cm.companyName,
        cm.contactName,
        cm.eventName,
        cm.receiverName,
        cm.lastPaymentMode,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [commitments, search, statusFilter]);

  const matchedCompanies = useMemo(() => {
    const q = companyQuery.trim().toLowerCase();
    if (!q) return companies.slice(0, 12);
    return companies
      .filter((c) => {
        const ownerText = (c.owners ?? []).flatMap((o) => [o.name, o.phone]);
        const refText = getCompanyReferences(c).flatMap((r) => [r.name, r.phone]);
        return [c.name, c.city, c.phone, ...ownerText, ...refText]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      })
      .slice(0, 12);
  }, [companies, companyQuery]);

  const selectedCompanyObj = useMemo(
    () => companies.find((c) => c.id === cmtForm.companyId) ?? null,
    [companies, cmtForm.companyId]
  );

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, cm) => ({
        committed: acc.committed + Number(cm.committedAmount || 0),
        received: acc.received + Number(cm.receivedAmount || 0),
        balance: acc.balance + Number(cm.balanceAmount || 0),
      }),
      { committed: 0, received: 0, balance: 0 }
    );
  }, [filtered]);

  const statusText = (s: CommitmentStatus) =>
    s === 'completed' ? t('statusCompleted') : s === 'partial' ? t('statusPartial') : t('statusPending');

  const statusColor = (s: CommitmentStatus) =>
    s === 'completed' ? 'text-emerald-700' : s === 'partial' ? 'text-indigo-700' : 'text-amber-700';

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

  const openCreateModal = () => {
    const defaultEvt = events.find((e) => e.status !== 'completed') || events[0];
    setCmtForm({
      ...EMPTY_CMT,
      eventId: defaultEvt ? defaultEvt.id : '',
      eventName: defaultEvt ? defaultEvt.name : '',
      initialPaymentDate: todayISO(),
    });
    setCompanyQuery('');
    setCompanyDropdownOpen(false);
    setCmtModal(true);
  };

  const handleSaveCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const amount = Number(cmtForm.committedAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      notify('Enter a valid positive sankalp amount.', 'error');
      return;
    }
    const deposit = cmtForm.id ? 0 : Number(cmtForm.initialDeposit || 0);
    if (!cmtForm.id && (!Number.isFinite(deposit) || deposit < 0 || deposit > amount)) {
      notify('Deposit amount must be between 0 and Sankalp amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const comp = companies.find((c) => c.id === cmtForm.companyId);
      const cont = contacts.find((c) => c.id === cmtForm.contactId);
      const evt = events.find((x) => x.id === cmtForm.eventId);

      const finalTitle =
        cmtForm.title.trim() ||
        (evt?.name && comp?.name ? `${comp.name} - ${evt.name} Seva` : '') ||
        (evt?.name ? `${evt.name} Seva` : '') ||
        (comp?.name ? `${comp.name} Seva` : '') ||
        (cmtForm.companyName?.trim() ? `${cmtForm.companyName.trim()} Seva` : '') ||
        'Seva';

      await saveCommitment(
        {
          id: cmtForm.id,
          title: finalTitle,
          category: cmtForm.category || 'Seva',
          companyId: comp?.id || '',
          companyName: comp?.name || cmtForm.companyName || '',
          contactId: cont?.id || '',
          contactName: cont?.fullName || '',
          eventId: evt?.id || '',
          eventName: evt?.name || '',
          committedAmount: amount,
          dueDate: cmtForm.dueDate,
          notes: cmtForm.notes,
          receiverName: cmtForm.receiverName,
          initialDeposit: deposit,
          initialPaymentMode: cmtForm.initialPaymentMode,
          initialReferenceNo: cmtForm.initialReferenceNo,
          initialPaymentDate: cmtForm.initialPaymentDate,
        },
        profile
      );
      notify(t('savedSuccess'), 'success');
      setCmtModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selected) return;
    const amount = Number(payForm.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      notify('Enter a valid payment amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      await recordPayment(
        selected.id,
        {
          amount,
          paymentDate: payForm.paymentDate,
          mode: payForm.mode,
          referenceNo: payForm.referenceNo,
          receiverName: payForm.receiverName,
          notes: payForm.notes,
        },
        profile
      );
      setPayForm({ ...EMPTY_PAY, paymentDate: todayISO() });
      notify(t('savedSuccess'), 'success');
      await Promise.all([load(), loadPayments(selected.id)]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCommitment = (cm: Commitment) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${cm.title} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteCommitment(cm.id, cm.title, profile);
        notify(t('deletedSuccess'), 'success');
        if (selected?.id === cm.id) setSelected(null);
        await load();
      },
    });
  };

  const handleDeletePayment = (p: PaymentRecord) => {
    if (!selected) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${formatINR(p.amount)} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deletePayment(selected.id, p.id, p.amount);
        notify(t('deletedSuccess'), 'success');
        await Promise.all([load(), loadPayments(selected.id)]);
      },
    });
  };

  const financeExportColumns: ExportColumnDef<Commitment>[] = [
    { key: 'title', label: 'Seva Purpose', value: (cm) => cm.title },
    { key: 'category', label: 'Category', defaultSelected: false, value: (cm) => cm.category || '' },
    { key: 'company', label: 'Company', value: (cm) => cm.companyName || '' },
    { key: 'contact', label: 'Contact', value: (cm) => cm.contactName || '' },
    { key: 'event', label: 'Event', value: (cm) => cm.eventName || '' },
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
    { key: 'dueDate', label: 'Due Date', defaultSelected: false, value: (cm) => cm.dueDate || '' },
    { key: 'paymentCount', label: 'Payments', rightAlign: true, defaultSelected: false, value: (cm) => cm.paymentCount },
  ];

  const openFinanceExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'finance_seva',
      title: 'Seva & Financial Commitments',
      subtitle: `Total Records: ${filtered.length}`,
      filename: 'connectsphere_seva',
      initialFormat: format,
      executiveKpis: [
        { label: 'Total Sankalp', value: pdfINR(totals.committed), tone: 'indigo' },
        { label: 'Total Deposit', value: pdfINR(totals.received), tone: 'emerald' },
        { label: 'Pending Balance', value: pdfINR(totals.balance), tone: 'amber' },
      ],
      sections: [
        {
          id: 'seva',
          title: 'Seva & Commitments',
          sheetName: 'Seva & Finance',
          columns: financeExportColumns,
          rows: filtered,
        },
      ],
    });
  };

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('financeTitle')}
        subtitle={t('financeSubtitle')}
        actions={
          <>
            <ExportGroup
              label={t('exportLabel')}
              onCsv={() => openFinanceExport('csv')}
              onExcel={() => openFinanceExport('excel')}
              onPdf={() => openFinanceExport('pdf')}
              onPrint={() => openFinanceExport('print')}
              disabled={filtered.length === 0}
            />
            {canManageDirectoryAndFinance && (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                {t('addCommitment')}
              </Button>
            )}
          </>
        }
      />

      {/* Financial Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 border border-slate-200 bg-white rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-slate-200">
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiCommitted')}</div>
          <div className="mt-1 text-xl font-semibold font-mono font-tabular text-slate-900">
            {formatINR(totals.committed)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiReceived')}</div>
          <div className="mt-1 text-xl font-semibold font-mono font-tabular text-emerald-700">
            {formatINR(totals.received)}
          </div>
        </div>
        <div className="p-4">
          <div className="text-xs text-slate-500">{t('kpiPending')}</div>
          <div className="mt-1 text-xl font-semibold font-mono font-tabular text-amber-700">
            {formatINR(totals.balance)}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t('search')}...`}
            className="pl-9"
          />
        </div>
        <div className="inline-flex items-center max-w-full overflow-x-auto rounded-md border border-slate-200 bg-white p-0.5 text-xs">
          {(['all', 'pending', 'partial', 'completed'] as const).map((st) => (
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

      {/* Commitments Table */}
      {loading ? (
        <SkeletonRows rows={6} cols={6} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title={commitments.length === 0 ? t('noDataYet') : t('noMatches')}
          description={t('emptyFinance')}
          action={
            canManageDirectoryAndFinance && commitments.length === 0 ? (
              <Button variant="primary" size="sm" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" />
                {t('addCommitment')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">{t('commitmentTitle')}</th>
                <th className="px-4 py-2.5">{t('paymentMode')} / {t('receiverName')}</th>
                <th className="px-4 py-2.5">{t('status')}</th>
                <th className="px-4 py-2.5 text-right">{t('committedAmount')}</th>
                <th className="px-4 py-2.5 text-right">{t('receivedAmount')}</th>
                <th className="px-4 py-2.5 text-right">{t('balanceAmount')}</th>
                <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((cm) => (
                <tr
                  key={cm.id}
                  onClick={() => setSelected(cm)}
                  className="h-11 hover:bg-slate-50 cursor-pointer"
                >
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900">{cm.title}</div>
                    <div className="text-xs text-slate-500 truncate max-w-[300px]">
                      {[cm.companyName, cm.contactName, cm.eventName, cm.dueDate ? formatDate(cm.dueDate) : '']
                        .filter(Boolean)
                        .join(' · ') || cm.category || '—'}
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                    <div>{modeText(cm.lastPaymentMode)}</div>
                    {cm.receiverName && (
                      <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                        {cm.receiverName}
                      </div>
                    )}
                  </td>
                  <td className={`px-4 py-2.5 text-xs font-medium whitespace-nowrap ${statusColor(cm.status)}`}>
                    {statusText(cm.status)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-900 whitespace-nowrap">
                    {formatINR(cm.committedAmount)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-emerald-700 whitespace-nowrap">
                    {formatINR(cm.receivedAmount)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-amber-700 whitespace-nowrap">
                    {formatINR(cm.balanceAmount)}
                  </td>
                  <td
                    className="px-4 py-2.5 text-right whitespace-nowrap no-print"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="inline-flex items-center gap-1">
                      {canManageDirectoryAndFinance && (cm.status !== 'completed' || isAdmin) && (
                        <button
                          type="button"
                          onClick={() => {
                            setCmtForm({
                              id: cm.id,
                              title: cm.title,
                              category: cm.category || '',
                              companyId: cm.companyId || '',
                              companyName: cm.companyName || '',
                              contactId: cm.contactId || '',
                              contactName: cm.contactName || '',
                              eventId: cm.eventId || '',
                              eventName: cm.eventName || '',
                              committedAmount: String(cm.committedAmount),
                              initialDeposit: '',
                              initialPaymentMode: 'cash',
                              initialReferenceNo: '',
                              initialPaymentDate: todayISO(),
                              receiverName: cm.receiverName || '',
                              dueDate: cm.dueDate || '',
                              notes: cm.notes || '',
                            });
                            setCompanyQuery(cm.companyName || '');
                            setCompanyDropdownOpen(false);
                            setCmtModal(true);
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
                          onClick={() => handleDeleteCommitment(cm)}
                          className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                          aria-label={t('delete')}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Commitment Create / Edit Modal */}
      <Modal
        open={cmtModal}
        title={cmtForm.id ? t('editCommitment') : t('addCommitment')}
        onClose={() => setCmtModal(false)}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCmtModal(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" type="submit" form="cmt-form" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </>
        }
      >
        <form id="cmt-form" onSubmit={handleSaveCommitment} className="grid sm:grid-cols-2 gap-4">
          {/* 1. Event Selection (First) */}
          <div className="sm:col-span-2">
            <Field label={t('eventName')} required hint={t('eventBaseSevaHint')}>
              <SelectInput
                required
                value={cmtForm.eventId}
                onChange={(e) => {
                  const ev = events.find((x) => x.id === e.target.value);
                  setCmtForm((prev) => ({
                    ...prev,
                    eventId: e.target.value,
                    eventName: ev ? ev.name : '',
                  }));
                }}
                className="font-medium text-slate-900 bg-white"
              >
                <option value="">— {t('selectEvent')} —</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name} {ev.year ? `(${ev.year})` : ''} {ev.location ? `· ${ev.location}` : ''}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>

          {/* 2. Company Name or Owner Name (Second) */}
          <div className="sm:col-span-2 relative">
            <Field label={t('companyOrOwnerName')} hint={t('companyOrOwnerHint')}>
              <div className="relative">
                <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
                <TextInput
                  value={companyQuery}
                  onFocus={() => setCompanyDropdownOpen(true)}
                  onBlur={() => setTimeout(() => setCompanyDropdownOpen(false), 150)}
                  onChange={(e) => {
                    setCompanyQuery(e.target.value);
                    setCompanyDropdownOpen(true);
                    setCmtForm((prev) => ({ ...prev, companyId: '', companyName: e.target.value }));
                  }}
                  placeholder={t('searchCompanyOrOwnerPlaceholder')}
                  className="pl-9 pr-9"
                />
                {(companyQuery || cmtForm.companyId) && (
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setCompanyQuery('');
                      setCmtForm((prev) => ({ ...prev, companyId: '', companyName: '' }));
                      setCompanyDropdownOpen(false);
                    }}
                    className="absolute right-2.5 top-2 p-0.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                    aria-label={t('cancel')}
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
              {companyDropdownOpen && (
                <div className="mt-1 w-full rounded-md border border-slate-200 bg-white shadow-lg max-h-60 overflow-y-auto divide-y divide-slate-100 absolute z-30">
                  {matchedCompanies.length === 0 ? (
                    <div className="px-3 py-2.5 text-xs text-slate-500">
                      {t('noMatches')} - will record &quot;{companyQuery}&quot;
                    </div>
                  ) : (
                    matchedCompanies.map((c) => {
                      const firstOwner = c.owners?.[0];
                      const refs = getCompanyReferences(c);
                      const firstRef = refs[0];
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setCmtForm((prev) => ({
                              ...prev,
                              companyId: c.id,
                              companyName: c.name,
                            }));
                            setCompanyQuery(c.name);
                            setCompanyDropdownOpen(false);
                          }}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-indigo-50/70 cursor-pointer transition-colors"
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-slate-900">{c.name}</span>
                            {c.city && <span className="text-xs text-slate-400">{c.city}</span>}
                          </div>
                          {firstOwner?.name && (
                            <div className="text-xs text-indigo-700 font-medium mt-0.5">
                              {t('ownerName')}: {firstOwner.name} {firstOwner.phone ? `(${firstOwner.phone})` : ''}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-500 truncate mt-0.5">
                            {[
                              c.phone,
                              firstRef ? `Ref: ${firstRef.name || firstRef.phone}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              )}
              {selectedCompanyObj && (() => {
                const selectedRefs = getCompanyReferences(selectedCompanyObj);
                return (
                  <div className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-2.5 text-xs text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
                    {selectedCompanyObj.owners && selectedCompanyObj.owners.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">{t('companyOwners')}:</span>{' '}
                        {selectedCompanyObj.owners.map((o) => `${o.name}${o.phone ? ` (${o.phone})` : ''}`).join(', ')}
                      </div>
                    )}
                    {selectedCompanyObj.city && (
                      <div>
                        <span className="font-semibold text-slate-700">{t('city')}:</span> {selectedCompanyObj.city}
                      </div>
                    )}
                    {selectedRefs.length > 0 && (
                      <div>
                        <span className="font-semibold text-slate-700">{t('companyReferences')}:</span>{' '}
                        {selectedRefs
                          .map((r) => [r.name, r.phone ? `(${r.phone})` : ''].filter(Boolean).join(' '))
                          .join(', ')}
                      </div>
                    )}
                  </div>
                );
              })()}
            </Field>
          </div>

          {/* 3. Amounts & Initial Deposit */}
          <Field label={t('committedAmount')} required>
            <TextInput
              type="number"
              min="1"
              step="0.01"
              required
              value={cmtForm.committedAmount}
              onChange={(e) => setCmtForm({ ...cmtForm, committedAmount: e.target.value })}
            />
          </Field>

          {!cmtForm.id ? (
            <Field label={t('initialDeposit')}>
              <TextInput
                type="number"
                min="0"
                max={cmtForm.committedAmount || undefined}
                step="0.01"
                value={cmtForm.initialDeposit}
                onChange={(e) => setCmtForm({ ...cmtForm, initialDeposit: e.target.value })}
                placeholder="0"
              />
            </Field>
          ) : (
            <Field label={t('receiverName')}>
              <TextInput
                value={cmtForm.receiverName}
                onChange={(e) => setCmtForm({ ...cmtForm, receiverName: e.target.value })}
                placeholder="Name of receiver"
              />
            </Field>
          )}

          {!cmtForm.id && (
            <>
              <div className="sm:col-span-2 rounded-md border border-slate-200 bg-slate-50 px-3.5 py-2.5 flex items-center justify-between">
                <span className="text-xs font-medium text-slate-600">{t('balanceAmount')}</span>
                <span className="text-sm font-semibold font-mono font-tabular text-amber-700">
                  {formatINR(
                    Math.max(0, Number(cmtForm.committedAmount || 0) - Number(cmtForm.initialDeposit || 0))
                  )}
                </span>
              </div>
              <Field label={t('paymentMode')}>
                <SelectInput
                  value={cmtForm.initialPaymentMode}
                  onChange={(e) =>
                    setCmtForm({ ...cmtForm, initialPaymentMode: e.target.value as PaymentMode })
                  }
                >
                  <option value="cash">{t('modeCash')}</option>
                  <option value="online">{t('modeOnline')}</option>
                  <option value="cheque">{t('modeCheque')}</option>
                  <option value="upi">{t('modeUpi')}</option>
                  <option value="bank_transfer">{t('modeBank')}</option>
                  <option value="other">{t('modeOther')}</option>
                </SelectInput>
              </Field>
              <Field label={t('receiverName')}>
                <TextInput
                  value={cmtForm.receiverName}
                  onChange={(e) => setCmtForm({ ...cmtForm, receiverName: e.target.value })}
                  placeholder="Name of receiver"
                />
              </Field>
              {Number(cmtForm.initialDeposit || 0) > 0 && (
                <>
                  <Field label={t('paymentDate')}>
                    <TextInput
                      type="date"
                      value={cmtForm.initialPaymentDate}
                      onChange={(e) => setCmtForm({ ...cmtForm, initialPaymentDate: e.target.value })}
                    />
                  </Field>
                  <Field label={t('referenceNo')}>
                    <TextInput
                      value={cmtForm.initialReferenceNo}
                      onChange={(e) => setCmtForm({ ...cmtForm, initialReferenceNo: e.target.value })}
                      placeholder="UTR / Cheque #"
                    />
                  </Field>
                </>
              )}
            </>
          )}

          {/* 4. Seva Purpose / Title (Not compulsory / Optional) */}
          <div className="sm:col-span-2">
            <Field
              label={`${t('commitmentTitle')} ${t('optionalHint')}`}
              hint={t('sevaPurposeHint')}
            >
              <TextInput
                value={cmtForm.title}
                onChange={(e) => setCmtForm({ ...cmtForm, title: e.target.value })}
                placeholder="e.g. Stage Seva, Main Sponsorship, Annakshetra, Yajman... (Optional)"
              />
            </Field>
          </div>

          <Field label={t('category')}>
            <TextInput
              value={cmtForm.category}
              onChange={(e) => setCmtForm({ ...cmtForm, category: e.target.value })}
              placeholder="Seva, Donation, Sponsorship..."
            />
          </Field>
          <Field label={t('navContacts')}>
            <SelectInput
              value={cmtForm.contactId}
              onChange={(e) => setCmtForm({ ...cmtForm, contactId: e.target.value })}
            >
              <option value="">None</option>
              {contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.fullName}
                </option>
              ))}
            </SelectInput>
          </Field>
          <Field label={t('dueDate')}>
            <TextInput
              type="date"
              value={cmtForm.dueDate}
              onChange={(e) => setCmtForm({ ...cmtForm, dueDate: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('notes')}>
              <TextArea
                rows={2}
                value={cmtForm.notes}
                onChange={(e) => setCmtForm({ ...cmtForm, notes: e.target.value })}
              />
            </Field>
          </div>
        </form>
      </Modal>

      {/* Commitment Detail & Payments Ledger Modal */}
      <Modal
        open={Boolean(selected)}
        title={selected?.title || ''}
        subtitle={
          selected
            ? [selected.companyName, selected.contactName, selected.eventName, statusText(selected.status)]
                .filter(Boolean)
                .join(' · ')
            : ''
        }
        onClose={() => setSelected(null)}
        maxWidth="max-w-2xl"
        footer={
          <Button variant="primary" onClick={() => setSelected(null)}>
            {t('close')}
          </Button>
        }
      >
        {selected && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-4 rounded-md border border-slate-200 bg-slate-50 p-3 sm:p-3.5 text-left sm:text-center">
              <div>
                <div className="text-[11px] text-slate-500">{t('committedAmount')}</div>
                <div className="mt-0.5 text-sm font-semibold font-mono font-tabular text-slate-900">
                  {formatINR(selected.committedAmount)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t('receivedAmount')}</div>
                <div className="mt-0.5 text-sm font-semibold font-mono font-tabular text-emerald-700">
                  {formatINR(selected.receivedAmount)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500">{t('balanceAmount')}</div>
                <div className="mt-0.5 text-sm font-semibold font-mono font-tabular text-amber-700">
                  {formatINR(selected.balanceAmount)}
                </div>
              </div>
            </div>

            {canManageDirectoryAndFinance && selected.balanceAmount > 0 && (
              <form
                onSubmit={handleRecordPayment}
                className="rounded-md border border-slate-200 p-4 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-800 flex items-center gap-1.5">
                  <IndianRupee className="h-3.5 w-3.5 text-indigo-700" />
                  {t('recordPayment')}
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <Field label={t('paymentAmount')} required>
                    <TextInput
                      type="number"
                      min="1"
                      max={selected.balanceAmount}
                      step="0.01"
                      required
                      value={payForm.amount}
                      onChange={(e) => setPayForm({ ...payForm, amount: e.target.value })}
                      placeholder={String(selected.balanceAmount)}
                    />
                  </Field>
                  <Field label={t('paymentDate')} required>
                    <TextInput
                      type="date"
                      required
                      value={payForm.paymentDate}
                      onChange={(e) => setPayForm({ ...payForm, paymentDate: e.target.value })}
                    />
                  </Field>
                  <Field label={t('paymentMode')}>
                    <SelectInput
                      value={payForm.mode}
                      onChange={(e) => setPayForm({ ...payForm, mode: e.target.value as PaymentMode })}
                    >
                      <option value="cash">{t('modeCash')}</option>
                      <option value="online">{t('modeOnline')}</option>
                      <option value="cheque">{t('modeCheque')}</option>
                      <option value="upi">{t('modeUpi')}</option>
                      <option value="bank_transfer">{t('modeBank')}</option>
                      <option value="other">{t('modeOther')}</option>
                    </SelectInput>
                  </Field>
                  <Field label={t('referenceNo')}>
                    <TextInput
                      value={payForm.referenceNo}
                      onChange={(e) => setPayForm({ ...payForm, referenceNo: e.target.value })}
                      placeholder="UTR / Cheque #"
                    />
                  </Field>
                  <div className="sm:col-span-2">
                    <Field label={t('receiverName')}>
                      <TextInput
                        value={payForm.receiverName}
                        onChange={(e) => setPayForm({ ...payForm, receiverName: e.target.value })}
                        placeholder="Name of receiver"
                      />
                    </Field>
                  </div>
                </div>
                <div className="flex justify-end">
                  <Button variant="primary" size="sm" type="submit" disabled={saving}>
                    {saving ? t('saving') : t('recordPayment')}
                  </Button>
                </div>
              </form>
            )}

            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-800">
                {t('paymentHistory')} ({payments.length})
              </h3>
              {payLoading ? (
                <div className="text-xs text-slate-500 py-4 text-center">{t('loading')}</div>
              ) : payments.length === 0 ? (
                <div className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-md">
                  {t('noDataYet')}
                </div>
              ) : (
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div>
                        <div className="text-sm font-semibold font-mono font-tabular text-emerald-700">
                          {formatINR(p.amount)}
                        </div>
                        <div className="text-xs text-slate-500">
                          {formatDate(p.paymentDate)} · {modeText(p.mode)}
                          {p.referenceNo ? ` · ${p.referenceNo}` : ''}
                          {p.receiverName ? ` · ${p.receiverName}` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setReceiptTarget({ commitment: selected, payment: p })}
                        >
                          <Printer className="h-3.5 w-3.5" />
                          {t('receipt')}
                        </Button>
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDeletePayment(p)}
                            className="p-1.5 rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            aria-label={t('delete')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Printable Receipt Modal */}
      {receiptTarget && (
        <Modal
          open={true}
          title={t('receipt')}
          onClose={() => setReceiptTarget(null)}
          maxWidth="max-w-lg"
          footer={
            <>
              <Button variant="secondary" onClick={() => setReceiptTarget(null)}>
                {t('close')}
              </Button>
              <Button variant="primary" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                {t('printReceipt')}
              </Button>
            </>
          }
        >
          <div className="space-y-4 text-sm border border-slate-200 rounded-md p-5 bg-white">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 border-b border-slate-200 pb-3">
              <div>
                <div className="text-base font-semibold text-slate-900">ConnectSphere</div>
                <div className="text-xs text-slate-500">{t('receipt')}</div>
              </div>
              <div className="sm:text-right text-xs font-mono text-slate-500 break-all">
                <div>{formatDate(receiptTarget.payment.paymentDate)}</div>
                <div>{receiptTarget.payment.id}</div>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-500 block">{t('commitmentTitle')}</span>
                <span className="font-medium text-slate-900">{receiptTarget.commitment.title}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{t('paymentMode')}</span>
                <span className="font-medium text-slate-900">{modeText(receiptTarget.payment.mode)}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{t('companyName')} / {t('fullName')}</span>
                <span className="font-medium text-slate-900">
                  {[receiptTarget.commitment.companyName, receiptTarget.commitment.contactName]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">{t('referenceNo')}</span>
                <span className="font-mono text-slate-900 break-all">{receiptTarget.payment.referenceNo || '—'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block">{t('receiverName')}</span>
                <span className="font-medium text-slate-900">
                  {receiptTarget.payment.receiverName || receiptTarget.commitment.receiverName || '—'}
                </span>
              </div>
            </div>
            <div className="border-t border-slate-200 pt-3 flex items-center justify-between">
              <span className="text-xs text-slate-500">{t('paymentAmount')}</span>
              <span className="text-lg font-semibold font-mono font-tabular text-emerald-700">
                {formatINR(receiptTarget.payment.amount)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>{t('balanceAmount')}</span>
              <span className="font-mono font-tabular text-slate-800">
                {formatINR(receiptTarget.commitment.balanceAmount)}
              </span>
            </div>
          </div>
        </Modal>
      )}
      <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
    </div>
  );
}
