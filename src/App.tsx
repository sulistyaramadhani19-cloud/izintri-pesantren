import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { AuthUser } from '../shared/types';
import { apiFetch, setAuthToken } from './lib/api';
import { AppShell } from './components/AppShell';
import type { NavKey } from './components/AppShell';
import { ApplyPermitView } from './components/ApplyPermitView';
import { CalendarView } from './components/CalendarView';
import { DashboardView } from './components/DashboardView';
import { GateLogView } from './components/GateLogView';
import { LoginView } from './components/LoginView';
import { NotificationsView } from './components/NotificationsView';
import { PermitDetailDrawer } from './components/PermitDetailDrawer';
import { PermissionsView } from './components/PermissionsView';
import { ProfileView } from './components/ProfileView';
import { ReportsView } from './components/ReportsView';
import { SantriStatusView } from './components/SantriStatusView';
import { StudentsAccountsView } from './components/StudentsAccountsView';
import { ToastContainer } from './components/ui';
import type { ToastItem } from './components/ui';
import { UserManagementView } from './components/UserManagementView';
import { VerifyCodeView } from './components/VerifyCodeView';
import { WaliChildrenView } from './components/WaliChildrenView';
import { WaliCodeView } from './components/WaliCodeView';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [activeNav, setActiveNav] = useState<NavKey>('beranda');
  const [refreshKey, setRefreshKey] = useState(0);
  const [selectedPermitId, setSelectedPermitId] = useState<number | null>(null);
  const [applyStudentId, setApplyStudentId] = useState<number | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = toastSeq.current;
    toastSeq.current += 1;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const syncBadges = useCallback(() => {
    if (!user) return;
    apiFetch<{ unread_notifications: number; summary: { menunggu: number } }>('/api/dashboard')
      .then((d) => {
        setUnreadCount(d.unread_notifications);
        setPendingCount(d.summary.menunggu);
      })
      .catch(() => {});
  }, [user]);

  useEffect(() => {
    if (!user) return;
    syncBadges();
    const timer = window.setInterval(syncBadges, 45000);
    return () => window.clearInterval(timer);
  }, [user, syncBadges, refreshKey]);

  const handleCounts = useCallback((unread: number, pending: number) => {
    setUnreadCount(unread);
    setPendingCount(pending);
  }, []);

  function handleAuthenticated(token: string, authedUser: AuthUser) {
    setAuthToken(token);
    setUser(authedUser);
    setActiveNav('beranda');
    setSelectedPermitId(null);
    setApplyStudentId(null);
    setRefreshKey((k) => k + 1);
  }

  async function handleLogout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore session already expired
    }
    setAuthToken(null);
    setUser(null);
    setSelectedPermitId(null);
    setUnreadCount(0);
    setPendingCount(0);
    pushToast('info', 'Anda telah keluar dari sistem.');
  }

  function handleNavigate(nav: NavKey) {
    setActiveNav(nav);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (!user) {
    return (
      <>
        <LoginView onAuthenticated={handleAuthenticated} />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  function renderView() {
    if (!user) return null;
    switch (activeNav) {
      case 'beranda':
        return (
          <DashboardView
            user={user}
            refreshKey={refreshKey}
            onNavigate={handleNavigate}
            onOpenPermit={setSelectedPermitId}
            onCounts={handleCounts}
          />
        );
      case 'pengajuan':
        return (
          <PermissionsView
            mode="pengajuan"
            user={user}
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
            onDataChanged={bumpRefresh}
          />
        );
      case 'cetak-surat':
        return (
          <PermissionsView
            mode="cetak-surat"
            user={user}
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
            onDataChanged={bumpRefresh}
          />
        );
      case 'status':
        if (user.role === 'santri') {
          return <SantriStatusView refreshKey={refreshKey} onOpenPermit={setSelectedPermitId} />;
        }
        return (
          <PermissionsView
            mode="status"
            user={user}
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onNavigateApply={() => handleNavigate('ajukan')}
            onToast={pushToast}
            onDataChanged={bumpRefresh}
          />
        );
      case 'riwayat':
        return (
          <PermissionsView
            mode="riwayat"
            user={user}
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
            onDataChanged={bumpRefresh}
          />
        );
      case 'ajukan':
        return (
          <ApplyPermitView
            user={user}
            preselectedStudentId={applyStudentId}
            onToast={pushToast}
            onSubmitted={() => {
              setApplyStudentId(null);
              bumpRefresh();
              handleNavigate('status');
            }}
          />
        );
      case 'verifikasi':
        return (
          <VerifyCodeView
            onVerified={bumpRefresh}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
          />
        );
      case 'keluar-masuk':
        return (
          <GateLogView
            refreshKey={refreshKey}
            onChanged={bumpRefresh}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
          />
        );
      case 'kode':
        return (
          <WaliCodeView
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
          />
        );
      case 'data-anak':
        return (
          <WaliChildrenView
            refreshKey={refreshKey}
            onApplyFor={(sid) => {
              setApplyStudentId(sid);
              handleNavigate('ajukan');
            }}
            onOpenPermit={setSelectedPermitId}
          />
        );
      case 'data-santri':
        return (
          <StudentsAccountsView
            refreshKey={refreshKey}
            onChanged={bumpRefresh}
            onToast={pushToast}
          />
        );
      case 'manajemen-akun':
        return (
          <UserManagementView
            currentUser={user}
            refreshKey={refreshKey}
            onChanged={bumpRefresh}
            onToast={pushToast}
          />
        );
      case 'kalender':
        return (
          <CalendarView
            user={user}
            refreshKey={refreshKey}
            onChanged={bumpRefresh}
            onToast={pushToast}
          />
        );
      case 'laporan':
        return (
          <ReportsView
            refreshKey={refreshKey}
            onOpenPermit={setSelectedPermitId}
            onToast={pushToast}
          />
        );
      case 'notifikasi':
        return (
          <NotificationsView
            refreshKey={refreshKey}
            onUnreadChange={setUnreadCount}
            onOpenPermit={setSelectedPermitId}
            onOpenCalendar={() => handleNavigate('kalender')}
          />
        );
      case 'pengaturan':
        return <ProfileView user={user} onUserUpdated={setUser} onToast={pushToast} />;
      default:
        return null;
    }
  }

  return (
    <>
      <AppShell
        user={user}
        activeNav={activeNav}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
        unreadCount={unreadCount}
        pendingCount={pendingCount}
      >
        {renderView()}
      </AppShell>

      <PermitDetailDrawer
        permitId={selectedPermitId}
        user={user}
        onClose={() => setSelectedPermitId(null)}
        onUpdated={bumpRefresh}
        onToast={pushToast}
        onGoToVerify={user.role === 'admin' ? () => handleNavigate('verifikasi') : undefined}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}

export default App;
