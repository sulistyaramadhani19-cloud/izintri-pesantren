import React, { useEffect, useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import type { StudentRecord } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { formatDateId } from '../lib/format';
import { BTN_PRIMARY, BTN_SECONDARY, EmptyState, PageHeader, StatusText } from './ui';

export function WaliChildrenView({
  refreshKey,
  onApplyFor,
  onOpenPermit,
}: {
  refreshKey: number;
  onApplyFor: (studentId: number) => void;
  onOpenPermit: (permitId: number) => void;
}) {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    apiFetch<{ students: StudentRecord[] }>('/api/students')
      .then((res) => setStudents(res.students))
      .finally(() => setLoading(false));
  }, [refreshKey]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Anak"
        description="Daftar santri yang terhubung dengan akun wali Anda. Demi perlindungan data pribadi, Anda hanya dapat melihat data anak Anda sendiri."
      />

      {loading ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg p-10 text-center text-sm text-[#526058]">
          Memuat data santri...
        </div>
      ) : students.length === 0 ? (
        <div className="bg-white border border-[#E4E7E1] rounded-lg">
          <EmptyState
            title="Belum ada data anak terdaftar"
            description="Hubungi Ustadzah Pengasuh untuk menghubungkan akun wali Anda dengan data santri."
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {students.map((s) => (
            <article key={s.id} className="bg-white border border-[#E4E7E1] rounded-lg p-6 flex flex-col justify-between gap-5">
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#17211C]">{s.nama}</h2>
                    <p className="text-xs font-mono text-[#526058] mt-0.5">NIS {s.nis}</p>
                  </div>
                  <span className={`text-xs font-semibold ${s.aktif ? 'text-[#0E5A3E]' : 'text-[#6A7870]'}`}>
                    {s.aktif ? 'Aktif' : 'Nonaktif'}
                  </span>
                </div>

                <dl className="mt-4 pt-4 border-t border-[#ECEEE9] grid grid-cols-2 gap-y-3 gap-x-4 text-sm">
                  <div>
                    <dt className="text-xs text-[#6A7870]">Asrama</dt>
                    <dd className="text-[#17211C] mt-0.5">{s.asrama}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Kamar</dt>
                    <dd className="text-[#17211C] mt-0.5">{s.kamar}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Kota Asal</dt>
                    <dd className="text-[#17211C] mt-0.5">{s.kota_asal ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-[#6A7870]">Tanggal Lahir</dt>
                    <dd className="text-[#17211C] tabular-nums mt-0.5">{formatDateId(s.tanggal_lahir, true)}</dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-xs text-[#6A7870]">Status Izin Saat Ini</dt>
                    <dd className="mt-0.5">
                      {s.active_permit_status ? (
                        <StatusText status={s.active_permit_status} />
                      ) : (
                        <span className="text-sm text-[#526058]">Berada di pondok (tidak ada izin aktif)</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="pt-4 border-t border-[#ECEEE9] flex items-center gap-2.5">
                {s.active_permit_id ? (
                  <button type="button" onClick={() => onOpenPermit(s.active_permit_id!)} className={`${BTN_SECONDARY} w-full`}>
                    Lihat Izin Aktif
                  </button>
                ) : (
                  <button type="button" disabled={!s.aktif} onClick={() => onApplyFor(s.id)} className={`${BTN_PRIMARY} w-full`}>
                    <FilePlus2 className="w-4 h-4" />
                    Ajukan Izin Kepulangan
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
