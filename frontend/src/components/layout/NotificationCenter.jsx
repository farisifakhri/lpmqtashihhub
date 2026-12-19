import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Bell, Check, Clock, ArrowRight, Loader2, RefreshCw } from 'lucide-react';
import { clsx } from 'clsx';
import { Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { notificationApi } from '@/api/notification.api';
import { NotificationInbox } from './NotificationInbox';

const READ_NOTIFICATION_RETENTION_MS = 24 * 60 * 60 * 1000;

function isReadNotificationRecent(item, now = Date.now()) {
  if (!item.read_at) return false;
  const readAt = new Date(item.read_at).getTime();
  return Number.isFinite(readAt) && readAt >= now - READ_NOTIFICATION_RETENTION_MS;
}

function formatRelativeTime(isoString) {
  if (!isoString) return '';
  try {
    const date = new Date(isoString);
    const diffMs = Date.now() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    if (diffMins < 1) return 'Baru saja';
    if (diffMins < 60) return `${diffMins} menit lalu`;
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours < 24) return `${diffHours} jam lalu`;
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return 'Kemarin';
    if (diffDays < 7) return `${diffDays} hari lalu`;
    return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
  } catch {
    return '';
  }
}

function resolveLink(item, activeRole) {
  const type = item.type;
  const regId = item.registration_id;
  const payload = item.payload || {};
  const query = (params) => new URLSearchParams(params).toString();
  const verificationDetailLink = (assignmentId) => {
    const path = `/internal/verifications/${encodeURIComponent(assignmentId)}`;
    return regId ? `${path}?fallback_registration_id=${encodeURIComponent(regId)}` : path;
  };

  // Buka aksi yang tepat ketika notifikasi menyertakan ID pekerjaan.
  if ((type === 'SIGNATURE_REQUEST' || type === 'STT_READY_FOR_SIGNATURE' || type === 'PARAF_REQUIRED') && payload.document_id) {
    return `/internal/signatures?tab=NEED_MY_SIGN&document_id=${encodeURIComponent(payload.document_id)}`;
  }
  if (type === 'PAYMENT_SUBMITTED' && payload.payment_id) {
    return `/internal/payments?payment_id=${encodeURIComponent(payload.payment_id)}`;
  }
  if (type === 'VERIFICATION_ASSIGNMENT_REQUIRED') {
    const params = { tab: 'NEED_ASSIGNMENT' };
    const registrationId = payload.registration_id || regId;
    if (registrationId) params.registration_id = registrationId;
    if (payload.registration_no) params.search = payload.registration_no;
    return `/internal/verifications?${query(params)}`;
  }
  if (type === 'HANDOVER_PENDING') {
    return payload.handover_id
      ? `/internal/distributions/handover?tab=PENDING&handover_id=${encodeURIComponent(payload.handover_id)}`
      : `/internal/distributions/handover?${query({ tab: 'PENDING', ...(regId ? { registration_id: regId } : {}) })}`;
  }
  if (type === 'ASSIGNMENT' && activeRole === 'PENTASHIH' && payload.assignment_id) {
    return `/internal/tashih?assignment_id=${encodeURIComponent(payload.assignment_id)}`;
  }
  if (type === 'APPROVAL_REQUEST' && payload.assignment_id) {
    return verificationDetailLink(payload.assignment_id);
  }

  // Tautan backend tetap digunakan untuk alur yang sudah memiliki tujuan khusus,
  // misalnya persetujuan sidang distributor dan detail penugasan verifikator.
  if (typeof payload.link === 'string' && payload.link.startsWith('/')) {
    if (regId && payload.link.startsWith('/internal/verifications/')) {
      const [path, search = ''] = payload.link.split('?');
      const params = new URLSearchParams(search);
      params.set('fallback_registration_id', regId);
      return `${path}?${params.toString()}`;
    }
    return payload.link;
  }

  if (type === 'SIGNATURE_REQUEST' || type === 'STT_READY_FOR_SIGNATURE' || type === 'PARAF_REQUIRED') {
    return '/internal/signatures?tab=NEED_MY_SIGN';
  }

  if (activeRole === 'PENERBIT') {
    if (type === 'PAYMENT_PROOF_RETURNED' && regId) {
      return `/publisher/billing?${query({ registration_id: regId })}`;
    }
    if (type?.includes('PAYMENT') && regId) {
      return `/publisher/billing?${query({ registration_id: regId })}`;
    }
    if (regId) return `/publisher/registrations/${regId}`;
    return '/publisher/registrations';
  }

  // 2. Internal roles: prioritaskan assignment_id untuk deep-link pemeriksaan
  if (payload.assignment_id) {
    return verificationDetailLink(payload.assignment_id);
  }

  if (type === 'APPROVAL_REQUEST') {
    return '/internal/verifications?tab=WAITING_APPROVAL';
  }
  if (
    type === 'ASSIGNMENT' ||
    type === 'DOCUMENT_APPROVED' ||
    type === 'DRAFT_RETURNED' ||
    type === 'READY_TO_SEND'
  ) {
    return regId ? `/internal/verifications?id=${regId}` : '/internal/verifications';
  }
  if (type?.includes('PAYMENT')) {
    return '/internal/payments';
  }
  if (type?.includes('HANDOVER') || type?.includes('DISTRIBUTION')) {
    return '/internal/distributions';
  }
  if (regId) return `/internal/verifications?id=${regId}`;
  return '/internal';
}

function resolveDesc(item) {
  if (item.desc) return item.desc;
  if (item.payload?.notes) return item.payload.notes;
  if (item.payload?.reason) return item.payload.reason;
  if (item.payload?.nota_no) return `Nomor Disposisi: ${item.payload.nota_no}`;
  if (item.payload?.receipt_no) return `Nomor Tanda Terima: ${item.payload.receipt_no}`;
  return item.title;
}

export const NotificationCenter = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTab] = useState('ACTION_REQUIRED'); // 'ACTION_REQUIRED' | 'INFO'
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const dropdownRef = useRef(null);
  const unreadCountRequestRef = useRef(0);
  const pendingReadIdsRef = useRef(new Set());
  const { currentUser } = useAuth();

  const activeRole = currentUser?.activeRole || currentUser?.role || currentUser?.roles?.[0] || '';

  const fetchNotifications = useCallback(async () => {
    if (!currentUser) return;
    setLoading(true);
    setError(null);
    try {
      const res = await notificationApi.getNotifications();
      const list = Array.isArray(res?.data) ? res.data : Array.isArray(res) ? res : [];
      setNotifications(list);
    } catch (err) {
      console.warn('[NotificationCenter] Gagal mengambil notifikasi:', err.message);
      setError('Gagal memuat pemberitahuan');
    } finally {
      setLoading(false);
    }
  }, [currentUser]);

  const fetchUnreadCount = useCallback(async () => {
    if (!currentUser) {
      unreadCountRequestRef.current += 1;
      setUnreadCount(0);
      return;
    }

    const requestId = ++unreadCountRequestRef.current;
    try {
      const res = await notificationApi.getUnreadCount();
      const count = res?.data;
      if (!Number.isSafeInteger(count) || count < 0) {
        throw new Error('Jumlah notifikasi belum dibaca tidak valid.');
      }
      if (requestId === unreadCountRequestRef.current) {
        setUnreadCount(count);
      }
    } catch (err) {
      console.warn('[NotificationCenter] Gagal mengambil jumlah notifikasi:', err.message);
    }
  }, [currentUser]);

  const refreshNotifications = useCallback(() => {
    fetchNotifications();
    fetchUnreadCount();
  }, [fetchNotifications, fetchUnreadCount]);

  useEffect(() => {
    fetchNotifications();
  }, [fetchNotifications]);

  // Refresh saat panel dibuka
  useEffect(() => {
    if (isOpen) {
      refreshNotifications();
    }
  }, [isOpen, refreshNotifications]);

  useEffect(() => {
    if (!currentUser) {
      unreadCountRequestRef.current += 1;
      setUnreadCount(0);
      return undefined;
    }

    fetchUnreadCount();
    const intervalId = window.setInterval(fetchUnreadCount, 30000);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') fetchUnreadCount();
    };
    window.addEventListener('focus', fetchUnreadCount);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', fetchUnreadCount);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [currentUser, fetchUnreadCount]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    const removeExpiredInformation = () => {
      const now = Date.now();
      setNotifications((prev) => {
        const next = prev.filter((item) => !item.read_at || isReadNotificationRecent(item, now));
        return next.length === prev.length ? prev : next;
      });
    };

    const intervalId = window.setInterval(removeExpiredInformation, 60000);
    return () => window.clearInterval(intervalId);
  }, []);

  const handleMarkAsRead = async (e, id) => {
    e.stopPropagation();
    if (pendingReadIdsRef.current.has(id)) return;

    pendingReadIdsRef.current.add(id);
    const wasUnread = notifications.some((item) => item.id === id && !item.read_at);
    try {
      await notificationApi.markAsRead(id);
      setNotifications((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, read_at: new Date().toISOString() } : item
        )
      );
      if (wasUnread) {
        setUnreadCount((prev) => Math.max(0, prev - 1));
      }
      fetchUnreadCount();
    } catch (err) {
      console.warn('[NotificationCenter] Gagal menandai dibaca:', err.message);
    } finally {
      pendingReadIdsRef.current.delete(id);
    }
  };

  const handleMarkAllAsRead = async () => {
    try {
      await notificationApi.markAllAsRead();
      const now = new Date().toISOString();
      setNotifications((prev) => prev.map((item) => (item.read_at ? item : { ...item, read_at: now })));
      setUnreadCount(0);
    } catch (err) {
      console.warn('[NotificationCenter] Gagal menandai semua dibaca:', err.message);
    }
  };

  const actionRequiredNotifications = notifications.filter((item) => !item.read_at);
  const infoNotifications = notifications.filter((item) => isReadNotificationRecent(item));

  const currentItems = tab === 'ACTION_REQUIRED' ? actionRequiredNotifications : infoNotifications;
  const unreadBadgeText = unreadCount > 99 ? '99+' : unreadCount;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="h-9 w-9 rounded-lg bg-surface-subtle/80 hover:bg-surface-strong/60 border border-line hover:border-brand-500/50 flex items-center justify-center text-ink-muted hover:text-brand-fg transition-all shadow-2xs relative cursor-pointer focus:outline-none focus:ring-2 focus:ring-brand-700/20"
        aria-label={`Pemberitahuan, ${unreadCount} belum dibaca`}
        title="Pemberitahuan"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 ? (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full border border-surface bg-civicGold-500 px-1 text-[10px] font-bold leading-none text-ink">
            <span aria-hidden="true" className="absolute -inset-1 rounded-full bg-civicGold-500 opacity-60 animate-ping" />
            <span className="relative">{unreadBadgeText}</span>
          </span>
        ) : (
          <span className="absolute top-1.5 right-1.5 flex h-2 w-2">
            <span
              aria-hidden="true"
              className="absolute inline-flex h-full w-full rounded-full bg-civicGold-500 opacity-75 animate-ping"
            />
            <span
              aria-hidden="true"
              className="relative inline-flex h-2 w-2 rounded-full bg-civicGold-500"
            />
          </span>
        )}
      </button>

      {/* shortcut: tampilan inbox baru baru untuk Super Admin (uji coba); peran lain masih panel lama sampai disetujui. */}
      {isOpen && activeRole === 'SUPERADMIN' && (
        <NotificationInbox
          items={currentItems}
          tab={tab}
          setTab={setTab}
          unreadCount={unreadCount}
          infoCount={infoNotifications.length}
          loading={loading}
          error={error}
          linkFor={(item) => resolveLink(item, activeRole)}
          descFor={resolveDesc}
          onRefresh={refreshNotifications}
          onMarkRead={handleMarkAsRead}
          onMarkAll={handleMarkAllAsRead}
          onNavigate={() => setIsOpen(false)}
        />
      )}

      {isOpen && activeRole !== 'SUPERADMIN' && (
        <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-surface rounded-xl shadow-xl border border-line py-2 z-50 animate-slideUp">
          {/* Header */}
          <div className="px-4 py-2 border-b border-line flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-bold text-ink uppercase tracking-wider">
                Pemberitahuan
              </h3>
              {loading && <Loader2 className="w-3 h-3 animate-spin text-ink-muted" />}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-brand-900 bg-brand-50 px-2 py-0.5 rounded border border-brand-200">
                {unreadCount} Perlu Tindakan
              </span>
              <button
                type="button"
                onClick={refreshNotifications}
                disabled={loading}
                className="p-1 text-ink-muted hover:text-brand-900 rounded transition-colors cursor-pointer"
                title="Muat ulang pemberitahuan"
              >
                <RefreshCw className={clsx('w-3 h-3', loading && 'animate-spin')} />
              </button>
            </div>
          </div>

          {/* Tab Selector */}
          <div className="grid grid-cols-2 p-1.5 mx-2 my-1.5 bg-surface-subtle rounded-lg text-xs font-semibold">
            <button
              type="button"
              onClick={() => setTab('ACTION_REQUIRED')}
              className={clsx(
                'py-1.5 rounded-md transition-colors text-center cursor-pointer',
                tab === 'ACTION_REQUIRED'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              )}
            >
              Perlu Tindakan ({unreadCount})
            </button>
            <button
              type="button"
              onClick={() => setTab('INFO')}
              className={clsx(
                'py-1.5 rounded-md transition-colors text-center cursor-pointer',
                tab === 'INFO'
                  ? 'bg-surface text-ink shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
              )}
            >
              Informasi ({infoNotifications.length})
            </button>
          </div>

          {/* List Content */}
          <div className="max-h-72 overflow-y-auto px-2 py-1 space-y-1">
            {loading && notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-ink-muted flex flex-col items-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-brand-700" />
                <span>Memuat pemberitahuan...</span>
              </div>
            ) : error && notifications.length === 0 ? (
              <div className="py-6 text-center text-xs text-civic-danger space-y-2">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={refreshNotifications}
                  className="text-xs font-semibold text-brand-700 underline"
                >
                  Coba lagi
                </button>
              </div>
            ) : currentItems.length === 0 ? (
              <div className="py-6 text-center text-xs text-ink-muted">
                Tidak ada pemberitahuan pada kategori ini.
              </div>
            ) : (
              currentItems.map((item) => {
                const link = resolveLink(item, activeRole);
                const desc = resolveDesc(item);
                const timeStr = formatRelativeTime(item.created_at || item.time);
                const isUnread = !item.read_at;

                return (
                  <div
                    key={item.id}
                    className={clsx(
                      'p-3 rounded-lg border transition-colors text-xs space-y-1',
                      isUnread
                        ? 'border-brand-200 bg-brand-50/40 hover:bg-brand-50/70'
                        : 'border-line/60 hover:bg-surface-subtle'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink truncate">{item.title}</span>
                      <span className="text-xs text-ink-muted shrink-0 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {timeStr}
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted leading-relaxed">{desc}</p>
                    <div className="pt-1 flex items-center justify-between">
                      {link ? (
                        <Link
                          to={link}
                          onClick={(e) => {
                            if (isUnread) handleMarkAsRead(e, item.id);
                            setIsOpen(false);
                          }}
                          className="inline-flex items-center gap-1 text-xs font-bold text-brand-700 hover:text-brand-800 hover:underline"
                        >
                          <span>Buka Pekerjaan</span>
                          <ArrowRight className="w-3 h-3" />
                        </Link>
                      ) : (
                        <span />
                      )}
                      {isUnread && (
                        <button
                          type="button"
                          onClick={(e) => handleMarkAsRead(e, item.id)}
                          className="inline-flex items-center gap-1 text-xs text-ink-muted hover:text-brand-700 font-medium px-1.5 py-0.5 rounded hover:bg-surface border border-line/40 transition-colors cursor-pointer"
                          title="Tandai sudah dibaca"
                        >
                          <Check className="w-3 h-3" />
                          <span>Tandai dibaca</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationCenter;
