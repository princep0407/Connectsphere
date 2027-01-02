import {
  AlertCircle,
  Archive,
  ArrowLeft,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { useApp } from '../../context/AppContext';
import {
  deleteLegacyBatch,
  importLegacyBatch,
  listLegacyBatches,
  listLegacyRows,
  saveCompany,
  saveContact,
} from '../../lib/firestoreService';
import { formatDateTime, formatNumberIN } from '../../lib/format';
import type { CompanyOwner, CompanyReference, LegacyBatch, LegacyRow } from '../../types/models';
import { FIELD_LIMITS } from '../../types/models';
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
  TextInput,
} from '../ui/Primitives';

type ImportTarget = 'archive' | 'companies' | 'contacts';

interface TemplateSpec {
  filename: string;
  sheetName: string;
  headers: readonly string[];
  sampleRow: Record<string, string | number>;
}

const IMPORT_TEMPLATES: Record<ImportTarget, TemplateSpec> = {
  companies: {
    filename: 'ConnectSphere_Sample_Companies.xlsx',
    sheetName: 'Companies',
    headers: [
      'name',
      'category',
      'phone',
      'email',
      'city',
      'state',
      'pincode',
      'address',
      'gstNo',
      'registrationNo',
      'website',
      'mapLink',
      'owners',
      'references',
      'notes',
    ],
    sampleRow: {
      name: 'Shree Patel Industries',
      category: 'Manufacturing',
      phone: '9876543210',
      email: 'info@example.com',
      city: 'Ahmedabad',
      state: 'Gujarat',
      pincode: '380001',
      address: 'Plot 12, GIDC Estate',
      gstNo: '24AAAAA0000A1Z5',
      registrationNo: 'REG-1001',
      website: 'https://example.com',
      mapLink: 'https://maps.google.com/?q=Ahmedabad',
      owners: 'Ramesh Patel - 9876543210; Suresh Patel - 9876543211',
      references: 'Kiran Shah - 9825011111; Mahesh Desai - 9825022222',
      notes: 'Sample row — replace with your company data before importing',
    },
  },
  contacts: {
    filename: 'ConnectSphere_Sample_Contacts.xlsx',
    sheetName: 'Contacts',
    headers: ['fullName', 'mobile', 'altPhone', 'email', 'city', 'state', 'address', 'notes'],
    sampleRow: {
      fullName: 'Rameshbhai Patel',
      mobile: '9876543210',
      altPhone: '9825000000',
      email: 'ramesh@example.com',
      city: 'Surat',
      state: 'Gujarat',
      address: 'Ring Road, Surat',
      notes: 'Sample row — replace with your contact data before importing',
    },
  },
  archive: {
    filename: 'ConnectSphere_Sample_Legacy_Archive.xlsx',
    sheetName: 'Archive',
    headers: ['sheetName', 'name', 'companyName', 'mobile', 'city', 'year', 'category', 'amount', 'remark'],
    sampleRow: {
      sheetName: 'Seva_2025',
      name: 'Kiranbhai Shah',
      companyName: 'Shah Traders',
      mobile: '9825011111',
      city: 'Vadodara',
      year: '2025',
      category: 'Yajman',
      amount: 51000,
      remark: 'Sample row — replace with your legacy archive rows before importing',
    },
  },
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function parseNamePhoneList(raw: string, maxItems: number): { name: string; phone: string }[] {
  if (!raw.trim()) return [];
  return raw
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, maxItems)
    .map((entry) => {
      const idx = entry.lastIndexOf('-');
      if (idx === -1) {
        return { name: entry.trim(), phone: '' };
      }
      return {
        name: entry.slice(0, idx).trim(),
        phone: entry.slice(idx + 1).trim(),
      };
    })
    .filter((item) => item.name || item.phone);
}

function downloadSampleTemplate(target: ImportTarget) {
  const spec = IMPORT_TEMPLATES[target];
  const orderedRow: Record<string, string | number> = {};
  for (const h of spec.headers) {
    orderedRow[h] = spec.sampleRow[h] ?? '';
  }
  const ws = XLSX.utils.json_to_sheet([orderedRow], { header: [...spec.headers] });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, spec.sheetName);
  XLSX.writeFile(wb, spec.filename);
}

interface ParsedSheet {
  name: string;
  headers: string[];
  rows: Record<string, string>[];
}

interface RowError {
  sheetName: string;
  rowNumber: number;
  message: string;
}

export function LegacyArchiveView() {
  const { profile, isAdmin, canDelete, canManageDirectoryAndFinance, notify, confirmAction, t } = useApp();
  const [loading, setLoading] = useState(true);
  const [batches, setBatches] = useState<LegacyBatch[]>([]);
  const [activeBatch, setActiveBatch] = useState<LegacyBatch | null>(null);
  const [rows, setRows] = useState<LegacyRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowSearch, setRowSearch] = useState('');
  const [sheetFilter, setSheetFilter] = useState('all');

  const [importOpen, setImportOpen] = useState(false);
  const [workbookName, setWorkbookName] = useState('');
  const [parsedSheets, setParsedSheets] = useState<ParsedSheet[]>([]);
  const [selectedSheet, setSelectedSheet] = useState('__all__');
  const [target, setTarget] = useState<ImportTarget>('companies');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [exportReq, setExportReq] = useState<ColumnExportRequest | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const loadBatches = useCallback(async () => {
    setLoading(true);
    try {
      setBatches(await listLegacyBatches());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const loadRows = useCallback(async (batchId: string) => {
    setRowsLoading(true);
    try {
      setRows(await listLegacyRows(batchId));
    } finally {
      setRowsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeBatch) {
      setRowSearch('');
      setSheetFilter('all');
      void loadRows(activeBatch.id);
    }
  }, [activeBatch, loadRows]);

  const filteredRows = useMemo(() => {
    const q = rowSearch.trim().toLowerCase();
    return rows.filter((r) => {
      if (sheetFilter !== 'all' && r.sheetName !== sheetFilter) return false;
      if (!q) return true;
      return r.searchText.includes(q) || r.sheetName.toLowerCase().includes(q);
    });
  }, [rows, rowSearch, sheetFilter]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array' });
      const extracted: ParsedSheet[] = wb.SheetNames.slice(0, 20).map((name) => {
        const ws = wb.Sheets[name];
        const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
        const headerRow = (rawMatrix[0] ?? []) as unknown[];
        const headers = headerRow
          .map((h) => String(h ?? '').trim())
          .filter((h) => h.length > 0)
          .slice(0, 40);

        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' });
        const cleanRows = json
          .slice(0, 400)
          .map((row) => {
            const out: Record<string, string> = {};
            for (const [k, v] of Object.entries(row)) {
              const cleanKey = k.trim();
              if (!cleanKey) continue;
              out[cleanKey] = v === null || v === undefined ? '' : String(v).trim();
            }
            return out;
          })
          .filter((r) => Object.values(r).some((val) => val !== ''));

        return {
          name,
          headers,
          rows: cleanRows,
        };
      });
      setWorkbookName(file.name);
      setParsedSheets(extracted);
      setSelectedSheet(extracted.length > 0 ? extracted[0].name : '__all__');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Unable to parse file', 'error');
    }
  };

  const activeSheets = useMemo(
    () =>
      selectedSheet === '__all__'
        ? parsedSheets
        : parsedSheets.filter((s) => s.name === selectedSheet),
    [parsedSheets, selectedSheet]
  );

  const previewRows = useMemo(() => {
    const list: { sheetName: string; rowNumber: number; cells: Record<string, string> }[] = [];
    for (const s of activeSheets) {
      s.rows.forEach((r, idx) => {
        list.push({ sheetName: s.name, rowNumber: idx + 2, cells: r });
      });
    }
    return list;
  }, [activeSheets]);

  const templateSpec = IMPORT_TEMPLATES[target];

  // Strict validation against the exact downloadable sample template
  const validation = useMemo(() => {
    if (activeSheets.length === 0) {
      return {
        headerValid: false,
        missingHeaders: [] as string[],
        extraHeaders: [] as string[],
        rowErrors: [] as RowError[],
        canImport: false,
      };
    }

    const expected = templateSpec.headers;
    const expectedSet = new Set(expected);
    const missingSet = new Set<string>();
    const extraSet = new Set<string>();

    for (const sheet of activeSheets) {
      const sheetSet = new Set(sheet.headers);
      for (const h of expected) {
        if (!sheetSet.has(h)) missingSet.add(h);
      }
      for (const h of sheet.headers) {
        if (!expectedSet.has(h)) extraSet.add(h);
      }
    }

    const missingHeaders = Array.from(missingSet);
    const extraHeaders = Array.from(extraSet);
    const headerValid = missingHeaders.length === 0 && extraHeaders.length === 0;

    const rowErrors: RowError[] = [];
    if (headerValid) {
      const maxRows = target === 'archive' ? 400 : 100;
      if (previewRows.length > maxRows) {
        rowErrors.push({
          sheetName: selectedSheet === '__all__' ? 'Workbook' : selectedSheet,
          rowNumber: maxRows + 2,
          message: `Maximum ${maxRows} rows allowed per import batch (found ${previewRows.length}).`,
        });
      }

      for (const r of previewRows.slice(0, maxRows)) {
        const c = r.cells;
        if (target === 'companies') {
          if (!c.name) {
            rowErrors.push({ sheetName: r.sheetName, rowNumber: r.rowNumber, message: 'Missing required "name".' });
          }
          if (c.email && !EMAIL_RE.test(c.email)) {
            rowErrors.push({ sheetName: r.sheetName, rowNumber: r.rowNumber, message: `Invalid email "${c.email}".` });
          }
        } else if (target === 'contacts') {
          if (!c.fullName) {
            rowErrors.push({ sheetName: r.sheetName, rowNumber: r.rowNumber, message: 'Missing required "fullName".' });
          }
          if (c.email && !EMAIL_RE.test(c.email)) {
            rowErrors.push({ sheetName: r.sheetName, rowNumber: r.rowNumber, message: `Invalid email "${c.email}".` });
          }
        } else {
          if (!c.name && !c.companyName) {
            rowErrors.push({
              sheetName: r.sheetName,
              rowNumber: r.rowNumber,
              message: 'Provide either "name" or "companyName".',
            });
          }
          if (c.amount && Number.isNaN(Number(c.amount))) {
            rowErrors.push({
              sheetName: r.sheetName,
              rowNumber: r.rowNumber,
              message: `Invalid number in "amount": "${c.amount}".`,
            });
          }
        }
      }
    }

    const canImport = headerValid && rowErrors.length === 0 && previewRows.length > 0;
    return {
      headerValid,
      missingHeaders,
      extraHeaders,
      rowErrors,
      canImport,
    };
  }, [activeSheets, previewRows, selectedSheet, target, templateSpec.headers]);

  const handleStartImport = async () => {
    if (!profile || !validation.canImport) return;
    setImporting(true);
    setProgress({ done: 0, total: previewRows.length });

    try {
      if (target === 'archive') {
        const sheetsUsed = Array.from(
          new Set(previewRows.map((r) => r.cells.sheetName || r.sheetName))
        );
        await importLegacyBatch(
          {
            workbookName: workbookName || 'Imported_Workbook.xlsx',
            sheetNames: sheetsUsed,
            headers: [...templateSpec.headers],
            rows: previewRows.map((r) => ({
              sheetName: r.cells.sheetName || r.sheetName,
              rowNumber: r.rowNumber,
              cells: r.cells,
            })),
          },
          profile,
          (done, total) => setProgress({ done, total })
        );
      } else if (target === 'companies') {
        for (let i = 0; i < previewRows.length; i++) {
          const c = previewRows[i].cells;
          const owners: CompanyOwner[] = parseNamePhoneList(c.owners || '', FIELD_LIMITS.OWNERS_MAX);
          const references: CompanyReference[] = parseNamePhoneList(c.references || '', FIELD_LIMITS.REFERENCES_MAX);
          await saveCompany(
            {
              name: c.name,
              category: c.category || '',
              phone: c.phone || '',
              email: c.email || '',
              city: c.city || '',
              state: c.state || 'Gujarat',
              pincode: c.pincode || '',
              address: c.address || '',
              gstNo: c.gstNo || '',
              registrationNo: c.registrationNo || '',
              website: c.website || '',
              mapLink: c.mapLink || '',
              owners,
              references,
              notes: c.notes || '',
            },
            profile
          );
          setProgress({ done: i + 1, total: previewRows.length });
        }
      } else if (target === 'contacts') {
        for (let i = 0; i < previewRows.length; i++) {
          const c = previewRows[i].cells;
          await saveContact(
            {
              fullName: c.fullName,
              mobile: c.mobile || '',
              altPhone: c.altPhone || '',
              email: c.email || '',
              city: c.city || '',
              state: c.state || 'Gujarat',
              address: c.address || '',
              notes: c.notes || '',
            },
            profile
          );
          setProgress({ done: i + 1, total: previewRows.length });
        }
      }

      notify(t('importedSuccess'), 'success');
      setImportOpen(false);
      setParsedSheets([]);
      setWorkbookName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadBatches();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Import failed', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleDeleteBatch = (b: LegacyBatch) => {
    if (!profile) return;
    confirmAction({
      title: t('confirmDeleteTitle'),
      description: `${b.workbookName} — ${t('confirmDeleteDesc')}`,
      confirmLabel: t('delete'),
      danger: true,
      onConfirm: async () => {
        await deleteLegacyBatch(b.id, b.workbookName, profile);
        notify(t('deletedSuccess'), 'success');
        if (activeBatch?.id === b.id) setActiveBatch(null);
        await loadBatches();
      },
    });
  };

  const openArchiveExport = (format: ExportPrintFormat) => {
    if (!activeBatch) return;
    setExportReq({
      storageKey: `archive_${activeBatch.id}`,
      title: activeBatch.workbookName,
      subtitle: `${activeBatch.sheetNames.join(', ')} · ${filteredRows.length} ${t('archivedRows')}`,
      filename: `archive_${activeBatch.workbookName.replace(/\.[^.]+$/, '')}`,
      initialFormat: format,
      sections: [
        {
          id: 'archive_rows',
          title: activeBatch.workbookName,
          sheetName: 'Archived Rows',
          columns: [
            { key: '__workbook', label: t('workbookName'), defaultSelected: false, value: (r: LegacyRow) => r.workbookName },
            { key: '__sheet', label: t('sheetName'), value: (r: LegacyRow) => r.sheetName },
            { key: '__row', label: t('rowNumber'), rightAlign: true, value: (r: LegacyRow) => r.rowNumber },
            ...activeBatch.headers.map((h) => ({
              key: h,
              label: h,
              value: (r: LegacyRow) => r.cells[h] ?? '',
            })),
          ],
          rows: filteredRows,
        },
      ],
    });
  };

  // Batch Rows Inspector
  if (activeBatch) {
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-2 no-print">
          <Button variant="ghost" size="sm" onClick={() => setActiveBatch(null)}>
            <ArrowLeft className="h-3.5 w-3.5" />
            {t('back')}
          </Button>
        </div>

        <SectionHeader
          title={activeBatch.workbookName}
          subtitle={`${activeBatch.sheetNames.join(', ')} · ${formatNumberIN(activeBatch.rowCount)} ${t('archivedRows')}`}
          actions={
            <ExportGroup
              label={t('exportLabel')}
              onCsv={() => openArchiveExport('csv')}
              onExcel={() => openArchiveExport('excel')}
              onPdf={() => openArchiveExport('pdf')}
              onPrint={() => openArchiveExport('print')}
              disabled={filteredRows.length === 0}
            />
          }
        />

        <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1 max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
            <TextInput
              value={rowSearch}
              onChange={(e) => setRowSearch(e.target.value)}
              placeholder={`${t('search')} ${t('archivedRows').toLowerCase()}...`}
              className="pl-9"
            />
          </div>
          {activeBatch.sheetNames.length > 1 && (
            <SelectInput
              value={sheetFilter}
              onChange={(e) => setSheetFilter(e.target.value)}
              className="sm:w-52"
            >
              <option value="all">{t('all')} {t('sheetName')}</option>
              {activeBatch.sheetNames.map((sn) => (
                <option key={sn} value={sn}>
                  {sn}
                </option>
              ))}
            </SelectInput>
          )}
          <div className="text-xs text-slate-500 font-mono font-tabular sm:ml-auto">
            {filteredRows.length} / {rows.length}
          </div>
        </div>

        {rowsLoading ? (
          <SkeletonRows rows={6} cols={5} />
        ) : filteredRows.length === 0 ? (
          <EmptyState
            icon={<Archive className="h-5 w-5" />}
            title={t('noMatches')}
            description={t('emptyArchive')}
          />
        ) : (
          <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-left font-medium text-slate-500">
                  <th className="px-3 py-2 whitespace-nowrap">{t('sheetName')}</th>
                  <th className="px-3 py-2 text-right whitespace-nowrap">{t('rowNumber')}</th>
                  {activeBatch.headers.map((h) => (
                    <th key={h} className="px-3 py-2 whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRows.map((r) => (
                  <tr key={r.id} className="h-9 hover:bg-slate-50">
                    <td className="px-3 py-2 text-slate-500 whitespace-nowrap">{r.sheetName}</td>
                    <td className="px-3 py-2 text-right font-mono font-tabular text-slate-500 whitespace-nowrap">
                      {r.rowNumber}
                    </td>
                    {activeBatch.headers.map((h) => (
                      <td key={h} className="px-3 py-2 text-slate-800 whitespace-nowrap max-w-[260px] truncate">
                        {r.cells[h] || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <ColumnExportModal request={exportReq} onClose={() => setExportReq(null)} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionHeader
        title={t('archiveTitle')}
        subtitle={t('archiveSubtitle')}
        actions={
          canManageDirectoryAndFinance ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  downloadSampleTemplate(target);
                  notify(t('exportedSuccess'), 'info');
                }}
              >
                <Download className="h-3.5 w-3.5" />
                {t('downloadSample')}
              </Button>
              <Button variant="primary" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="h-3.5 w-3.5" />
                {t('importWorkbook')}
              </Button>
            </>
          ) : undefined
        }
      />

      {loading ? (
        <SkeletonRows rows={4} cols={4} />
      ) : batches.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet className="h-5 w-5" />}
          title={t('noDataYet')}
          description={t('emptyArchive')}
          action={
            canManageDirectoryAndFinance ? (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    downloadSampleTemplate(target);
                    notify(t('exportedSuccess'), 'info');
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  {t('downloadSample')}
                </Button>
                <Button variant="primary" size="sm" onClick={() => setImportOpen(true)}>
                  <Upload className="h-3.5 w-3.5" />
                  {t('importWorkbook')}
                </Button>
              </div>
            ) : undefined
          }
        />
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 text-left text-xs font-medium text-slate-500">
                <th className="px-4 py-2.5">{t('workbookName')}</th>
                <th className="px-4 py-2.5">{t('sheetName')}</th>
                <th className="px-4 py-2.5 text-right">{t('archivedRows')}</th>
                <th className="px-4 py-2.5">{t('lastUpdated')}</th>
                <th className="px-4 py-2.5 text-right">{t('actions')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {batches.map((b) => (
                <tr
                  key={b.id}
                  onClick={() => setActiveBatch(b)}
                  className="h-11 hover:bg-slate-50 cursor-pointer"
                >
                  <td className="px-4 py-2.5 font-medium text-slate-900">{b.workbookName}</td>
                  <td className="px-4 py-2.5 text-xs text-slate-600 truncate max-w-[260px]">
                    {b.sheetNames.join(', ')}
                  </td>
                  <td className="px-4 py-2.5 text-right text-xs font-mono font-tabular text-slate-700">
                    {formatNumberIN(b.rowCount)}
                  </td>
                  <td className="px-4 py-2.5 text-xs font-mono font-tabular text-slate-500 whitespace-nowrap">
                    {formatDateTime(b.createdAt)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteBatch(b)}
                        className="p-1.5 rounded text-slate-500 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        aria-label={t('delete')}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Import Workbook Modal */}
      <Modal
        open={importOpen}
        title={t('importWorkbook')}
        subtitle={t('templateHint')}
        onClose={() => !importing && setImportOpen(false)}
        maxWidth="max-w-3xl"
        footer={
          <>
            <Button variant="secondary" onClick={() => setImportOpen(false)} disabled={importing}>
              {t('cancel')}
            </Button>
            <Button
              variant="primary"
              onClick={() => void handleStartImport()}
              disabled={importing || !validation.canImport}
            >
              {importing
                ? `${t('importing')} (${progress.done}/${progress.total})`
                : `${t('startImport')} (${previewRows.length})`}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          {/* Step 1: Select Destination + Download Exact Sample Template */}
          <div className="grid sm:grid-cols-12 gap-3 items-end">
            <div className="sm:col-span-7">
              <Field label={t('importTarget')}>
                <SelectInput
                  value={target}
                  onChange={(e) => setTarget(e.target.value as ImportTarget)}
                >
                  <option value="companies">{t('targetCompanies')}</option>
                  <option value="contacts">{t('targetContacts')}</option>
                  <option value="archive">{t('targetArchive')}</option>
                </SelectInput>
              </Field>
            </div>
            <div className="sm:col-span-5">
              <Button
                variant="secondary"
                className="w-full justify-center"
                onClick={() => {
                  downloadSampleTemplate(target);
                  notify(t('exportedSuccess'), 'info');
                }}
              >
                <Download className="h-3.5 w-3.5" />
                {t('downloadSample')}
              </Button>
            </div>
          </div>

          <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-800">{t('requiredColumns')}:</span>{' '}
            <span className="font-mono text-[11px] text-slate-700">
              {templateSpec.headers.join(', ')}
            </span>
          </div>

          {/* Step 2: Upload Filled Template */}
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-center space-y-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileChange}
              className="text-xs text-slate-600 file:mr-3 file:rounded-md file:border file:border-slate-200 file:bg-white file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-slate-700 hover:file:bg-slate-100 cursor-pointer"
            />
            {workbookName && (
              <div className="text-xs text-slate-600 font-medium">
                {workbookName} · {parsedSheets.length} sheet(s) · {previewRows.length} rows
              </div>
            )}
          </div>

          {parsedSheets.length > 0 && (
            <>
              <div className="grid sm:grid-cols-2 gap-4">
                <Field label={t('selectSheets')}>
                  <SelectInput
                    value={selectedSheet}
                    onChange={(e) => setSelectedSheet(e.target.value)}
                  >
                    <option value="__all__">{t('all')} ({parsedSheets.length})</option>
                    {parsedSheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.rows.length})
                      </option>
                    ))}
                  </SelectInput>
                </Field>
              </div>

              {/* Strict Validation Status */}
              {validation.canImport ? (
                <div className="rounded-md border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-semibold">{t('formatValidTitle')}</div>
                    <div className="mt-0.5 text-emerald-700 font-mono">
                      {previewRows.length} row(s) · {templateSpec.headers.length} columns
                    </div>
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-red-800">
                  <AlertCircle className="h-4 w-4 text-red-600 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="font-semibold">{t('formatInvalidTitle')}</div>
                    {validation.missingHeaders.length > 0 && (
                      <div>
                        <span className="font-medium">{t('missingColumnsLabel')}:</span>{' '}
                        <span className="font-mono">{validation.missingHeaders.join(', ')}</span>
                      </div>
                    )}
                    {validation.extraHeaders.length > 0 && (
                      <div>
                        <span className="font-medium">{t('extraColumnsLabel')}:</span>{' '}
                        <span className="font-mono">{validation.extraHeaders.join(', ')}</span>
                      </div>
                    )}
                    {validation.rowErrors.length > 0 && (
                      <div>
                        <div className="font-medium">{t('rowErrorsLabel')} ({validation.rowErrors.length}):</div>
                        <ul className="mt-0.5 list-disc list-inside space-y-0.5 font-mono text-[11px]">
                          {validation.rowErrors.slice(0, 8).map((err, i) => (
                            <li key={i}>
                              {err.sheetName} row {err.rowNumber}: {err.message}
                            </li>
                          ))}
                          {validation.rowErrors.length > 8 && (
                            <li>…and {validation.rowErrors.length - 8} more</li>
                          )}
                        </ul>
                      </div>
                    )}
                    {previewRows.length === 0 && validation.headerValid && (
                      <div>No data rows found under the header row.</div>
                    )}
                  </div>
                </div>
              )}

              {/* Preview Table */}
              {previewRows.length > 0 && (
                <div className="rounded-md border border-slate-200 overflow-x-auto max-h-56">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-left text-slate-500">
                        <th className="px-2.5 py-1.5 whitespace-nowrap">#</th>
                        <th className="px-2.5 py-1.5 whitespace-nowrap">{t('sheetName')}</th>
                        {templateSpec.headers.slice(0, 8).map((h) => (
                          <th key={h} className="px-2.5 py-1.5 whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {previewRows.slice(0, 6).map((r, i) => (
                        <tr key={i}>
                          <td className="px-2.5 py-1.5 font-mono text-slate-400">{r.rowNumber}</td>
                          <td className="px-2.5 py-1.5 text-slate-500 whitespace-nowrap">{r.sheetName}</td>
                          {templateSpec.headers.slice(0, 8).map((h) => (
                            <td key={h} className="px-2.5 py-1.5 text-slate-800 whitespace-nowrap max-w-[160px] truncate">
                              {r.cells[h] || '—'}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
