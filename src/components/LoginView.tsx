import React, { useEffect, useState } from 'react';
import { ArrowRight, Eye, EyeOff, Lock, User } from 'lucide-react';
import type { AuthUser, DemoAccountInfo } from '../../shared/types';
import { PESANTREN_INFO } from '../../shared/types';
import { apiFetch, ApiError } from '../lib/api';
import { ASSETS } from '../lib/assets';
import { BTN_PRIMARY, CrestLogo, INPUT_CLASS, LABEL_CLASS } from './ui';

interface AuthConfig {
  demo_mode: boolean;
  all_accounts_have_password?: boolean;
  demo_accounts: DemoAccountInfo[];
  needs_initial_setup: boolean;
}

export function LoginView({
  onAuthenticated,
}: {
  onAuthenticated: (token: string, user: AuthUser) => void;
}) {
  const [config, setConfig] = useState<AuthConfig | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoLoading, setDemoLoading] = useState<string | null>(null);
  const [showExtraWali, setShowExtraWali] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);

  // First-run setup state (only when demo mode disabled and no staff password configured)
  const [setupUser, setSetupUser] = useState<'pimpinan' | 'ustadzah'>('pimpinan');
  const [setupPassword, setSetupPassword] = useState('');
  const [setupConfirm, setSetupConfirm] = useState('');

  useEffect(() => {
    apiFetch<AuthConfig>('/api/auth/config')
      .then(setConfig)
      .catch(() =>
        setConfig({
          demo_mode: false,
          all_accounts_have_password: false,
          demo_accounts: [],
          needs_initial_setup: false,
        }),
      );
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password) {
      setError('Masukkan nama pengguna dan kata sandi.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: { username: username.trim(), password },
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk ke sistem.');
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin(demoUsername: string) {
    setError(null);
    setDemoLoading(demoUsername);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/demo-login', {
        method: 'POST',
        body: { username: demoUsername },
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal masuk dengan akun demo.');
    } finally {
      setDemoLoading(null);
    }
  }

  async function handleClaimInitial(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (setupPassword.length < 8) {
      setError('Kata sandi minimal 8 karakter.');
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError('Konfirmasi kata sandi tidak sama.');
      return;
    }
    setLoading(true);
    try {
      const data = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/claim-initial', {
        method: 'POST',
        body: { username: setupUser, password: setupPassword },
      });
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Gagal menyimpan kata sandi awal.');
    } finally {
      setLoading(false);
    }
  }

  const primaryDemos = (config?.demo_accounts ?? []).filter((a) => a.username !== 'wali.fatimah');
  const secondaryDemo = (config?.demo_accounts ?? []).find((a) => a.username === 'wali.fatimah');

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 items-stretch bg-white">
      {/* Left architectural panel */}
      <div className="relative hidden lg:flex lg:col-span-6 xl:col-span-7 flex-col justify-between bg-[#0B3B2B] overflow-hidden">
        {!heroFailed ? (
          <img
            src={ASSETS.courtyardHero}
            alt="Halaman Pondok Pesantren Al-Munawwarah dengan serambi lengkung bernuansa Islami"
            referrerPolicy="no-referrer"
            onError={() => setHeroFailed(true)}
            className="absolute inset-0 w-full h-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-[#0B3B2B] via-[#0E4A35] to-[#07261B]" />
        )}
        <div
          className="absolute inset-0 bg-gradient-to-t from-[#062218]/92 via-[#082B1F]/40 to-[#062218]/30"
          aria-hidden="true"
        />

        <div className="relative z-10 p-10 xl:p-14 flex items-center gap-3.5">
          <CrestLogo className="w-11 h-11 p-0.5" />
          <span className="font-display text-2xl font-semibold tracking-tight text-white">IZINTRI</span>
        </div>

        <div className="relative z-10 p-10 xl:p-14 max-w-2xl">
          <p className="text-sm font-medium text-[#E8D5A7] tracking-wide">
            {PESANTREN_INFO.nama}
          </p>
          <h1 className="mt-3 text-3xl xl:text-[42px] font-semibold text-white leading-[1.15] tracking-tight">
            Administrasi perizinan dan kepulangan santri yang tertib dan terverifikasi.
          </h1>
          <p className="mt-4 text-[15px] text-[#E3EBE6] leading-relaxed max-w-xl">
            Wali santri mengajukan izin dari rumah, Pimpinan Pondok memutuskan secara langsung, dan Ustadzah Pengasuh memverifikasi kode serta mencetak surat resmi.
          </p>
          <div className="mt-7 pt-6 border-t border-white/20 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#D7E3DC]">
            <span>Pengajuan Daring</span>
            <span aria-hidden="true" className="text-[#D4B26A]">·</span>
            <span>Persetujuan Pimpinan</span>
            <span aria-hidden="true" className="text-[#D4B26A]">·</span>
            <span>Kode Unik Sekali Pakai</span>
            <span aria-hidden="true" className="text-[#D4B26A]">·</span>
            <span>Surat Resmi PDF</span>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="lg:col-span-6 xl:col-span-5 flex flex-col justify-center px-6 py-10 sm:px-12 lg:px-14 bg-white">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center gap-3 mb-7 lg:hidden">
            <CrestLogo className="w-10 h-10 border border-[#E4E7E1] p-0.5" />
            <div>
              <span className="font-display text-xl font-semibold text-[#0B3B2B] block leading-none">IZINTRI</span>
              <span className="text-xs text-[#526058]">Pondok Pesantren Al-Munawwarah</span>
            </div>
          </div>

          {config?.needs_initial_setup ? (
            <>
              <h2 className="text-2xl font-semibold text-[#17211C] tracking-tight">Pengaturan Kata Sandi Awal</h2>
              <p className="mt-1.5 text-sm text-[#526058] leading-relaxed">
                Mode demo dinonaktifkan. Tetapkan kata sandi pertama untuk akun pengelola agar dapat masuk ke sistem.
              </p>
              <form onSubmit={handleClaimInitial} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="setup-user" className={LABEL_CLASS}>Akun Pengelola</label>
                  <select
                    id="setup-user"
                    value={setupUser}
                    onChange={(e) => setSetupUser(e.target.value as 'pimpinan' | 'ustadzah')}
                    className={INPUT_CLASS}
                  >
                    <option value="pimpinan">Pimpinan Pondok (pimpinan)</option>
                    <option value="ustadzah">Admin / Ustadzah Pengasuh (ustadzah)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="setup-pass" className={LABEL_CLASS}>Kata Sandi Baru</label>
                  <input
                    id="setup-pass"
                    type="password"
                    required
                    minLength={8}
                    value={setupPassword}
                    onChange={(e) => setSetupPassword(e.target.value)}
                    placeholder="Minimal 8 karakter"
                    className={INPUT_CLASS}
                  />
                </div>
                <div>
                  <label htmlFor="setup-confirm" className={LABEL_CLASS}>Ulangi Kata Sandi</label>
                  <input
                    id="setup-confirm"
                    type="password"
                    required
                    minLength={8}
                    value={setupConfirm}
                    onChange={(e) => setSetupConfirm(e.target.value)}
                    placeholder="Ketik ulang kata sandi"
                    className={INPUT_CLASS}
                  />
                </div>
                {error && (
                  <p className="text-sm text-[#B42318] bg-[#FEF3F2] px-3.5 py-2.5 rounded-md border border-[#F6D3D0]">
                    {error}
                  </p>
                )}
                <button type="submit" disabled={loading} className={`${BTN_PRIMARY} w-full py-2.5`}>
                  {loading ? 'Menyimpan...' : 'Simpan & Masuk'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h2 className="text-2xl font-semibold text-[#17211C] tracking-tight">Masuk ke IZINTRI</h2>
              <p className="mt-1.5 text-sm text-[#526058]">
                Gunakan akun yang terdaftar untuk mengakses layanan perizinan pondok.
              </p>

              <form onSubmit={handleLogin} className="mt-6 space-y-4">
                <div>
                  <label htmlFor="login-username" className={LABEL_CLASS}>Nama Pengguna</label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#6A7870] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-username"
                      type="text"
                      autoComplete="username"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="Contoh: pimpinan, ustadzah, wali.aisyah"
                      className={`${INPUT_CLASS} pl-10`}
                    />
                  </div>
                </div>

                <div>
                  <label htmlFor="login-password" className={LABEL_CLASS}>Kata Sandi</label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-[#6A7870] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Masukkan kata sandi"
                      className={`${INPUT_CLASS} pl-10 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#6A7870] hover:text-[#17211C]"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {error && (
                  <p className="text-[13px] text-[#B42318] bg-[#FEF3F2] px-3.5 py-2.5 rounded-md border border-[#F6D3D0] leading-snug">
                    {error}
                  </p>
                )}

                <button type="submit" disabled={loading || demoLoading !== null} className={`${BTN_PRIMARY} w-full py-2.5`}>
                  {loading ? 'Memeriksa akun...' : 'Masuk'}
                </button>
              </form>

              {config?.demo_mode && !config?.all_accounts_have_password && primaryDemos.length > 0 && (
                <div className="mt-7 pt-6 border-t border-[#ECEEE9]">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-[13px] font-semibold text-[#17211C]">Akses Demo Cepat</h3>
                    <span className="text-xs text-[#6A7870]">Pilih peran untuk simulasi</span>
                  </div>
                  <div className="divide-y divide-[#ECEEE9] border border-[#E4E7E1] rounded-md overflow-hidden">
                    {primaryDemos.map((acc) => (
                      <button
                        key={acc.username}
                        type="button"
                        disabled={loading || demoLoading !== null}
                        onClick={() => handleDemoLogin(acc.username)}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left bg-white hover:bg-[#F5F8F5] transition-colors disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13px]">
                            <span className="font-semibold text-[#17211C] truncate">{acc.role_label}</span>
                            <span className="text-[#9AA59E]" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-[#526058] truncate">{acc.username}</span>
                          </div>
                          <p className="text-xs text-[#526058] truncate mt-0.5">{acc.nama}</p>
                        </div>
                        <span className="text-xs font-medium text-[#0E5A3E] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          {demoLoading === acc.username ? 'Masuk...' : (
                            <>
                              Masuk
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          )}
                        </span>
                      </button>
                    ))}
                    {showExtraWali && secondaryDemo && (
                      <button
                        type="button"
                        disabled={loading || demoLoading !== null}
                        onClick={() => handleDemoLogin(secondaryDemo.username)}
                        className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left bg-[#FAF8F2] hover:bg-[#F3EFE2] transition-colors disabled:opacity-60"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-[13px]">
                            <span className="font-semibold text-[#17211C] truncate">Wali Santri (Pembanding)</span>
                            <span className="text-[#9AA59E]" aria-hidden="true">·</span>
                            <span className="font-mono text-xs text-[#526058] truncate">{secondaryDemo.username}</span>
                          </div>
                          <p className="text-xs text-[#526058] truncate mt-0.5">{secondaryDemo.nama} — uji isolasi data anak</p>
                        </div>
                        <span className="text-xs font-medium text-[#0E5A3E] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                          {demoLoading === secondaryDemo.username ? 'Masuk...' : (
                            <>
                              Masuk
                              <ArrowRight className="w-3.5 h-3.5" />
                            </>
                          )}
                        </span>
                      </button>
                    )}
                  </div>
                  {secondaryDemo && (
                    <button
                      type="button"
                      onClick={() => setShowExtraWali((v) => !v)}
                      className="mt-2.5 text-xs text-[#526058] hover:text-[#0E5A3E] underline underline-offset-2"
                    >
                      {showExtraWali ? 'Sembunyikan akun wali pembanding' : 'Tampilkan akun wali pembanding (uji isolasi data)'}
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
