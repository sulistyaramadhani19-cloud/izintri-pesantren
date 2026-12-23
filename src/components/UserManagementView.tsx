import React, { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, KeyRound, Pencil, Search, UserPlus } from 'lucide-react';
import { ROLE_LABELS } from '../../shared/types';
import type { AuthUser, UserRole } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateId } from '../lib/format';
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  EmptyState,
  INPUT_CLASS,
  LABEL_CLASS,
  Modal,
  PageHeader,
  TableSkeleton,
} from './ui';

export function UserManagementView({
  currentUser,
  refreshKey,
  onChanged,
  onToast,
}: {
  currentUser: AuthUser;
  refreshKey: number;
  onChanged: () => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState<'ALL' | UserRole>('ALL');
  const [search, setSearch] = useState('');

  // Create / Edit account modal
  const [editModal, setEditModal] = useState<'new' | AuthUser | null>(null);
  const [form, setForm] = useState({
    username: '',
    password: '',
    nama: '',
    role: 'wali' as UserRole,
    jabatan: '',
    no_hp: '',
    email: '',
    alamat: '',
    aktif: true,
  });

  // Dedicated Change / Reset Password modal
  const [pwModalUser, setPwModalUser] = useState<AuthUser | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);

  const [saving, setSaving] = useState(false);

  async function loadUsers() {
    setLoading(true);
    try {
      const res = await apiFetch<{ users: AuthUser[] }>('/api/users');
      setUsers(res.users);
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal memuat daftar akun pengguna.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadUsers();
  }, [refreshKey]);

  const roleCounts = useMemo(() => {
    const counts = { ALL: users.length, pimpinan: 0, admin: 0, wali: 0, santri: 0 };
    for (const u of users) {
      counts[u.role] += 1;
    }
    return counts;
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'ALL' && u.role !== roleFilter) return false;
      if (!q) return true;
      return `${u.nama} ${u.username} ${u.no_hp ?? ''} ${u.email ?? ''} ${u.jabatan ?? ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [users, roleFilter, search]);

  function openNewUser() {
    setForm({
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
    setEditModal('new');
  }

  function openEditUser(u: AuthUser) {
    setForm({
      username: u.username,
      password: '',
      nama: u.nama,
      role: u.role,
      jabatan: u.jabatan ?? '',
      no_hp: u.no_hp ?? '',
      email: u.email ?? '',
      alamat: u.alamat ?? '',
      aktif: u.aktif,
    });
    setEditModal(u);
  }

  function openPasswordModal(u: AuthUser) {
    setPwModalUser(u);
    setNewPassword('');
    setConfirmPassword('');
    setShowNewPw(false);
  }

  async function handleSaveUser(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editModal === 'new') {
        const res = await apiFetch<{ message: string }>('/api/users', {
          method: 'POST',
          body: {
            username: form.username.trim(),
            password: form.password,
            nama: form.nama.trim(),
            role: form.role,
            jabatan: form.jabatan.trim() || null,
            no_hp: form.no_hp.trim() || null,
            email: form.email.trim() || null,
            alamat: form.alamat.trim() || null,
          },
        });
        onToast('success', res.message);
      } else if (editModal) {
        const res = await apiFetch<{ message: string }>(`/api/users/${editModal.id}`, {
          method: 'PUT',
          body: {
            nama: form.nama.trim(),
            jabatan: form.jabatan.trim() || null,
            no_hp: form.no_hp.trim() || null,
            email: form.email.trim() || null,
            alamat: form.alamat.trim() || null,
            aktif: form.aktif,
          },
        });
        onToast('success', res.message);
      }
      setEditModal(null);
      await loadUsers();
      onChanged();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal menyimpan data akun.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSavePassword(e: React.FormEvent) {
    e.preventDefault();
    if (!pwModalUser) return;
    if (newPassword.length < 8) {
      onToast('error', 'Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast('error', 'Konfirmasi kata sandi baru tidak sama.');
      return;
    }
    setSaving(true);
    try {
      const res = await apiFetch<{ message: string }>(`/api/users/${pwModalUser.id}/password`, {
        method: 'POST',
        body: { new_password: newPassword },
      });
      onToast('success', res.message);
      setPwModalUser(null);
      await loadUsers();
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal mengubah kata sandi.');
    } finally {
      setSaving(false);
    }
  }

  const canModifyTarget = (target: AuthUser) =>
    currentUser.role === 'pimpinan' || target.role !== 'pimpinan';

  return (
    <div className="space-y-6">
      <PageHeader
        title="Manajemen Akun Pengguna"
        description="Kelola seluruh akun pengguna (Pimpinan, Admin/Ustadzah, Wali Santri, dan Santri), perbarui profil akun, serta atur ulang kata sandi secara langsung."
        actions={
          <button type="button" onClick={openNewUser} className={BTN_PRIMARY}>
            <UserPlus className="w-4 h-4" />
            Buat Akun Baru
          </button>
        }
      />

      {/* Summary strip by role */}
      <section className="bg-white border border-[#E4E7E1] rounded-lg grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 divide-x divide-[#ECEEE9]">
        {(
          [
            ['pimpinan', 'Pimpinan Pondok', roleCounts.pimpinan],
            ['admin', 'Admin / Ustadzah', roleCounts.admin],
            ['wali', 'Wali Santri', roleCounts.wali],
            ['santri', 'Santri', roleCounts.santri],
          ] as [UserRole, string, number][]
        ).map(([roleKey, label, count]) => (
          <div key={roleKey} className="p-4 sm:p-5">
            <p className="text-xs text-[#526058]">{label}</p>
            <p className="mt-1.5 text-2xl font-semibold tabular-nums text-[#17211C]">{count}</p>
          </div>
        ))}
      </section>

      <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
        <div className="p-4 sm:px-6 border-b border-[#ECEEE9] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-[#F2F4F0] rounded-md overflow-x-auto max-w-full">
            {(
              [
                ['ALL', `Semua (${roleCounts.ALL})`],
                ['pimpinan', `Pimpinan (${roleCounts.pimpinan})`],
                ['admin', `Admin (${roleCounts.admin})`],
                ['wali', `Wali Santri (${roleCounts.wali})`],
                ['santri', `Santri (${roleCounts.santri})`],
              ] as ['ALL' | UserRole, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRoleFilter(key)}
                className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap shrink-0 tabular-nums transition-colors ${
                  roleFilter === key ? 'bg-white text-[#0B3B2B] shadow-xs' : 'text-[#526058] hover:text-[#17211C]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="w-4 h-4 text-[#6A7870] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, username, telepon..."
              className={`${INPUT_CLASS} pl-9 py-2 text-xs`}
            />
          </div>
        </div>

        {loading && <TableSkeleton rows={8} cols={6} />}

        {!loading && filteredUsers.length === 0 && (
          <EmptyState
            title="Tidak ada akun yang cocok"
            description="Ubah filter peran atau kata kunci pencarian, atau tambahkan akun baru."
          />
        )}

        {!loading && filteredUsers.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEEE9] bg-[#FAFBFA] text-xs font-semibold text-[#526058]">
                  <th className="py-3 pl-6 pr-4">Nama &amp; Username</th>
                  <th className="py-3 px-4">Peran</th>
                  <th className="py-3 px-4">Kontak</th>
                  <th className="py-3 px-4">Kata Sandi</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 pl-4 pr-6 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEE9] text-sm">
                {filteredUsers.map((u) => {
                  const allowed = canModifyTarget(u);
                  return (
                    <tr key={u.id} className="hover:bg-[#F9FAF8] transition-colors">
                      <td className="py-3.5 pl-6 pr-4 whitespace-nowrap">
                        <p className="font-medium text-[#17211C]">{u.nama}</p>
                        <p className="text-xs font-mono text-[#6A7870]">
                          {u.username}
                          {u.jabatan ? ` · ${u.jabatan}` : ''}
                        </p>
                      </td>
                      <td className="py-3.5 px-4 text-[13px] text-[#2A352F] whitespace-nowrap">
                        {ROLE_LABELS[u.role]}
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#526058] whitespace-nowrap">
                        <p className="font-mono">{u.no_hp ?? '—'}</p>
                        {u.email && <p className="mt-0.5">{u.email}</p>}
                      </td>
                      <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                        <span className={u.has_password ? 'text-[#0E5A3E] font-medium' : 'text-[#9A5B00]'}>
                          {u.has_password ? 'Terenkripsi' : 'Belum diatur'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-medium whitespace-nowrap">
                        <span className={u.aktif ? 'text-[#0E5A3E]' : 'text-[#B42318]'}>
                          {u.aktif ? 'Aktif' : 'Nonaktif'}
                        </span>
                        <span className="block text-[11px] font-normal text-[#6A7870] tabular-nums">
                          {formatDateId(u.created_at, true)}
                        </span>
                      </td>
                      <td className="py-3.5 pl-4 pr-6 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={!allowed}
                            title={!allowed ? 'Hanya Pimpinan Pondok yang dapat mengubah sandi Pimpinan' : `Ubah kata sandi ${u.nama}`}
                            onClick={() => openPasswordModal(u)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#0B3B2B] bg-[#EEF4F0] hover:bg-[#DCE9E1] rounded-md transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            Ubah Kata Sandi
                          </button>
                          <button
                            type="button"
                            disabled={!allowed}
                            title={!allowed ? 'Hanya Pimpinan Pondok yang dapat mengedit akun Pimpinan' : `Edit akun ${u.nama}`}
                            onClick={() => openEditUser(u)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-[#17211C] bg-white border border-[#D4D9D0] hover:bg-[#F3F5F2] rounded-md transition-colors whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            Edit Akun
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Create / Edit Account Modal */}
      <Modal
        open={editModal !== null}
        onClose={() => setEditModal(null)}
        title={editModal === 'new' ? 'Buat Akun Pengguna Baru' : 'Edit Akun Pengguna'}
        subtitle={editModal !== 'new' && editModal ? `${editModal.username} · ${ROLE_LABELS[editModal.role]}` : undefined}
      >
        <form onSubmit={handleSaveUser} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="ma-username" className={LABEL_CLASS}>Username</label>
              <input
                id="ma-username"
                type="text"
                required
                disabled={editModal !== 'new'}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="contoh: wali.hasan"
                className={`${INPUT_CLASS} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="ma-role" className={LABEL_CLASS}>Peran</label>
              <select
                id="ma-role"
                disabled={editModal !== 'new'}
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value as UserRole })}
                className={INPUT_CLASS}
              >
                {currentUser.role === 'pimpinan' && <option value="pimpinan">Pimpinan Pondok</option>}
                <option value="admin">Admin / Ustadzah Pengasuh</option>
                <option value="wali">Wali Santri</option>
                <option value="santri">Santri</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="ma-nama" className={LABEL_CLASS}>Nama Lengkap</label>
              <input
                id="ma-nama"
                type="text"
                required
                value={form.nama}
                onChange={(e) => setForm({ ...form, nama: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ma-hp" className={LABEL_CLASS}>Nomor Telepon</label>
              <input
                id="ma-hp"
                type="tel"
                value={form.no_hp}
                onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ma-email" className={LABEL_CLASS}>Email (opsional)</label>
              <input
                id="ma-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ma-jabatan" className={LABEL_CLASS}>Jabatan (opsional)</label>
              <input
                id="ma-jabatan"
                type="text"
                value={form.jabatan}
                onChange={(e) => setForm({ ...form, jabatan: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label htmlFor="ma-alamat" className={LABEL_CLASS}>Alamat (opsional)</label>
              <input
                id="ma-alamat"
                type="text"
                value={form.alamat}
                onChange={(e) => setForm({ ...form, alamat: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
            {editModal === 'new' && (
              <div className="sm:col-span-2">
                <label htmlFor="ma-pass" className={LABEL_CLASS}>Kata Sandi Awal (minimal 8 karakter)</label>
                <input
                  id="ma-pass"
                  type="password"
                  required
                  minLength={8}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Minimal 8 karakter"
                  className={INPUT_CLASS}
                />
              </div>
            )}
          </div>

          {editModal !== 'new' && (
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={form.aktif}
                onChange={(e) => setForm({ ...form, aktif: e.target.checked })}
                className="w-4 h-4 accent-[#0E5A3E]"
              />
              <span>Akun aktif (dapat masuk ke sistem)</span>
            </label>
          )}

          <div className="pt-2 flex justify-end gap-2.5">
            <button type="button" onClick={() => setEditModal(null)} className={BTN_SECONDARY}>
              Batal
            </button>
            <button type="submit" disabled={saving} className={BTN_PRIMARY}>
              {saving ? 'Menyimpan...' : 'Simpan Akun'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Dedicated Reset / Change Password Modal */}
      <Modal
        open={pwModalUser !== null}
        onClose={() => setPwModalUser(null)}
        title="Ubah / Reset Kata Sandi"
        subtitle={pwModalUser ? `${pwModalUser.nama} (${pwModalUser.username}) · ${ROLE_LABELS[pwModalUser.role]}` : undefined}
        maxWidth="max-w-md"
      >
        {pwModalUser && (
          <form onSubmit={handleSavePassword} className="space-y-4">
            <p className="text-xs text-[#526058] leading-relaxed bg-[#FAF8F2] p-3.5 rounded-md border border-[#E4DFCE]">
              Kata sandi akan langsung diperbarui dalam bentuk terenkripsi di server. Sesi login lama milik pengguna ini akan otomatis dikeluarkan.
            </p>

            <div>
              <label htmlFor="reset-pw-new" className={LABEL_CLASS}>Kata Sandi Baru</label>
              <div className="relative">
                <input
                  id="reset-pw-new"
                  type={showNewPw ? 'text' : 'password'}
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  className={`${INPUT_CLASS} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowNewPw((v) => !v)}
                  aria-label={showNewPw ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#6A7870] hover:text-[#17211C]"
                >
                  {showNewPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="reset-pw-conf" className={LABEL_CLASS}>Konfirmasi Kata Sandi Baru</label>
              <input
                id="reset-pw-conf"
                type={showNewPw ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi baru"
                className={INPUT_CLASS}
              />
            </div>

            <div className="pt-2 flex justify-end gap-2.5">
              <button type="button" onClick={() => setPwModalUser(null)} className={BTN_SECONDARY}>
                Batal
              </button>
              <button type="submit" disabled={saving} className={BTN_PRIMARY}>
                <KeyRound className="w-4 h-4" />
                {saving ? 'Menyimpan...' : 'Simpan Kata Sandi'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
