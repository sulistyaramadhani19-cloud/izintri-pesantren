import React, { useEffect, useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { PermitRecord } from '../../shared/types';
import { apiBlob, apiFetch, ApiError, triggerBlobDownload } from '../lib/api';
import { formatDateId, formatDateTimeWib } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, EmptyState, PageHeader, StatusText } from './ui';

function CodeCard({
  permit,
  onOpenPermit,
  onToast,
}: {
  permit: PermitRecord;
  onOpenPermit: (id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    apiFetch<{ qr_data_url: string }>(`/api/permissions/${permit.id}/qr`)
      .then((d) => setQrUrl(d.qr_data_url))
      .catch(() => setQrUrl(null));
  }, [permit.id]);

  async function handleCopy() {
    if (!permit.kode_verifikasi) return;
    try {
      await navigator.clipboard.writeText(permit.kode_verifikasi);
      setCopied(true);
      onToast('info', 'Kode verifikasi disalin.');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      onToast('info', `Kode: ${permit.kode_verifikasi}`);
    }
  }

  async function handleDownload() {
    setDownloading(true);
    try {
      const blob = await apiBlob(`/api/permissions/${permit.id}/pdf?download=1`);
      triggerBlobDownload(blob, `Surat_Izin_${permit.student_nis}_${permit.id}.pdf`);
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mengunduh PDF.');
    } finally {
      setDownloading(false);
    }
  }

  const isActive = permit.status === 'SIAP_DIVERIFIKASI' && !permit.kode_terpakai && !permit.kode_kedaluwarsa;

  return (
    <article className={`bg-white border rounded-lg p-6 flex flex-col md:flex-row md:items-center justify-between gap-6 ${isActive ? 'border-[#BFD7C9]' : 'border-[#E4E7E1]'}`}>
      <div className="flex items-start gap-5">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={`Kode QR ${permit.kode_verifikasi}`}
            className="w-24 h-24 sm:w-28 sm:h-28 border border-[#E4E7E1] rounded-md p-1 bg-white shrink-0"
          />
        ) : (
          <div className="w-24 h-24 sm:w-28 sm:h-28 bg-[#F4F6F2] rounded-md shrink-0" />
        )}
        <div className="min-w-0">
          <p className="text-base font-semibold text-[#17211C]">{permit.student_nama}</p>
          <p className="text-xs text-[#526058] mt-0.5">
            {permit.nomor_surat} · {permit.student_asrama}, {permit.student_kamar}
          </p>
          <p className="mt-3 font-mono text-2xl sm:text-[26px] font-bold tracking-widest text-[#0B3B2B] tabular-nums">
            {permit.kode_verifikasi}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#526058]">
            <StatusText status={permit.status} className="text-xs" />
            <span aria-hidden="true">·</span>
            <span>
              {permit.kode_terpakai
                ? `Dipakai pada ${formatDateTimeWib(permit.verifikasi_pada)}`
                : permit.kode_kedaluwarsa
                  ? 'Masa berlaku habis'
                  : `Berlaku hingga ${formatDateTimeWib(permit.kode_expired_at)}`}
            </span>
          </div>
          <p className="mt-1 text-xs text-[#6A7870] tabular-nums">
            Jadwal: {formatDateId(permit.tanggal_pulang, true)} – wajib kembali {formatDateId(permit.tanggal_rencana_kembali, true)} ({permit.batas_jam_kembali} WIB)
          </p>
        </div>
      </div>

      <div className="flex flex-wrap md:flex-col gap-2 shrink-0">
        {isActive && (
          <button type="button" onClick={handleCopy} className={BTN_PRIMARY}>
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Tersalin' : 'Salin Kode'}</span>
          </button>
        )}
        <button type="button" onClick={handleDownload} disabled={downloading} className={BTN_SECONDARY}>
          <Download className="w-4 h-4" />
          <span>{downloading ? 'Mengunduh...' : 'Unduh Surat PDF'}</span>
        </button>
        <button
          type="button"
          onClick={() => onOpenPermit(permit.id)}
          className="text-xs font-medium text-[#0E5A3E] hover:underline py-1.5 text-center"
        >
          Lihat Detail
        </button>
      </div>
    </article>
  );
}

export function WaliCodeView({
  refreshKey,
  onOpenPermit,
  onToast,
}: {
  refreshKey: number;
  onOpenPermit: (id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [permits, setPermits] = useState<PermitRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ permits: PermitRecord[] }>('/api/permissions')
      .then((res) => setPermits(res.permits.filter((p) => Boolean(p.kode_verifikasi))))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const activeCodes = permits.filter((p) => p.status === 'SIAP_DIVERIFIKASI');
  const pastCodes = permits.filter((p) => p.status !== 'SIAP_DIVERIFIKASI');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Kode Verifikasi"
        description="Tunjukkan kode verifikasi aktif kepada Ustadzah Pengasuh saat menjemput santri di pondok. Setiap kode bersifat unik, memiliki masa berlaku, dan hanya berlaku satu kali."
      />

      {loading ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg p-10 text-center text-sm text-[#526058]">
          Memuat kode verifikasi...
        </div>
      ) : permits.length === 0 ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg">
          <EmptyState
            title="Belum ada kode verifikasi"
            description="Kode verifikasi akan diterbitkan secara otomatis setelah Pimpinan Pondok menyetujui pengajuan izin Anda."
          />
        </div>
      ) : (
        <div className="space-y-6">
          {activeCodes.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#0B3B2B] font-sans">Kode Aktif (Siap Diverifikasi)</h2>
              {activeCodes.map((p) => (
                <CodeCard key={p.id} permit={p} onOpenPermit={onOpenPermit} onToast={onToast} />
              ))}
            </div>
          )}

          {pastCodes.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold text-[#526058] font-sans">Riwayat Kode Terpakai</h2>
              {pastCodes.map((p) => (
                <CodeCard key={p.id} permit={p} onOpenPermit={onOpenPermit} onToast={onToast} />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
