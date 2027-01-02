import { ArrowLeft, ListChecks, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import {
  deleteDynamicEntry,
  deleteDynamicList,
  listDynamicEntries,
  listDynamicLists,
  listEvents,
  saveDynamicEntry,
  saveDynamicList,
} from '../../lib/firestoreService';
import { formatNumberIN, safeId } from '../../lib/format';
import {
  type DynamicFieldDef,
  type DynamicFieldType,
  type DynamicList,
  type DynamicListEntry,
  type EventRecord,
  FIELD_LIMITS,
} from '../../types/models';
import {
  ColumnExportModal,
  type ColumnExportRequest,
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

const FIELD_TYPES: DynamicFieldType[] = [
  'text',
  'number',
  'date',
  'select',
  'checkbox',
  'email',
  'phone',
  'textarea',
];

export function DynamicListsView({ focusId }: { focusId?: string }) {
  const { profile, isAdmin, canDelete, canManageEventsAndLists, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [lists, setLists] = useState<DynamicList[]>([]);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [eventFilter, setEventFilter] = useState('all');

  const [listModal, setListModal] = useState(false);
  const [editingListId, setEditingListId] = useState<string | undefined>();
  const [listName, setListName] = useState('');
  const [listDesc, setListDesc] = useState('');
  const [listEventId, setListEventId] = useState('');
  const [fields, setFields] = useState<DynamicFieldDef[]>([]);
  const [saving, setSaving] = useState(false);

  const [activeList, setActiveList] = useState<DynamicList | null>(null);
  const [entries, setEntries] = useState<DynamicListEntry[]>([]);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [entrySearch, setEntrySearch] = useState('');

  const [entryModal, setEntryModal] = useState(false);
  const [editingEntryId, setEditingEntryId] = useState<string | undefined>();
  const [entryValues, setEntryValues] = useState<Record<string, string | number | boolean>>({});
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [ls, ev] = await Promise.all([listDynamicLists(), listEvents()]);
      setLists(ls);
      setEvents(ev);
      if (focusId) {
        const hit = ls.find((x) => x.id === focusId);
        if (hit) setActiveList(hit);
      } else if (activeList) {
        const updated = ls.find((x) => x.id === activeList.id);
        if (updated) setActiveList(updated);
      }
    } finally {
      setLoading(false);
    }
  }, [focusId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadEntries = useCallback(async (listId: string) => {
    setEntriesLoading(true);
    try {
      setEntries(await listDynamicEntries(listId));
    } finally {
      setEntriesLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeList) {
      void loadEntries(activeList.id);
    }
  }, [activeList, loadEntries]);

  const filteredLists = useMemo(() => {
    if (eventFilter === 'all') return lists;
    if (eventFilter === 'global') return lists.filter((l) => !l.eventId);
    return lists.filter((l) => l.eventId === eventFilter);
  }, [lists, eventFilter]);

  const filteredEntries = useMemo(() => {
    const q = entrySearch.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((ent) =>
      Object.values(ent.values).some((v) => String(v ?? '').toLowerCase().includes(q))
    );
  }, [entries, entrySearch]);

  const openCreateList = () => {
    setEditingListId(undefined);
    setListName('');
    setListDesc('');
    setListEventId('');
    setFields([{ id: safeId('fld'), label: 'Name', type: 'text', required: true, options: [] }]);
    setListModal(true);
  };

  const openEditList = (l: DynamicList) => {
    setEditingListId(l.id);
    setListName(l.name);
    setListDesc(l.description || '');
    setListEventId(l.eventId || '');
    setFields(l.fields.length ? l.fields.map((f) => ({ ...f })) : []);
    setListModal(true);
  };

  const addFieldRow = () => {
    if (fields.length >= FIELD_LIMITS.LIST_FIELDS_MAX) return;
    setFields((prev) => [
      ...prev,
      { id: safeId('fld'), label: '', type: 'text', required: false, options: [] },
    ]);
  };

  const updateFieldRow = (idx: number, patch: Partial<DynamicFieldDef>) => {
    setFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const removeFieldRow = (idx: number) => {
    setFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveList = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !listName.trim()) return;
    const validFields = fields.filter((f) => f.label.trim());
    if (validFields.length === 0) {
      notify('Add at least one custom field.', 'error');
      return;
    }
    setSaving(true);
    try {
      const ev = events.find((x) => x.id === listEventId);
      await saveDynamicList(
        {
          id: editingListId,
          name: listName,
          description: listDesc,
          eventId: ev ? ev.id : '',
          eventName: ev ? ev.name : '',
          fields: validFields,
        },
        profile
      );
      notify(t('savedSuccess'), 'success');
      setListModal(false);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteList = (l: DynamicList) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${l.name} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteDynamicList(l.id, l.name, profile);
        notify(t('deletedSuccess'), 'success');
        if (activeList?.id === l.id) setActiveList(null);
        await load();
      },
    });
  };

  const openAddEntry = () => {
    if (!activeList) return;
    setEditingEntryId(undefined);
    const initial: Record<string, string | number | boolean> = {};
    for (const f of activeList.fields) {
      initial[f.id] = f.type === 'checkbox' ? false : '';
    }
    setEntryValues(initial);
    setEntryModal(true);
  };

  const openEditEntry = (ent: DynamicListEntry) => {
    setEditingEntryId(ent.id);
    setEntryValues({ ...ent.values });
    setEntryModal(true);
  };

  const handleSaveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeList) return;
    setSaving(true);
    try {
      const cleaned: Record<string, string | number | boolean> = {};
      for (const f of activeList.fields) {
        const raw = entryValues[f.id];
        if (f.type === 'checkbox') cleaned[f.id] = Boolean(raw);
        else if (f.type === 'number') cleaned[f.id] = raw === '' || raw === undefined ? '' : Number(raw);
        else cleaned[f.id] = String(raw ?? '').slice(0, 500);
      }
      await saveDynamicEntry(activeList.id, cleaned, profile, editingEntryId);
      notify(t('savedSuccess'), 'success');
      setEntryModal(false);
      await Promise.all([loadEntries(activeList.id), load()]);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEntry = (ent: DynamicListEntry) => {
    if (!activeList) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: t('confirmDeleteDesc'),
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteDynamicEntry(activeList.id, ent.id);
        notify(t('deletedSuccess'), 'success');
        await Promise.all([loadEntries(activeList.id), load()]);
      },
    });
  };

  const openListEntriesExport = (format: ExportPrintFormat) => {
    if (!activeList) return;
    setExportReq({
      storageKey: `dynamic_list_${activeList.id}`,
      title: activeList.name,
      subtitle: [activeList.eventName || t('globalScope'), `${filteredEntries.length} ${t('entries')}`]
        .filter(Boolean)
        .join(' · '),
      filename: `list_${activeList.name.replace(/\s+/g, '_')}`,
      initialFormat: format,
      sections: [
        {
          id: 'entries',
          title: activeList.name,
          sheetName: activeList.name.slice(0, 31) || 'Entries',
          columns: activeList.fields.map((f) => ({
            key: f.id,
            label: f.label,
            rightAlign: f.type === 'number',
            value: (ent: DynamicListEntry) => {
              const val = ent.values[f.id];
              if (f.type === 'checkbox') return val ? 'Yes' : 'No';
              return val ?? '';
            },
          })),
          rows: filteredEntries,
        },
      ],
    });
  };

  if (activeList) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 no-print">
          <Button variant="ghost" size="sm" onClick={() => setActiveList(null)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('back')}
          </Button>
        </div>

        <SectionHeader
          title={activeList.name}
          subtitle={[activeList.eventName || t('globalScope'), activeList.description]
            .filter(Boolean)
            .join(' · ')}
          actions={
            <>
              <ExportGroup
                label={t('exportLabel')}
                onCsv={() => openListEntriesExport('csv')}
                onExcel={() => openListEntriesExport('excel')}
                onPdf={() => openListEntriesExport('pdf')}
                onPrint={() => openListEntriesExport('print')}
                disabled={filteredEntries.length === 0}
              />
              {canManageEventsAndLists && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => openEditList(activeList)}>
                    <Pencil className="h-3.5 w-3.5" />
                    {t('editList')}
                  </Button>
                  <Button variant="primary" size="sm" onClick={openAddEntry}>
                    <Plus className="h-3.5 w-3.5" />
                    {t('addEntry')}
                  </Button>
                </>
              )}
            </>
          }
        />

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center no-print">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <TextInput
              value={entrySearch}
              onChange={(e) => setEntrySearch(e.target.value)}
              placeholder={`${t('search')} ${t('entries').toLowerCase()}...`}
              className="pl-9"
            />
          </div>
          <div className="text-xs text-slate-500 font-mono font-tabular sm:ml-auto">
            {filteredEntries.length} {t('entries')}
          </div>
        </div>

        {entriesLoading ? (
          <SkeletonRows rows={5} cols={Math.min(5, activeList.fields.length + 1)} />
        ) : filteredEntries.length === 0 ? (
          <EmptyState
            icon={<ListChecks className="h-5 w-5" />}
            title={t('noDataYet')}
            description={t('emptyLists')}
            action={
              canManageEventsAndLists ? (
                <Button variant="primary" size="sm" onClick={openAddEntry}>
                  <Plus className="h-3.5 w-3.5" />
                  {t('addEntry')}
                </Button>
              ) : undefined
            }
          />
        ) : (
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                  {activeList.fields.map((f) => (
                    <th key={f.id} className="px-4 py-2.5 whitespace-nowrap">
                      {f.label}
                    </th>
                  ))}
                  {canManageEventsAndLists && (
                    <th className="px-4 py-2.5 text-right no-print">{t('actions')}</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredEntries.map((ent) => (
                  <tr key={ent.id} className="h-10 hover:bg-slate-50">
                    {activeList.fields.map((f) => {
                      const val = ent.values[f.id];
                      return (
                        <td
                          key={f.id}
                          className={`px-4 py-2.5 text-xs ${
                            f.type === 'number' || f.type === 'date' || f.type === 'phone'
                              ? 'font-mono font-tabular text-slate-700'
                              : 'text-slate-700'
                          }`}
                        >
                          {f.type === 'checkbox'
                            ? val
                              ? 'Yes'
                              : 'No'
                            : val !== undefined && val !== ''
                            ? String(val)
                            : '—'}
                        </td>
                      );
                    })}
                    {canManageEventsAndLists && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap no-print">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditEntry(ent)}
                            className="p-1.5 rounded text-slate-500 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                            aria-label={t('edit')}
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEntry(ent)}
                            className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                            aria-label={t('delete')}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Entry Modal */}
        <Modal
          open={entryModal}
          title={editingEntryId ? t('editEntry') : t('addEntry')}
          subtitle={activeList.name}
          onClose={() => setEntryModal(false)}
          maxWidth="max-w-xl"
          footer={
            <>
              <Button variant="secondary" onClick={() => setEntryModal(false)}>
                {t('cancel')}
              </Button>
              <Button variant="primary" type="submit" form="entry-form" disabled={saving}>
                {saving ? t('saving') : t('save')}
              </Button>
            </>
          }
        >
          <form id="entry-form" onSubmit={handleSaveEntry} className="space-y-4">
            {activeList.fields.map((f) => (
              <div key={f.id}>
                {f.type === 'checkbox' ? (
                  <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(entryValues[f.id])}
                      onChange={(e) => setEntryValues({ ...entryValues, [f.id]: e.target.checked })}
                      className="rounded border-slate-300 text-indigo-700"
                    />
                    <span>{f.label}</span>
                  </label>
                ) : (
                  <Field label={f.label} required={f.required}>
                    {f.type === 'textarea' ? (
                      <TextArea
                        rows={2}
                        required={f.required}
                        value={String(entryValues[f.id] ?? '')}
                        onChange={(e) => setEntryValues({ ...entryValues, [f.id]: e.target.value })}
                      />
                    ) : f.type === 'select' ? (
                      <SelectInput
                        required={f.required}
                        value={String(entryValues[f.id] ?? '')}
                        onChange={(e) => setEntryValues({ ...entryValues, [f.id]: e.target.value })}
                      >
                        <option value="">Select...</option>
                        {(f.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </SelectInput>
                    ) : (
                      <TextInput
                        type={f.type === 'phone' ? 'tel' : f.type}
                        required={f.required}
                        value={String(entryValues[f.id] ?? '')}
                        onChange={(e) => setEntryValues({ ...entryValues, [f.id]: e.target.value })}
                      />
                    )}
                  </Field>
                )}
              </div>
            ))}
          </form>
        </Modal>
        <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('listsTitle')}
        subtitle={t('listsSubtitle')}
        actions={
          canManageEventsAndLists ? (
            <Button variant="primary" size="sm" onClick={openCreateList}>
              <Plus className="h-3.5 w-3.5" />
              {t('createList')}
            </Button>
          ) : undefined
        }
      />

      <div className="flex items-center gap-3">
        <SelectInput
          value={eventFilter}
          onChange={(e) => setEventFilter(e.target.value)}
          className="w-full sm:w-64"
        >
          <option value="all">{t('all')}</option>
          <option value="global">{t('globalScope')}</option>
          {events.map((ev) => (
            <option key={ev.id} value={ev.id}>
              {ev.name}
            </option>
          ))}
        </SelectInput>
      </div>

      {loading ? (
        <SkeletonRows rows={4} cols={4} />
      ) : filteredLists.length === 0 ? (
        <EmptyState
          icon={<ListChecks className="h-5 w-5" />}
          title={t('noDataYet')}
          description={t('emptyLists')}
          action={
            canManageEventsAndLists ? (
              <Button variant="primary" size="sm" onClick={openCreateList}>
                <Plus className="h-3.5 w-3.5" />
                {t('createList')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredLists.map((l) => (
            <div
              key={l.id}
              onClick={() => setActiveList(l)}
              className="rounded-lg border border-slate-200 bg-white p-5 hover:border-indigo-300 transition-colors cursor-pointer flex flex-col justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">{l.name}</h3>
                  <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    {canManageEventsAndLists && (
                      <button
                        type="button"
                        onClick={() => openEditList(l)}
                        className="p-1 rounded text-slate-400 hover:bg-slate-100 hover:text-indigo-700 cursor-pointer"
                        aria-label={t('edit')}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteList(l)}
                        className="p-1 rounded text-slate-400 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        aria-label={t('delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-500 line-clamp-2">{l.description || '—'}</p>
              </div>
              <div className="flex items-center justify-between pt-3 border-t border-slate-100 text-xs text-slate-500">
                <span className="truncate">{l.eventName || t('globalScope')}</span>
                <span className="font-mono font-tabular whitespace-nowrap">
                  {l.fields.length} fields · {formatNumberIN(l.entryCount)} {t('entries').toLowerCase()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* List Builder Modal */}
      <Modal
        open={listModal}
        title={editingListId ? t('editList') : t('createList')}
        onClose={() => setListModal(false)}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setListModal(false)}>
              {t('cancel')}
            </Button>
            <Button variant="primary" type="submit" form="list-form" disabled={saving}>
              {saving ? t('saving') : t('save')}
            </Button>
          </>
        }
      >
        <form id="list-form" onSubmit={handleSaveList} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-4">
            <Field label={t('listName')} required>
              <TextInput
                required
                maxLength={FIELD_LIMITS.LIST_NAME}
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                placeholder="Volunteer Allocation, Stall Bookings..."
              />
            </Field>
            <Field label={t('scope')}>
              <SelectInput value={listEventId} onChange={(e) => setListEventId(e.target.value)}>
                <option value="">{t('globalScope')}</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
              </SelectInput>
            </Field>
          </div>
          <Field label={t('description')}>
            <TextInput
              maxLength={FIELD_LIMITS.LIST_DESC}
              value={listDesc}
              onChange={(e) => setListDesc(e.target.value)}
            />
          </Field>

          <div className="border-t border-slate-200 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                {t('customFields')} ({fields.length}/{FIELD_LIMITS.LIST_FIELDS_MAX})
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={addFieldRow}
                disabled={fields.length >= FIELD_LIMITS.LIST_FIELDS_MAX}
              >
                <Plus className="h-3.5 w-3.5" />
                {t('addField')}
              </Button>
            </div>

            <div className="space-y-2.5">
              {fields.map((f, idx) => (
                <div
                  key={f.id}
                  className="rounded-md border border-slate-200 bg-slate-50 p-3 space-y-2"
                >
                  <div className="grid sm:grid-cols-12 gap-2 items-center">
                    <div className="sm:col-span-5">
                      <TextInput
                        required
                        placeholder={t('fieldLabel')}
                        value={f.label}
                        onChange={(e) => updateFieldRow(idx, { label: e.target.value })}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <SelectInput
                        value={f.type}
                        onChange={(e) =>
                          updateFieldRow(idx, { type: e.target.value as DynamicFieldType })
                        }
                      >
                        {FIELD_TYPES.map((ft) => (
                          <option key={ft} value={ft}>
                            {ft}
                          </option>
                        ))}
                      </SelectInput>
                    </div>
                    <div className="sm:col-span-3 flex items-center gap-2 text-xs text-slate-600">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={f.required}
                          onChange={(e) => updateFieldRow(idx, { required: e.target.checked })}
                          className="rounded border-slate-300 text-indigo-700"
                        />
                        <span>{t('required')}</span>
                      </label>
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      <button
                        type="button"
                        onClick={() => removeFieldRow(idx)}
                        className="p-1 text-slate-400 hover:text-red-700 cursor-pointer"
                        aria-label="Remove field"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  {f.type === 'select' && (
                    <TextInput
                      placeholder={t('fieldOptions')}
                      value={(f.options ?? []).join(', ')}
                      onChange={(e) =>
                        updateFieldRow(idx, {
                          options: e.target.value.split(',').map((s) => s.trim()),
                        })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
