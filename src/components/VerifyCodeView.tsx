import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Printer, ShieldCheck, XCircle } from 'lucide-react';
import type { PermitRecord } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateId, formatDateTimeWib } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, INPUT_CLASS, LABEL_CLASS, PageHeader, StatusText } from './ui';

interface LookupResult {
  state: 'VALID' | 'NOT_FOUND' | 'ALREADY_USED' | 'EXPIRED' | 'WRONG_STATUS';
  valid: boolean;
  message: string;
  permit: PermitRecord | null;
}

export function VerifyCodeView({
  onVerified,
  onOpenPermit,
  onToast,
}: {
  onVerified: () => void;
  onOpenPermit: (id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [kode, setKode] = useState('');
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [matched, setMatched] = useState(false);
  const [result, setResult] = useState<LookupResult | null>(null);
  const [verifiedPermit, setVerifiedPermit] = useState<PermitRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demoMode, setDemoMode] = useState(false);

  useEffect(() => {
    apiFetch<{ demo_mode: boolean }>('/api/auth/config')
      .then((c) => setDemoMode(Boolean(c.demo_mode)))
      .catch(() => setDemoMode(false));
  }, []);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setVerifiedPermit(null);
    setMatched(false);
    const cleaned = kode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setError('Masukkan kode verifikasi yang ditunjukkan wali santri.');
      return;
    }
    setChecking(true);
    try {
      const data = await apiFetch<LookupResult>('/api/permissions/verify-code', {
        method: 'POST',
        body: { kode: cleaned },
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memeriksa kode verifikasi.');
    } finally {
      setChecking(false);
    }
  }

  async function handleConfirm() {
    if (!result?.permit || !result.valid) return;
    if (!matched) {
      setError('Centang pernyataan bahwa identitas santri dan wali telah dicocokkan.');
      return;
    }
    setError(null);
    setConfirming(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(
        `/api/permissions/${result.permit.id}/confirm-verify`,
        {
          method: 'POST',
          body: { kode: kode.trim().toUpperCase(), identitas_cocok: true },
        },
      );
      setVerifiedPermit(res.permit);
      setResult(null);
      setKode('');
      setMatched(false);
      onToast('success', res.message);
      onVerified();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengonfirmasi verifikasi.');
    } finally {
      setConfirming(false);
    }
  }

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Verifikasi Kode Izin"
        description="Masukkan kode verifikasi unik yang diserahkan wali santri saat tiba di kantor pengasuhan. Setiap kode hanya dapat digunakan satu kali."
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8">
        <form onSubmit={handleLookup} className="space-y-4">
          <div>
            <label htmlFor="verify-code-input" className={LABEL_CLASS}>Kode Verifikasi</label>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                id="verify-code-input"
                type="text"
                autoComplete="off"
                value={kode}
                onChange={(e) => setKode(e.target.value.toUpperCase())}
                placeholder="IZN-2612-7K4M"
                className={`${INPUT_CLASS} font-mono text-lg tracking-widest uppercase py-3`}
              />
              <button type="submit" disabled={checking} className={`${BTN_PRIMARY} px-6 py-3`}>
                <ShieldCheck className="w-4 h-4" />
                <span>{checking ? 'Memeriksa...' : 'Periksa Kode'}</span>
              </button>
            </div>
            {demoMode && (
              <p className="mt-2 text-xs text-[#6A7870]">
                Untuk uji coba simulasi, Anda dapat mencoba kode aktif <span className="font-mono text-[#0B3B2B]">IZN-2612-7K4M</span> (Aisyah Rahmawati) atau kode terpakai <span className="font-mono text-[#526058]">IZN-2612-3R9P</span>.
              </p>
            )}
          </div>

          {error && (
            <p className="text-sm text-[#B42318] bg-[#FEF3F2] px-4 py-3 rounded-md border border-[#F6D3D0]">
              {error}
            </p>
          )}
        </form>

        {/* Lookup result */}
        {result && (
          <div className="mt-6 pt-6 border-t border-[#ECEEE9] space-y-5">
            <div
              className={`p-4 rounded-md flex items-start gap-3 ${
                result.valid
                  ? 'bg-[#EEF5F1] text-[#0B3B2B]'
                  : result.state === 'ALREADY_USED' || result.state === 'EXPIRED'
                    ? 'bg-[#FDF6E9] text-[#7F4A00]'
                    : 'bg-[#FEF3F2] text-[#7A271A]'
              }`}
            >
              {result.valid ? (
                <CheckCircle2 className="w-5 h-5 mt-0.5 shrink-0" />
              ) : result.state === 'NOT_FOUND' ? (
                <XCircle className="w-5 h-5 mt-0.5 shrink-0" />
              ) : (
                <AlertCircle className="w-5 h-5 mt-0.5 shrink-0" />
              )}
              <div>
                <p className="text-sm font-semibold">
                  {result.valid
                    ? 'Kode Valid & Siap Diverifikasi'
                    : result.state === 'ALREADY_USED'
                      ? 'Kode Sudah Pernah Digunakan'
                      : result.state === 'EXPIRED'
                        ? 'Kode Kedaluwarsa'
                        : result.state === 'NOT_FOUND'
                          ? 'Kode Tidak Ditemukan'
                          : 'Status Izin Tidak Sesuai'}
                </p>
                <p className="text-xs mt-0.5 opacity-90">{result.message}</p>
              </div>
            </div>

            {result.permit && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#17211C]">Cocokkan Identitas Santri &amp; Wali</h3>
                  <StatusText status={result.permit.status} />
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm bg-[#FAF8F2] p-5 rounded-md border border-[#E4DFCE]">
                  <div>
                    <dt className="text-xs text-[#6A7870]">Nama Santri</dt>
                    <dd className="font-semibold text-[#17211C] mt-0.5">{result.permit.student_nama}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Nomor Induk / Kamar</dt>
                    <dd className="mt-0.5">
                      <span className="font-mono text-xs">{result.permit.student_nis}</span> · {result.permit.student_asrama}, {result.permit.student_kamar}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Nama Wali</dt>
                    <dd className="font-medium mt-0.5">{result.permit.wali_nama}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Telepon Wali</dt>
                    <dd className="font-mono text-xs mt-0.5">{result.permit.wali_hp ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Alasan Izin</dt>
                    <dd className="mt-0.5">{result.permit.kategori_alasan}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Pulang – Wajib Kembali</dt>
                    <dd className="tabular-nums mt-0.5">
                      {formatDateId(result.permit.tanggal_pulang, true)} – {formatDateId(result.permit.tanggal_rencana_kembali, true)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Nomor Surat</dt>
                    <dd className="font-mono text-xs mt-0.5">{result.permit.nomor_surat ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Disetujui Oleh</dt>
                    <dd className="text-xs mt-0.5">
                      {result.permit.pimpinan_nama ?? '—'} · {formatDateTimeWib(result.permit.disetujui_pada)}
                    </dd>
                  </div>
                </dl>

                {result.valid && (
                  <div className="space-y-4 pt-2">
                    <label className="flex items-start gap-2.5 text-sm text-[#17211C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={matched}
                        onChange={(e) => setMatched(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[#0E5A3E]"
                      />
                      <span>
                        Saya telah mencocokkan identitas santri dan wali yang hadir secara langsung di kantor pengasuhan. Setelah dikonfirmasi, kode akan ditandai terpakai.
                      </span>
                    </label>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        disabled={!matched || confirming}
                        onClick={handleConfirm}
                        className={BTN_PRIMARY}
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{confirming ? 'Memverifikasi...' : 'Konfirmasi Verifikasi & Tandai Terpakai'}</span>
                      </button>
                      <button type="button" onClick={() => setResult(null)} className={BTN_SECONDARY}>
                        Batal
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Success state */}
        {verifiedPermit && (
          <div className="mt-6 pt-6 border-t border-[#ECEEE9] bg-[#EEF5F1] p-5 rounded-md space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-[#0E5A3E] mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-semibold text-[#0B3B2B]">
                  Verifikasi Berhasil — {verifiedPermit.student_nama}
                </p>
                <p className="text-xs text-[#2B493B] mt-0.5">
                  Kode <span className="font-mono">{verifiedPermit.kode_verifikasi}</span> telah ditandai terpakai. Langkah berikutnya: cetak surat izin, bubuhkan tanda tangan manual, lalu catat waktu keluar santri.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 pl-8">
              <button type="button" onClick={() => onOpenPermit(verifiedPermit.id)} className={BTN_PRIMARY}>
                <Printer className="w-4 h-4" />
                Buka &amp; Cetak Surat Izin
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
