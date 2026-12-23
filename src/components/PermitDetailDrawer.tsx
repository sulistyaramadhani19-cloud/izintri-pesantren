import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  Paperclip,
  Printer,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { APPROVED_PERMIT_STATUSES } from '../../shared/types';
import type { AuthUser, PermitRecord } from '../../shared/types';
import { apiBlob, apiFetch, ApiError, triggerBlobDownload } from '../lib/api';
import { formatDateId, formatDateTimeWib, PERMIT_STATUS_META } from '../lib/format';
import { LetterPreview } from './LetterPreview';
import {
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  ConfirmDialog,
  INPUT_CLASS,
  LABEL_CLASS,
  StatusText,
} from './ui';

export function PermitDetailDrawer({
  permitId,
  user,
  onClose,
  onUpdated,
  onToast,
  onGoToVerify,
}: {
  permitId: number | null;
  user: AuthUser;
  onClose: () => void;
  onUpdated: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
  onGoToVerify?: () => void;
}) {
  const [permit, setPermit] = useState<PermitRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<'detail' | 'surat'>('detail');

  // Pimpinan actions
  const [confirmApprove, setConfirmApprove] = useState(false);
  const [showRejectBox, setShowRejectBox] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [actionBusy, setActionBusy] = useState(false);

  // Admin gate actions
  const [penjemput, setPenjemput] = useState('');
  const [catatanKeluar, setCatatanKeluar] = useState('');
  const [suratDiperiksa, setSuratDiperiksa] = useState(false);
  const [selesaikanLangsung, setSelesaikanLangsung] = useState(true);
  const [catatanKembali, setCatatanKembali] = useState('');

  // Attachment preview
  const [attachmentUrl, setAttachmentUrl] = useState<string | null>(null);
  const [loadingAttachment, setLoadingAttachment] = useState(false);

  async function loadPermit(id: number) {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ permit: PermitRecord }>(`/api/permissions/${id}`);
      setPermit(data.permit);
      setPenjemput(data.permit.wali_nama ? `${data.permit.wali_nama}${data.permit.hubungan_wali ? ` (${data.permit.hubungan_wali})` : ''}` : '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal memuat detail perizinan.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    setTab('detail');
    setShowRejectBox(false);
    setRejectReason('');
    setCatatanKeluar('');
    setCatatanKembali('');
    setSuratDiperiksa(false);
    setSelesaikanLangsung(true);
    setAttachmentUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    if (permitId) {
      loadPermit(permitId);
    } else {
      setPermit(null);
    }
  }, [permitId]);

  useEffect(() => {
    if (!permitId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmApprove) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [permitId, confirmApprove, onClose]);

  if (!permitId) return null;

  const isApproved = permit ? APPROVED_PERMIT_STATUSES.includes(permit.status) && permit.keputusan === 'DISETUJUI' : false;

  async function handleApprove() {
    if (!permit) return;
    setActionBusy(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(`/api/permissions/${permit.id}/decision`, {
        method: 'POST',
        body: { keputusan: 'DISETUJUI' },
      });
      setPermit(res.permit);
      setConfirmApprove(false);
      onToast('success', res.message);
      onUpdated();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyetujui izin.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleReject(e: React.FormEvent) {
    e.preventDefault();
    if (!permit) return;
    if (rejectReason.trim().length < 10) {
      onToast('error', 'Alasan penolakan wajib diisi minimal 10 karakter.');
      return;
    }
    setActionBusy(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(`/api/permissions/${permit.id}/decision`, {
        method: 'POST',
        body: { keputusan: 'DITOLAK', alasan_penolakan: rejectReason.trim() },
      });
      setPermit(res.permit);
      setShowRejectBox(false);
      setRejectReason('');
      onToast('success', res.message);
      onUpdated();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menolak izin.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!permit) return;
    setActionBusy(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(`/api/permissions/${permit.id}/checkout`, {
        method: 'POST',
        body: { penjemput: penjemput.trim(), catatan_keluar: catatanKeluar.trim() },
      });
      setPermit(res.permit);
      onToast('success', res.message);
      onUpdated();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mencatat keluar.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleCheckin(e: React.FormEvent) {
    e.preventDefault();
    if (!permit) return;
    setActionBusy(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(`/api/permissions/${permit.id}/checkin`, {
        method: 'POST',
        body: {
          surat_diperiksa: suratDiperiksa,
          selesaikan_langsung: suratDiperiksa && selesaikanLangsung,
          catatan_kembali: catatanKembali.trim(),
        },
      });
      setPermit(res.permit);
      onToast('success', res.message);
      onUpdated();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mencatat kembali.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleComplete(e: React.FormEvent) {
    e.preventDefault();
    if (!permit) return;
    if (!suratDiperiksa) {
      onToast('error', 'Centang konfirmasi pemeriksaan surat izin fisik terlebih dahulu.');
      return;
    }
    setActionBusy(true);
    try {
      const res = await apiFetch<{ permit: PermitRecord; message: string }>(`/api/permissions/${permit.id}/complete`, {
        method: 'POST',
        body: { surat_diperiksa: true, catatan_kembali: catatanKembali.trim() || undefined },
      });
      setPermit(res.permit);
      onToast('success', res.message);
      onUpdated();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyelesaikan perizinan.');
    } finally {
      setActionBusy(false);
    }
  }

  async function handleDownloadAttachment() {
    if (!permit?.lampiran_file) return;
    setLoadingAttachment(true);
    try {
      const blob = await apiBlob(`/api/attachments/${permit.lampiran_file}`);
      if (permit.lampiran_mime?.startsWith('image/')) {
        const url = URL.createObjectURL(blob);
        setAttachmentUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return url;
        });
      } else {
        triggerBlobDownload(blob, permit.lampiran_nama ?? permit.lampiran_file);
      }
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal membuka lampiran.');
    } finally {
      setLoadingAttachment(false);
    }
  }

  const timeline = permit
    ? [
        { label: 'Pengajuan dikirim', done: true, detail: `${permit.wali_nama} · ${formatDateTimeWib(permit.created_at)}` },
        {
          label: permit.keputusan === 'DITOLAK' ? 'Ditolak Pimpinan' : 'Keputusan Pimpinan',
          done: permit.keputusan !== 'MENUNGGU',
          detail: permit.disetujui_pada ? `${permit.pimpinan_nama ?? 'Pimpinan'} · ${formatDateTimeWib(permit.disetujui_pada)}` : 'Menunggu pemeriksaan',
        },
        ...(permit.keputusan !== 'DITOLAK'
          ? [
              {
                label: 'Verifikasi kode & cetak surat',
                done: Boolean(permit.verifikasi_pada),
                detail: permit.verifikasi_pada ? `${permit.verifikator_nama ?? 'Ustadzah'} · ${formatDateTimeWib(permit.verifikasi_pada)}` : 'Menunggu kedatangan wali',
              },
              {
                label: 'Santri keluar pondok',
                done: Boolean(permit.waktu_keluar),
                detail: permit.waktu_keluar ? `${permit.penjemput ?? ''} · ${formatDateTimeWib(permit.waktu_keluar)}` : 'Belum tercatat',
              },
              {
                label: 'Santri kembali ke pondok',
                done: Boolean(permit.waktu_kembali),
                detail: permit.waktu_kembali ? `${formatDateTimeWib(permit.waktu_kembali)}${permit.terlambat ? ' (Terlambat)' : ''}` : 'Belum kembali',
              },
              {
                label: 'Selesai',
                done: permit.status === 'SELESAI',
                detail: permit.selesai_pada ? `Surat diperiksa · ${formatDateTimeWib(permit.selesai_pada)}` : 'Menunggu penyelesaian',
              },
            ]
          : []),
      ]
    : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#071E16]/45" role="dialog" aria-modal="true" aria-label="Detail perizinan">
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 w-full max-w-3xl bg-white h-full flex flex-col border-l border-[#E4E7E1] shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-[#ECEEE9] flex items-start justify-between gap-4 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[#17211C] truncate">
              {permit ? permit.student_nama : 'Detail Perizinan'}
            </h2>
            {permit && (
              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#526058]">
                <span className="font-mono">NIS {permit.student_nis}</span>
                <span aria-hidden="true">·</span>
                <span>{permit.student_asrama} / {permit.student_kamar}</span>
                {permit.nomor_surat && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono">{permit.nomor_surat}</span>
                  </>
                )}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel"
            className="p-2 -mr-2 text-[#526058] hover:text-[#17211C] hover:bg-[#F3F5F2] rounded-md shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-tabs */}
        {permit && isApproved && user.role !== 'santri' && (user.role !== 'admin' || permit.kode_terpakai) && (
          <div className="px-6 pt-3 border-b border-[#ECEEE9] flex items-center gap-6 shrink-0">
            <button
              type="button"
              onClick={() => setTab('detail')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === 'detail' ? 'border-[#0E5A3E] text-[#0B3B2B]' : 'border-transparent text-[#526058] hover:text-[#17211C]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <FileText className="w-4 h-4" />
                Rincian &amp; Tindakan
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTab('surat')}
              className={`pb-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${
                tab === 'surat' ? 'border-[#0E5A3E] text-[#0B3B2B]' : 'border-transparent text-[#526058] hover:text-[#17211C]'
              }`}
            >
              <span className="inline-flex items-center gap-1.5">
                <Printer className="w-4 h-4" />
                Surat Izin Resmi (PDF)
              </span>
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6">
          {loading && <p className="text-sm text-[#526058] py-10 text-center">Memuat data perizinan...</p>}
          {error && <p className="text-sm text-[#B42318] bg-[#FEF3F2] p-4 rounded-md border border-[#F6D3D0]">{error}</p>}
          {!loading && permit && tab === 'surat' && (
            <LetterPreview
              permit={permit}
              userRole={user.role}
              onPrinted={() => {
                loadPermit(permit.id);
                onUpdated();
              }}
              onError={(msg) => onToast('error', msg)}
            />
          )}
          {!loading && permit && tab === 'detail' && (
            <div className="space-y-7">
              {/* Status banner */}
              <div className={`p-4 rounded-md ${PERMIT_STATUS_META[permit.status].surfaceClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusText status={permit.status} />
                  {permit.terlambat && (
                    <span className="text-xs font-semibold text-[#B42318]">Melewati batas wajib kembali</span>
                  )}
                </div>
                <p className="mt-1 text-xs text-[#39463F]">{PERMIT_STATUS_META[permit.status].description}</p>
                {permit.status === 'DITOLAK' && permit.alasan_penolakan && (
                  <div className="mt-3 pt-3 border-t border-[#E8C5C2] text-sm text-[#7A271A]">
                    <span className="font-semibold block text-xs mb-0.5">Alasan Penolakan Pimpinan:</span>
                    {permit.alasan_penolakan}
                  </div>
                )}
              </div>

              {/* Role action area */}
              {user.role === 'pimpinan' && permit.status === 'MENUNGGU_PERSETUJUAN' && (
                <div className="p-5 bg-[#FAF8F2] border border-[#E4DFCE] rounded-md space-y-4">
                  <div>
                    <h3 className="text-sm font-semibold text-[#17211C]">Keputusan Pimpinan Pondok</h3>
                    <p className="text-xs text-[#526058] mt-0.5">
                      Menyetujui akan menerbitkan nomor surat, kode verifikasi unik sekali pakai, dan membubuhkan tanda tangan elektronik internal Anda pada surat izin.
                    </p>
                  </div>
                  {!showRejectBox ? (
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button type="button" onClick={() => setConfirmApprove(true)} className={BTN_PRIMARY}>
                        <CheckCircle2 className="w-4 h-4" />
                        Setujui Izin
                      </button>
                      <button type="button" onClick={() => setShowRejectBox(true)} className={BTN_DANGER}>
                        <XCircle className="w-4 h-4" />
                        Tolak Izin
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleReject} className="space-y-3">
                      <div>
                        <label htmlFor="reject-reason" className={LABEL_CLASS}>
                          Alasan Penolakan (wajib diisi)
                        </label>
                        <textarea
                          id="reject-reason"
                          rows={3}
                          required
                          minLength={10}
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="Tuliskan alasan penolakan secara jelas agar dapat dipahami oleh wali santri..."
                          className={INPUT_CLASS}
                        />
                      </div>
                      <div className="flex items-center gap-2.5">
                        <button type="submit" disabled={actionBusy} className={BTN_DANGER}>
                          {actionBusy ? 'Menyimpan...' : 'Konfirmasi Penolakan'}
                        </button>
                        <button type="button" onClick={() => setShowRejectBox(false)} className={BTN_SECONDARY}>
                          Batal
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {user.role === 'admin' && permit.status === 'MENUNGGU_PERSETUJUAN' && (
                <div className="p-4 bg-[#FAF8F2] border border-[#E4DFCE] rounded-md text-xs text-[#526058]">
                  Pengajuan ini masih menunggu keputusan Pimpinan Pondok. Admin/Ustadzah hanya dapat memverifikasi setelah Pimpinan menyetujui izin.
                </div>
              )}

              {user.role === 'admin' && permit.status === 'SIAP_DIVERIFIKASI' && onGoToVerify && (
                <div className="p-4 bg-[#EEF5F1] border border-[#C9E0D3] rounded-md flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#0B3B2B]">
                    <p className="font-semibold">Menunggu kedatangan wali santri</p>
                    <p className="mt-0.5">Masukkan kode verifikasi yang dibawa wali melalui halaman Verifikasi Kode.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onGoToVerify();
                    }}
                    className={BTN_PRIMARY}
                  >
                    <ShieldCheck className="w-4 h-4" />
                    Buka Verifikasi Kode
                  </button>
                </div>
              )}

              {user.role === 'admin' && permit.status === 'TERVERIFIKASI' && (
                <form onSubmit={handleCheckout} className="p-5 bg-[#FAF8F2] border border-[#E4DFCE] rounded-md space-y-4">
                  <h3 className="text-sm font-semibold text-[#17211C]">Catat Santri Keluar Pondok</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label htmlFor="checkout-penjemput" className={LABEL_CLASS}>Nama Penjemput</label>
                      <input
                        id="checkout-penjemput"
                        type="text"
                        required
                        value={penjemput}
                        onChange={(e) => setPenjemput(e.target.value)}
                        className={INPUT_CLASS}
                      />
                    </div>
                    <div>
                      <label htmlFor="checkout-note" className={LABEL_CLASS}>Catatan Keluar (opsional)</label>
                      <input
                        id="checkout-note"
                        type="text"
                        value={catatanKeluar}
                        onChange={(e) => setCatatanKeluar(e.target.value)}
                        placeholder="Contoh: Surat telah ditandatangani"
                        className={INPUT_CLASS}
                      />
                    </div>
                  </div>
                  <button type="submit" disabled={actionBusy} className={BTN_PRIMARY}>
                    {actionBusy ? 'Mencatat...' : 'Catat Waktu Keluar Sekarang'}
                  </button>
                </form>
              )}

              {user.role === 'admin' && permit.status === 'SUDAH_KELUAR' && (
                <form onSubmit={handleCheckin} className="p-5 bg-[#FAF8F2] border border-[#E4DFCE] rounded-md space-y-4">
                  <h3 className="text-sm font-semibold text-[#17211C]">Catat Santri Kembali ke Pondok</h3>
                  <div className="space-y-2.5">
                    <label className="flex items-start gap-2.5 text-sm text-[#17211C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={suratDiperiksa}
                        onChange={(e) => setSuratDiperiksa(e.target.checked)}
                        className="mt-1 w-4 h-4 accent-[#0E5A3E]"
                      />
                      <span>Surat izin kepulangan fisik sudah diperiksa dan diterima kembali.</span>
                    </label>
                    {suratDiperiksa && (
                      <label className="flex items-start gap-2.5 text-sm text-[#17211C] cursor-pointer pl-6">
                        <input
                          type="checkbox"
                          checked={selesaikanLangsung}
                          onChange={(e) => setSelesaikanLangsung(e.target.checked)}
                          className="mt-1 w-4 h-4 accent-[#0E5A3E]"
                        />
                        <span>Langsung ubah status akhir menjadi Selesai.</span>
                      </label>
                    )}
                  </div>
                  <div>
                    <label htmlFor="checkin-note" className={LABEL_CLASS}>Catatan Kepulangan (opsional)</label>
                    <input
                      id="checkin-note"
                      type="text"
                      value={catatanKembali}
                      onChange={(e) => setCatatanKembali(e.target.value)}
                      placeholder="Contoh: Kondisi sehat, kembali tepat waktu"
                      className={INPUT_CLASS}
                    />
                  </div>
                  <button type="submit" disabled={actionBusy} className={BTN_PRIMARY}>
                    {actionBusy ? 'Mencatat...' : suratDiperiksa && selesaikanLangsung ? 'Catat Kembali & Selesaikan' : 'Catat Sudah Kembali'}
                  </button>
                </form>
              )}

              {user.role === 'admin' && permit.status === 'SUDAH_KEMBALI' && (
                <form onSubmit={handleComplete} className="p-5 bg-[#FAF8F2] border border-[#E4DFCE] rounded-md space-y-4">
                  <h3 className="text-sm font-semibold text-[#17211C]">Selesaikan Perizinan</h3>
                  <label className="flex items-start gap-2.5 text-sm text-[#17211C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={suratDiperiksa}
                      onChange={(e) => setSuratDiperiksa(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[#0E5A3E]"
                    />
                    <span>Saya memastikan surat izin fisik telah diperiksa dan santri sudah kembali ke asrama.</span>
                  </label>
                  <div>
                    <label htmlFor="complete-note" className={LABEL_CLASS}>Catatan Tambahan (opsional)</label>
                    <input
                      id="complete-note"
                      type="text"
                      value={catatanKembali}
                      onChange={(e) => setCatatanKembali(e.target.value)}
                      placeholder={permit.catatan_kembali ?? 'Catatan pemeriksaan surat'}
                      className={INPUT_CLASS}
                    />
                  </div>
                  <button type="submit" disabled={actionBusy} className={BTN_PRIMARY}>
                    {actionBusy ? 'Menyimpan...' : 'Tandai Selesai'}
                  </button>
                </form>
              )}

              {/* Identity & Permit fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-1 border-t border-[#ECEEE9]">
                <div>
                  <h3 className="text-xs font-semibold text-[#526058] mt-4 mb-2.5">Identitas Santri &amp; Wali</h3>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Nama Santri</dt><dd className="font-medium text-right">{permit.student_nama}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Nomor Induk</dt><dd className="font-mono text-xs text-right">{permit.student_nis}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Asrama / Kamar</dt><dd className="text-right">{permit.student_asrama}, {permit.student_kamar}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Nama Wali</dt><dd className="text-right">{permit.wali_nama}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Telepon Wali</dt><dd className="font-mono text-xs text-right">{permit.wali_hp ?? '—'}</dd></div>
                  </dl>
                </div>

                <div>
                  <h3 className="text-xs font-semibold text-[#526058] mt-4 mb-2.5">Rincian Izin</h3>
                  <dl className="space-y-2 text-sm">
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Kategori Alasan</dt><dd className="font-medium text-right">{permit.kategori_alasan}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Tanggal Pulang</dt><dd className="tabular-nums text-right">{formatDateId(permit.tanggal_pulang)}</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Wajib Kembali</dt><dd className="tabular-nums font-medium text-right">{formatDateId(permit.tanggal_rencana_kembali)} ({permit.batas_jam_kembali} WIB)</dd></div>
                    <div className="flex justify-between gap-4"><dt className="text-[#526058]">Nomor Surat</dt><dd className="font-mono text-xs text-right">{permit.nomor_surat ?? '—'}</dd></div>
                    {user.role !== 'admin' && permit.kode_verifikasi && (
                      <div className="flex justify-between gap-4"><dt className="text-[#526058]">Kode Verifikasi</dt><dd className="font-mono font-semibold text-[#0B3B2B] text-right">{permit.kode_verifikasi}</dd></div>
                    )}
                    {user.role === 'admin' && permit.keputusan === 'DISETUJUI' && (
                      <div className="flex justify-between gap-4"><dt className="text-[#526058]">Status Kode</dt><dd className="text-right">{permit.kode_terpakai ? `Terpakai (${permit.kode_verifikasi ?? '—'})` : permit.kode_kedaluwarsa ? 'Kedaluwarsa' : 'Aktif (menunggu wali)'}</dd></div>
                    )}
                  </dl>
                </div>
              </div>

              {(permit.alasan_lainnya || permit.keterangan) && (
                <div className="pt-4 border-t border-[#ECEEE9] space-y-2 text-sm">
                  {permit.alasan_lainnya && (
                    <div>
                      <span className="text-xs font-semibold text-[#526058] block">Penjelasan Alasan Lainnya</span>
                      <p className="mt-0.5 text-[#17211C]">{permit.alasan_lainnya}</p>
                    </div>
                  )}
                  {permit.keterangan && (
                    <div>
                      <span className="text-xs font-semibold text-[#526058] block">Keterangan Tambahan</span>
                      <p className="mt-0.5 text-[#17211C] leading-relaxed">{permit.keterangan}</p>
                    </div>
                  )}
                </div>
              )}

              {/* Attachment */}
              {permit.lampiran_file && (
                <div className="pt-4 border-t border-[#ECEEE9]">
                  <span className="text-xs font-semibold text-[#526058] block mb-2">Lampiran Pendukung</span>
                  <button
                    type="button"
                    onClick={handleDownloadAttachment}
                    disabled={loadingAttachment}
                    className={BTN_SECONDARY}
                  >
                    <Paperclip className="w-4 h-4" />
                    <span className="truncate max-w-xs">{permit.lampiran_nama ?? 'Unduh Lampiran'}</span>
                    <Download className="w-3.5 h-3.5" />
                  </button>
                  {attachmentUrl && (
                    <div className="mt-3">
                      <img src={attachmentUrl} alt="Lampiran pendukung izin" className="max-h-72 rounded-md border border-[#E4E7E1] object-contain" />
                    </div>
                  )}
                </div>
              )}

              {/* Timeline */}
              <div className="pt-4 border-t border-[#ECEEE9]">
                <h3 className="text-xs font-semibold text-[#526058] mb-3">Riwayat Tahapan</h3>
                <ol className="space-y-3">
                  {timeline.map((step, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm">
                      <span
                        className={`mt-1 w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-mono shrink-0 ${
                          step.done ? 'bg-[#0E5A3E] text-white' : 'bg-[#ECEEE9] text-[#6A7870]'
                        }`}
                      >
                        {i + 1}
                      </span>
                      <div className="min-w-0">
                        <p className={`font-medium ${step.done ? 'text-[#17211C]' : 'text-[#6A7870]'}`}>{step.label}</p>
                        <p className="text-xs text-[#526058] mt-0.5 tabular-nums">{step.detail}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmApprove}
        onClose={() => setConfirmApprove(false)}
        onConfirm={handleApprove}
        loading={actionBusy}
        title="Setujui Permohonan Izin?"
        message={
          permit
            ? `Anda akan menyetujui izin kepulangan ${permit.student_nama} pada ${formatDateId(permit.tanggal_pulang, true)} – ${formatDateId(permit.tanggal_rencana_kembali, true)}. Sistem akan menerbitkan nomor surat, kode verifikasi unik, dan tanda tangan elektronik internal Anda pada surat izin.`
            : ''
        }
        confirmLabel="Ya, Setujui Izin"
      />
    </div>
  );
}
