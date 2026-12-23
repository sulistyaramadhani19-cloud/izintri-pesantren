import React, { useEffect, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { APPROVED_PERMIT_STATUSES, PESANTREN_INFO } from '../../shared/types';
import type { PermitRecord, UserRole } from '../../shared/types';
import { apiBlob, apiFetch, printPdfBlob, triggerBlobDownload } from '../lib/api';
import { formatDateId, formatDateTimeWib } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, CrestLogo, PimpinanSignatureSvg } from './ui';

export function LetterPreview({
  permit,
  userRole,
  onPrinted,
  onError,
}: {
  permit: PermitRecord;
  userRole: UserRole;
  onPrinted?: () => void;
  onError?: (msg: string) => void;
}) {
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<'download' | 'print' | null>(null);
  const isApproved = APPROVED_PERMIT_STATUSES.includes(permit.status) && permit.keputusan === 'DISETUJUI';

  useEffect(() => {
    if (!isApproved || !permit.kode_verifikasi) {
      setQrUrl(null);
      return;
    }
    let active = true;
    apiFetch<{ qr_data_url: string }>(`/api/permissions/${permit.id}/qr`)
      .then((d) => {
        if (active) setQrUrl(d.qr_data_url);
      })
      .catch(() => {
        if (active) setQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [permit.id, permit.kode_verifikasi, isApproved]);

  if (!isApproved) {
    return (
      <div className="p-8 bg-[#FAF8F2] border border-[#E4E7E1] rounded-lg text-center">
        <p className="text-sm font-semibold text-[#17211C]">Surat Izin Belum Diterbitkan</p>
        <p className="mt-1 text-xs text-[#526058] max-w-md mx-auto">
          Surat izin resmi beserta nomor surat dan tanda tangan elektronik internal Pimpinan hanya tersedia setelah permohonan disetujui.
        </p>
      </div>
    );
  }

  async function handleDownload() {
    setBusy('download');
    try {
      const blob = await apiBlob(`/api/permissions/${permit.id}/pdf?download=1${userRole === 'admin' ? '&print=1' : ''}`);
      triggerBlobDownload(blob, `Surat_Izin_${permit.student_nis}_${permit.id}.pdf`);
      onPrinted?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Gagal mengunduh PDF.');
    } finally {
      setBusy(null);
    }
  }

  async function handlePrint() {
    setBusy('print');
    try {
      const blob = await apiBlob(`/api/permissions/${permit.id}/pdf${userRole === 'admin' ? '?print=1' : ''}`);
      printPdfBlob(blob);
      onPrinted?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'Gagal menyiapkan cetak surat.');
    } finally {
      setBusy(null);
    }
  }

  const fullReason =
    permit.kategori_alasan === 'Lainnya' && permit.alasan_lainnya
      ? `Lainnya — ${permit.alasan_lainnya}`
      : permit.kategori_alasan;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#526058]">
          Pratinjau surat resmi format A4. Tanda tangan elektronik Pimpinan tampil atas persetujuan sistem.
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={handlePrint} disabled={busy !== null} className={BTN_SECONDARY}>
            <Printer className="w-4 h-4" />
            <span>{busy === 'print' ? 'Menyiapkan...' : 'Cetak Surat'}</span>
          </button>
          <button type="button" onClick={handleDownload} disabled={busy !== null} className={BTN_PRIMARY}>
            <Download className="w-4 h-4" />
            <span>{busy === 'download' ? 'Mengunduh...' : 'Unduh PDF Resmi'}</span>
          </button>
        </div>
      </div>

      {/* Formal A4 paper preview */}
      <div className="bg-white border border-[#D4D9D0] rounded-sm p-6 sm:p-10 text-[#1A1F1C] max-w-[760px] mx-auto shadow-sm font-serif">
        {/* Kop Pondok */}
        <div className="flex items-center gap-4 pb-3 border-b-2 border-[#0B3B2B]">
          <CrestLogo className="w-16 h-16 shrink-0" />
          <div className="flex-1 text-center pr-2 sm:pr-12">
            <p className="text-[11px] font-bold tracking-wider text-[#7F5C1A]">{PESANTREN_INFO.yayasan}</p>
            <p className="text-base sm:text-xl font-bold text-[#0B3B2B] leading-tight mt-0.5">{PESANTREN_INFO.nama}</p>
            <p className="text-[11px] sm:text-xs text-[#2E3732] mt-1">{PESANTREN_INFO.alamat}</p>
            <p className="text-[10.5px] sm:text-[11px] text-[#526058]">{PESANTREN_INFO.kontak}</p>
          </div>
        </div>
        <div className="h-[2px] border-b border-[#A67C2E]" />

        {/* Title */}
        <div className="text-center mt-6">
          <h3 className="text-base sm:text-lg font-bold tracking-wide underline underline-offset-4">
            SURAT IZIN KEPULANGAN SANTRI
          </h3>
          <p className="text-xs sm:text-sm text-[#4A554F] mt-1">
            Nomor: <span className="font-mono text-xs">{permit.nomor_surat}</span>
          </p>
        </div>

        <p className="mt-6 text-xs sm:text-sm italic">Assalamu&apos;alaikum warahmatullahi wabarakatuh,</p>
        <p className="mt-2 text-xs sm:text-sm leading-relaxed text-justify">
          Yang bertanda tangan di bawah ini, Pimpinan Pondok Pesantren Al-Munawwarah Jombang, berdasarkan permohonan resmi dari wali santri yang telah diperiksa dan disetujui melalui sistem administrasi IZINTRI, dengan ini memberikan izin kepulangan kepada santri berikut:
        </p>

        <div className="mt-5 space-y-4 text-xs sm:text-[13.5px]">
          <div>
            <p className="font-bold text-[#0B3B2B] mb-1.5">A. Identitas Santri &amp; Wali</p>
            <dl className="grid grid-cols-[140px_12px_1fr] sm:grid-cols-[175px_12px_1fr] gap-y-1 pl-2">
              <dt className="text-[#4A554F]">Nama Lengkap Santri</dt><dd>:</dd><dd className="font-bold">{permit.student_nama}</dd>
              <dt className="text-[#4A554F]">Nomor Induk (NIS)</dt><dd>:</dd><dd className="font-mono text-xs">{permit.student_nis}</dd>
              <dt className="text-[#4A554F]">Asrama / Kamar</dt><dd>:</dd><dd>{permit.student_asrama} — Kamar {permit.student_kamar}</dd>
              <dt className="text-[#4A554F]">Nama Wali Santri</dt><dd>:</dd><dd>{permit.wali_nama}{permit.hubungan_wali ? ` (${permit.hubungan_wali})` : ''}</dd>
              <dt className="text-[#4A554F]">Nomor Telepon Wali</dt><dd>:</dd><dd>{permit.wali_hp ?? '—'}</dd>
            </dl>
          </div>

          <div>
            <p className="font-bold text-[#0B3B2B] mb-1.5">B. Rincian Izin Kepulangan</p>
            <dl className="grid grid-cols-[140px_12px_1fr] sm:grid-cols-[175px_12px_1fr] gap-y-1 pl-2">
              <dt className="text-[#4A554F]">Keperluan / Alasan</dt><dd>:</dd><dd className="font-bold">{fullReason}</dd>
              {permit.keterangan && (
                <>
                  <dt className="text-[#4A554F]">Keterangan</dt><dd>:</dd><dd>{permit.keterangan}</dd>
                </>
              )}
              <dt className="text-[#4A554F]">Tanggal Pulang</dt><dd>:</dd><dd>{formatDateId(permit.tanggal_pulang)}</dd>
              <dt className="text-[#4A554F]">Batas Wajib Kembali</dt><dd>:</dd><dd className="font-bold">{formatDateId(permit.tanggal_rencana_kembali)}, pukul {permit.batas_jam_kembali} WIB</dd>
            </dl>
          </div>
        </div>

        {/* Code strip */}
        <div className="mt-5 p-3.5 bg-[#FAF8F2] border border-[#E0DDD2] flex items-center gap-4">
          {qrUrl && (
            <img src={qrUrl} alt="Kode QR verifikasi surat izin" className="w-16 h-16 bg-white p-0.5 border border-[#E4E7E1] shrink-0" />
          )}
          <div className="min-w-0 font-sans">
            <p className="text-[11px] font-semibold text-[#7F5C1A]">Kode Verifikasi Keabsahan</p>
            <p className="font-mono text-lg font-bold tracking-wider text-[#0B3B2B] tabular-nums">{permit.kode_verifikasi}</p>
            <p className="text-[11px] text-[#526058]">
              {permit.kode_terpakai
                ? `Terverifikasi oleh ${permit.verifikator_nama ?? 'Ustadzah Pengasuh'} · ${formatDateTimeWib(permit.verifikasi_pada)}`
                : `Berlaku hingga ${formatDateTimeWib(permit.kode_expired_at)} · Satu kali pakai`}
            </p>
          </div>
        </div>

        <p className="mt-5 text-xs sm:text-[13px] italic leading-relaxed">
          Demikian surat izin kepulangan ini dibuat untuk dipergunakan sebagaimana mestinya. Surat wajib dibawa kembali saat santri tiba di pondok. Wassalamu&apos;alaikum warahmatullahi wabarakatuh.
        </p>

        {/* Signature columns */}
        <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-8 text-xs sm:text-[13px]">
          <div>
            <p>Telah diverifikasi oleh,</p>
            <p className="font-bold">Ustadzah Pengasuh / Verifikator</p>
            <div className="mt-2 h-16 w-48 border border-dashed border-[#C7CCC4] flex items-center justify-center text-[11px] italic text-[#7B8780]">
              Tanda tangan manual &amp; stempel
            </div>
            <p className="mt-2 font-bold border-t border-[#1A1F1C] pt-1 w-48">
              {permit.verifikator_nama ?? '........................................'}
            </p>
            <p className="text-[11px] text-[#526058]">
              {permit.verifikasi_pada ? `Tanggal: ${formatDateId(permit.verifikasi_pada, true)}` : 'Tanggal: ............................'}
            </p>
          </div>

          <div className="sm:pl-8">
            <p>{PESANTREN_INFO.kota}, {formatDateId(permit.disetujui_pada ?? permit.updated_at)}</p>
            <p className="font-bold">Pimpinan Pondok Pesantren</p>
            <div className="mt-1">
              <PimpinanSignatureSvg className="w-40 h-14" />
              <p className="text-[10.5px] italic text-[#0E5A3E] font-sans leading-tight">
                Tanda tangan elektronik internal
              </p>
              <p className="text-[10px] text-[#526058] font-sans">
                Disetujui: {formatDateTimeWib(permit.disetujui_pada)}
              </p>
            </div>
            <p className="mt-1.5 font-bold border-t border-[#1A1F1C] pt-1 w-56">
              {permit.pimpinan_nama ?? 'Hj. Dr. Sulistya, M.Pd'}
            </p>
            <p className="text-[10.5px] text-[#526058] font-sans">
              Digunakan atas persetujuan sistem IZINTRI
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
