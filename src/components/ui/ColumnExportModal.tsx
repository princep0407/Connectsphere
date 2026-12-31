import { CheckSquare, Download, FileSpreadsheet, FileText, Printer, RotateCcw, Square } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { exportToCSV, exportToExcel, exportWorkbookToExcel } from '../../lib/format';
import { exportDynamicSectionsPdf, exportGenericTablePdf, type PdfKpiItem } from '../../lib/pdfExport';
import { Button, Modal } from './Primitives';

export type ExportPrintFormat = 'csv' | 'excel' | 'pdf' | 'print';

export interface ExportColumnDef<Row = Record<string, unknown>> {
  key: string;
  label: string;
  defaultSelected?: boolean;
  rightAlign?: boolean;
  value: (row: Row) => string | number | boolean | null | undefined;
  pdfValue?: (row: Row) => string | number | boolean | null | undefined;
  footTotal?: (rows: Row[]) => string;
}

export interface ExportSectionRequest<Row = any> {
  id: string;
  title: string;
  sheetName: string;
  subtitle?: string;
  kpis?: PdfKpiItem[];
  columns: ExportColumnDef<Row>[];
  rows: Row[];
}

export interface ColumnExportRequest {
  storageKey: string;
  title: string;
  subtitle?: string;
  filename: string;
  initialFormat: ExportPrintFormat;
  executiveKpis?: PdfKpiItem[];
  sections: ExportSectionRequest[];
}

export interface CustomPrintSheetData {
  title: string;
  subtitle?: string;
  kpis?: PdfKpiItem[];
  sections: {
    title: string;
    subtitle?: string;
    headers: string[];
    rightAlignCols: number[];
    rows: (string | number | boolean | null | undefined)[][];
    foot?: string[];
  }[];
}

function getDefaultKeys(section: ExportSectionRequest): string[] {
  const defaults = section.columns.filter((c) => c.defaultSelected !== false).map((c) => c.key);
  return defaults.length > 0 ? defaults : section.columns.map((c) => c.key);
}

function loadSavedSelections(storageKey: string, sections: ExportSectionRequest[]): Record<string, string[]> {
  const fallback: Record<string, string[]> = {};
  sections.forEach((sec) => {
    fallback[sec.id] = getDefaultKeys(sec);
  });

  try {
    const raw = localStorage.getItem(`cs_export_cols_${storageKey}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Record<string, string[]>;
    const merged: Record<string, string[]> = {};
    sections.forEach((sec) => {
      const validKeys = new Set(sec.columns.map((c) => c.key));
      const saved = Array.isArray(parsed[sec.id]) ? parsed[sec.id].filter((k) => validKeys.has(k)) : null;
      merged[sec.id] = saved && saved.length > 0 ? saved : fallback[sec.id];
    });
    return merged;
  } catch {
    return fallback;
  }
}

export function PrintSheetPortal({ data }: { data: CustomPrintSheetData | null }) {
  if (!data || typeof document === 'undefined') return null;

  const nowStr = new Date().toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return createPortal(
    <div className="custom-print-sheet bg-white text-slate-900 p-2 space-y-5">
      <div className="border-b-2 border-indigo-700 pb-3 flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-bold tracking-wider uppercase text-indigo-700">
            ConnectSphere Report
          </div>
          <h1 className="text-lg font-bold text-slate-900 mt-0.5">{data.title}</h1>
          {data.subtitle && <p className="text-xs text-slate-600 mt-0.5">{data.subtitle}</p>}
        </div>
        <div className="text-[10px] text-slate-500 text-right whitespace-nowrap">
          Generated: {nowStr}
        </div>
      </div>

      {data.kpis && data.kpis.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {data.kpis.map((kpi, idx) => (
            <div key={idx} className="border border-slate-300 rounded px-2.5 py-2">
              <div className="text-[10px] text-slate-500">{kpi.label}</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">{kpi.value}</div>
              {kpi.sublabel && <div className="text-[9px] text-slate-500 mt-0.5">{kpi.sublabel}</div>}
            </div>
          ))}
        </div>
      )}

      {data.sections.map((sec, sIdx) => (
        <div key={sIdx} className="space-y-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {sec.title} ({sec.rows.length})
            </h2>
            {sec.subtitle && <p className="text-[10px] text-slate-500">{sec.subtitle}</p>}
          </div>
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300">
                {sec.headers.map((h, hIdx) => (
                  <th
                    key={hIdx}
                    className={`py-1.5 px-2 font-semibold text-slate-800 ${
                      sec.rightAlignCols.includes(hIdx) ? 'text-right' : 'text-left'
                    }`}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sec.rows.map((row, rIdx) => (
                <tr key={rIdx} className="border-b border-slate-200">
                  {row.map((cell, cIdx) => (
                    <td
                      key={cIdx}
                      className={`py-1.5 px-2 align-top text-slate-800 ${
                        sec.rightAlignCols.includes(cIdx) ? 'text-right font-mono' : 'text-left'
                      }`}
                    >
                      {cell === null || cell === undefined || cell === ''
                        ? '—'
                        : typeof cell === 'boolean'
                        ? cell
                          ? 'Yes'
                          : 'No'
                        : String(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            {sec.foot && (
              <tfoot>
                <tr className="bg-slate-100 border-t-2 border-slate-300 font-bold">
                  {sec.foot.map((f, fIdx) => (
                    <td
                      key={fIdx}
                      className={`py-1.5 px-2 text-slate-900 ${
                        sec.rightAlignCols.includes(fIdx) ? 'text-right font-mono' : 'text-left'
                      }`}
                    >
                      {f}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      ))}
    </div>,
    document.body
  );
}

export function ColumnExportModal({
  request,
  onClose,
}: {
  request: ColumnExportRequest | null;
  onClose: () => void;
}) {
  const { notify, t } = useApp();
  const [format, setFormat] = useState<ExportPrintFormat>('csv');
  const [selections, setSelections] = useState<Record<string, string[]>>({});
  const [printData, setPrintData] = useState<CustomPrintSheetData | null>(null);

  useEffect(() => {
    if (!request) return;
    setFormat(request.initialFormat);
    setSelections(loadSavedSelections(request.storageKey, request.sections));
  }, [request]);

  useEffect(() => {
    const cleanup = () => {
      document.body.classList.remove('printing-custom-sheet');
      setPrintData(null);
    };
    window.addEventListener('afterprint', cleanup);
    return () => {
      window.removeEventListener('afterprint', cleanup);
      document.body.classList.remove('printing-custom-sheet');
    };
  }, []);

  const toggleColumn = (sectionId: string, key: string) => {
    setSelections((prev) => {
      const current = prev[sectionId] ?? [];
      const exists = current.includes(key);
      return {
        ...prev,
        [sectionId]: exists ? current.filter((k) => k !== key) : [...current, key],
      };
    });
  };

  const selectAllSection = (sec: ExportSectionRequest) => {
    setSelections((prev) => ({
      ...prev,
      [sec.id]: sec.columns.map((c) => c.key),
    }));
  };

  const clearSection = (sec: ExportSectionRequest) => {
    setSelections((prev) => ({
      ...prev,
      [sec.id]: [],
    }));
  };

  const resetSection = (sec: ExportSectionRequest) => {
    setSelections((prev) => ({
      ...prev,
      [sec.id]: getDefaultKeys(sec),
    }));
  };

  const handleConfirm = () => {
    if (!request) return;

    const prepared = request.sections.map((sec) => {
      const selectedSet = new Set(selections[sec.id] ?? []);
      const cols = sec.columns.filter((c) => selectedSet.has(c.key));
      return { sec, cols };
    });

    const totalChosen = prepared.reduce((sum, item) => sum + item.cols.length, 0);
    if (totalChosen === 0) {
      notify(t('selectAtLeastOneColumn'), 'error');
      return;
    }

    try {
      localStorage.setItem(`cs_export_cols_${request.storageKey}`, JSON.stringify(selections));
    } catch {
      // ignore storage quota errors
    }

    const activeSections = prepared.filter((item) => item.cols.length > 0);

    if (format === 'csv') {
      if (activeSections.length === 1) {
        const { sec, cols } = activeSections[0];
        exportToCSV(
          request.filename,
          cols.map((c) => c.label),
          sec.rows.map((row) => cols.map((c) => c.value(row)))
        );
      } else {
        // Multi-section CSV: include a Section column followed by the section's columns
        const maxCols = Math.max(...activeSections.map((s) => s.cols.length));
        const headers = ['Section', ...Array.from({ length: maxCols }, (_, i) => `Column ${i + 1}`)];
        const rows: (string | number | boolean | null | undefined)[][] = [];
        activeSections.forEach(({ sec, cols }) => {
          rows.push([`--- ${sec.title} ---`, ...cols.map((c) => c.label)]);
          sec.rows.forEach((row) => {
            rows.push([sec.title, ...cols.map((c) => c.value(row))]);
          });
        });
        exportToCSV(request.filename, headers, rows);
      }
      notify(t('exportedSuccess'), 'info');
      onClose();
      return;
    }

    if (format === 'excel') {
      if (activeSections.length === 1) {
        const { sec, cols } = activeSections[0];
        exportToExcel(
          request.filename,
          sec.sheetName,
          cols.map((c) => c.label),
          sec.rows.map((row) => cols.map((c) => c.value(row)))
        );
      } else {
        exportWorkbookToExcel(
          request.filename,
          activeSections.map(({ sec, cols }) => ({
            name: sec.sheetName,
            headers: cols.map((c) => c.label),
            rows: sec.rows.map((row) => cols.map((c) => c.value(row))),
          }))
        );
      }
      notify(t('excelExportedSuccess'), 'info');
      onClose();
      return;
    }

    if (format === 'pdf') {
      if (activeSections.length === 1) {
        const { sec, cols } = activeSections[0];
        const rightAlignCols = cols.reduce<number[]>((acc, c, idx) => {
          if (c.rightAlign) acc.push(idx);
          return acc;
        }, []);
        const hasFoot = cols.some((c) => typeof c.footTotal === 'function');
        const foot = hasFoot
          ? cols.map((c, idx) =>
              c.footTotal ? c.footTotal(sec.rows) : idx === 0 ? `Total (${sec.rows.length})` : ''
            )
          : undefined;

        exportGenericTablePdf({
          title: request.title,
          subtitle: request.subtitle || sec.subtitle,
          kpis: sec.kpis || request.executiveKpis,
          headers: cols.map((c) => c.label),
          rows: sec.rows.map((row) => cols.map((c) => (c.pdfValue ? c.pdfValue(row) : c.value(row)))),
          foot,
          rightAlignCols,
          filename: request.filename,
        });
      } else {
        exportDynamicSectionsPdf({
          title: request.title,
          subtitle: request.subtitle || '',
          executiveKpis: request.executiveKpis,
          sections: activeSections.map(({ sec, cols }) => {
            const rightAlignCols = cols.reduce<number[]>((acc, c, idx) => {
              if (c.rightAlign) acc.push(idx);
              return acc;
            }, []);
            const hasFoot = cols.some((c) => typeof c.footTotal === 'function');
            const foot = hasFoot
              ? cols.map((c, idx) =>
                  c.footTotal ? c.footTotal(sec.rows) : idx === 0 ? `Total (${sec.rows.length})` : ''
                )
              : undefined;
            return {
              title: sec.title,
              subtitle: sec.subtitle,
              kpis: sec.kpis,
              headers: cols.map((c) => c.label),
              rows: sec.rows.map((row) => cols.map((c) => (c.pdfValue ? c.pdfValue(row) : c.value(row)))),
              foot,
              rightAlignCols,
            };
          }),
          filename: request.filename,
        });
      }
      notify(t('pdfExportedSuccess'), 'info');
      onClose();
      return;
    }

    // format === 'print'
    const sheet: CustomPrintSheetData = {
      title: request.title,
      subtitle: request.subtitle,
      kpis: request.executiveKpis || (activeSections.length === 1 ? activeSections[0].sec.kpis : undefined),
      sections: activeSections.map(({ sec, cols }) => {
        const rightAlignCols = cols.reduce<number[]>((acc, c, idx) => {
          if (c.rightAlign) acc.push(idx);
          return acc;
        }, []);
        const hasFoot = cols.some((c) => typeof c.footTotal === 'function');
        const foot = hasFoot
          ? cols.map((c, idx) =>
              c.footTotal ? c.footTotal(sec.rows) : idx === 0 ? `Total (${sec.rows.length})` : ''
            )
          : undefined;
        return {
          title: sec.title,
          subtitle: sec.subtitle,
          headers: cols.map((c) => c.label),
          rightAlignCols,
          rows: sec.rows.map((row) => cols.map((c) => c.value(row))),
          foot,
        };
      }),
    };

    setPrintData(sheet);
    onClose();
    document.body.classList.add('printing-custom-sheet');
    requestAnimationFrame(() => {
      setTimeout(() => {
        window.print();
        setTimeout(() => {
          document.body.classList.remove('printing-custom-sheet');
        }, 1200);
      }, 120);
    });
  };

  const formatOptions: { id: ExportPrintFormat; label: string; icon: React.ReactNode }[] = [
    { id: 'csv', label: 'CSV', icon: <Download className="h-3.5 w-3.5" /> },
    { id: 'excel', label: 'Excel (.xlsx)', icon: <FileSpreadsheet className="h-3.5 w-3.5" /> },
    { id: 'pdf', label: 'PDF', icon: <FileText className="h-3.5 w-3.5" /> },
    { id: 'print', label: t('print'), icon: <Printer className="h-3.5 w-3.5" /> },
  ];

  const confirmText =
    format === 'csv'
      ? t('exportCsv')
      : format === 'excel'
      ? t('exportExcel')
      : format === 'pdf'
      ? t('exportPdf')
      : t('print');

  return (
    <>
      <PrintSheetPortal data={printData} />
      <Modal
        open={Boolean(request)}
        title={t('chooseColumnsTitle')}
        subtitle={request ? `${request.title}${request.subtitle ? ` · ${request.subtitle}` : ''}` : ''}
        onClose={onClose}
        maxWidth="max-w-2xl"
        footer={
          <>
            <Button variant="secondary" onClick={onClose}>
              {t('cancel')}
            </Button>
            <Button variant="primary" onClick={handleConfirm}>
              {format === 'csv' && <Download className="h-3.5 w-3.5" />}
              {format === 'excel' && <FileSpreadsheet className="h-3.5 w-3.5" />}
              {format === 'pdf' && <FileText className="h-3.5 w-3.5" />}
              {format === 'print' && <Printer className="h-3.5 w-3.5" />}
              {confirmText}
            </Button>
          </>
        }
      >
        {request && (
          <div className="space-y-4">
            {/* Output Type Switcher */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <p className="text-xs text-slate-600">{t('chooseColumnsHint')}</p>
              <div className="grid grid-cols-2 sm:inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-50 p-0.5 text-xs w-full sm:w-auto shrink-0">
                {formatOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFormat(opt.id)}
                    className={`inline-flex items-center justify-center gap-1 px-2.5 py-1.5 sm:py-1 rounded font-medium cursor-pointer whitespace-nowrap ${
                      format === opt.id ? 'bg-indigo-700 text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.icon}
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Section Column Checklists */}
            <div className="space-y-4">
              {request.sections.map((sec) => {
                const selectedSet = new Set(selections[sec.id] ?? []);
                return (
                  <div key={sec.id} className="rounded-lg border border-slate-200 bg-slate-50/50 p-3 sm:p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          {sec.title}
                          <span className="ml-2 font-mono text-[11px] font-normal text-indigo-700">
                            ({selectedSet.size}/{sec.columns.length} {t('columnsSelectedCount')})
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => selectAllSection(sec)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <CheckSquare className="h-3 w-3 text-indigo-700" />
                          {t('selectAll')}
                        </button>
                        <button
                          type="button"
                          onClick={() => resetSection(sec)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3 text-slate-500" />
                          {t('resetDefault')}
                        </button>
                        <button
                          type="button"
                          onClick={() => clearSection(sec)}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2 py-1 text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
                        >
                          <Square className="h-3 w-3" />
                          {t('clearAll')}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                      {sec.columns.map((col) => {
                        const checked = selectedSet.has(col.key);
                        return (
                          <label
                            key={col.key}
                            className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs cursor-pointer select-none transition-colors ${
                              checked
                                ? 'border-indigo-300 bg-white text-slate-900 font-medium'
                                : 'border-slate-200 bg-slate-50/70 text-slate-500 hover:bg-white'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleColumn(sec.id, col.key)}
                              className="rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <span className="truncate">{col.label}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
