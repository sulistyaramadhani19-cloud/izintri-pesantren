import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, UserPlus } from 'lucide-react';
import { ROLE_LABELS } from '../../shared/types';
import type { AuthUser, StudentRecord } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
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

const ASRAMA_OPTIONS = ['Asrama Khadijah', 'Asrama Aisyah', 'Asrama Fatimah', 'Asrama Hafshah'];

export function StudentsAccountsView({
  refreshKey,
  onChanged,
  onToast,
}: {
  refreshKey: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [tab, setTab] = useState<'santri' | 'akun'>('santri');
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');

  // Student modal
  const [studentModal, setStudentModal] = useState<'new' | StudentRecord | null>(null);
  const [sForm, setSForm] = useState({
    nis: '',
    nama: '',
    asrama: 'Asrama Khadijah',
    kamar: '',
    kota_asal: '',
    tanggal_lahir: '',
    wali_id: '',
    user_id: '',
    hubungan_wali: 'Orang Tua',
    aktif: true,
  });

  // User modal
  const [userModal, setUserModal] = useState<'new' | AuthUser | null>(null);
  const [uForm, setUForm] = useState({
    username: '',
    password: '',
    nama: '',
    role: 'wali' as 'admin' | 'wali' | 'santri',
    jabatan: '',
    no_hp: '',
    email: '',
    alamat: '',
    aktif: true,
  });

  const [saving, setSaving] = useState(false);

  async function loadAll() {
    setLoading(true);
    try {
      const [sRes, uRes] = await Promise.all([
        apiFetch<{ students: StudentRecord[] }>('/api/students'),
        apiFetch<{ users: AuthUser[] }>('/api/users'),
      ]);
      setStudents(sRes.students);
      setUsers(uRes.users);
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal memuat data.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadAll();
  }, [refreshKey]);

  const waliUsers = useMemo(() => users.filter((u) => u.role === 'wali' && u.aktif), [users]);
  const santriUsers = useMemo(() => users.filter((u) => u.role === 'santri' && u.aktif), [users]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) =>
      `${s.nama} ${s.nis} ${s.asrama} ${s.kamar} ${s.wali_nama ?? ''}`.toLowerCase().includes(q),
    );
  }, [students, search]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return `${u.nama} ${u.username} ${u.no_hp ?? ''} ${u.email ?? ''}`.toLowerCase().includes(q);
    });
  }, [users, search, roleFilter]);

  function openNewStudent() {
    setSForm({
      nis: '',
      nama: '',
      asrama: 'Asrama Khadijah',
      kamar: '',
      kota_asal: '',
      tanggal_lahir: '',
      wali_id: '',
      user_id: '',
      hubungan_wali: 'Orang Tua',
      aktif: true,
    });
    setStudentModal('new');
  }

  function openEditStudent(s: StudentRecord) {
    setSForm({
      nis: s.nis,
      nama: s.nama,
      asrama: s.asrama,
      kamar: s.kamar,
      kota_asal: s.kota_asal ?? '',
      tanggal_lahir: s.tanggal_lahir ?? '',
      wali_id: s.wali_id ? String(s.wali_id) : '',
      user_id: s.user_id ? String(s.user_id) : '',
      hubungan_wali: s.hubungan_wali || 'Orang Tua',
      aktif: s.aktif,
    });
    setStudentModal(s);
  }

  async function saveStudent(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        nis: sForm.nis.trim(),
        nama: sForm.nama.trim(),
        asrama: sForm.asrama.trim(),
        kamar: sForm.kamar.trim(),
        kota_asal: sForm.kota_asal.trim() || null,
        tanggal_lahir: sForm.tanggal_lahir || null,
        wali_id: sForm.wali_id ? Number(sForm.wali_id) : null,
        user_id: sForm.user_id ? Number(sForm.user_id) : null,
        hubungan_wali: sForm.hubungan_wali.trim() || 'Orang Tua',
        aktif: sForm.aktif,
      };
      if (studentModal === 'new') {
        const res = await apiFetch<{ message: string }>('/api/students', { method: 'POST', body: payload });
        onToast('success', res.message);
      } else if (studentModal) {
        const res = await apiFetch<{ message: string }>(`/api/students/${studentModal.id}`, { method: 'PUT', body: payload });
        onToast('success', res.message);
      }
      setStudentModal(null);
      loadAll();
      onChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyimpan data santri.');
    } finally {
      setSaving(false);
    }
  }

  function openNewUser() {
    setUForm({
      username: '',
      password: '',
      nama: '',
      role: 'wali',
      jabatan: '',
      no_hp: '',
      email: '',
      alamat: '',
      aktif: true,
    });
    setUserModal('new');
  }

  function openEditUser(u: AuthUser) {
    setUForm({
      username: u.username,
      password: '',
      nama: u.nama,
      role: u.role === 'pimpinan' ? 'admin' : u.role,
      jabatan: u.jabatan ?? '',
      no_hp: u.no_hp ?? '',
      email: u.email ?? '',
      alamat: u.alamat ?? '',
      aktif: u.aktif,
    });
    setUserModal(u);
  }

  async function saveUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (userModal === 'new') {
        const res = await apiFetch<{ message: string }>('/api/users', {
          method: 'POST',
          body: {
            username: uForm.username.trim(),
            password: uForm.password,
            nama: uForm.nama.trim(),
            role: uForm.role,
            jabatan: uForm.jabatan.trim() || null,
            no_hp: uForm.no_hp.trim() || null,
            email: uForm.email.trim() || null,
            alamat: uForm.alamat.trim() || null,
          },
        });
        onToast('success', res.message);
      } else if (userModal) {
        const res = await apiFetch<{ message: string }>(`/api/users/${userModal.id}`, {
          method: 'PUT',
          body: {
            nama: uForm.nama.trim(),
            jabatan: uForm.jabatan.trim() || null,
            no_hp: uForm.no_hp.trim() || null,
            email: uForm.email.trim() || null,
            alamat: uForm.alamat.trim() || null,
            aktif: uForm.aktif,
            new_password: uForm.password || '',
          },
        });
        onToast('success', res.message);
      }
      setUserModal(null);
      loadAll();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyimpan akun.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Data Santri & Akun"
        description="Kelola identitas santri, penempatan asrama/kamar, serta akun pengguna untuk wali santri, santri, dan staf pengasuhan."
        actions={
          tab === 'santri' ? (
            <button type="button" onClick={openNewStudent} className={BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              Tambah Santri
            </button>
          ) : (
            <button type="button" onClick={openNewUser} className={BTN_PRIMARY}>
              <UserPlus className="w-4 h-4" />
              Buat Akun Baru
            </button>
          )
        }
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-[#ECEEE9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-md">
              <button
                type="button"
                onClick={() => {
                  setTab('santri');
                  setSearch('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap tabular-nums ${
                  tab === 'santri' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'
                }`}
              >
                Data Santri ({students.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('akun');
                  setSearch('');
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap tabular-nums ${
                  tab === 'akun' ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058]'
                }`}
              >
                Akun Pengguna ({users.length})
              </button>
            </div>

            {tab === 'akun' && (
              <select
                aria-label="Filter peran"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-3 py-2 text-xs bg-white border border-[#D4D9D0] rounded-md"
              >
                <option value="ALL">Semua Peran</option>
                <option value="pimpinan">Pimpinan Pondok</option>
                <option value="admin">Admin / Ustadzah</option>
                <option value="wali">Wali Santri</option>
                <option value="santri">Santri</option>
              </select>
            )}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#6A7870] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === 'santri' ? 'Cari nama, NIS, asrama, wali...' : 'Cari nama atau username...'}
              className={`${INPUT_CLASS} pl-9 py-2 text-xs`}
            />
          </div>
        </div>

        {loading && <TableSkeleton rows={6} cols={5} />}

        {!loading && tab === 'santri' && (
          filteredStudents.length === 0 ? (
            <EmptyState title="Data santri tidak ditemukan" description="Tambahkan data santri baru atau ubah kata kunci pencarian." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                    <th className="py-3 pl-6 pr-4">Santri / NIS</th>
                    <th className="py-3 px-4">Asrama / Kamar</th>
                    <th className="py-3 px-4">Wali Santri</th>
                    <th className="py-3 px-4">Status Izin</th>
                    <th className="py-3 px-4">Keaktifan</th>
                    <th className="py-3 pl-4 pr-6 text-right">Ubah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9] text-sm">
                  {filteredStudents.map((s) => (
                    <tr key={s.id} className="hover:bg-[#F9FAF8]">
                      <td className="py-3 pl-6 pr-4 whitespace-nowrap">
                        <p className="font-medium text-[#17211C]">{s.nama}</p>
                        <p className="text-xs font-mono text-[#6A7870]">{s.nis}{s.santri_username ? ` · @${s.santri_username}` : ''}</p>
                      </td>
                      <td className="py-3 px-4 text-[13px] whitespace-nowrap">
                        <p>{s.asrama}</p>
                        <p className="text-xs text-[#6A7870]">Kamar {s.kamar}</p>
                      </td>
                      <td className="py-3 px-4 text-[13px] whitespace-nowrap">
                        <p>{s.wali_nama ?? <span className="text-[#9A5B00]">Belum terhubung</span>}</p>
                        <p className="text-xs font-mono text-[#6A7870]">{s.wali_hp ?? '—'}</p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        {s.active_permit_status ? <StatusText status={s.active_permit_status} short /> : <span className="text-xs text-[#6A7870]">Di pondok</span>}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={s.aktif ? 'text-[#0E5A3E]' : 'text-[#6A7870]'}>{s.aktif ? 'Aktif' : 'Nonaktif'}</span>
                      </td>
                      <td className="py-3 pl-4 pr-6 text-right">
                        <button type="button" onClick={() => openEditStudent(s)} className="inline-flex items-center gap-1 text-xs font-medium text-[#0E5A3E] hover:underline">
                          <Pencil className="w-3.5 h-3.5" />
                          Edit
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}

        {!loading && tab === 'akun' && (
          filteredUsers.length === 0 ? (
            <EmptyState title="Akun tidak ditemukan" description="Coba ubah filter peran atau buat akun baru." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                    <th className="py-3 pl-6 pr-4">Nama / Username</th>
                    <th className="py-3 px-4">Peran</th>
                    <th className="py-3 px-4">Kontak</th>
                    <th className="py-3 px-4">Kata Sandi</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 pl-4 pr-6 text-right">Ubah</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEE9] text-sm">
                  {filteredUsers.map((u) => (
                    <tr key={u.id} className="hover:bg-[#F9FAF8]">
                      <td className="py-3 pl-6 pr-4 whitespace-nowrap">
                        <p className="font-medium text-[#17211C]">{u.nama}</p>
                        <p className="text-xs font-mono text-[#6A7870]">{u.username}</p>
                      </td>
                      <td className="py-3 px-4 text-[13px] text-[#2A352F] whitespace-nowrap">{ROLE_LABELS[u.role]}</td>
                      <td className="py-3 px-4 text-xs text-[#526058] whitespace-nowrap">
                        <p className="font-mono">{u.no_hp ?? '—'}</p>
                        {u.email && <p>{u.email}</p>}
                      </td>
                      <td className="py-3 px-4 text-xs text-[#526058] whitespace-nowrap">
                        {u.has_password ? 'Terdaftar (terenkripsi)' : 'Belum diatur'}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={u.aktif ? 'text-[#0E5A3E]' : 'text-[#B42318]'}>{u.aktif ? 'Aktif' : 'Nonaktif'}</span>
                      </td>
                      <td className="py-3 pl-4 pr-6 text-right whitespace-nowrap">
                        {u.role === 'pimpinan' ? (
                          <span className="text-xs text-[#7B8780]">Terlindungi</span>
                        ) : (
                          <button type="button" onClick={() => openEditUser(u)} className="inline-flex items-center gap-1 text-xs font-medium text-[#0E5A3E] hover:underline">
                            <Pencil className="w-3.5 h-3.5" />
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </section>

      {/* Student form modal */}
      <Modal
        open={studentModal !== null}
        onClose={() => setStudentModal(null)}
        title={studentModal === 'new' ? 'Tambah Data Santri' : 'Ubah Data Santri'}
      >
        <form onSubmit={saveStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="s-nis" className={LABEL_CLASS}>Nomor Induk (NIS)</label>
              <input id="s-nis" type="text" required value={sForm.nis} onChange={(e) => setSForm({ ...sForm, nis: e.target.value })} className={`${INPUT_CLASS} font-mono`} />
            </div>
            <div>
              <label htmlFor="s-nama" className={LABEL_CLASS}>Nama Lengkap</label>
              <input id="s-nama" type="text" required value={sForm.nama} onChange={(e) => setSForm({ ...sForm, nama: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="s-asrama" className={LABEL_CLASS}>Asrama</label>
              <select id="s-asrama" value={sForm.asrama} onChange={(e) => setSForm({ ...sForm, asrama: e.target.value })} className={INPUT_CLASS}>
                {ASRAMA_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="s-kamar" className={LABEL_CLASS}>Kamar</label>
              <input id="s-kamar" type="text" required placeholder="Contoh: K.104" value={sForm.kamar} onChange={(e) => setSForm({ ...sForm, kamar: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="s-kota" className={LABEL_CLASS}>Kota Asal</label>
              <input id="s-kota" type="text" value={sForm.kota_asal} onChange={(e) => setSForm({ ...sForm, kota_asal: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="s-tgl" className={LABEL_CLASS}>Tanggal Lahir</label>
              <input id="s-tgl" type="date" value={sForm.tanggal_lahir} onChange={(e) => setSForm({ ...sForm, tanggal_lahir: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="s-wali" className={LABEL_CLASS}>Akun Wali Santri</label>
              <select id="s-wali" value={sForm.wali_id} onChange={(e) => setSForm({ ...sForm, wali_id: e.target.value })} className={INPUT_CLASS}>
                <option value="">— Belum dihubungkan —</option>
                {waliUsers.map((w) => <option key={w.id} value={w.id}>{w.nama} ({w.username})</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="s-hub" className={LABEL_CLASS}>Hubungan Wali</label>
              <input id="s-hub" type="text" value={sForm.hubungan_wali} onChange={(e) => setSForm({ ...sForm, hubungan_wali: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="s-user" className={LABEL_CLASS}>Akun Login Santri (opsional)</label>
              <select id="s-user" value={sForm.user_id} onChange={(e) => setSForm({ ...sForm, user_id: e.target.value })} className={INPUT_CLASS}>
                <option value="">— Belum dihubungkan —</option>
                {santriUsers.map((su) => <option key={su.id} value={su.id}>{su.nama} ({su.username})</option>)}
              </select>
            </div>
          </div>
          {studentModal !== 'new' && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={sForm.aktif} onChange={(e) => setSForm({ ...sForm, aktif: e.target.checked })} className="w-4 h-4 accent-[#0E5A3E]" />
              <span>Santri berstatus aktif</span>
            </label>
          )}
          <div className="pt-2 flex justify-end gap-2.5">
            <button type="button" onClick={() => setStudentModal(null)} className={BTN_SECONDARY}>Batal</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Menyimpan...' : 'Simpan'}</button>
          </div>
        </form>
      </Modal>

      {/* User form modal */}
      <Modal
        open={userModal !== null}
        onClose={() => setUserModal(null)}
        title={userModal === 'new' ? 'Buat Akun Pengguna Baru' : 'Ubah Akun Pengguna'}
      >
        <form onSubmit={saveUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="u-username" className={LABEL_CLASS}>Username</label>
              <input
                id="u-username"
                type="text"
                required
                disabled={userModal !== 'new'}
                value={uForm.username}
                onChange={(e) => setUForm({ ...uForm, username: e.target.value })}
                placeholder="huruf.angka"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="u-role" className={LABEL_CLASS}>Peran</label>
              <select
                id="u-role"
                disabled={userModal !== 'new'}
                value={uForm.role}
                onChange={(e) => setUForm({ ...uForm, role: e.target.value as 'admin' | 'wali' | 'santri' })}
                className={INPUT_CLASS}
              >
                <option value="wali">Wali Santri</option>
                <option value="santri">Santri</option>
                <option value="admin">Admin / Ustadzah Pengasuh</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="u-nama" className={LABEL_CLASS}>Nama Lengkap</label>
              <input id="u-nama" type="text" required value={uForm.nama} onChange={(e) => setUForm({ ...uForm, nama: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="u-hp" className={LABEL_CLASS}>Nomor Telepon</label>
              <input id="u-hp" type="tel" value={uForm.no_hp} onChange={(e) => setUForm({ ...uForm, no_hp: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="u-email" className={LABEL_CLASS}>Email (opsional)</label>
              <input id="u-email" type="email" value={uForm.email} onChange={(e) => setUForm({ ...uForm, email: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="u-alamat" className={LABEL_CLASS}>Alamat / Jabatan</label>
              <input id="u-alamat" type="text" value={uForm.alamat} onChange={(e) => setUForm({ ...uForm, alamat: e.target.value })} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="u-pass" className={LABEL_CLASS}>
                {userModal === 'new' ? 'Kata Sandi (minimal 8 karakter)' : 'Atur Ulang Kata Sandi (kosongkan jika tidak diubah)'}
              </label>
              <input
                id="u-pass"
                type="password"
                required={userModal === 'new'}
                minLength={userModal === 'new' ? 8 : undefined}
                value={uForm.password}
                onChange={(e) => setUForm({ ...uForm, password: e.target.value })}
                placeholder="Minimal 8 karakter"
                className={INPUT_CLASS}
              />
            </div>
          </div>
          {userModal !== 'new' && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={uForm.aktif} onChange={(e) => setUForm({ ...uForm, aktif: e.target.checked })} className="w-4 h-4 accent-[#0E5A3E]" />
              <span>Akun aktif</span>
            </label>
          )}
          <div className="pt-2 flex justify-end gap-2.5">
            <button type="button" onClick={() => setUserModal(null)} className={BTN_SECONDARY}>Batal</button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>{saving ? 'Menyimpan...' : 'Simpan'}</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
