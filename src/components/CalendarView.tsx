import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Info,
  Pencil,
  Plus,
} from 'lucide-react';
import type { AuthUser, CalendarRecord, CalendarType } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import {
  CALENDAR_STATUS_META,
  formatDateId,
  formatDateTimeWib,
  getDayShortNames,
  getMonthYearLabel,
} from '../lib/format';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CalendarStatusText,
  ConfirmDialog,
  EmptyState,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PageHeader,
} from './ui';

function toIso(y: number, m: number, d: number): string {
  return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function CalendarView({
  user,
  refreshKey,
  onChanged,
  onToast,
}: {
  user: AuthUser;
  refreshKey: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [calendars, setCalendars] = useState<CalendarRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');

  // Default calendar grid month to December 2026 (where nearest holiday starts)
  const [monthCursor, setMonthCursor] = useState({ year: 2026, month: 11 });

  // Edit / Create modal
  const [modalItem, setModalItem] = useState<'new' | CalendarRecord | null>(null);
  const [form, setForm] = useState({
    judul: '',
    jenis: 'Libur Semester' as CalendarType,
    tanggal_mulai_pulang: '2027-06-19',
    tanggal_batas_pulang: '2027-06-20',
    tanggal_wajib_kembali: '2027-07-08',
    nomor_rapat: '',
    keterangan: '',
    alasan_perubahan: '',
  });
  const [saving, setSaving] = useState(false);

  // Ratify confirm
  const [ratifyTarget, setRatifyTarget] = useState<CalendarRecord | null>(null);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ calendars: CalendarRecord[] }>('/api/calendars')
      .then((res) => setCalendars(res.calendars))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  const canManage = user.role === 'admin' || user.role === 'pimpinan';

  function openNew() {
    setForm({
      judul: '',
      jenis: 'Libur Semester',
      tanggal_mulai_pulang: '',
      tanggal_batas_pulang: '',
      tanggal_wajib_kembali: '',
      nomor_rapat: '',
      keterangan: '',
      alasan_perubahan: '',
    });
    setModalItem('new');
  }

  function openEdit(c: CalendarRecord) {
    setForm({
      judul: c.judul,
      jenis: c.jenis,
      tanggal_mulai_pulang: c.tanggal_mulai_pulang,
      tanggal_batas_pulang: c.tanggal_batas_pulang,
      tanggal_wajib_kembali: c.tanggal_wajib_kembali,
      nomor_rapat: c.nomor_rapat ?? '',
      keterangan: c.keterangan ?? '',
      alasan_perubahan: '',
    });
    setModalItem(c);
  }

  const datesChangedOnRatified =
    modalItem !== null &&
    modalItem !== 'new' &&
    modalItem.status !== 'DIRENCANAKAN' &&
    (modalItem.tanggal_mulai_pulang !== form.tanggal_mulai_pulang ||
      modalItem.tanggal_batas_pulang !== form.tanggal_batas_pulang ||
      modalItem.tanggal_wajib_kembali !== form.tanggal_wajib_kembali);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (datesChangedOnRatified && form.alasan_perubahan.trim().length < 8) {
      onToast('error', 'Perubahan tanggal pada jadwal resmi wajib disertai alasan minimal 8 karakter.');
      return;
    }
    setSaving(true);
    try {
      if (modalItem === 'new') {
        const res = await apiFetch<{ calendars: CalendarRecord[]; message: string }>('/api/calendars', {
          method: 'POST',
          body: form,
        });
        setCalendars(res.calendars);
        onToast('success', res.message);
      } else if (modalItem) {
        const res = await apiFetch<{ calendars: CalendarRecord[]; message: string }>(`/api/calendars/${modalItem.id}`, {
          method: 'PUT',
          body: form,
        });
        setCalendars(res.calendars);
        onToast('success', res.message);
      }
      setModalItem(null);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyimpan jadwal kalender.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRatify() {
    if (!ratifyTarget) return;
    setSaving(true);
    try {
      const res = await apiFetch<{ calendars: CalendarRecord[]; message: string }>(
        `/api/calendars/${ratifyTarget.id}/ratify`,
        { method: 'POST' },
      );
      setCalendars(res.calendars);
      onToast('success', res.message);
      setRatifyTarget(null);
      onChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mengesahkan kalender.');
    } finally {
      setSaving(false);
    }
  }

  // Build monthly grid cells
  const gridCells = useMemo(() => {
    const first = new Date(monthCursor.year, monthCursor.month, 1);
    const startDay = first.getDay();
    const daysInMonth = new Date(monthCursor.year, monthCursor.month + 1, 0).getDate();
    const cells: { iso: string | null; day: number | null }[] = [];
    for (let i = 0; i < startDay; i += 1) cells.push({ iso: null, day: null });
    for (let d = 1; d <= daysInMonth; d += 1) cells.push({ iso: toIso(monthCursor.year, monthCursor.month, d), day: d });
    return cells;
  }, [monthCursor]);

  function shiftMonth(delta: number) {
    setMonthCursor((prev) => {
      const d = new Date(prev.year, prev.month + delta, 1);
      return { year: d.getFullYear(), month: d.getMonth() };
    });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.role === 'santri' ? 'Jadwal Kepulangan Resmi' : 'Kalender Kepulangan'}
        description="Jadwal libur semester, hari raya, dan akhir tahun sesuai hasil rapat pondok pesantren. Admin memasukkan jadwal, Pimpinan Pondok mengesahkan."
        actions={
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-1 p-1 bg-[#E9ECE6] rounded-md">
              <button
                type="button"
                onClick={() => setViewMode('list')}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${viewMode === 'list' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'}`}
              >
                Daftar Jadwal
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap ${viewMode === 'grid' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'}`}
              >
                Tampilan Bulan
              </button>
            </div>
            {user.role === 'admin' && (
              <button type="button" onClick={openNew} className={BTN_PRIMARY}>
                <Plus className="w-4 h-4" />
                Tambah Jadwal
              </button>
            )}
          </div>
        }
      />

      <div className="bg-[#FAF8F2] border border-[#E4DFCE] rounded-lg px-5 py-3.5 flex items-start gap-3 text-sm text-[#2A352F]">
        <Info className="w-4 h-4 text-[#7F5C1A] mt-0.5 shrink-0" />
        <p className="text-[13px] leading-relaxed">
          <span className="font-semibold">Informasi penting:</span> Libur resmi yang tercantum pada kalender ini <span className="font-semibold">tidak perlu diajukan sebagai izin kepulangan</span>. Setiap perubahan tanggal resmi akan dicatat riwayatnya dan dikirimkan sebagai notifikasi kepada seluruh wali dan santri.
        </p>
      </div>

      {loading ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg p-10 text-center text-sm text-[#526058]">
          Memuat kalender kepulangan...
        </div>
      ) : viewMode === 'grid' ? (
        <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
          <div className="px-6 py-4 border-b border-[#ECEEE9] flex items-center justify-between gap-4">
            <h2 className="text-base font-semibold text-[#17211C]">{getMonthYearLabel(monthCursor.year, monthCursor.month)}</h2>
            <div className="flex items-center gap-1.5">
              <button type="button" onClick={() => shiftMonth(-1)} aria-label="Bulan sebelumnya" className="p-2 border border-[#D4D9D0] rounded-md hover:bg-[#F3F5F2]">
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button type="button" onClick={() => setMonthCursor({ year: 2026, month: 11 })} className="px-3 py-1.5 text-xs font-medium border border-[#D4D9D0] rounded-md hover:bg-[#F3F5F2]">
                Des 2026
              </button>
              <button type="button" onClick={() => shiftMonth(1)} aria-label="Bulan berikutnya" className="p-2 border border-[#D4D9D0] rounded-md hover:bg-[#F3F5F2]">
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 border-b border-[#ECEEE9] bg-[#FAFBFA] text-center text-xs font-semibold text-[#526058]">
            {getDayShortNames().map((d) => (
              <div key={d} className="py-2.5">{d}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 divide-x divide-y divide-[#ECEEE9]">
            {gridCells.map((cell, idx) => {
              const iso = cell.iso;
              const matches = iso
                ? calendars.filter((c) => iso >= c.tanggal_mulai_pulang && iso <= c.tanggal_wajib_kembali)
                : [];
              return (
                <div key={idx} className={`min-h-[84px] sm:min-h-[98px] p-2 ${iso ? 'bg-white' : 'bg-[#FAFBFA]'}`}>
                  {cell.day && (
                    <span className="text-xs font-mono tabular-nums text-[#39463F]">{cell.day}</span>
                  )}
                  <div className="mt-1 space-y-1">
                    {matches.map((c) => {
                      const isStart = iso === c.tanggal_mulai_pulang || iso === c.tanggal_batas_pulang;
                      const isReturn = iso === c.tanggal_wajib_kembali;
                      const bg = isReturn
                        ? 'bg-[#0B3B2B] text-white'
                        : isStart
                          ? 'bg-[#F7F1E3] text-[#7F5C1A] font-semibold'
                          : 'bg-[#EEF4F0] text-[#0B3B2B]';
                      return (
                        <div key={c.id} className={`px-1.5 py-0.5 text-[10.5px] leading-tight rounded-xs truncate ${bg}`} title={c.judul}>
                          {isReturn ? `Kembali: ${c.judul}` : iso === c.tanggal_mulai_pulang ? `Pulang: ${c.judul}` : iso === c.tanggal_batas_pulang ? `Batas pulang` : 'Masa libur'}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
          <div className="px-6 py-3 bg-[#FAFBFA] border-t border-[#ECEEE9] flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#526058]">
            <span><span className="inline-block w-3 h-3 bg-[#F7F1E3] border border-[#E4DFCE] align-middle mr-1.5" />Hari mulai / batas pulang</span>
            <span><span className="inline-block w-3 h-3 bg-[#EEF4F0] align-middle mr-1.5" />Masa libur resmi</span>
            <span><span className="inline-block w-3 h-3 bg-[#0B3B2B] align-middle mr-1.5" />Tanggal wajib kembali</span>
          </div>
        </section>
      ) : calendars.length === 0 ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg">
          <EmptyState
            title="Belum ada jadwal kepulangan"
            description="Jadwal libur semester dan tahunan yang disahkan Pimpinan Pondok akan tampil di halaman ini."
          />
        </div>
      ) : (
        <div className="space-y-4">
          {calendars.map((c) => (
            <article key={c.id} className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
              <div className="p-6">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[#6A7870]">
                      <span>{c.jenis}</span>
                      {c.nomor_rapat && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">Rapat {c.nomor_rapat}</span>
                        </>
                      )}
                    </div>
                    <h2 className="mt-1 text-xl font-semibold text-[#17211C]">{c.judul}</h2>
                    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <CalendarStatusText status={c.status} />
                      {c.perlu_pengesahan && (
                        <span className="text-xs font-medium text-[#9A5B00]">— Menunggu pengesahan Pimpinan</span>
                      )}
                      {!c.perlu_pengesahan && c.disahkan_oleh_nama && (
                        <span className="text-xs text-[#6A7870]">
                          · Disahkan {c.disahkan_oleh_nama} ({formatDateId(c.disahkan_pada, true)})
                        </span>
                      )}
                    </div>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button type="button" onClick={() => openEdit(c)} className={BTN_SECONDARY}>
                        <Pencil className="w-3.5 h-3.5" />
                        Ubah
                      </button>
                      {user.role === 'pimpinan' && (c.perlu_pengesahan || c.status === 'DIRENCANAKAN') && (
                        <button type="button" onClick={() => setRatifyTarget(c)} className={BTN_PRIMARY}>
                          <CheckCircle2 className="w-4 h-4" />
                          {c.status === 'MENGALAMI_PERUBAHAN' ? 'Sahkan Perubahan' : 'Sahkan Kalender'}
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <dl className={`mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 rounded-md ${CALENDAR_STATUS_META[c.status].surfaceClass}`}>
                  <div>
                    <dt className="text-xs text-[#526058]">Tanggal Mulai Pulang</dt>
                    <dd className="mt-1 text-base font-semibold text-[#17211C] tabular-nums">{formatDateId(c.tanggal_mulai_pulang)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#526058]">Batas Pulang</dt>
                    <dd className="mt-1 text-base font-semibold text-[#17211C] tabular-nums">{formatDateId(c.tanggal_batas_pulang)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#526058]">Wajib Kembali ke Pondok</dt>
                    <dd className="mt-1 text-base font-semibold text-[#0B3B2B] tabular-nums">{formatDateId(c.tanggal_wajib_kembali)}</dd>
                  </div>
                </dl>

                {c.keterangan && (
                  <p className="mt-4 text-sm text-[#39463F] leading-relaxed">{c.keterangan}</p>
                )}
              </div>

              {/* Change history */}
              {c.changes && c.changes.length > 0 && (
                <div className="px-6 py-4 bg-[#FAFBFA] border-t border-[#ECEEE9]">
                  <h3 className="text-xs font-semibold text-[#526058] mb-3">Riwayat Perubahan Jadwal</h3>
                  <div className="space-y-3">
                    {c.changes.map((ch) => (
                      <div key={ch.id} className="text-xs text-[#2A352F] space-y-1 pb-3 last:pb-0 border-b last:border-b-0 border-[#ECEEE9]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                          <span className="line-through text-[#7B8780]">
                            Pulang {formatDateId(ch.mulai_lama, true)} · Kembali {formatDateId(ch.kembali_lama, true)}
                          </span>
                          <span aria-hidden="true">→</span>
                          <span className="font-semibold text-[#0B3B2B]">
                            Pulang {formatDateId(ch.mulai_baru, true)} · Kembali {formatDateId(ch.kembali_baru, true)}
                          </span>
                          <span className={`ml-auto font-semibold ${ch.status_pengesahan === 'DISAHKAN' ? 'text-[#0E5A3E]' : 'text-[#9A5B00]'}`}>
                            {ch.status_pengesahan === 'DISAHKAN' ? 'Disahkan' : 'Menunggu Pengesahan'}
                          </span>
                        </div>
                        <p className="text-[#39463F]">Alasan: {ch.alasan}</p>
                        <p className="text-[#6A7870]">
                          Diubah oleh {ch.diubah_oleh_nama} ({formatDateTimeWib(ch.waktu_perubahan)})
                          {ch.pengesah_nama ? ` · Pengesah: ${ch.pengesah_nama} (${formatDateTimeWib(ch.disahkan_pada)})` : ''}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Create/Edit modal */}
      <Modal
        open={modalItem !== null}
        onClose={() => setModalItem(null)}
        title={modalItem === 'new' ? 'Tambah Jadwal Kepulangan' : 'Ubah Jadwal Kepulangan'}
        subtitle={modalItem !== 'new' && modalItem?.status !== 'DIRENCANAKAN' ? 'Perubahan tanggal pada jadwal resmi akan tercatat dalam riwayat perubahan.' : 'Jadwal baru berstatus Direncanakan hingga disahkan Pimpinan.'}
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="c-judul" className={LABEL_CLASS}>Nama / Judul Libur</label>
              <input id="c-judul" type="text" required value={form.judul} onChange={(e) => setForm({ ...form, judul: e.target.value })} placeholder="Contoh: Libur Semester Genap 2026/2027" className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="c-jenis" className={LABEL_CLASS}>Jenis Libur</label>
              <select id="c-jenis" value={form.jenis} onChange={(e) => setForm({ ...form, jenis: e.target.value as CalendarType })} className={INPUT_CLASS}>
                <option value="Libur Semester">Libur Semester</option>
                <option value="Libur Tahunan">Libur Tahunan</option>
                <option value="Libur Hari Raya">Libur Hari Raya</option>
              </select>
            </div>
            <div>
              <label htmlFor="c-rapat" className={LABEL_CLASS}>Nomor Rapat Pondok</label>
              <input id="c-rapat" type="text" value={form.nomor_rapat} onChange={(e) => setForm({ ...form, nomor_rapat: e.target.value })} placeholder="RPT-06/PP-AM/..." className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="c-mulai" className={LABEL_CLASS}>Tanggal Mulai Pulang</label>
              <input id="c-mulai" type="date" required value={form.tanggal_mulai_pulang} onChange={(e) => setForm({ ...form, tanggal_mulai_pulang: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="c-batas" className={LABEL_CLASS}>Batas Pulang</label>
              <input id="c-batas" type="date" required min={form.tanggal_mulai_pulang} value={form.tanggal_batas_pulang} onChange={(e) => setForm({ ...form, tanggal_batas_pulang: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="c-kembali" className={LABEL_CLASS}>Tanggal Wajib Kembali</label>
              <input id="c-kembali" type="date" required min={form.tanggal_mulai_pulang} value={form.tanggal_wajib_kembali} onChange={(e) => setForm({ ...form, tanggal_wajib_kembali: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="c-ket" className={LABEL_CLASS}>Keterangan</label>
              <textarea id="c-ket" rows={2} value={form.keterangan} onChange={(e) => setForm({ ...form, keterangan: e.target.value })} className={INPUT_CLASS} />
            </div>
            {datesChangedOnRatified && (
              <div className="sm:col-span-2">
                <label htmlFor="c-alasan" className={LABEL_CLASS}>Alasan Perubahan Tanggal (wajib)</label>
                <textarea
                  id="c-alasan"
                  rows={2}
                  required
                  minLength={8}
                  value={form.alasan_perubahan}
                  onChange={(e) => setForm({ ...form, alasan_perubahan: e.target.value })}
                  placeholder="Jelaskan dasar keputusan perubahan tanggal..."
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>
          <div className="pt-2 flex justify-end gap-2.5">
            <button type="button" onClick={() => setModalItem(null)} className={BTN_SECONDARY}>Batal</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Menyimpan...' : 'Simpan Jadwal'}</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={ratifyTarget !== null}
        onClose={() => setRatifyTarget(null)}
        onConfirm={handleRatify}
        loading={saving}
        title={ratifyTarget?.status === 'MENGALAMI_PERUBAHAN' ? 'Sahkan Perubahan Kalender?' : 'Sahkan Kalender Kepulangan?'}
        message={
          ratifyTarget
            ? `Setelah disahkan, "${ratifyTarget.judul}" (${formatDateId(ratifyTarget.tanggal_mulai_pulang, true)} – wajib kembali ${formatDateId(ratifyTarget.tanggal_wajib_kembali, true)}) akan langsung diumumkan melalui notifikasi kepada seluruh wali santri dan santri.`
            : ''
        }
        confirmLabel="Ya, Sahkan & Umumkan"
      />
    </div>
  );
}
