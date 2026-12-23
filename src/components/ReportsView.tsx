import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { REASON_CATEGORIES, ROLE_LABELS } from '../../shared/types';
import type { ActivityLogRecord, ReportData, UserRole } from '../../shared/types';
import { apiBlob, apiFetch, ApiError, triggerBlobDownload } from '../lib/api';
import { formatDateId, formatDateRange, formatDateTimeWib } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, EmptyState, PageHeader, StatusText, TableSkeleton } from './ui';

export function ReportsView({
  refreshKey,
  onOpenPermit,
  onToast,
}: {
  refreshKey: number;
  onOpenPermit: (id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<'rekap' | 'aktivitas'>('rekap');
  const [report, setReport] = useState<ReportData | null>(null);
  const [logs, setLogs] = useState<ActivityLogRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('ALL');
  const [kategori, setKategori] = useState('ALL');
  const [asrama, setAsrama] = useState('ALL');

  const queryString = new URLSearchParams(
    Object.entries({ from, to, status, kategori, asrama }).filter(([, v]) => v && v !== 'ALL'),
  ).toString();

  useEffect(() => {
    let active = true;
    setLoading(true);
    if (tab === 'rekap') {
      apiFetch<ReportData>(`/api/reports${queryString ? `?${queryString}` : ''}`)
        .then((d) => {
          if (active) setReport(d);
        })
        .catch((err) => onToast('error', err instanceof ApiError ? err.message : 'Gagal memuat laporan.'))
        .finally(() => {
          if (active) setLoading(false);
        });
    } else {
      apiFetch<{ logs: ActivityLogRecord[] }>('/api/activity-logs?limit=120')
        .then((d) => {
          if (active) setLogs(d.logs);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [tab, queryString, refreshKey]);

  async function handleExport(kind: 'csv' | 'pdf') {
    setExporting(kind);
    try {
      const blob = await apiBlob(`/api/reports/${kind}${queryString ? `?${queryString}` : ''}`);
      triggerBlobDownload(blob, kind === 'csv' ? 'Laporan_Perizinan_IZINTRI.csv' : 'Laporan_Perizinan_IZINTRI.pdf');
      onToast('success', `Laporan ${kind.toUpperCase()} berhasil diunduh.`);
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mengunduh laporan.');
    } finally {
      setExporting(null);
    }
  }

  const maxReason = Math.max(1, ...(report?.by_reason.map((r) => r.jumlah) ?? [1]));
  const maxMonth = Math.max(1, ...(report?.by_month.map((m) => m.total) ?? [1]));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Laporan & Log Aktivitas"
        description="Rekapitulasi statistik perizinan santri untuk evaluasi Pimpinan Pondok, lengkap dengan ekspor CSV, PDF, dan jejak audit sistem."
        actions={
          tab === 'rekap' ? (
            <>
              <button type="button" onClick={() => handleExport('csv')} disabled={exporting !== null} className={BTN_SECONDARY}>
                <FileSpreadsheet className="w-4 h-4" />
                {exporting === 'csv' ? 'Menyiapkan...' : 'Unduh CSV'}
              </button>
              <button type="button" onClick={() => handleExport('pdf')} disabled={exporting !== null} className={BTN_PRIMARY}>
                <FileText className="w-4 h-4" />
                {exporting === 'pdf' ? 'Menyiapkan...' : 'Unduh Laporan PDF'}
              </button>
            </>
          ) : undefined
        }
      />

      <div className="flex items-center gap-1 p-1 bg-[#E9ECE6] rounded-md w-fit">
        <button
          type="button"
          onClick={() => setTab('rekap')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${tab === 'rekap' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'}`}
        >
          Rekapitulasi Perizinan
        </button>
        <button
          type="button"
          onClick={() => setTab('aktivitas')}
          className={`px-3.5 py-1.5 text-xs font-medium rounded whitespace-nowrap ${tab === 'aktivitas' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'}`}
        >
          Riwayat Aktivitas Sistem
        </button>
      </div>

      {tab === 'rekap' ? (
        <>
          {/* Filter panel */}
          <section className="bg-white border border-[#E4E7E1] rounded-lg p-4 sm:px-6 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="r-from" className="block text-[11px] font-medium text-[#526058] mb-1">Dari Tanggal Pulang</label>
              <input id="r-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="px-3 py-1.5 text-xs border border-[#D4D9D0] rounded-md bg-white" />
            </div>
            <div>
              <label htmlFor="r-to" className="block text-[11px] font-medium text-[#526058] mb-1">Sampai Tanggal</label>
              <input id="r-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="px-3 py-1.5 text-xs border border-[#D4D9D0] rounded-md bg-white" />
            </div>
            <div>
              <label htmlFor="r-status" className="block text-[11px] font-medium text-[#526058] mb-1">Status</label>
              <select id="r-status" value={status} onChange={(e) => setStatus(e.target.value)} className="px-3 py-1.5 text-xs border border-[#D4D9D0] rounded-md bg-white">
                <option value="ALL">Semua</option>
                <option value="MENUNGGU_PERSETUJUAN">Menunggu</option>
                <option value="SIAP_DIVERIFIKASI">Siap Diverifikasi</option>
                <option value="TERVERIFIKASI">Terverifikasi</option>
                <option value="SUDAH_KELUAR">Sudah Keluar</option>
                <option value="SUDAH_KEMBALI">Sudah Kembali</option>
                <option value="SELESAI">Selesai</option>
                <option value="DITOLAK">Ditolak</option>
              </select>
            </div>
            <div>
              <label htmlFor="r-kat" className="block text-[11px] font-medium text-[#526058] mb-1">Alasan</label>
              <select id="r-kat" value={kategori} onChange={(e) => setKategori(e.target.value)} className="px-3 py-1.5 text-xs border border-[#D4D9D0] rounded-md bg-white">
                <option value="ALL">Semua</option>
                {REASON_CATEGORIES.map((r) => <option key={r} value={r}>{r}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="r-asrama" className="block text-[11px] font-medium text-[#526058] mb-1">Asrama</label>
              <select id="r-asrama" value={asrama} onChange={(e) => setAsrama(e.target.value)} className="px-3 py-1.5 text-xs border border-[#D4D9D0] rounded-md bg-white">
                <option value="ALL">Semua</option>
                <option value="Asrama Khadijah">Asrama Khadijah</option>
                <option value="Asrama Aisyah">Asrama Aisyah</option>
                <option value="Asrama Fatimah">Asrama Fatimah</option>
                <option value="Asrama Hafshah">Asrama Hafshah</option>
              </select>
            </div>
            {(from || to || status !== 'ALL' || kategori !== 'ALL' || asrama !== 'ALL') && (
              <button
                type="button"
                onClick={() => {
                  setFrom('');
                  setTo('');
                  setStatus('ALL');
                  setKategori('ALL');
                  setAsrama('ALL');
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#0E5A3E] hover:underline"
              >
                Reset Filter
              </button>
            )}
          </section>

          {loading || !report ? (
            <div className="bg-white border border-[#E4E7E1] rounded-lg"><TableSkeleton rows={5} cols={5} /></div>
          ) : (
            <>
              {/* KPI strip */}
              <section className="bg-white border border-[#E4E7E1] rounded-lg grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y lg:divide-y-0 divide-x divide-[#ECEEE9]">
                {[
                  ['Total', report.summary.total, 'text-[#17211C]'],
                  ['Disetujui', report.summary.disetujui, 'text-[#0E5A3E]'],
                  ['Ditolak', report.summary.ditolak, 'text-[#B42318]'],
                  ['Terlaksana', report.summary.terlaksana, 'text-[#1E4620]'],
                  ['Belum Selesai', report.summary.belum_selesai, 'text-[#9A5B00]'],
                  ['Terlambat', report.summary.terlambat, report.summary.terlambat > 0 ? 'text-[#B42318]' : 'text-[#526058]'],
                ].map(([label, val, tone]) => (
                  <div key={String(label)} className="p-4 sm:p-5">
                    <p className="text-xs text-[#526058]">{label}</p>
                    <p className={`mt-1.5 text-2xl font-semibold tabular-nums ${tone}`}>{val}</p>
                  </div>
                ))}
              </section>

              {/* Breakdowns */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <section className="bg-white border border-[#E4E7E1] rounded-lg p-6">
                  <h2 className="text-sm font-semibold text-[#17211C] font-sans mb-4">Sebaran Kategori Alasan</h2>
                  {report.by_reason.length === 0 ? (
                    <p className="text-xs text-[#6A7870]">Belum ada data pada filter ini.</p>
                  ) : (
                    <div className="space-y-3">
                      {report.by_reason.map((item) => (
                        <div key={item.kategori} className="space-y-1">
                          <div className="flex justify-between text-xs">
                            <span className="text-[#2A352F]">{item.kategori}</span>
                            <span className="font-mono font-semibold tabular-nums text-[#0B3B2B]">{item.jumlah}</span>
                          </div>
                          <div className="h-2 bg-[#EEF1EC] rounded-xs overflow-hidden">
                            <div className="h-full bg-[#0E5A3E]" style={{ width: `${(item.jumlah / maxReason) * 100}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                <section className="bg-white border border-[#E4E7E1] rounded-lg p-6">
                  <h2 className="text-sm font-semibold text-[#17211C] font-sans mb-4">Volume Per Bulan &amp; Per Asrama</h2>
                  <div className="space-y-3 mb-6">
                    {report.by_month.map((m) => (
                      <div key={m.bulan} className="space-y-1">
                        <div className="flex justify-between text-xs tabular-nums">
                          <span className="text-[#2A352F] font-medium">{m.label}</span>
                          <span className="text-[#526058]">{m.total} total · {m.disetujui} disetujui · {m.ditolak} ditolak</span>
                        </div>
                        <div className="h-2 bg-[#EEF1EC] rounded-xs overflow-hidden">
                          <div className="h-full bg-[#A67C2E]" style={{ width: `${(m.total / maxMonth) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                  <table className="w-full text-xs border-t border-[#ECEEE9]">
                    <thead>
                      <tr className="text-[#526058] border-b border-[#ECEEE9]">
                        <th className="py-2 text-left font-semibold">Asrama</th>
                        <th className="py-2 text-right font-semibold">Total</th>
                        <th className="py-2 text-right font-semibold">Selesai</th>
                        <th className="py-2 text-right font-semibold">Ditolak</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#ECEEE9] tabular-nums">
                      {report.by_asrama.map((a) => (
                        <tr key={a.asrama}>
                          <td className="py-2 text-[#17211C]">{a.asrama}</td>
                          <td className="py-2 text-right font-semibold">{a.jumlah}</td>
                          <td className="py-2 text-right text-[#0E5A3E]">{a.selesai}</td>
                          <td className="py-2 text-right text-[#B42318]">{a.ditolak}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </section>
              </div>

              {/* Detail rows */}
              <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
                <div className="px-6 py-4 border-b border-[#ECEEE9] flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-[#17211C] font-sans">Rincian Data ({report.rows.length})</h2>
                  <button type="button" onClick={() => handleExport('csv')} className="text-xs font-medium text-[#0E5A3E] hover:underline inline-flex items-center gap-1">
                    <Download className="w-3.5 h-3.5" />
                    Ekspor tabel
                  </button>
                </div>
                {report.rows.length === 0 ? (
                  <EmptyState title="Tidak ada data" description="Tidak ditemukan pengajuan izin sesuai filter yang dipilih." />
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-[#FAFBFA] border-b border-[#ECEEE9] text-[#526058]">
                          <th className="py-3 pl-6 pr-3 font-semibold">No. Surat</th>
                          <th className="py-3 px-3 font-semibold">Santri</th>
                          <th className="py-3 px-3 font-semibold">Alasan</th>
                          <th className="py-3 px-3 font-semibold">Pulang – Kembali</th>
                          <th className="py-3 px-3 font-semibold">Pengaju / Pemutus</th>
                          <th className="py-3 pl-3 pr-6 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#ECEEE9]">
                        {report.rows.map((r) => (
                          <tr key={r.id} onClick={() => onOpenPermit(r.id)} className="hover:bg-[#F9FAF8] cursor-pointer">
                            <td className="py-3 pl-6 pr-3 font-mono text-[#526058] whitespace-nowrap">{r.nomor_surat ?? '—'}</td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span className="font-medium text-[#17211C]">{r.student_nama}</span>
                              <span className="block text-[11px] text-[#6A7870]">{r.student_asrama.replace('Asrama ', '')} {r.student_kamar}</span>
                            </td>
                            <td className="py-3 px-3">{r.kategori_alasan}</td>
                            <td className="py-3 px-3 whitespace-nowrap tabular-nums">{formatDateRange(r.tanggal_pulang, r.tanggal_rencana_kembali)}</td>
                            <td className="py-3 px-3 whitespace-nowrap text-[#526058]">
                              <div>{r.wali_nama}</div>
                              <div className="text-[11px]">{r.disetujui_pada ? formatDateId(r.disetujui_pada, true) : 'Menunggu'}</div>
                            </td>
                            <td className="py-3 pl-3 pr-6 whitespace-nowrap"><StatusText status={r.status} short className="text-xs" /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      ) : (
        <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
          {loading ? (
            <TableSkeleton rows={8} cols={4} />
          ) : logs.length === 0 ? (
            <EmptyState title="Belum ada aktivitas tercatat" description="Seluruh tindakan penting di sistem akan terekam otomatis di sini." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFBFA] border-b border-[#ECEEE9] text-[#526058]">
                    <th className="py-3 pl-6 pr-4 font-semibold">Waktu (WIB)</th>
                    <th className="py-3 px-4 font-semibold">Pengguna</th>
                    <th className="py-3 px-4 font-semibold">Aksi</th>
                    <th className="py-3 pl-4 pr-6 font-semibold">Ringkasan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9]">
                  {logs.map((l) => (
                    <tr key={l.id} className="hover:bg-[#F9FAF8]">
                      <td className="py-3 pl-6 pr-4 whitespace-nowrap tabular-nums text-[#526058]">{formatDateTimeWib(l.created_at)}</td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="font-medium text-[#17211C]">{l.user_nama}</span>
                        <span className="block text-[11px] text-[#6A7870]">
                          {ROLE_LABELS[l.user_role as UserRole] ?? l.user_role}
                        </span>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap font-mono text-[11px] text-[#0B3B2B]">{l.aksi}</td>
                      <td className="py-3 pl-4 pr-6 text-[#2A352F]">{l.ringkasan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
