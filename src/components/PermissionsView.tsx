import React, { useEffect, useMemo, useState } from 'react';
import { Download, Lock, Printer, Search } from 'lucide-react';
import { APPROVED_PERMIT_STATUSES, REASON_CATEGORIES } from '../../shared/types';
import type { AuthUser, PermitRecord, PermitSummaryStats } from '../../shared/types';
import { apiBlob, apiFetch, ApiError, printPdfBlob, triggerBlobDownload } from '../lib/api';
import { formatDateId, formatDateRange, formatDateTimeWib } from '../lib/format';
import { LetterPreview } from './LetterPreview';
import {
  BTN_SECONDARY,
  EmptyState,
  INPUT_CLASS,
  Modal,
  PageHeader,
  StatusText,
  TableSkeleton,
} from './ui';

type ViewMode = 'pengajuan' | 'cetak-surat' | 'status' | 'riwayat';

export function PermissionsView({
  mode,
  user,
  refreshKey,
  onOpenPermit,
  onNavigateApply,
  onToast,
  onDataChanged,
}: {
  mode: ViewMode;
  user: AuthUser;
  refreshKey: number;
  onOpenPermit: (id: number) => void;
  onNavigateApply?: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
  onDataChanged: () => void;
}) {
  const [permits, setPermits] = useState<PermitRecord[]>([]);
  const [summary, setSummary] = useState<PermitSummaryStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(mode === 'pengajuan' ? 'MENUNGGU_PERSETUJUAN' : 'ALL');
  const [reasonFilter, setReasonFilter] = useState<string>('ALL');
  const [previewPermit, setPreviewPermit] = useState<PermitRecord | null>(null);
  const [busyPdfId, setBusyPdfId] = useState<number | null>(null);

  useEffect(() => {
    setStatusFilter(mode === 'pengajuan' ? 'MENUNGGU_PERSETUJUAN' : 'ALL');
    setSearch('');
    setReasonFilter('ALL');
  }, [mode]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<{ permits: PermitRecord[]; summary: PermitSummaryStats }>('/api/permissions')
      .then((res) => {
        if (!active) return;
        setPermits(res.permits);
        setSummary(res.summary);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : 'Gagal memuat data perizinan.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey, mode]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permits.filter((p) => {
      if (mode === 'cetak-surat') {
        if (!APPROVED_PERMIT_STATUSES.includes(p.status)) return false;
      }
      if (mode === 'status') {
        if (statusFilter === 'AKTIF' && ['SELESAI', 'DITOLAK'].includes(p.status)) return false;
        if (statusFilter === 'SELESAI' && p.status !== 'SELESAI') return false;
        if (statusFilter === 'DITOLAK' && p.status !== 'DITOLAK') return false;
      } else if (statusFilter !== 'ALL' && p.status !== statusFilter) {
        return false;
      }
      if (reasonFilter !== 'ALL' && p.kategori_alasan !== reasonFilter) return false;
      if (q) {
        const hay = `${p.student_nama} ${p.student_nis} ${p.wali_nama} ${p.student_asrama} ${p.nomor_surat ?? ''} ${p.kategori_alasan}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [permits, mode, statusFilter, reasonFilter, search]);

  async function handleQuickPdf(permit: PermitRecord, action: 'download' | 'print') {
    setBusyPdfId(permit.id);
    try {
      const qs = action === 'download' ? `?download=1${user.role === 'admin' ? '&print=1' : ''}` : user.role === 'admin' ? '?print=1' : '';
      const blob = await apiBlob(`/api/permissions/${permit.id}/pdf${qs}`);
      if (action === 'download') {
        triggerBlobDownload(blob, `Surat_Izin_${permit.student_nis}_${permit.id}.pdf`);
      } else {
        printPdfBlob(blob);
      }
      onDataChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal memproses surat PDF.');
    } finally {
      setBusyPdfId(null);
    }
  }

  const title =
    mode === 'pengajuan'
      ? 'Pengajuan Izin'
      : mode === 'cetak-surat'
        ? 'Cetak Surat Izin'
        : mode === 'status'
          ? 'Status Perizinan'
          : user.role === 'wali' || user.role === 'santri'
            ? 'Riwayat Izin'
            : 'Riwayat Perizinan';

  const description =
    mode === 'pengajuan'
      ? 'Periksa permohonan kepulangan beserta identitas santri dan wali, lalu putuskan setujui atau tolak.'
      : mode === 'cetak-surat'
        ? 'Pratinjau, cetak, dan unduh surat izin resmi PDF yang telah disetujui Pimpinan dan diverifikasi.'
        : mode === 'status'
          ? 'Pantau perkembangan permohonan izin anak Anda dan unduh surat izin setelah disetujui.'
          : 'Arsip lengkap seluruh pengajuan izin, keputusan pimpinan, verifikasi, serta catatan keluar dan kembali.';

  const tabs =
    mode === 'pengajuan'
      ? [
          { key: 'MENUNGGU_PERSETUJUAN', label: `Menunggu (${summary?.menunggu ?? 0})` },
          { key: 'SIAP_DIVERIFIKASI', label: `Disetujui (${summary?.siap_diverifikasi ?? 0})` },
          { key: 'DITOLAK', label: `Ditolak (${summary?.ditolak ?? 0})` },
          { key: 'ALL', label: `Semua (${summary?.total ?? 0})` },
        ]
      : mode === 'cetak-surat'
        ? [
            { key: 'ALL', label: 'Semua Disetujui' },
            { key: 'TERVERIFIKASI', label: `Siap Cetak (${summary?.terverifikasi ?? 0})` },
            { key: 'SIAP_DIVERIFIKASI', label: 'Belum Verifikasi' },
            { key: 'SUDAH_KELUAR', label: 'Sudah Keluar' },
          ]
        : mode === 'status'
          ? [
              { key: 'ALL', label: 'Semua' },
              { key: 'AKTIF', label: 'Sedang Berjalan' },
              { key: 'SELESAI', label: 'Selesai' },
              { key: 'DITOLAK', label: 'Ditolak' },
            ]
          : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title={title}
        description={description}
        actions={
          mode === 'status' && user.role === 'wali' && onNavigateApply ? (
            <button
              type="button"
              onClick={onNavigateApply}
              className="px-4 py-2 text-sm font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md transition-colors whitespace-nowrap"
            >
              Ajukan Izin Baru
            </button>
          ) : undefined
        }
      />

      {/* Summary stats strip for Riwayat */}
      {mode === 'riwayat' && summary && (
        <section className="bg-white border border-[#E4E7E1] rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y lg:divide-y-0 divide-x divide-[#ECEEE9]">
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#526058]">Total Pengajuan</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#17211C]">{summary.total}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#526058]">Disetujui</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#0E5A3E]">{summary.disetujui}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#526058]">Ditolak</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#B42318]">{summary.ditolak}</p>
          </div>
          <div className="p-4 sm:p-5">
            <p className="text-xs text-[#526058]">Terlaksana</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#1E4620]">{summary.terlaksana}</p>
          </div>
          <div className="p-4 sm:p-5 col-span-2 sm:col-span-1">
            <p className="text-xs text-[#526058]">Belum Selesai</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#9A5B00]">{summary.belum_selesai}</p>
          </div>
        </section>
      )}

      {/* Main panel */}
      <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
        {/* Filter bar */}
        <div className="p-4 sm:px-6 border-b border-[#ECEEE9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          {tabs.length > 0 ? (
            <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-md overflow-x-auto max-w-full">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setStatusFilter(t.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                    statusFilter === t.key ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058] hover:text-[#17211C]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 text-xs text-[#17211C] bg-white border border-[#D4D9D0] rounded-md"
              >
                <option value="ALL">Semua Status</option>
                <option value="MENUNGGU_PERSETUJUAN">Menunggu Persetujuan</option>
                <option value="SIAP_DIVERIFIKASI">Siap Diverifikasi</option>
                <option value="TERVERIFIKASI">Terverifikasi</option>
                <option value="SUDAH_KELUAR">Sudah Keluar</option>
                <option value="SUDAH_KEMBALI">Sudah Kembali</option>
                <option value="SELESAI">Selesai</option>
                <option value="DITOLAK">Ditolak</option>
              </select>
              <select
                aria-label="Filter kategori alasan"
                value={reasonFilter}
                onChange={(e) => setReasonFilter(e.target.value)}
                className="px-3 py-2 text-xs text-[#17211C] bg-white border border-[#D4D9D0] rounded-md"
              >
                <option value="ALL">Semua Alasan</option>
                {REASON_CATEGORIES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          )}

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#6A7870] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari santri, NIS, nomor surat..."
              className={`${INPUT_CLASS} pl-9 py-2 text-xs`}
            />
          </div>
        </div>

        {loading && <TableSkeleton rows={6} cols={mode === 'riwayat' ? 7 : 6} />}
        {error && <p className="p-6 text-sm text-[#B42318]">{error}</p>}

        {!loading && !error && filtered.length === 0 && (
          <EmptyState
            title="Tidak ada data yang cocok"
            description="Coba ubah filter status atau kata kunci pencarian Anda."
          />
        )}

        {!loading && !error && filtered.length > 0 && (
          <div className="overflow-x-auto">
            {mode === 'riwayat' ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                    <th className="py-3 pl-6 pr-3">Santri</th>
                    <th className="py-3 px-3">Tgl Pengajuan</th>
                    <th className="py-3 px-3">Alasan</th>
                    <th className="py-3 px-3">Pulang / Kembali</th>
                    <th className="py-3 px-3">Keputusan</th>
                    <th className="py-3 px-3">Verifikasi</th>
                    <th className="py-3 px-3">Keluar / Kembali</th>
                    <th className="py-3 pl-3 pr-6">Status Akhir</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9] text-[13px]">
                  {filtered.map((p) => (
                    <tr
                      key={p.id}
                      onClick={() => onOpenPermit(p.id)}
                      className="hover:bg-[#F9FAF8] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pl-6 pr-3 whitespace-nowrap">
                        <p className="font-medium text-[#17211C]">{p.student_nama}</p>
                        <p className="text-[11px] font-mono text-[#6A7870]">{p.nomor_surat ?? `NIS ${p.student_nis}`}</p>
                      </td>
                      <td className="py-3 px-3 text-xs text-[#526058] whitespace-nowrap tabular-nums">
                        {formatDateId(p.created_at, true)}
                      </td>
                      <td className="py-3 px-3 max-w-[160px] truncate text-[#2A352F]">{p.kategori_alasan}</td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs tabular-nums text-[#2A352F]">
                        {formatDateRange(p.tanggal_pulang, p.tanggal_rencana_kembali)}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs font-medium">
                        <span className={p.keputusan === 'DISETUJUI' ? 'text-[#0E5A3E]' : p.keputusan === 'DITOLAK' ? 'text-[#B42318]' : 'text-[#9A5B00]'}>
                          {p.keputusan === 'DISETUJUI' ? 'Disetujui' : p.keputusan === 'DITOLAK' ? 'Ditolak' : 'Menunggu'}
                        </span>
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-xs text-[#526058]">
                        {p.kode_terpakai ? 'Terverifikasi' : p.keputusan === 'DISETUJUI' ? 'Belum' : '—'}
                      </td>
                      <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#526058] tabular-nums">
                        <div>K: {p.waktu_keluar ? formatDateTimeWib(p.waktu_keluar).replace(' WIB', '') : '—'}</div>
                        <div>M: {p.waktu_kembali ? formatDateTimeWib(p.waktu_kembali).replace(' WIB', '') : '—'}</div>
                      </td>
                      <td className="py-3 pl-3 pr-6 whitespace-nowrap">
                        <StatusText status={p.status} short />
                        {p.terlambat && <span className="block text-[11px] text-[#B42318] font-medium">Terlambat</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                    <th className="py-3 pl-6 pr-4">Santri</th>
                    {user.role !== 'wali' && <th className="py-3 px-4">Wali Santri</th>}
                    {mode === 'cetak-surat' && <th className="py-3 px-4">Nomor Surat</th>}
                    <th className="py-3 px-4">Alasan</th>
                    <th className="py-3 px-4">Pulang – Wajib Kembali</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 pr-6 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9] text-sm">
                  {filtered.map((p) => {
                    const canPrintAdmin = p.kode_terpakai || p.status !== 'SIAP_DIVERIFIKASI';
                    const canDownload = APPROVED_PERMIT_STATUSES.includes(p.status) && (user.role !== 'admin' || canPrintAdmin);
                    return (
                      <tr key={p.id} className="hover:bg-[#F9FAF8] transition-colors">
                        <td className="py-3.5 pl-6 pr-4 whitespace-nowrap">
                          <p className="font-medium text-[#17211C]">{p.student_nama}</p>
                          <p className="text-xs text-[#6A7870]">
                            <span className="font-mono">{p.student_nis}</span> · {p.student_asrama.replace('Asrama ', '')} {p.student_kamar}
                          </p>
                        </td>
                        {user.role !== 'wali' && (
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="text-[13px] text-[#2A352F]">{p.wali_nama}</p>
                            <p className="text-xs font-mono text-[#6A7870]">{p.wali_hp ?? '—'}</p>
                          </td>
                        )}
                        {mode === 'cetak-surat' && (
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <p className="font-mono text-xs text-[#17211C]">{p.nomor_surat ?? '—'}</p>
                            <p className="text-[11px] text-[#6A7870]">{p.dicetak_pada ? `Dicetak ${formatDateId(p.dicetak_pada, true)}` : 'Belum dicetak'}</p>
                          </td>
                        )}
                        <td className="py-3.5 px-4 text-[13px] text-[#2A352F] max-w-[200px]">
                          <p className="truncate">{p.kategori_alasan}</p>
                          {p.lampiran_file && <span className="text-[11px] text-[#0E5A3E]">Ada lampiran</span>}
                        </td>
                        <td className="py-3.5 px-4 text-[13px] text-[#2A352F] whitespace-nowrap tabular-nums">
                          {formatDateRange(p.tanggal_pulang, p.tanggal_rencana_kembali)}
                          <span className="block text-[11px] text-[#6A7870]">Batas {p.batas_jam_kembali} WIB</span>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <StatusText status={p.status} />
                        </td>
                        <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-2">
                            {mode === 'cetak-surat' ? (
                              canPrintAdmin ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => setPreviewPermit(p)}
                                    className="px-2.5 py-1.5 text-xs font-medium text-[#17211C] bg-white border border-[#D4D9D0] hover:bg-[#F3F5F2] rounded-md"
                                  >
                                    Pratinjau
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyPdfId === p.id}
                                    onClick={() => handleQuickPdf(p, 'print')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md disabled:opacity-60"
                                  >
                                    <Printer className="w-3.5 h-3.5" />
                                    Cetak
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyPdfId === p.id}
                                    onClick={() => handleQuickPdf(p, 'download')}
                                    aria-label="Unduh PDF"
                                    className="p-1.5 text-[#39463F] hover:text-[#0B3B2B] hover:bg-[#EEF2EC] rounded-md"
                                  >
                                    <Download className="w-4 h-4" />
                                  </button>
                                </>
                              ) : (
                                <span className="text-xs text-[#6A7870]">Verifikasi kode dahulu</span>
                              )
                            ) : (
                              <>
                                {mode === 'status' && canDownload && (
                                  <button
                                    type="button"
                                    disabled={busyPdfId === p.id}
                                    onClick={() => handleQuickPdf(p, 'download')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#0E5A3E] hover:bg-[#EEF5F1] rounded-md"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    PDF
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => onOpenPermit(p.id)}
                                  className="px-3 py-1.5 text-xs font-semibold text-[#0E5A3E] hover:bg-[#EEF5F1] rounded-md"
                                >
                                  {user.role === 'pimpinan' && p.status === 'MENUNGGU_PERSETUJUAN' ? 'Periksa & Putuskan' : 'Detail'}
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}

        {mode === 'riwayat' && (
          <div className="px-6 py-3.5 bg-[#FAF8F2] border-t border-[#ECEEE9] flex items-center gap-2 text-xs text-[#526058]">
            <Lock className="w-3.5 h-3.5 text-[#7F5C1A] shrink-0" />
            <span>Riwayat perizinan tersimpan secara permanen dan tidak dapat dihapus untuk menjaga akuntabilitas arsip pondok.</span>
          </div>
        )}
      </section>

      <Modal
        open={previewPermit !== null}
        onClose={() => setPreviewPermit(null)}
        title="Pratinjau Surat Izin Resmi"
        subtitle={previewPermit ? `${previewPermit.student_nama} · ${previewPermit.nomor_surat ?? ''}` : ''}
        maxWidth="max-w-4xl"
      >
        {previewPermit && (
          <LetterPreview
            permit={previewPermit}
            userRole={user.role}
            onPrinted={onDataChanged}
            onError={(msg) => onToast('error', msg)}
          />
        )}
        <div className="mt-5 flex justify-end">
          <button type="button" onClick={() => setPreviewPermit(null)} className={BTN_SECONDARY}>
            Tutup
          </button>
        </div>
      </Modal>
    </div>
  );
}
