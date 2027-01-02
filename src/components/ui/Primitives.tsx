import { AlertCircle, CheckCircle2, Download, FileSpreadsheet, FileText, Info, Printer, X } from 'lucide-react';
import React, { Component, useState } from 'react';
import { useApp } from '../../context/AppContext';

export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="#4338CA" />
      <circle cx="11.5" cy="11.5" r="3" stroke="#FFFFFF" strokeWidth="1.8" />
      <circle cx="21" cy="11.5" r="3" stroke="#C7D2FE" strokeWidth="1.8" />
      <circle cx="16.25" cy="21" r="3" stroke="#FFFFFF" strokeWidth="1.8" />
      <path d="M14.2 12.2L18.3 12.2M12.8 14.1L15 18.4M19.7 14.1L17.5 18.4" stroke="#E0E7FF" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );
}

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
  size?: 'sm' | 'md';
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const base =
    'inline-flex items-center justify-center gap-1.5 font-medium rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer';
  const sizes = {
    sm: 'px-2.5 py-2 sm:py-1.5 text-xs min-h-[36px] sm:min-h-0',
    md: 'px-3.5 py-2.5 sm:py-2 text-sm min-h-[42px] sm:min-h-0',
  };
  const variants = {
    primary: 'bg-indigo-700 text-white hover:bg-indigo-800 border border-indigo-700',
    secondary: 'bg-white text-slate-700 hover:bg-slate-50 hover:text-slate-900 border border-slate-200',
    danger: 'bg-red-600 text-white hover:bg-red-700 border border-red-600',
    ghost: 'bg-transparent text-slate-600 hover:bg-slate-100 hover:text-slate-900 border border-transparent',
  };
  return <button type={type} className={`${base} ${sizes[size]} ${variants[variant]} ${className}`} {...props} />;
}

export function ExportGroup({
  onCsv,
  onExcel,
  onPdf,
  onPrint,
  disabled = false,
  count,
  label,
}: {
  onCsv: () => void;
  onExcel: () => void;
  onPdf: () => void;
  onPrint?: () => void;
  disabled?: boolean;
  count?: number;
  label?: string;
}) {
  const { t, canExport } = useApp();
  if (!canExport) return null;
  const suffix = typeof count === 'number' ? ` (${count})` : '';
  return (
    <div className="inline-flex flex-wrap sm:flex-nowrap items-stretch max-w-full rounded-md border border-slate-200 bg-white overflow-hidden no-print">
      {label && (
        <span className="w-full sm:w-auto px-2.5 py-1 sm:py-1.5 text-[11px] font-medium text-slate-500 bg-slate-50 border-b sm:border-b-0 sm:border-r border-slate-200 whitespace-nowrap flex items-center">
          {label}
          {suffix}
        </span>
      )}
      <button
        type="button"
        onClick={onCsv}
        disabled={disabled}
        title={t('exportCsv')}
        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 border-r border-slate-200 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
      >
        <Download className="h-3.5 w-3.5 text-slate-500 shrink-0" />
        <span>CSV</span>
      </button>
      <button
        type="button"
        onClick={onExcel}
        disabled={disabled}
        title={t('exportExcel')}
        className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-emerald-700 border-r border-slate-200 hover:bg-emerald-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
      >
        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
        <span>Excel</span>
      </button>
      <button
        type="button"
        onClick={onPdf}
        disabled={disabled}
        title={t('exportPdf')}
        className={`flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap ${
          onPrint ? 'border-r border-slate-200' : ''
        }`}
      >
        <FileText className="h-3.5 w-3.5 text-indigo-700 shrink-0" />
        <span>PDF</span>
      </button>
      {onPrint && (
        <button
          type="button"
          onClick={onPrint}
          disabled={disabled}
          title={t('print')}
          className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1 px-2.5 py-2 sm:py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
        >
          <Printer className="h-3.5 w-3.5 text-slate-600 shrink-0" />
          <span>{t('print')}</span>
        </button>
      )}
    </div>
  );
}

export function TextInput({
  className = '',
  ...props
}: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={`w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm min-h-[40px] sm:min-h-0 text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-slate-50 disabled:text-slate-500 ${className}`}
      {...props}
    />
  );
}

export function SelectInput({
  className = '',
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={`w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm min-h-[40px] sm:min-h-0 text-slate-900 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-slate-50 disabled:text-slate-500 ${className}`}
      {...props}
    >
      {children}
    </select>
  );
}

export function TextArea({
  className = '',
  ...props
}: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={`w-full rounded-md border border-slate-200 bg-white px-3 py-2 text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-600 focus:outline-none focus:ring-1 focus:ring-indigo-600 disabled:bg-slate-50 disabled:text-slate-500 ${className}`}
      {...props}
    />
  );
}

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex items-center gap-1 text-xs font-medium text-slate-700">
        {label}
        {required && <span className="text-red-600">*</span>}
      </span>
      {children}
      {hint && <span className="block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

export function Modal({
  open,
  title,
  subtitle,
  onClose,
  maxWidth = 'max-w-xl',
  children,
  footer,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  maxWidth?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/40 p-0 sm:p-4 backdrop-blur-[1px] no-print"
      role="dialog"
      aria-modal="true"
    >
      <div className={`w-full ${maxWidth} max-h-[92dvh] sm:max-h-[90vh] flex flex-col rounded-t-xl sm:rounded-lg border border-slate-200 bg-white shadow-lg`}>
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-4 sm:px-5 py-3.5 sm:py-4">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 break-words">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-slate-500 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1.5 sm:p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4">{children}</div>
        {footer && (
          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-slate-50/70 px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export function SectionHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-4 border-b border-slate-200">
      <div className="min-w-0">
        <h1 className="text-lg sm:text-xl font-semibold tracking-tight text-slate-900 break-words">{title}</h1>
        {subtitle && <p className="mt-1 text-xs sm:text-sm text-slate-500 max-w-3xl break-words">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:justify-end no-print">{actions}</div>}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
        {icon}
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-slate-500">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function SkeletonRows({ rows = 5, cols = 4 }: { rows?: number; cols?: number }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, r) => (
          <div key={r} className="flex items-center gap-4 px-4 h-11">
            {Array.from({ length: cols }).map((__, c) => (
              <div
                key={c}
                className="h-3 rounded bg-slate-100 animate-pulse"
                style={{ width: `${c === 0 ? 28 : 18}%` }}
              />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ConfirmModal() {
  const { confirmState, closeConfirm, t } = useApp();
  const [busy, setBusy] = useState(false);

  if (!confirmState) return null;

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await confirmState.onConfirm();
      closeConfirm();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={Boolean(confirmState)}
      title={confirmState.title}
      onClose={closeConfirm}
      maxWidth="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={closeConfirm} disabled={busy}>
            {t('cancel')}
          </Button>
          <Button
            variant={confirmState.danger ? 'danger' : 'primary'}
            onClick={handleConfirm}
            disabled={busy}
          >
            {busy ? t('loading') : confirmState.confirmLabel || t('confirm')}
          </Button>
        </>
      }
    >
      <p className="text-sm text-slate-600">{confirmState.description}</p>
    </Modal>
  );
}

export function ToastHost() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 z-[60] flex flex-col gap-2 sm:max-w-sm sm:w-full no-print">
      {toasts.map((item) => (
        <div
          key={item.id}
          className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 shadow-md text-sm text-slate-800"
          role="status"
        >
          {item.tone === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />}
          {item.tone === 'error' && <AlertCircle className="h-4 w-4 text-red-700 shrink-0 mt-0.5" />}
          {item.tone === 'info' && <Info className="h-4 w-4 text-indigo-700 shrink-0 mt-0.5" />}
          <span className="flex-1 text-xs leading-relaxed">{item.message}</span>
          <button
            type="button"
            onClick={() => dismissToast(item.id)}
            className="text-slate-400 hover:text-slate-600 cursor-pointer"
            aria-label="Dismiss"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

interface EBState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<{ children: React.ReactNode }, EBState> {
  state: EBState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): EBState {
    return { hasError: true, message: error.message || 'Unexpected error occurred.' };
  }

  componentDidCatch(error: Error) {
    console.error('ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
          <div className="max-w-lg w-full rounded-lg border border-slate-200 bg-white p-6 space-y-3">
            <h1 className="text-base font-semibold text-slate-900">Something went wrong</h1>
            <p className="text-xs text-slate-600 break-words">{this.state.message}</p>
            <Button variant="primary" onClick={() => window.location.reload()}>
              Reload Application
            </Button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
