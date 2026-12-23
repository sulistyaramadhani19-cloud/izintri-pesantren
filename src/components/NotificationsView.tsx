import React, { useEffect, useState } from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import type { NotificationRecord } from '../../shared/types';
import { apiFetch } from '../lib/api';
import { formatDateTimeWib, formatRelativeTime } from '../lib/format';
import { BTN_SECONDARY, EmptyState, PageHeader } from './ui';

export function NotificationsView({
  refreshKey,
  onUnreadChange,
  onOpenPermit,
  onOpenCalendar,
}: {
  refreshKey: number;
  onUnreadChange: (count: number) => void;
  onOpenPermit: (id: number) => void;
  onOpenCalendar: () => void;
}) {
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  async function load() {
    setLoading(true);
    try {
      const res = await apiFetch<{ notifications: NotificationRecord[]; unread_count: number }>('/api/notifications');
      setItems(res.notifications);
      onUnreadChange(res.unread_count);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [refreshKey]);

  async function markRead(n: NotificationRecord) {
    if (!n.dibaca) {
      await apiFetch(`/api/notifications/${n.id}/read`, { method: 'POST' }).catch(() => {});
      setItems((prev) => {
        const next = prev.map((x) => (x.id === n.id ? { ...x, dibaca: true } : x));
        onUnreadChange(next.filter((x) => !x.dibaca).length);
        return next;
      });
    }
    if (n.target_type === 'permit' && n.target_id) {
      onOpenPermit(n.target_id);
    } else if (n.target_type === 'calendar') {
      onOpenCalendar();
    }
  }

  async function markAll() {
    await apiFetch('/api/notifications/read-all', { method: 'POST' }).catch(() => {});
    setItems((prev) => prev.map((x) => ({ ...x, dibaca: true })));
    onUnreadChange(0);
  }

  const unreadCount = items.filter((i) => !i.dibaca).length;
  const visible = filter === 'unread' ? items.filter((i) => !i.dibaca) : items;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Notifikasi"
        description="Pemberitahuan pengajuan izin, persetujuan, penolakan, penerbitan kode, perubahan kalender, dan pengingat wajib kembali."
        actions={
          unreadCount > 0 ? (
            <button type="button" onClick={markAll} className={BTN_SECONDARY}>
              <CheckCheck className="w-4 h-4" />
              Tandai Semua Dibaca
            </button>
          ) : undefined
        }
      />

      <section className="bg-white border border-[#E4E7E1] rounded-lg overflow-hidden">
        <div className="px-6 py-3.5 border-b border-[#ECEEE9] flex items-center gap-1">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${filter === 'all' ? 'bg-[#EEF4F0] text-[#0B3B2B]' : 'text-[#526058] hover:text-[#17211C]'}`}
          >
            Semua ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('unread')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md ${filter === 'unread' ? 'bg-[#EEF4F0] text-[#0B3B2B]' : 'text-[#526058] hover:text-[#17211C]'}`}
          >
            Belum Dibaca ({unreadCount})
          </button>
        </div>

        {loading ? (
          <p className="p-10 text-center text-sm text-[#526058]">Memuat notifikasi...</p>
        ) : visible.length === 0 ? (
          <EmptyState
            title={filter === 'unread' ? 'Semua notifikasi sudah dibaca' : 'Belum ada notifikasi'}
            description="Pemberitahuan terbaru terkait perizinan dan kalender kepulangan akan muncul di sini."
          />
        ) : (
          <div className="divide-y divide-[#ECEEE9]">
            {visible.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => markRead(n)}
                className={`w-full px-6 py-4 text-left flex items-start gap-4 transition-colors ${
                  n.dibaca ? 'bg-white hover:bg-[#F9FAF8]' : 'bg-[#FAF8F2] hover:bg-[#F4EFE1]'
                }`}
              >
                <Bell className={`w-4 h-4 mt-1 shrink-0 ${n.dibaca ? 'text-[#8C9790]' : 'text-[#0E5A3E]'}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className={`text-sm ${n.dibaca ? 'font-medium text-[#2A352F]' : 'font-semibold text-[#17211C]'}`}>
                      {n.judul}
                    </p>
                    <span className="text-[11px] text-[#6A7870] whitespace-nowrap" title={formatDateTimeWib(n.created_at)}>
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[#526058] leading-relaxed">{n.pesan}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
