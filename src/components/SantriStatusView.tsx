import React, { useEffect, useState } from 'react';
import { ACTIVE_PERMIT_STATUSES, KETENTUAN_KEPULANGAN } from '../../shared/types';
import type { PermitRecord } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { formatDateId, formatDateTimeWib, PERMIT_STATUS_META } from '../lib/format';
import { EmptyState, PageHeader, StatusText } from './ui';

export function SantriStatusView({
  refreshKey,
  onOpenPermit,
}: {
  refreshKey: number;
  onOpenPermit: (id: number) => void;
}) {
  const [permits, setPermits] = useState<PermitRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ permits: PermitRecord[] }>('/api/permissions')
      .then((res) => setPermits(res.permits))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const activePermit = permits.find((p) => ACTIVE_PERMIT_STATUSES.includes(p.status)) ?? null;
  const latestRejected = !activePermit ? permits.find((p) => p.status === 'DITOLAK') ?? null : null;

  const steps = activePermit
    ? [
        { label: 'Diajukan Wali', done: true, time: formatDateTimeWib(activePermit.created_at) },
        { label: 'Disetujui Pimpinan', done: activePermit.keputusan === 'DISETUJUI', time: formatDateTimeWib(activePermit.disetujui_pada) },
        { label: 'Diverifikasi Ustadzah', done: activePermit.kode_terpakai, time: formatDateTimeWib(activePermit.verifikasi_pada) },
        { label: 'Keluar Pondok', done: Boolean(activePermit.waktu_keluar), time: formatDateTimeWib(activePermit.waktu_keluar) },
        { label: 'Kembali & Selesai', done: activePermit.status === 'SELESAI', time: formatDateTimeWib(activePermit.selesai_pada) },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Status Izin Saya"
        description="Pantau perkembangan izin kepulangan, batas wajib kembali, serta ketentuan yang berlaku. Pengajuan izin dilakukan oleh wali santri."
      />

      {loading ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg p-10 text-center text-sm text-[#526058]">
          Memuat status izin...
        </div>
      ) : activePermit ? (
        <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8 space-y-6">
          <div className={`p-4 rounded-md ${PERMIT_STATUS_META[activePermit.status].surfaceClass}`}>
            <StatusText status={activePermit.status} />
            <p className="mt-1 text-sm text-[#2A352F]">{PERMIT_STATUS_META[activePermit.status].description}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 py-2">
            <div>
              <p className="text-xs text-[#6A7870]">Alasan Izin</p>
              <p className="mt-1 text-sm font-semibold text-[#17211C]">{activePermit.kategori_alasan}</p>
              {activePermit.keterangan && <p className="mt-0.5 text-xs text-[#526058]">{activePermit.keterangan}</p>}
            </div>
            <div>
              <p className="text-xs text-[#6A7870]">Tanggal Pulang</p>
              <p className="mt-1 text-sm font-semibold text-[#17211C] tabular-nums">{formatDateId(activePermit.tanggal_pulang)}</p>
              <p className="mt-0.5 text-xs text-[#526058]">Wali: {activePermit.wali_nama}</p>
            </div>
            <div>
              <p className="text-xs text-[#6A7870]">Batas Wajib Kembali</p>
              <p className={`mt-1 text-sm font-semibold tabular-nums ${activePermit.terlambat ? 'text-[#B42318]' : 'text-[#0B3B2B]'}`}>
                {formatDateId(activePermit.tanggal_rencana_kembali)}, {activePermit.batas_jam_kembali} WIB
              </p>
              {activePermit.terlambat && <p className="mt-0.5 text-xs font-semibold text-[#B42318]">Melewati batas waktu</p>}
            </div>
          </div>

          <div className="pt-5 border-t border-[#ECEEE9]">
            <h2 className="text-sm font-semibold text-[#17211C] font-sans mb-4">Tahapan Proses Izin</h2>
            <ol className="grid grid-cols-1 sm:grid-cols-5 gap-4">
              {steps.map((st, idx) => (
                <li key={idx} className="space-y-1.5">
                  <div className={`h-1.5 rounded-sm ${st.done ? 'bg-[#0E5A3E]' : 'bg-[#E4E7E1]'}`} />
                  <p className={`text-xs font-semibold ${st.done ? 'text-[#0B3B2B]' : 'text-[#6A7870]'}`}>
                    {idx + 1}. {st.label}
                  </p>
                  <p className="text-[11px] text-[#6A7870] tabular-nums">{st.done ? st.time : 'Menunggu'}</p>
                </li>
              ))}
            </ol>
          </div>

          <div className="pt-4 border-t border-[#ECEEE9] flex items-center justify-between gap-3">
            <p className="text-xs text-[#6A7870]">
              Nomor surat: <span className="font-mono text-[#17211C]">{activePermit.nomor_surat ?? 'Belum terbit'}</span>
            </p>
            <button type="button" onClick={() => onOpenPermit(activePermit.id)} className="text-xs font-semibold text-[#0E5A3E] hover:underline">
              Lihat Rincian Lengkap
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-white border border-[#E4E7E1] rounded-lg">
          <EmptyState
            title="Tidak ada izin kepulangan yang sedang aktif"
            description="Jika Anda memerlukan izin pulang di luar libur resmi, mintalah wali santri untuk mengajukan permohonan melalui akun Wali Santri di IZINTRI."
          />
          {latestRejected && (
            <div className="mx-6 mb-6 p-4 bg-[#FEF3F2] border border-[#F6D3D0] rounded-md text-xs text-[#7A271A]">
              <p className="font-semibold">Catatan pengajuan terakhir ({formatDateId(latestRejected.tanggal_pulang, true)} — Ditolak):</p>
              <p className="mt-1">{latestRejected.alasan_penolakan}</p>
            </div>
          )}
        </section>
      )}

      <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8">
        <h2 className="text-base font-semibold text-[#17211C] font-sans">Ketentuan Kepulangan Santri</h2>
        <ol className="mt-4 space-y-2.5 text-sm text-[#2A352F] list-decimal pl-5 leading-relaxed">
          {KETENTUAN_KEPULANGAN.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ol>
      </section>
    </div>
  );
}
