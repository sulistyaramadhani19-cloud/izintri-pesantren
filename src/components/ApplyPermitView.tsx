import React, { useEffect, useState } from 'react';
import { Paperclip, Send, X } from 'lucide-react';
import { REASON_CATEGORIES } from '../../shared/types';
import type { AuthUser, ReasonCategory, StudentRecord } from '../../shared/types';
import { apiFetch, apiUpload, ApiError } from '../lib/api';
import { todayIsoWib } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, EmptyState, INPUT_CLASS, LABEL_CLASS, PageHeader } from './ui';

export function ApplyPermitView({
  user,
  preselectedStudentId,
  onSubmitted,
  onToast,
}: {
  user: AuthUser;
  preselectedStudentId?: number | null;
  onSubmitted: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const [studentId, setStudentId] = useState<string>(preselectedStudentId ? String(preselectedStudentId) : '');
  const [teleponWali, setTeleponWali] = useState(user.no_hp ?? '');
  const [kategori, setKategori] = useState<ReasonCategory>('Acara keluarga');
  const [alasanLainnya, setAlasanLainnya] = useState('');
  const [tanggalPulang, setTanggalPulang] = useState(todayIsoWib());
  const [tanggalKembali, setTanggalKembali] = useState(todayIsoWib());
  const [keterangan, setKeterangan] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    apiFetch<{ students: StudentRecord[] }>('/api/students')
      .then((res) => {
        const active = res.students.filter((s) => s.aktif);
        setStudents(active);
        if (preselectedStudentId && active.some((s) => s.id === preselectedStudentId)) {
          setStudentId(String(preselectedStudentId));
        } else if (active.length > 0 && !studentId) {
          const withoutActive = active.find((s) => !s.active_permit_id) ?? active[0];
          setStudentId(String(withoutActive.id));
        }
      })
      .catch(() => setStudents([]))
      .finally(() => setLoading(false));
  }, [preselectedStudentId]);

  const selected = students.find((s) => String(s.id) === studentId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!selected) {
      setError('Pilih santri terlebih dahulu.');
      return;
    }
    if (selected.active_permit_id) {
      setError(`${selected.nama} masih memiliki pengajuan izin yang sedang berjalan.`);
      return;
    }
    if (teleponWali.trim().length < 8) {
      setError('Nomor telepon wali wajib diisi minimal 8 digit.');
      return;
    }
    if (kategori === 'Lainnya' && alasanLainnya.trim().length < 5) {
      setError('Jelaskan alasan izin Anda secara singkat pada kolom penjelasan.');
      return;
    }
    if (tanggalKembali < tanggalPulang) {
      setError('Tanggal rencana kembali tidak boleh lebih awal dari tanggal pulang.');
      return;
    }
    if (file && file.size > 5 * 1024 * 1024) {
      setError('Ukuran lampiran maksimal 5 MB.');
      return;
    }

    const fd = new FormData();
    fd.append('student_id', String(selected.id));
    fd.append('telepon_wali', teleponWali.trim());
    fd.append('kategori_alasan', kategori);
    if (kategori === 'Lainnya') {
      fd.append('alasan_lainnya', alasanLainnya.trim());
    }
    fd.append('tanggal_pulang', tanggalPulang);
    fd.append('tanggal_rencana_kembali', tanggalKembali);
    fd.append('keterangan', keterangan.trim());
    if (file) {
      fd.append('lampiran', file);
    }

    setSubmitting(true);
    try {
      const res = await apiUpload<{ message: string }>('/api/permissions', fd);
      onToast('success', res.message);
      onSubmitted();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal mengirim pengajuan izin.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="max-w-3xl">
      <PageHeader
        title="Ajukan Izin Kepulangan"
        description="Isi formulir di bawah ini untuk mengajukan izin kepulangan tanpa perlu datang terlebih dahulu ke pondok. Pengajuan akan langsung diteruskan ke Pimpinan Pondok."
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8">
        {loading ? (
          <p className="text-sm text-[#526058] py-8 text-center">Memuat data anak...</p>
        ) : students.length === 0 ? (
          <EmptyState
            title="Belum ada data santri terhubung"
            description="Akun wali Anda belum terhubung dengan data santri aktif. Silakan hubungi Ustadzah Pengasuh."
          />
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <h2 className="text-sm font-semibold text-[#0B3B2B] font-sans mb-4">1. Identitas Santri &amp; Wali</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="f-student" className={LABEL_CLASS}>Nama Santri</label>
                  <select
                    id="f-student"
                    required
                    value={studentId}
                    onChange={(e) => setStudentId(e.target.value)}
                    className={INPUT_CLASS}
                  >
                    {students.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nama} — NIS {s.nis}{s.active_permit_id ? ' (memiliki izin aktif)' : ''}
                      </option>
                    ))}
                  </select>
                  {selected?.active_permit_id && (
                    <p className="mt-1.5 text-xs text-[#9A5B00]">
                      Santri ini sedang memiliki pengajuan izin aktif. Tunggu hingga selesai sebelum mengajukan izin baru.
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="f-nis" className={LABEL_CLASS}>Nomor Induk Santri (NIS)</label>
                  <input id="f-nis" type="text" value={selected?.nis ?? ''} disabled className={`${INPUT_CLASS} font-mono`} />
                </div>

                <div>
                  <label htmlFor="f-kamar" className={LABEL_CLASS}>Asrama / Kamar</label>
                  <input
                    id="f-kamar"
                    type="text"
                    value={selected ? `${selected.asrama} — Kamar ${selected.kamar}` : ''}
                    disabled
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="f-wali" className={LABEL_CLASS}>Nama Wali Santri</label>
                  <input id="f-wali" type="text" value={user.nama} disabled className={INPUT_CLASS} />
                </div>

                <div>
                  <label htmlFor="f-telp" className={LABEL_CLASS}>Nomor Telepon Wali (aktif)</label>
                  <input
                    id="f-telp"
                    type="tel"
                    required
                    value={teleponWali}
                    onChange={(e) => setTeleponWali(e.target.value)}
                    placeholder="Contoh: 0812-3456-7890"
                    className={INPUT_CLASS}
                  />
                </div>
              </div>
            </div>

            <div className="pt-6 border-t border-[#ECEEE9]">
              <h2 className="text-sm font-semibold text-[#0B3B2B] font-sans mb-4">2. Alasan &amp; Jadwal Kepulangan</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="f-kategori" className={LABEL_CLASS}>Kategori Alasan</label>
                  <select
                    id="f-kategori"
                    required
                    value={kategori}
                    onChange={(e) => setKategori(e.target.value as ReasonCategory)}
                    className={INPUT_CLASS}
                  >
                    {REASON_CATEGORIES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>

                {kategori === 'Lainnya' && (
                  <div className="sm:col-span-2">
                    <label htmlFor="f-lainnya" className={LABEL_CLASS}>Penjelasan Alasan (wajib)</label>
                    <input
                      id="f-lainnya"
                      type="text"
                      required
                      minLength={5}
                      maxLength={250}
                      value={alasanLainnya}
                      onChange={(e) => setAlasanLainnya(e.target.value)}
                      placeholder="Tuliskan alasan kepulangan secara singkat dan jelas"
                      className={INPUT_CLASS}
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="f-pulang" className={LABEL_CLASS}>Tanggal Pulang</label>
                  <input
                    id="f-pulang"
                    type="date"
                    required
                    value={tanggalPulang}
                    onChange={(e) => {
                      setTanggalPulang(e.target.value);
                      if (tanggalKembali < e.target.value) setTanggalKembali(e.target.value);
                    }}
                    className={INPUT_CLASS}
                  />
                </div>

                <div>
                  <label htmlFor="f-kembali" className={LABEL_CLASS}>Tanggal Rencana Kembali</label>
                  <input
                    id="f-kembali"
                    type="date"
                    required
                    min={tanggalPulang}
                    value={tanggalKembali}
                    onChange={(e) => setTanggalKembali(e.target.value)}
                    className={INPUT_CLASS}
                  />
                  <p className="mt-1 text-xs text-[#6A7870]">Batas wajib kembali pukul 17.00 WIB.</p>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="f-ket" className={LABEL_CLASS}>Keterangan Tambahan</label>
                  <textarea
                    id="f-ket"
                    rows={3}
                    maxLength={1000}
                    value={keterangan}
                    onChange={(e) => setKeterangan(e.target.value)}
                    placeholder="Cantumkan rincian acara, nama rumah sakit/instansi, atau rencana penjemputan..."
                    className={INPUT_CLASS}
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="f-file" className={LABEL_CLASS}>Lampiran Pendukung (opsional)</label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label
                      htmlFor="f-file"
                      className={`${BTN_SECONDARY} cursor-pointer`}
                    >
                      <Paperclip className="w-4 h-4" />
                      <span>{file ? 'Ganti Berkas' : 'Pilih Berkas'}</span>
                    </label>
                    <input
                      id="f-file"
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      className="sr-only"
                      onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    />
                    {file ? (
                      <div className="inline-flex items-center gap-2 text-xs text-[#17211C] bg-[#F3F5F2] px-3 py-2 rounded-md">
                        <span className="truncate max-w-[220px]">{file.name}</span>
                        <button
                          type="button"
                          onClick={() => setFile(null)}
                          aria-label="Hapus lampiran"
                          className="text-[#526058] hover:text-[#B42318]"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-[#6A7870]">Surat keterangan dokter, undangan, atau rujukan (PDF/JPG/PNG, maks. 5 MB).</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {error && (
              <p className="text-sm text-[#B42318] bg-[#FEF3F2] px-4 py-3 rounded-md border border-[#F6D3D0]">
                {error}
              </p>
            )}

            <div className="pt-4 border-t border-[#ECEEE9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[#6A7870]">
                Catatan: Libur resmi pada Kalender Kepulangan tidak perlu diajukan sebagai izin.
              </p>
              <button
                type="submit"
                disabled={submitting || Boolean(selected?.active_permit_id)}
                className={`${BTN_PRIMARY} py-2.5 px-5`}
              >
                <Send className="w-4 h-4" />
                <span>{submitting ? 'Mengirim...' : 'Kirim Pengajuan Izin'}</span>
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
