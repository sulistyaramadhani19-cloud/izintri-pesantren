import React, { useState } from 'react';
import { KeyRound, Save } from 'lucide-react';
import { ROLE_LABELS } from '../../shared/types';
import type { AuthUser } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { formatDateId } from '../lib/format';
import { BTN_PRIMARY, INPUT_CLASS, LABEL_CLASS, PageHeader } from './ui';

export function ProfileView({
  user,
  onUserUpdated,
  onToast,
}: {
  user: AuthUser;
  onUserUpdated: (user: AuthUser) => void;
  onToast: (type: 'success' | 'error' | 'info', msg: string) => void;
}) {
  const [nama, setNama] = useState(user.nama);
  const [noHp, setNoHp] = useState(user.no_hp ?? '');
  const [email, setEmail] = useState(user.email ?? '');
  const [alamat, setAlamat] = useState(user.alamat ?? '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPass, setSavingPass] = useState(false);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/profile', {
        method: 'PUT',
        body: { nama: nama.trim(), no_hp: noHp.trim(), email: email.trim(), alamat: alamat.trim() },
      });
      onUserUpdated(res.user);
      onToast('success', 'Profil akun berhasil diperbarui.');
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal memperbarui profil.');
    } finally {
      setSavingProfile(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      onToast('error', 'Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      onToast('error', 'Konfirmasi kata sandi baru tidak sama.');
      return;
    }
    setSavingPass(true);
    try {
      const res = await apiFetch<{ user: AuthUser; message: string }>('/api/profile/password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      onUserUpdated(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      onToast('success', res.message);
    } catch (err) {
      onToast('error', err instanceof ApiError ? err.message : 'Gagal memperbarui kata sandi.');
    } finally {
      setSavingPass(false);
    }
  }

  const pageTitle = user.role === 'wali' || user.role === 'santri' ? 'Profil Akun' : 'Pengaturan Akun';

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title={pageTitle}
        description="Perbarui informasi kontak akun Anda serta kelola kata sandi secara aman. Kata sandi disimpan dalam bentuk terenkripsi di server."
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2 pb-4 border-b border-[#ECEEE9]">
          <h2 className="text-base font-semibold text-[#17211C] font-sans">Informasi Akun</h2>
          <span className="text-xs text-[#6A7870]">
            {ROLE_LABELS[user.role]} · Terdaftar {formatDateId(user.created_at, true)}
          </span>
        </div>

        <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="p-user" className={LABEL_CLASS}>Nama Pengguna</label>
              <input id="p-user" type="text" value={user.username} disabled className={`${INPUT_CLASS} font-mono`} />
            </div>
            <div>
              <label htmlFor="p-role" className={LABEL_CLASS}>Peran Akses</label>
              <input id="p-role" type="text" value={ROLE_LABELS[user.role]} disabled className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="p-nama" className={LABEL_CLASS}>Nama Lengkap</label>
              <input id="p-nama" type="text" required value={nama} onChange={(e) => setNama(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="p-hp" className={LABEL_CLASS}>Nomor Telepon</label>
              <input id="p-hp" type="tel" value={noHp} onChange={(e) => setNoHp(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div>
              <label htmlFor="p-email" className={LABEL_CLASS}>Email</label>
              <input id="p-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={INPUT_CLASS} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="p-alamat" className={LABEL_CLASS}>Alamat</label>
              <textarea id="p-alamat" rows={2} value={alamat} onChange={(e) => setAlamat(e.target.value)} className={INPUT_CLASS} />
            </div>
          </div>
          <div className="pt-2">
            <button type="submit" disabled={savingProfile} className={BTN_PRIMARY}>
              <Save className="w-4 h-4" />
              {savingProfile ? 'Menyimpan...' : 'Simpan Perubahan'}
            </button>
          </div>
        </form>
      </section>

      <section className="bg-white border border-[#E4E7E1] rounded-lg p-6 sm:p-8">
        <div className="pb-4 border-b border-[#ECEEE9]">
          <h2 className="text-base font-semibold text-[#17211C] font-sans">Keamanan &amp; Kata Sandi</h2>
          <p className="mt-1 text-xs text-[#526058]">
            {user.has_password
              ? 'Setelah kata sandi diganti, sesi pada perangkat lain akan otomatis dikeluarkan.'
              : 'Akun demo ini belum memiliki kata sandi pribadi. Anda dapat menetapkannya di bawah agar bisa masuk melalui formulir standar.'}
          </p>
        </div>

        <form onSubmit={handleChangePassword} className="mt-5 space-y-4 max-w-md">
          {user.has_password && (
            <div>
              <label htmlFor="pw-cur" className={LABEL_CLASS}>Kata Sandi Saat Ini</label>
              <input
                id="pw-cur"
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          )}
          <div>
            <label htmlFor="pw-new" className={LABEL_CLASS}>Kata Sandi Baru</label>
            <input
              id="pw-new"
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimal 8 karakter"
              className={INPUT_CLASS}
            />
          </div>
          <div>
            <label htmlFor="pw-conf" className={LABEL_CLASS}>Ulangi Kata Sandi Baru</label>
            <input
              id="pw-conf"
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ketik ulang kata sandi baru"
              className={INPUT_CLASS}
            />
          </div>
          <div className="pt-1">
            <button type="submit" disabled={savingPass} className={BTN_PRIMARY}>
              <KeyRound className="w-4 h-4" />
              {savingPass ? 'Memperbarui...' : user.has_password ? 'Ubah Kata Sandi' : 'Tetapkan Kata Sandi'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
