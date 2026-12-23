import React, { useEffect, useMemo, useState } from 'react';
import { CheckCheck, LogIn, LogOut, Search } from 'lucide-react';
import type { PermitRecord } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateId, formatDateTimeWib } from '../lib/format';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  EmptyState,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PageHeader,
  StatusText,
  TableSkeleton,
} from './ui';

type GateTab = 'TERVERIFIKASI' | 'SUDAH_KELUAR' | 'SUDAH_KEMBALI' | 'SELESAI';

export function GateLogView({
  refreshKey,
  onChanged,
  onOpenPermit,
  onToast,
}: {
  refreshKey: number;
  onChanged: () => void;
  onOpenPermit: (id: number) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [permits, setPermits] = useState<PermitRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<GateTab>('SUDAH_KELUAR');
  const [search, setSearch] = useState('');

  // Active modal action
  const [activeAction, setActiveAction] = useState<{ permit: PermitRecord; kind: 'checkout' | 'checkin' | 'complete' } | null>(null);
  const [penjemput, setPenjemput] = useState('');
  const [catatan, setCatatan] = useState('');
  const [suratDiperiksa, setSuratDiperiksa] = useState(false);
  const [selesaiLangsung, setSelesaiLangsung] = useState(true);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<{ permits: PermitRecord[] }>('/api/permissions')
      .then((res) => {
        if (active) setPermits(res.permits);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const counts = useMemo(
    () => ({
      TERVERIFIKASI: permits.filter((p) => p.status === 'TERVERIFIKASI').length,
      SUDAH_KELUAR: permits.filter((p) => p.status === 'SUDAH_KELUAR').length,
      SUDAH_KEMBALI: permits.filter((p) => p.status === 'SUDAH_KEMBALI').length,
      SELESAI: permits.filter((p) => p.status === 'SELESAI').length,
    }),
    [permits],
  );

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return permits.filter((p) => {
      if (p.status !== tab) return false;
      if (!q) return true;
      return `${p.student_nama} ${p.student_nis} ${p.wali_nama} ${p.student_asrama}`.toLowerCase().includes(q);
    });
  }, [permits, tab, search]);

  function openAction(permit: PermitRecord, kind: 'checkout' | 'checkin' | 'complete') {
    setActiveAction({ permit, kind });
    setPenjemput(`${permit.wali_nama}${permit.hubungan_wali ? ` (${permit.hubungan_wali})` : ''}`);
    setCatatan('');
    setSuratDiperiksa(kind === 'complete');
    setSelesaiLangsung(true);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeAction) return;
    setBusy(true);
    try {
      const { permit, kind } = activeAction;
      if (kind === 'checkout') {
        const res = await apiFetch<{ message: string }>(`/api/permissions/${permit.id}/checkout`, {
          method: 'POST',
          body: { penjemput: penjemput.trim(), catatan_keluar: catatan.trim() },
        });
        onToast('success', res.message);
      } else if (kind === 'checkin') {
        const res = await apiFetch<{ message: string }>(`/api/permissions/${permit.id}/checkin`, {
          method: 'POST',
          body: { surat_diperiksa: suratDiperiksa, selesaikan_langsung: suratDiperiksa && selesaiLangsung, catatan_kembali: catatan.trim() },
        });
        onToast('success', res.message);
      } else {
        if (!suratDiperiksa) {
          onToast('error', 'Centang pemeriksaan surat izin terlebih dahulu.');
          setBusy(false);
          return;
        }
        const res = await apiFetch<{ message: string }>(`/api/permissions/${permit.id}/complete`, {
          method: 'POST',
          body: { surat_diperiksa: true, catatan_kembali: catatan.trim() || undefined },
        });
        onToast('success', res.message);
      }
      setActiveAction(null);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyimpan pencatatan.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pencatatan Keluar-Masuk"
        description="Catat waktu santri meninggalkan pondok setelah verifikasi, periksa surat izin saat santri kembali, dan nyatakan perizinan selesai."
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-[#ECEEE9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-md overflow-x-auto">
            {(
              [
                ['TERVERIFIKASI', `Siap Keluar (${counts.TERVERIFIKASI})`],
                ['SUDAH_KELUAR', `Sedang Di Luar (${counts.SUDAH_KELUAR})`],
                ['SUDAH_KEMBALI', `Menunggu Selesai (${counts.SUDAH_KEMBALI})`],
                ['SELESAI', `Selesai (${counts.SELESAI})`],
              ] as [GateTab, string][]
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setTab(k)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                  tab === k ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058] hover:text-[#17211C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-64">
            <Search className="w-4 h-4 text-[#6A7870] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama santri..."
              className={`${INPUT_CLASS} pl-9 py-2 text-xs`}
            />
          </div>
        </div>

        {loading && <TableSkeleton rows={4} cols={5} />}

        {!loading && rows.length === 0 && (
          <EmptyState
            title="Tidak ada santri pada tahap ini"
            description="Pilih tab status lain untuk melihat daftar keluar-masuk santri."
          />
        )}

        {!loading && rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                  <th className="py-3 pl-6 pr-4">Santri</th>
                  <th className="py-3 px-4">Wali / Penjemput</th>
                  <th className="py-3 px-4">Batas Wajib Kembali</th>
                  <th className="py-3 px-4">Waktu Tercatat</th>
                  <th className="py-3 pl-4 pr-6 text-right">Tindakan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE9] text-sm">
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-[#F9FAF8]">
                    <td className="py-3.5 pl-6 pr-4 whitespace-nowrap">
                      <button type="button" onClick={() => onOpenPermit(p.id)} className="text-left group">
                        <p className="font-medium text-[#17211C] group-hover:text-[#0E5A3E]">{p.student_nama}</p>
                        <p className="text-xs text-[#6A7870]">{p.student_asrama.replace('Asrama ', '')} · {p.student_kamar}</p>
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-[13px] text-[#2A352F] whitespace-nowrap">
                      <p>{p.penjemput ?? p.wali_nama}</p>
                      <p className="text-xs font-mono text-[#6A7870]">{p.wali_hp ?? '—'}</p>
                    </td>
                    <td className="py-3.5 px-4 text-[13px] whitespace-nowrap tabular-nums">
                      <span className={p.terlambat ? 'font-semibold text-[#B42318]' : 'text-[#2A352F]'}>
                        {formatDateId(p.tanggal_rencana_kembali, true)}, {p.batas_jam_kembali} WIB
                      </span>
                      {p.terlambat && <span className="block text-[11px] font-semibold text-[#B42318]">Terlambat</span>}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-[#526058] whitespace-nowrap tabular-nums">
                      {tab === 'TERVERIFIKASI' && `Verifikasi: ${formatDateTimeWib(p.verifikasi_pada)}`}
                      {tab === 'SUDAH_KELUAR' && `Keluar: ${formatDateTimeWib(p.waktu_keluar)}`}
                      {tab === 'SUDAH_KEMBALI' && `Kembali: ${formatDateTimeWib(p.waktu_kembali)}`}
                      {tab === 'SELESAI' && `Selesai: ${formatDateTimeWib(p.selesai_pada)}`}
                    </td>
                    <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                      {tab === 'TERVERIFIKASI' && (
                        <button
                          type="button"
                          onClick={() => openAction(p, 'checkout')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          Catat Keluar
                        </button>
                      )}
                      {tab === 'SUDAH_KELUAR' && (
                        <button
                          type="button"
                          onClick={() => openAction(p, 'checkin')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          Catat Kembali
                        </button>
                      )}
                      {tab === 'SUDAH_KEMBALI' && (
                        <button
                          type="button"
                          onClick={() => openAction(p, 'complete')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          Periksa &amp; Selesaikan
                        </button>
                      )}
                      {tab === 'SELESAI' && <StatusText status="SELESAI" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal
        open={activeAction !== null}
        onClose={() => setActiveAction(null)}
        title={
          activeAction?.kind === 'checkout'
            ? 'Catat Santri Keluar'
            : activeAction?.kind === 'checkin'
              ? 'Catat Santri Kembali'
              : 'Selesaikan Perizinan'
        }
        subtitle={activeAction ? `${activeAction.permit.student_nama} · ${activeAction.permit.student_asrama}, ${activeAction.permit.student_kamar}` : ''}
      >
        {activeAction && (
          <form onSubmit={handleSubmit} className="space-y-4">
            {activeAction.kind === 'checkout' && (
              <div>
                <label htmlFor="m-penjemput" className={LABEL_CLASS}>Nama Penjemput</label>
                <input
                  id="m-penjemput"
                  type="text"
                  required
                  value={penjemput}
                  onChange={(e) => setPenjemput(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            )}

            {(activeAction.kind === 'checkin' || activeAction.kind === 'complete') && (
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
                {activeAction.kind === 'checkin' && suratDiperiksa && (
                  <label className="flex items-start gap-2.5 text-sm text-[#17211C] cursor-pointer pl-6">
                    <input
                      type="checkbox"
                      checked={selesaiLangsung}
                      onChange={(e) => setSelesaiLangsung(e.target.checked)}
                      className="mt-1 w-4 h-4 accent-[#0E5A3E]"
                    />
                    <span>Langsung ubah status menjadi Selesai.</span>
                  </label>
                )}
              </div>
            )}

            <div>
              <label htmlFor="m-catatan" className={LABEL_CLASS}>Catatan (opsional)</label>
              <textarea
                id="m-catatan"
                rows={2}
                value={catatan}
                onChange={(e) => setCatatan(e.target.value)}
                placeholder="Tambahkan catatan petugas bila diperlukan..."
                className={INPUT_CLASS}
              />
            </div>

            <div className="pt-2 flex justify-end gap-2.5">
              <button type="button" onClick={() => setActiveAction(null)} className={BTN_SECONDARY}>
                Batal
              </button>
              <button type="submit" disabled={busy} className={BTN_PRIMARY}>
                {busy ? 'Menyimpan...' : 'Simpan Pencatatan'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
