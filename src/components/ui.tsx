import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCheck,
  CheckCircle2,
  Clock,
  Info,
  LogIn,
  LogOut,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import type { CalendarStatus, PermitStatus } from '../../shared/types';
import { ASSETS } from '../lib/assets';
import { CALENDAR_STATUS_META, PERMIT_STATUS_META } from '../lib/format';

export interface ToastItem {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

export function CrestLogo({ className = 'w-9 h-9', alt = 'Lambang Pondok Pesantren Al-Munawwarah' }: { className?: string; alt?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <div className={`${className} flex items-center justify-center rounded-md bg-white border border-[#E4E7E1] text-[#0B3B2B] shrink-0`}>
        <svg viewBox="0 0 36 36" className="w-6 h-6" aria-hidden="true" fill="none">
          <circle cx="18" cy="18" r="15" stroke="#0B3B2B" strokeWidth="1.8" />
          <polygon points="18,6 21,15 30,18 21,21 18,30 15,21 6,18 15,15" stroke="#A67C2E" strokeWidth="1.4" />
          <circle cx="18" cy="18" r="3.2" fill="#0B3B2B" />
        </svg>
      </div>
    );
  }
  return (
    <img
      src={ASSETS.crestEmblem}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-md object-cover bg-white shrink-0`}
    />
  );
}

export function StatusText({
  status,
  short = false,
  withIcon = true,
  className = '',
}: {
  status: PermitStatus;
  short?: boolean;
  withIcon?: boolean;
  className?: string;
}) {
  const meta = PERMIT_STATUS_META[status];
  const Icon =
    status === 'MENUNGGU_PERSETUJUAN'
      ? Clock
      : status === 'DITOLAK'
        ? XCircle
        : status === 'SIAP_DIVERIFIKASI'
          ? CheckCircle2
          : status === 'TERVERIFIKASI'
            ? ShieldCheck
            : status === 'SUDAH_KELUAR'
              ? LogOut
              : status === 'SUDAH_KEMBALI'
                ? LogIn
                : CheckCheck;

  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap ${meta.textClass} ${className}`}>
      {withIcon && <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{short ? meta.shortLabel : meta.label}</span>
    </span>
  );
}

export function CalendarStatusText({ status, className = '' }: { status: CalendarStatus; className?: string }) {
  const meta = CALENDAR_STATUS_META[status];
  return (
    <span className={`inline-flex items-center gap-1.5 text-[13px] font-semibold whitespace-nowrap ${meta.textClass} ${className}`}>
      {status === 'DITETAPKAN' && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {status === 'DIRENCANAKAN' && <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      {status === 'MENGALAMI_PERUBAHAN' && <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
      <span>{meta.label}</span>
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-[#17211C] leading-tight">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 text-sm text-[#526058] max-w-2xl leading-relaxed">{description}</p>
        )}
      </div>
      {actions && <div className="flex items-center gap-2.5 shrink-0 flex-wrap">{actions}</div>}
    </div>
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B1F17]/45" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className={`relative z-10 w-full ${maxWidth} max-h-[90vh] flex flex-col bg-white border border-[#E4E7E1] rounded-lg shadow-xl overflow-hidden`}>
        <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[#ECEEE9]">
          <div className="min-w-0">
            <h2 id="modal-title" className="text-lg font-semibold text-[#17211C] leading-snug">
              {title}
            </h2>
            {subtitle && <p className="mt-0.5 text-xs text-[#526058]">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="p-2 -mr-2 text-[#526058] hover:text-[#17211C] hover:bg-[#F2F4F0] rounded-md transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Konfirmasi',
  cancelLabel = 'Batal',
  variant = 'primary',
  loading = false,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title} maxWidth="max-w-md">
      <p className="text-sm text-[#39463F] leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-2.5">
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-[#39463F] bg-white border border-[#D4D9D0] rounded-md hover:bg-[#F5F7F4] transition-colors whitespace-nowrap"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`px-4 py-2 text-sm font-medium text-white rounded-md transition-colors whitespace-nowrap disabled:opacity-60 ${
            variant === 'danger' ? 'bg-[#B42318] hover:bg-[#912018]' : 'bg-[#0E5A3E] hover:bg-[#0A4630]'
          }`}
        >
          {loading ? 'Memproses...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function ToastContainer({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)]" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start gap-3 px-4 py-3 rounded-md border bg-white shadow-lg text-sm ${
            t.type === 'error'
              ? 'border-[#F1C5C1] text-[#7A271A]'
              : t.type === 'success'
                ? 'border-[#C4DFD1] text-[#0B3B2B]'
                : 'border-[#E4E7E1] text-[#17211C]'
          }`}
        >
          {t.type === 'error' && <AlertCircle className="w-4 h-4 mt-0.5 text-[#B42318] shrink-0" />}
          {t.type === 'success' && <CheckCircle2 className="w-4 h-4 mt-0.5 text-[#0E5A3E] shrink-0" />}
          {t.type === 'info' && <Info className="w-4 h-4 mt-0.5 text-[#7F5C1A] shrink-0" />}
          <p className="flex-1 leading-snug">{t.message}</p>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Tutup pemberitahuan"
            className="text-[#526058] hover:text-[#17211C] shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="py-14 px-6 text-center">
      <p className="text-base font-semibold text-[#17211C]">{title}</p>
      <p className="mt-1.5 text-sm text-[#526058] max-w-md mx-auto leading-relaxed">{description}</p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="p-5 space-y-3" aria-busy="true" aria-label="Memuat data">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="grid gap-4 h-9 items-center" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }).map((__, c) => (
            <div key={c} className="h-3.5 rounded bg-[#ECEEE9]" />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PimpinanSignatureSvg({ className = 'w-44 h-14' }: { className?: string }) {
  return (
    <svg viewBox="0 0 165 56" className={className} fill="none" aria-label="Tanda tangan elektronik internal Pimpinan Pondok">
      <path
        d="M 4 38 C 12 10, 26 4, 34 22 C 40 36, 30 46, 22 42 C 16 39, 28 24, 46 24 C 58 24, 54 40, 66 36 C 78 32, 84 14, 92 14 C 98 14, 90 42, 102 38 C 114 34, 122 22, 134 26 C 142 29, 140 38, 154 34"
        stroke="#0B3B2B"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M 10 47 C 48 42, 102 41, 148 45"
        stroke="#A67C2E"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export const INPUT_CLASS =
  'w-full px-3.5 py-2.5 text-sm text-[#17211C] bg-white border border-[#D4D9D0] rounded-md placeholder:text-[#7B8780] focus:border-[#0E5A3E] focus:ring-0 transition-colors disabled:bg-[#F3F5F2] disabled:text-[#526058]';

export const LABEL_CLASS = 'block text-[13px] font-medium text-[#2A352F] mb-1.5';

export const BTN_PRIMARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-55 disabled:cursor-not-allowed';

export const BTN_SECONDARY =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-[#1F2B25] bg-white border border-[#D4D9D0] hover:bg-[#F4F6F2] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-55 disabled:cursor-not-allowed';

export const BTN_DANGER =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#B42318] hover:bg-[#912018] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-55 disabled:cursor-not-allowed';
