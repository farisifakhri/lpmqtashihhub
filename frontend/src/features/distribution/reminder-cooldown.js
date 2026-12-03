// Cermin aturan REMINDER_COOLDOWN_HOURS di backend/src/services/distribution.service.js.
// Tombol dimatikan selama jeda supaya pengguna tidak menekan tombol yang pasti ditolak 429;
// penegakan sebenarnya tetap di backend, bukan di sini.
export const REMINDER_COOLDOWN_MS = 24 * 3600000;

export const reminderState = (reg, now = Date.now()) => {
  const meta = reg?.foreign_metadata && typeof reg.foreign_metadata === 'object' ? reg.foreign_metadata : {};
  const last = meta.last_reminder_at ? new Date(meta.last_reminder_at).getTime() : null;
  if (!last || Number.isNaN(last)) return { count: meta.reminder_count || 0, lastAt: null, msLeft: 0 };
  return {
    count: meta.reminder_count || 0,
    lastAt: meta.last_reminder_at,
    msLeft: Math.max(0, REMINDER_COOLDOWN_MS - (now - last)),
  };
};

export const cooldownLabel = (msLeft) => {
  const hours = Math.floor(msLeft / 3600000);
  const minutes = Math.ceil((msLeft % 3600000) / 60000);
  return hours > 0 ? `${hours} jam lagi` : `${Math.max(1, minutes)} menit lagi`;
};
