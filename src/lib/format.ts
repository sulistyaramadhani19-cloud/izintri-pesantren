import type { CalendarStatus, PermitStatus } from '../../shared/types';

const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const DAYS_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];

export function formatDateId(dateStr: string | null | undefined, short = false): string {
  if (!dateStr) return '—';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    return `${day} ${(short ? MONTHS_SHORT : MONTHS_ID)[month] ?? ''} ${year}`;
  }
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return dateStr;
  return `${d.getDate()} ${(short ? MONTHS_SHORT : MONTHS_ID)[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatDateTimeWib(isoStr: string | null | undefined): string {
  if (!isoStr) return '—';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return isoStr;
  const wib = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const day = wib.getUTCDate();
  const month = MONTHS_SHORT[wib.getUTCMonth()];
  const year = wib.getUTCFullYear();
  const hh = String(wib.getUTCHours()).padStart(2, '0');
  const mm = String(wib.getUTCMinutes()).padStart(2, '0');
  return `${day} ${month} ${year}, ${hh}:${mm} WIB`;
}

export function formatDateRange(start: string, end: string): string {
  if (!start || !end) return '—';
  if (start === end) return formatDateId(start, true);
  return `${formatDateId(start, true)} – ${formatDateId(end, true)}`;
}

export function getMonthYearLabel(year: number, monthIndex: number): string {
  return `${MONTHS_ID[monthIndex]} ${year}`;
}

export function getDayShortNames(): string[] {
  return DAYS_SHORT;
}

export function todayIsoWib(): string {
  const wib = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return wib.toISOString().slice(0, 10);
}

export interface StatusMeta {
  label: string;
  shortLabel: string;
  textClass: string;
  surfaceClass: string;
  description: string;
}

export const PERMIT_STATUS_META: Record<PermitStatus, StatusMeta> = {
  MENUNGGU_PERSETUJUAN: {
    label: 'Menunggu Persetujuan',
    shortLabel: 'Menunggu',
    textClass: 'text-[#9A5B00]',
    surfaceClass: 'bg-[#FDF6E9]',
    description: 'Menunggu pemeriksaan dan keputusan Pimpinan Pondok.',
  },
  DITOLAK: {
    label: 'Ditolak',
    shortLabel: 'Ditolak',
    textClass: 'text-[#B42318]',
    surfaceClass: 'bg-[#FEF3F2]',
    description: 'Permohonan izin tidak disetujui oleh Pimpinan Pondok.',
  },
  SIAP_DIVERIFIKASI: {
    label: 'Siap Diverifikasi',
    shortLabel: 'Siap Verifikasi',
    textClass: 'text-[#0E5A3E]',
    surfaceClass: 'bg-[#EEF5F1]',
    description: 'Disetujui Pimpinan. Nomor surat dan kode verifikasi telah terbit.',
  },
  TERVERIFIKASI: {
    label: 'Terverifikasi',
    shortLabel: 'Terverifikasi',
    textClass: 'text-[#0F5E66]',
    surfaceClass: 'bg-[#EDF6F7]',
    description: 'Kode telah divalidasi Ustadzah. Surat siap dicetak dan santri siap keluar.',
  },
  SUDAH_KELUAR: {
    label: 'Sudah Keluar',
    shortLabel: 'Di Luar Pondok',
    textClass: 'text-[#1D4E89]',
    surfaceClass: 'bg-[#EFF4FA]',
    description: 'Santri telah meninggalkan pondok bersama penjemput.',
  },
  SUDAH_KEMBALI: {
    label: 'Sudah Kembali',
    shortLabel: 'Sudah Kembali',
    textClass: 'text-[#4F3B8B]',
    surfaceClass: 'bg-[#F3F0FA]',
    description: 'Santri telah tiba di pondok, menunggu pemeriksaan akhir surat izin.',
  },
  SELESAI: {
    label: 'Selesai',
    shortLabel: 'Selesai',
    textClass: 'text-[#1E4620]',
    surfaceClass: 'bg-[#EFF5EF]',
    description: 'Seluruh rangkaian perizinan dan kepulangan telah tuntas.',
  },
};

export const CALENDAR_STATUS_META: Record<CalendarStatus, { label: string; textClass: string; surfaceClass: string }> = {
  DIRENCANAKAN: {
    label: 'Direncanakan',
    textClass: 'text-[#7F5C1A]',
    surfaceClass: 'bg-[#F7F1E3]',
  },
  DITETAPKAN: {
    label: 'Ditetapkan',
    textClass: 'text-[#0E5A3E]',
    surfaceClass: 'bg-[#EEF5F1]',
  },
  MENGALAMI_PERUBAHAN: {
    label: 'Mengalami Perubahan',
    textClass: 'text-[#9A5B00]',
    surfaceClass: 'bg-[#FDF4E6]',
  },
};

export function formatRelativeTime(isoStr: string): string {
  const diffMs = Date.now() - new Date(isoStr).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Baru saja';
  if (mins < 60) return `${mins} menit lalu`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  return formatDateId(isoStr, true);
}
