import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CalendarDays,
  FilePlus2,
  KeyRound,
  Printer,
  ShieldCheck,
} from 'lucide-react';
import {
  APPROVED_PERMIT_STATUSES,
  KETENTUAN_KEPULANGAN,
  PESANTREN_INFO,
} from '../../shared/types';
import type {
  AuthUser,
  CalendarRecord,
  PermitRecord,
  PermitSummaryStats,
  StudentRecord,
} from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateId, formatDateRange, formatDateTimeWib } from '../lib/format';
import type { NavKey } from './AppShell';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CalendarStatusText,
  EmptyState,
  PageHeader,
  StatusText,
  TableSkeleton,
} from './ui';

interface DashboardPayload {
  summary: PermitSummaryStats;
  permits: PermitRecord[];
  calendars: CalendarRecord[];
  unread_notifications: number;
  total_students: number | null;
  student_profile: StudentRecord | null;
}

export function DashboardView({
  user,
  refreshKey,
  onNavigate,
  onOpenPermit,
  onCounts,
}: {
  user: AuthUser;
  refreshKey: number;
  onNavigate: (nav: NavKey) => void;
  onOpenPermit: (id: number) => void;
  onCounts: (unread: number, pending: number) => void;
}) {
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<DashboardPayload>('/api/dashboard')
      .then((res) => {
        if (!active) return;
        setData(res);
        onCounts(res.unread_notifications, res.summary.menunggu);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat ringkasan beranda.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, onCounts]);

  const greeting = `Assalamu'alaikum, ${user.nama.split(',')[0]}`;

  if (loading && !data) {
    return (
      <div>
        <PageHeader title={greeting} description={PESANTREN_INFO.nama} />
        <div className="bg-white border border-[#E4E7E1] rounded-lg">
          <TableSkeleton rows={5} cols={4} />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div>
        <PageHeader title="Beranda" />
        <div className="bg-white border border-[#F1C5C1] rounded-lg p-6 text-sm text-[#B42318]">
          {error ?? 'Data tidak tersedia.'}
        </div>
      </div>
    );
  }

  const { summary, permits, calendars, total_students, student_profile } = data;
  const upcomingCalendars = calendars.slice(0, 3);
  const pendingCalendars = calendars.filter((c) => c.perlu_pengesahan || c.status === 'DIRENCANAKAN');

  const kpis =
    user.role === 'pimpinan'
      ? [
          { label: 'Menunggu Keputusan', value: summary.menunggu, tone: summary.menunggu > 0 ? 'text-[#9A5B00]' : 'text-[#17211C]', sub: 'Perlu ditinjau' },
          { label: 'Sedang Di Luar Pondok', value: summary.sudah_keluar, tone: 'text-[#1D4E89]', sub: summary.terlambat > 0 ? `${summary.terlambat} lewat batas` : 'Semua dalam jadwal' },
          { label: 'Total Disetujui', value: summary.disetujui, tone: 'text-[#0E5A3E]', sub: `Dari ${summary.total} pengajuan` },
          { label: 'Terlaksana (Selesai)', value: summary.terlaksana, tone: 'text-[#17211C]', sub: `${summary.ditolak} ditolak` },
        ]
      : user.role === 'admin'
        ? [
            { label: 'Siap Diverifikasi', value: summary.siap_diverifikasi, tone: 'text-[#0E5A3E]', sub: 'Menunggu wali datang' },
            { label: 'Siap Keluar Pondok', value: summary.terverifikasi, tone: 'text-[#0F5E66]', sub: 'Kode sudah valid' },
            { label: 'Sedang Di Luar', value: summary.sudah_keluar, tone: summary.terlambat > 0 ? 'text-[#B42318]' : 'text-[#1D4E89]', sub: summary.terlambat > 0 ? `${summary.terlambat} terlambat` : 'Dalam batas waktu' },
            { label: 'Menunggu Selesai', value: summary.sudah_kembali, tone: 'text-[#4F3B8B]', sub: `${total_students ?? 0} santri aktif` },
          ]
        : user.role === 'wali'
          ? [
              { label: 'Total Pengajuan', value: summary.total, tone: 'text-[#17211C]', sub: 'Seluruh anak Anda' },
              { label: 'Menunggu Persetujuan', value: summary.menunggu, tone: 'text-[#9A5B00]', sub: 'Diperiksa Pimpinan' },
              { label: 'Kode Siap Dipakai', value: summary.siap_diverifikasi, tone: 'text-[#0E5A3E]', sub: 'Tunjukkan saat jemput' },
              { label: 'Izin Selesai', value: summary.terlaksana, tone: 'text-[#17211C]', sub: `${summary.ditolak} ditolak` },
            ]
          : [
              { label: 'Status Izin Aktif', value: summary.belum_selesai, tone: 'text-[#0E5A3E]', sub: summary.belum_selesai > 0 ? 'Sedang berjalan' : 'Tidak ada izin aktif' },
              { label: 'Total Disetujui', value: summary.disetujui, tone: 'text-[#17211C]', sub: 'Sepanjang riwayat' },
              { label: 'Izin Selesai', value: summary.terlaksana, tone: 'text-[#1E4620]', sub: 'Kembali & tuntas' },
              { label: 'Jadwal Libur Resmi', value: calendars.length, tone: 'text-[#7F5C1A]', sub: 'Ditetapkan pondok' },
            ];

  const queuePermits =
    user.role === 'pimpinan'
      ? permits.filter((p) => p.status === 'MENUNGGU_PERSETUJUAN')
      : user.role === 'admin'
        ? permits.filter((p) => ['TERVERIFIKASI', 'SUDAH_KELUAR', 'SUDAH_KEMBALI', 'SIAP_DIVERIFIKASI'].includes(p.status))
        : permits.filter((p) => !['SELESAI', 'DITOLAK'].includes(p.status));

  const queueTitle =
    user.role === 'pimpinan'
      ? 'Pengajuan Menunggu Keputusan'
      : user.role === 'admin'
        ? 'Antrean Operasional Pengasuhan'
        : user.role === 'wali'
          ? 'Perizinan Aktif Anak Anda'
          : 'Izin Kepulangan Aktif';

  const activeWaliCodes = user.role === 'wali' ? permits.filter((p) => p.status === 'SIAP_DIVERIFIKASI' && p.kode_verifikasi) : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={greeting}
        description={
          user.role === 'santri' && student_profile
            ? `NIS ${student_profile.nis} · ${student_profile.asrama}, Kamar ${student_profile.kamar} · Wali: ${student_profile.wali_nama ?? '—'}`
            : `Ringkasan administrasi perizinan dan kepulangan santri ${PESANTREN_INFO.nama}.`
        }
        actions={
          user.role === 'wali' ? (
            <button type="button" onClick={() => onNavigate('ajukan')} className={BTN_PRIMARY}>
              <FilePlus2 className="w-4 h-4" />
              Ajukan Izin Baru
            </button>
          ) : user.role === 'admin' ? (
            <>
              <button type="button" onClick={() => onNavigate('cetak-surat')} className={BTN_SECONDARY}>
                <Printer className="w-4 h-4" />
                Cetak Surat
              </button>
              <button type="button" onClick={() => onNavigate('verifikasi')} className={BTN_PRIMARY}>
                <ShieldCheck className="w-4 h-4" />
                Verifikasi Kode
              </button>
            </>
          ) : user.role === 'pimpinan' ? (
            <button type="button" onClick={() => onNavigate('laporan')} className={BTN_SECONDARY}>
              Buka Laporan
            </button>
          ) : undefined
        }
      />

      {/* Unified KPI strip */}
      <section aria-label="Ringkasan statistik" className="bg-white border border-[#E4E7E1] rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-[#ECEEE9]">
        {kpis.map((k) => (
          <div key={k.label} className="p-5 sm:p-6">
            <p className="text-[13px] text-[#526058] font-medium">{k.label}</p>
            <p className={`mt-2 text-3xl font-semibold tabular-nums tracking-tight ${k.tone}`}>{k.value}</p>
            <p className="mt-1 text-xs text-[#6A7870]">{k.sub}</p>
          </div>
        ))}
      </section>

      {/* Highlight callout for Wali with ready verification code */}
      {activeWaliCodes.length > 0 && (
        <section className="bg-[#FAF8F2] border border-[#E4DFCE] rounded-lg p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#7F5C1A]">Kode Verifikasi Siap Digunakan</p>
            <p className="mt-1 text-base font-semibold text-[#17211C]">
              {activeWaliCodes[0].student_nama} —{' '}
              <span className="font-mono text-[#0B3B2B] tracking-wider">{activeWaliCodes[0].kode_verifikasi}</span>
            </p>
            <p className="mt-1 text-xs text-[#526058]">
              Disetujui Pimpinan. Tunjukkan kode ini kepada Ustadzah Pengasuh saat menjemput pada {formatDateId(activeWaliCodes[0].tanggal_pulang)}.
            </p>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <button type="button" onClick={() => onNavigate('kode')} className={BTN_PRIMARY}>
              <KeyRound className="w-4 h-4" />
              Lihat Kode &amp; QR
            </button>
            <button type="button" onClick={() => onOpenPermit(activeWaliCodes[0].id)} className={BTN_SECONDARY}>
              Buka Detail
            </button>
          </div>
        </section>
      )}

      {/* Pending calendar ratification alert for Pimpinan */}
      {user.role === 'pimpinan' && pendingCalendars.length > 0 && (
        <section className="bg-[#FAF8F2] border border-[#E4DFCE] rounded-lg px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-[#17211C]">
            <span className="font-semibold text-[#7F5C1A]">{pendingCalendars.length} jadwal kalender kepulangan</span> menunggu pengesahan Anda ({pendingCalendars[0].judul}).
          </p>
          <button type="button" onClick={() => onNavigate('kalender')} className={BTN_SECONDARY}>
            Tinjau Kalender
          </button>
        </section>
      )}

      {/* Main 2-column split: priority table + upcoming calendar */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section className="xl:col-span-8 bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#ECEEE9] flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#17211C] font-sans">{queueTitle}</h2>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  user.role === 'pimpinan'
                    ? 'pengajuan'
                    : user.role === 'admin'
                      ? 'keluar-masuk'
                      : 'status',
                )
              }
              className="text-xs font-medium text-[#0E5A3E] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
            >
              Lihat semua
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {queuePermits.length === 0 ? (
            <EmptyState
              title="Tidak ada antrean saat ini"
              description={
                user.role === 'pimpinan'
                  ? 'Seluruh pengajuan izin yang masuk sudah Anda putuskan.'
                  : user.role === 'admin'
                    ? 'Tidak ada santri yang sedang menunggu verifikasi, keluar, atau kembali.'
                    : 'Belum ada perizinan yang sedang berjalan.'
              }
              action={
                user.role === 'wali' ? (
                  <button type="button" onClick={() => onNavigate('ajukan')} className={BTN_PRIMARY}>
                    Ajukan Izin
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEE9] text-xs font-semibold text-[#526058] bg-[#FAFBFA]">
                    <th className="py-3 pl-6 pr-4">Santri</th>
                    <th className="py-3 px-4">Alasan</th>
                    <th className="py-3 px-4">Jadwal</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 pr-6 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9] text-sm">
                  {queuePermits.slice(0, 8).map((p) => (
                    <tr key={p.id} className="hover:bg-[#F9FAF8] transition-colors">
                      <td className="py-3.5 pl-6 pr-4">
                        <p className="font-medium text-[#17211C]">{p.student_nama}</p>
                        <p className="text-xs text-[#6A7870] mt-0.5">
                          {p.student_asrama.replace('Asrama ', '')} · {p.student_kamar}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-[13px] text-[#2A352F] max-w-[200px] truncate">
                        {p.kategori_alasan}
                      </td>
                      <td className="py-3.5 px-4 text-[13px] text-[#2A352F] whitespace-nowrap tabular-nums">
                        {formatDateRange(p.tanggal_pulang, p.tanggal_rencana_kembali)}
                        {p.terlambat && (
                          <span className="block text-[11px] font-semibold text-[#B42318]">Lewat batas kembali</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        <StatusText status={p.status} short />
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenPermit(p.id)}
                          className="text-xs font-semibold text-[#0E5A3E] hover:underline whitespace-nowrap"
                        >
                          {user.role === 'pimpinan' && p.status === 'MENUNGGU_PERSETUJUAN' ? 'Periksa' : 'Detail'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Secondary recent completed list if staff has few queue items */}
          {user.role !== 'santri' && permits.length > 0 && queuePermits.length < 4 && (
            <div className="border-t border-[#ECEEE9]">
              <div className="px-6 py-3 bg-[#FAFBFA] flex items-center justify-between">
                <span className="text-xs font-semibold text-[#526058]">Aktivitas Perizinan Terbaru</span>
                <button
                  type="button"
                  onClick={() => onNavigate('riwayat')}
                  className="text-xs text-[#0E5A3E] hover:underline"
                >
                  Buka riwayat
                </button>
              </div>
              <div className="divide-y divide-[#ECEEE9]">
                {permits.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onOpenPermit(p.id)}
                    className="w-full px-6 py-3 flex items-center justify-between gap-4 text-left hover:bg-[#F9FAF8] transition-colors text-sm"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-[#17211C]">{p.student_nama}</span>
                      <span className="text-xs text-[#6A7870] ml-2">{p.kategori_alasan} · {formatDateTimeWib(p.updated_at)}</span>
                    </div>
                    <StatusText status={p.status} short withIcon={false} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Right column: Upcoming holiday calendar */}
        <section className="xl:col-span-4 bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#ECEEE9] flex items-center justify-between gap-3">
            <h2 className="text-base font-semibold text-[#17211C] font-sans inline-flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#7F5C1A]" />
              Kalender Kepulangan
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('kalender')}
              className="text-xs font-medium text-[#0E5A3E] hover:underline whitespace-nowrap"
            >
              Kelola / Lihat
            </button>
          </div>
          <div className="divide-y divide-[#ECEEE9]">
            {upcomingCalendars.length === 0 ? (
              <p className="p-6 text-sm text-[#526058]">Belum ada jadwal libur resmi yang ditetapkan.</p>
            ) : (
              upcomingCalendars.map((c) => (
                <div key={c.id} className="p-5">
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-sm font-semibold text-[#17211C] leading-snug">{c.judul}</p>
                  </div>
                  <div className="mt-1">
                    <CalendarStatusText status={c.status} className="text-xs" />
                  </div>
                  <dl className="mt-3 space-y-1 text-xs text-[#39463F] tabular-nums">
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6A7870]">Pulang</dt>
                      <dd>{formatDateRange(c.tanggal_mulai_pulang, c.tanggal_batas_pulang)}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt className="text-[#6A7870]">Wajib kembali</dt>
                      <dd className="font-semibold text-[#0B3B2B]">{formatDateId(c.tanggal_wajib_kembali, true)}</dd>
                    </div>
                  </dl>
                </div>
              ))
            )}
          </div>
          <div className="px-5 py-3.5 bg-[#FAF8F2] border-t border-[#ECEEE9] text-xs text-[#526058]">
            Libur resmi hasil rapat pondok tidak perlu diajukan sebagai izin kepulangan.
          </div>
        </section>
      </div>

      {/* Ketentuan section for Santri */}
      {user.role === 'santri' && (
        <section className="bg-white border border-[#E4E7E1] rounded-lg p-6">
          <h2 className="text-base font-semibold text-[#17211C] font-sans">Ketentuan Kepulangan Santri</h2>
          <p className="mt-1 text-xs text-[#526058]">Harap diperhatikan dan dipatuhi setiap kali melaksanakan izin kepulangan.</p>
          <ol className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3 text-sm text-[#2A352F] list-decimal pl-5">
            {KETENTUAN_KEPULANGAN.map((rule, idx) => (
              <li key={idx} className="leading-relaxed">{rule}</li>
            ))}
          </ol>
          {permits.some((p) => APPROVED_PERMIT_STATUSES.includes(p.status)) && (
            <p className="mt-4 pt-4 border-t border-[#ECEEE9] text-xs text-[#526058]">
              Pengajuan izin dan pengunduhan surat dilakukan melalui akun Wali Santri.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
