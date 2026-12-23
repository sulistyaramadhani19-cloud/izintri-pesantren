import React, { useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  CalendarDays,
  ClipboardCheck,
  FilePlus2,
  FileText,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Printer,
  Settings,
  ShieldCheck,
  UserCircle2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser, UserRole } from '../../shared/types';
import { ROLE_LABELS } from '../../shared/types';
import { CrestLogo } from './ui';

export type NavKey =
  | 'beranda'
  | 'pengajuan'
  | 'kalender'
  | 'riwayat'
  | 'laporan'
  | 'notifikasi'
  | 'pengaturan'
  | 'data-santri'
  | 'manajemen-akun'
  | 'verifikasi'
  | 'cetak-surat'
  | 'keluar-masuk'
  | 'data-anak'
  | 'ajukan'
  | 'status'
  | 'kode';

interface NavItem {
  key: NavKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ROLE_MENUS: Record<UserRole, NavItem[]> = {
  pimpinan: [
    { key: 'beranda', label: 'Beranda', icon: LayoutDashboard },
    { key: 'pengajuan', label: 'Pengajuan Izin', icon: ClipboardCheck },
    { key: 'kalender', label: 'Kalender Kepulangan', icon: CalendarDays },
    { key: 'riwayat', label: 'Riwayat Perizinan', icon: History },
    { key: 'laporan', label: 'Laporan', icon: BarChart3 },
    { key: 'manajemen-akun', label: 'Manajemen Akun Pengguna', icon: UserCog },
    { key: 'notifikasi', label: 'Notifikasi', icon: Bell },
    { key: 'pengaturan', label: 'Pengaturan Akun', icon: Settings },
  ],
  admin: [
    { key: 'beranda', label: 'Beranda', icon: LayoutDashboard },
    { key: 'data-santri', label: 'Data Santri', icon: Users },
    { key: 'manajemen-akun', label: 'Manajemen Akun Pengguna', icon: UserCog },
    { key: 'verifikasi', label: 'Verifikasi Kode', icon: ShieldCheck },
    { key: 'cetak-surat', label: 'Cetak Surat Izin', icon: Printer },
    { key: 'keluar-masuk', label: 'Pencatatan Keluar-Masuk', icon: ArrowLeftRight },
    { key: 'kalender', label: 'Kalender Kepulangan', icon: CalendarDays },
    { key: 'riwayat', label: 'Riwayat Perizinan', icon: History },
    { key: 'notifikasi', label: 'Notifikasi', icon: Bell },
    { key: 'pengaturan', label: 'Pengaturan Akun', icon: Settings },
  ],
  wali: [
    { key: 'beranda', label: 'Beranda', icon: LayoutDashboard },
    { key: 'data-anak', label: 'Data Anak', icon: Users },
    { key: 'ajukan', label: 'Ajukan Izin', icon: FilePlus2 },
    { key: 'status', label: 'Status Perizinan', icon: FileText },
    { key: 'kode', label: 'Kode Verifikasi', icon: KeyRound },
    { key: 'kalender', label: 'Kalender Kepulangan', icon: CalendarDays },
    { key: 'riwayat', label: 'Riwayat Izin', icon: History },
    { key: 'notifikasi', label: 'Notifikasi', icon: Bell },
    { key: 'pengaturan', label: 'Profil Akun', icon: UserCircle2 },
  ],
  santri: [
    { key: 'beranda', label: 'Beranda', icon: LayoutDashboard },
    { key: 'status', label: 'Status Izin', icon: FileText },
    { key: 'kalender', label: 'Jadwal Kepulangan', icon: CalendarDays },
    { key: 'riwayat', label: 'Riwayat Izin', icon: History },
    { key: 'notifikasi', label: 'Notifikasi', icon: Bell },
    { key: 'pengaturan', label: 'Profil Akun', icon: UserCircle2 },
  ],
};

export function AppShell({
  user,
  activeNav,
  onNavigate,
  onLogout,
  unreadCount,
  pendingCount,
  children,
}: {
  user: AuthUser;
  activeNav: NavKey;
  onNavigate: (key: NavKey) => void;
  onLogout: () => void;
  unreadCount: number;
  pendingCount: number;
  children: React.ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const menu = ROLE_MENUS[user.role];
  const currentItem = menu.find((m) => m.key === activeNav) ?? menu[0];

  function handleSelect(key: NavKey) {
    onNavigate(key);
    setMobileOpen(false);
  }

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B3B2B] text-[#EBF2EE]">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => handleSelect('beranda')}
          className="flex items-center gap-3 text-left whitespace-nowrap shrink-0"
        >
          <CrestLogo className="w-8 h-8 p-0.5" />
          <span className="font-display text-xl font-semibold tracking-tight text-white">IZINTRI</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          aria-label="Tutup menu"
          className="lg:hidden p-1.5 text-[#D2E0D8] hover:text-white rounded-md"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5" aria-label="Menu utama">
        {menu.map((item) => {
          const Icon = item.icon;
          const active = item.key === activeNav;
          const count =
            item.key === 'notifikasi' && unreadCount > 0
              ? unreadCount
              : item.key === 'pengajuan' && user.role === 'pimpinan' && pendingCount > 0
                ? pendingCount
                : 0;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => handleSelect(item.key)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-md text-[13.5px] transition-colors text-left ${
                active
                  ? 'bg-white/12 text-white font-semibold'
                  : 'text-[#CFE0D6] hover:bg-white/6 hover:text-white font-normal'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E3C170]' : 'text-[#A3BEB0]'}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {count > 0 && (
                <span className="text-xs font-mono tabular-nums text-[#E8C97E] font-semibold shrink-0">
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-white/10 shrink-0">
        <div className="px-1.5 mb-3">
          <p className="text-[13px] font-semibold text-white truncate">{user.nama}</p>
          <p className="text-xs text-[#B6CCC0] truncate mt-0.5">{ROLE_LABELS[user.role]}</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-[#E5EFE9] bg-white/8 hover:bg-white/14 rounded-md transition-colors whitespace-nowrap"
        >
          <LogOut className="w-4 h-4" />
          <span>Keluar</span>
        </button>
      </div>
    </div>
  );

  const primaryAction =
    user.role === 'wali' && activeNav !== 'ajukan'
      ? { label: 'Ajukan Izin', target: 'ajukan' as NavKey }
      : user.role === 'admin' && activeNav !== 'verifikasi'
        ? { label: 'Verifikasi Kode', target: 'verifikasi' as NavKey }
        : user.role === 'pimpinan' && activeNav !== 'pengajuan' && pendingCount > 0
          ? { label: `Tinjau Pengajuan (${pendingCount})`, target: 'pengajuan' as NavKey }
          : null;

  return (
    <div className="min-h-screen flex bg-[#F7F8F5]">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {/* Mobile slide-over */}
      {mobileOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-[#071E16]/50" onClick={() => setMobileOpen(false)} aria-hidden="true" />
          <aside className="relative z-10 w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-64">
        <header className="sticky top-0 z-20 h-14 sm:h-16 bg-white border-b border-[#E4E7E1] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 text-[#17211C] hover:bg-[#F2F4F0] rounded-md shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#6A7870] whitespace-nowrap shrink-0">Al-Munawwarah</span>
              <span className="hidden sm:inline text-[#C2C9C0]" aria-hidden="true">/</span>
              <span className="font-semibold text-[#17211C] truncate">{currentItem.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('notifikasi')}
              aria-label={`Notifikasi${unreadCount > 0 ? `, ${unreadCount} belum dibaca` : ''}`}
              className="relative inline-flex items-center gap-1.5 px-2.5 py-2 text-sm text-[#39463F] hover:text-[#0B3B2B] hover:bg-[#F3F5F2] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <Bell className="w-4 h-4" />
              {unreadCount > 0 && (
                <span className="text-xs font-mono font-semibold tabular-nums text-[#0E5A3E]">
                  {unreadCount}
                </span>
              )}
            </button>
            {primaryAction && (
              <button
                type="button"
                onClick={() => onNavigate(primaryAction.target)}
                className="px-3.5 py-2 text-[13px] font-medium text-white bg-[#0E5A3E] hover:bg-[#0A4630] rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                {primaryAction.label}
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
