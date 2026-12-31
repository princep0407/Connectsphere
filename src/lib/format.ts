import type { Timestamp } from 'firebase/firestore';
import * as XLSX from 'xlsx';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
  minimumFractionDigits: 0,
});

export function formatINR(amount: number | undefined | null): string {
  const safe = Number.isFinite(amount) ? Number(amount) : 0;
  return inrFormatter.format(safe);
}

export function formatNumberIN(value: number | undefined | null): string {
  const safe = Number.isFinite(value) ? Number(value) : 0;
  return new Intl.NumberFormat('en-IN').format(safe);
}

export function formatDate(input?: string | Timestamp | null): string {
  if (!input) return '—';
  let date: Date;
  if (typeof input === 'string') {
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) return input;
    date = parsed;
  } else if (typeof input === 'object' && 'toDate' in input && typeof input.toDate === 'function') {
    date = input.toDate();
  } else {
    return '—';
  }
  return date.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(input?: Timestamp | null): string {
  if (!input || typeof input.toDate !== 'function') return '—';
  const d = input.toDate();
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(-10).slice(0, 20);
  }
  return digits.slice(0, 20);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase().slice(0, 180);
}

export function clampString(val: string | undefined | null, maxLen: number): string {
  return (val ?? '').trim().slice(0, maxLen);
}

export function safeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const time = Date.now().toString(36);
  return `${prefix}_${time}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

/**
 * Exports rows as UTF-8 CSV with BOM so Gujarati and INR symbols open cleanly in Excel.
 */
export function exportToCSV(
  filename: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  const escape = (cell: string | number | boolean | null | undefined): string => {
    const str = cell === null || cell === undefined ? '' : String(cell);
    // Neutralize formula injection in spreadsheet tools
    const safeStr = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    if (/[",\n\r]/.test(safeStr)) {
      return `"${safeStr.replace(/"/g, '""')}"`;
    }
    return safeStr;
  };

  const csvLines = [
    headers.map(escape).join(','),
    ...rows.map((row) => row.map(escape).join(',')),
  ];
  const blob = new Blob(['\uFEFF' + csvLines.join('\r\n')], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.csv') ? filename : `${filename}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export interface ExcelSheetSpec {
  name: string;
  headers: string[];
  rows: (string | number | boolean | null | undefined)[][];
}

function sanitizeExcelCell(cell: string | number | boolean | null | undefined): string | number | boolean {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number' || typeof cell === 'boolean') return cell;
  const str = String(cell);
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/**
 * Exports a single or multi-sheet formatted Excel (.xlsx) workbook with auto-fitted column widths.
 */
export function exportWorkbookToExcel(filename: string, sheets: ExcelSheetSpec[]): void {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  sheets.forEach((sheet, index) => {
    const baseName = (sheet.name || `Sheet${index + 1}`)
      .replace(/[\\/?*[\]:]/g, ' ')
      .trim()
      .slice(0, 28) || `Sheet${index + 1}`;
    let finalName = baseName;
    let suffix = 2;
    while (usedNames.has(finalName.toLowerCase())) {
      finalName = `${baseName.slice(0, 24)}_${suffix}`;
      suffix += 1;
    }
    usedNames.add(finalName.toLowerCase());

    const aoa = [
      sheet.headers,
      ...sheet.rows.map((row) => row.map(sanitizeExcelCell)),
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = sheet.headers.map((header, colIdx) => {
      let maxLen = header.length;
      for (const row of aoa.slice(1, 200)) {
        const val = row[colIdx];
        const len = val !== undefined && val !== null ? String(val).length : 0;
        if (len > maxLen) maxLen = len;
      }
      return { wch: Math.min(Math.max(maxLen + 3, 10), 48) };
    });
    XLSX.utils.book_append_sheet(wb, ws, finalName);
  });

  const cleanName = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  XLSX.writeFile(wb, cleanName);
}

export function exportToExcel(
  filename: string,
  sheetName: string,
  headers: string[],
  rows: (string | number | boolean | null | undefined)[][]
): void {
  exportWorkbookToExcel(filename, [{ name: sheetName, headers, rows }]);
}

/**
 * Returns a safe https:// Google Maps URL from a user link or generates a search link from address text.
 */
export function safeMapsUrl(rawLink?: string, addressFallback?: string): string | null {
  const trimmed = (rawLink ?? '').trim();
  if (trimmed) {
    if (/^https?:\/\//i.test(trimmed)) {
      return trimmed;
    }
    if (/^(www\.)?(google\.|maps\.|goo\.gl)/i.test(trimmed)) {
      return `https://${trimmed}`;
    }
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`;
  }
  const fallback = (addressFallback ?? '').trim();
  if (fallback) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fallback)}`;
  }
  return null;
}

export function getCompanyReferences(company?: {
  references?: { name: string; phone: string }[];
  referenceName?: string;
  referencePhone?: string;
} | null): { name: string; phone: string }[] {
  if (!company) return [];
  if (company.references && company.references.length > 0) {
    return company.references.filter((r) => r.name || r.phone);
  }
  if (company.referenceName || company.referencePhone) {
    return [{ name: company.referenceName || '', phone: company.referencePhone || '' }];
  }
  return [];
}
