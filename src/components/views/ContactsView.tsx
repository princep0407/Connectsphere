import { AlertTriangle, Link2, Pencil, Plus, Search, Trash2, Unlink, Users } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  createCompanyContactLink,
  deleteCompanyContactLink,
  deleteContact,
  listCompanies,
  listCompanyContactLinks,
  listContacts,
  saveContact,
  syncMissingCompaniesToContacts,
} from '../../lib/firestoreService';
import { normalizeEmail, normalizePhone } from '../../lib/format';
import {
  type Company,
  type CompanyContactLink,
  type Contact,
  FIELD_LIMITS,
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
  fullName: '',
  mobile: '',
  altPhone: '',
  email: '',
  city: '',
  state: 'Gujarat',
  address: '',
  notes: '',
};

export function ContactsView({ focusId }: { focusId?: string }) {
  const { profile, isAdmin, canDelete, canManageDirectoryAndFinance, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [companies, setCompanies] = useState<Company[]>([]);
  const [links, setLinks] = useState<CompanyContactLink[]>([]);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Contact | null>(null);
  const [linkCompanyId, setLinkCompanyId] = useState('');
  const [linkDesignation, setLinkDesignation] = useState('');
  const [linkPrimary, setLinkPrimary] = useState(false);
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);
  const syncedOnceRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ct, c, lk] = await Promise.all([
        listContacts(),
        listCompanies(),
        listCompanyContactLinks(),
      ]);
      if (canManageDirectoryAndFinance && profile && !syncedOnceRef.current) {
        syncedOnceRef.current = true;
        const didSync = await syncMissingCompaniesToContacts(c, ct, lk, profile);
        if (didSync) {
          const [ct2, lk2] = await Promise.all([listContacts(), listCompanyContactLinks()]);
          setContacts(ct2);
          setCompanies(c);
          setLinks(lk2);
          if (focusId) {
            const hit = ct2.find((x) => x.id === focusId);
            if (hit) setSelected(hit);
          }
          return;
        }
      }
      setContacts(ct);
      setCompanies(c);
      setLinks(lk);
      if (focusId) {
        const hit = ct.find((x) => x.id === focusId);
        if (hit) setSelected(hit);
      }
    } finally {
      setLoading(false);
    }
  }, [canManageDirectoryAndFinance, focusId, profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const linksByContact = useMemo(() => {
    const map = new Map<string, CompanyContactLink[]>();
    for (const l of links) {
      const arr = map.get(l.contactId) ?? [];
      arr.push(l);
      map.set(l.contactId, arr);
    }
    return map;
  }, [links]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((ct) => {
      const compNames = (linksByContact.get(ct.id) ?? []).map((l) => l.companyName).join(' ');
      return [ct.fullName, ct.mobile, ct.altPhone, ct.email, ct.city, ct.state, compNames]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [contacts, linksByContact, search]);

  const duplicates = useMemo(() => {
    const mNorm = normalizePhone(form.mobile);
    const eNorm = normalizeEmail(form.email);
    if (!mNorm && !eNorm) return [];
    return contacts.filter((ct) => {
      if (form.id && ct.id === form.id) return false;
      return (mNorm && ct.mobileNormalized === mNorm) || (eNorm && ct.emailNormalized === eNorm);
    });
  }, [contacts, form.id, form.mobile, form.email]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormOpen(true);
  };

  const openEdit = (ct: Contact) => {
    setForm({
      id: ct.id,
      fullName: ct.fullName,
      mobile: ct.mobile,
      altPhone: ct.altPhone || '',
      email: ct.email || '',
      city: ct.city || '',
      state: ct.state || '',
      address: ct.address || '',
      notes: ct.notes || '',
    });
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !form.fullName.trim()) return;
    setSaving(true);
    try {
      await saveContact(form, profile);
      notify(t('savedSuccess'), 'success');
      setFormOpen(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (ct: Contact) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${ct.fullName} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteContact(ct.id, ct.fullName, profile);
        notify(t('deletedSuccess'), 'success');
        if (selected?.id === ct.id) setSelected(null);
        await load();
      },
    });
  };

  const handleLinkCompany = async () => {
    if (!profile || !selected || !linkCompanyId) return;
    const comp = companies.find((x) => x.id === linkCompanyId);
    if (!comp) return;
    try {
      await createCompanyContactLink(
        {
          companyId: comp.id,
          companyName: comp.name,
          contactId: selected.id,
          contactName: selected.fullName,
          designation: linkDesignation,
          isPrimary: linkPrimary,
        },
        profile
      );
      setLinkCompanyId('');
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

  const contactExportColumns: ExportColumnDef<Contact>[] = [
    { key: 'fullName', label: 'Full Name', value: (ct) => ct.fullName },
    { key: 'mobile', label: 'Mobile', value: (ct) => ct.mobile || '' },
    { key: 'altPhone', label: 'Alternate Phone', defaultSelected: false, value: (ct) => ct.altPhone || '' },
    { key: 'email', label: 'Email', value: (ct) => ct.email || '' },
    { key: 'city', label: 'City', value: (ct) => ct.city || '' },
    { key: 'state', label: 'State', value: (ct) => ct.state || '' },
    { key: 'address', label: 'Address', defaultSelected: false, value: (ct) => ct.address || '' },
    {
      key: 'linkedCompanies',
      label: 'Linked Companies',
      value: (ct) => (linksByContact.get(ct.id) ?? []).map((l) => l.companyName).join('; '),
    },
    { key: 'notes', label: 'Notes', defaultSelected: false, value: (ct) => ct.notes || '' },
  ];

  const openContactsExport = (format: ExportPrintFormat) => {
    setExportReq({
      storageKey: 'contacts_directory',
      title: 'Contacts Directory',
      subtitle: `Total Contacts: ${filtered.length}`,
      filename: 'connectsphere_contacts',
      initialFormat: format,
      sections: [
        {
          id: 'contacts',
          title: 'Contacts',
          sheetName: 'Contacts',
          columns: contactExportColumns,
          rows: filtered,
        },
      ],
    });
  };

  const selectedLinks = selected ? linksByContact.get(selected.id) ?? [] : [];

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('contactsTitle')}
        subtitle={t('contactsSubtitle')}
        actions={
          <>
            <ExportGroup
              label={t('exportLabel')}
              onCsv={() => openContactsExport('csv')}
              onExcel={() => openContactsExport('excel')}
              onPdf={() => openContactsExport('pdf')}
              onPrint={() => openContactsExport('print')}
              disabled={filtered.length === 0}
            />
            {canManageDirectoryAndFinance && (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                {t('addContact')}
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
          <TextInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`${t('search')} ${t('navContacts').toLowerCase()}...`}
            className="pl-9"
          />
        </div>
        <div className="text-xs text-slate-500 font-mono font-tabular sm:ml-auto">
          {filtered.length} / {contacts.length}
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={6} cols={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Users className="h-5 w-5" />}
          title={contacts.length === 0 ? t('noDataYet') : t('noMatches')}
          description={t('emptyContacts')}
          action={
            canManageDirectoryAndFinance && contacts.length === 0 ? (
              <Button variant="primary" size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                {t('addContact')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">{t('fullName')}</th>
                <th className="px-4 py-2.5">{t('mobile')}</th>
                <th className="px-4 py-2.5">{t('email')}</th>
                <th className="px-4 py-2.5">{t('linkedCompanies')}</th>
                <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((ct) => {
                const linked = linksByContact.get(ct.id) ?? [];
                return (
                  <tr
                    key={ct.id}
                    className="h-11 hover:bg-slate-50 cursor-pointer"
                    onClick={() => setSelected(ct)}
                  >
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900">{ct.fullName}</div>
                      {ct.city && <div className="text-xs text-slate-500">{ct.city}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-700 font-mono font-tabular whitespace-nowrap">
                      {ct.mobile || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 truncate max-w-[220px]">
                      {ct.email || '—'}
                    </td>
                    <td className="px-4 py-2.5 text-xs text-slate-600 truncate max-w-[240px]">
                      {linked.length > 0 ? linked.map((l) => l.companyName).join(', ') : '—'}
                    </td>
                    <td
                      className="px-4 py-2.5 text-right whitespace-nowrap no-print"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        {canManageDirectoryAndFinance && (
                          <button
                            type="button"
                            onClick={() => openEdit(ct)}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                            aria-label={t('edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => handleDelete(ct)}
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

      {/* Create / Edit Contact Modal */}
      <Modal
        open={formOpen}
        title={form.id ? t('editContact') : t('addContact')}
        onClose={() => setFormOpen(false)}
        maxWidth="max-w-xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFormOpen(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" type="submit" form="contact-form" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </>
        }
      >
        <form id="contact-form" onSubmit={handleSave} className="grid sm:grid-cols-2 gap-4">
          {duplicates.length > 0 && (
            <div className="sm:col-span-2 flex items-start gap-2.5 rounded-md border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold">{t('duplicateWarning')}</div>
                <div className="mt-0.5">
                  {duplicates.map((d) => `${d.fullName} (${d.mobile || d.email})`).join(', ')}
                </div>
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <Field label={t('fullName')} required>
              <TextInput
                required
                maxLength={FIELD_LIMITS.CONTACT_NAME}
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
              />
            </Field>
          </div>
          <Field label={t('mobile')}>
            <TextInput
              maxLength={FIELD_LIMITS.PHONE}
              value={form.mobile}
              onChange={(e) => setForm({ ...form, mobile: e.target.value })}
              placeholder="+91 98XXXXXXXX"
            />
          </Field>
          <Field label={t('altPhone')}>
            <TextInput
              maxLength={FIELD_LIMITS.PHONE}
              value={form.altPhone}
              onChange={(e) => setForm({ ...form, altPhone: e.target.value })}
            />
          </Field>
          <div className="sm:col-span-2">
            <Field label={t('email')}>
              <TextInput
                type="email"
                maxLength={FIELD_LIMITS.EMAIL}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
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
          <Field label={t('state')}>
            <TextInput
              maxLength={FIELD_LIMITS.CITY_STATE}
              value={form.state}
              onChange={(e) => setForm({ ...form, state: e.target.value })}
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

      {/* Contact Detail & Multi-Company Links */}
      <Modal
        open={Boolean(selected)}
        title={selected?.fullName || ''}
        subtitle={selected ? [selected.mobile, selected.city].filter(Boolean).join(' · ') : ''}
        onClose={() => setSelected(null)}
        maxWidth="max-w-2xl"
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
            <div className="grid sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500">{t('mobile')}</div>
                <div className="mt-0.5 font-mono font-tabular text-slate-900">{selected.mobile || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('altPhone')}</div>
                <div className="mt-0.5 font-mono font-tabular text-slate-900">{selected.altPhone || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('email')}</div>
                <div className="mt-0.5 text-slate-900 break-all">{selected.email || '—'}</div>
              </div>
              <div>
                <div className="text-xs text-slate-500">{t('city')} / {t('state')}</div>
                <div className="mt-0.5 text-slate-900">
                  {[selected.city, selected.state].filter(Boolean).join(', ') || '—'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-500">{t('address')}</div>
                <div className="mt-0.5 text-slate-900">{selected.address || '—'}</div>
              </div>
              {selected.notes && (
                <div className="sm:col-span-2">
                  <div className="text-xs text-slate-500">{t('notes')}</div>
                  <div className="mt-0.5 text-slate-700 whitespace-pre-wrap">{selected.notes}</div>
                </div>
              )}
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900">
                {t('linkedCompanies')} ({selectedLinks.length})
              </h3>
              {selectedLinks.length === 0 ? (
                <p className="text-xs text-slate-500">{t('noDataYet')}</p>
              ) : (
                <div className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {selectedLinks.map((lk) => (
                    <div key={lk.id} className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-slate-900">
                          {lk.companyName}
                          {lk.isPrimary && (
                            <span className="ml-2 text-xs font-normal text-indigo-700">
                              · {t('primaryContact')}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">{lk.designation || '—'}</div>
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
                  ))}
                </div>
              )}

              {canManageDirectoryAndFinance && companies.length > 0 && (
                <div className="rounded-md bg-slate-50 border border-slate-200 p-3 space-y-2.5">
                  <div className="text-xs font-medium text-slate-700">{t('linkCompany')}</div>
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    <SelectInput
                      value={linkCompanyId}
                      onChange={(e) => setLinkCompanyId(e.target.value)}
                    >
                      <option value="">{t('linkCompany')}...</option>
                      {companies.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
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
                      disabled={!linkCompanyId}
                      onClick={() => void handleLinkCompany()}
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
