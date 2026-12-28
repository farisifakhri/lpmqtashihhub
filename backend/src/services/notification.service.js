import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';
import { isTaskWhatsAppReady, sendWhatsAppTaskNotification } from './whatsapp-provider.service.js';

const READ_NOTIFICATION_RETENTION_MS = 24 * 60 * 60 * 1000;

export function listMyNotifications(user) {
  const readCutoff = new Date(Date.now() - READ_NOTIFICATION_RETENTION_MS);
  return prisma.notification.findMany({
    where: {
      user_id: user.id,
      OR: [
        { read_at: null },
        { read_at: { gte: readCutoff } },
      ],
    },
    orderBy: { created_at: 'desc' },
    take: 50,
    include: { registration: { select: { registration_no: true, title: true } } },
  });
}

export async function markAllNotificationsRead(user) {
  const { count } = await prisma.notification.updateMany({
    where: { user_id: user.id, read_at: null },
    data: { read_at: new Date() },
  });
  return { count };
}

export function countMyUnreadNotifications(user) {
  return prisma.notification.count({
    where: { user_id: user.id, read_at: null },
  });
}

export async function markNotificationRead(id, user) {
  const notification = await prisma.notification.findFirst({
    where: { id, user_id: user.id },
  });
  if (!notification) fail(404, 'Notifikasi tidak ditemukan.');
  await prisma.notification.updateMany({
    where: { id, user_id: user.id, read_at: null },
    data: { read_at: new Date() },
  });
  return prisma.notification.findUnique({ where: { id } });
}

const WHATSAPP_DISPATCH_WINDOW_MS = 60 * 60 * 1000;
// Hanya notifikasi yang berarti tugas sampai ke peran ini yang dikirim ke WhatsApp; selebihnya tetap di panel aplikasi.
export const WHATSAPP_TASK_TYPES = {
  VERIFIKATOR: ['ASSIGNMENT', 'HANDOVER_RETURNED', 'DRAFT_RETURNED', 'DOCUMENT_APPROVED', 'READY_TO_SEND'],
  DISTRIBUTOR: ['HANDOVER_PENDING', 'TASHIH_COMPLETED', 'STATUS_UPDATE', 'READY_FOR_STT'],
  DOKUMENTATOR: ['STT_ISSUED', 'PRINTING_REPORT_SUBMITTED'],
};

/**
 * Worker: kirim WhatsApp untuk notifikasi baru yang sudah ter-commit.
 * Klaim dulu (wa_sent_at) lalu kirim, jadi satu notifikasi paling banyak satu pesan.
 */
export async function dispatchPendingWhatsAppNotifications({ limit = 50 } = {}) {
  // Konfigurasi belum lengkap: jangan klaim notifikasi agar tidak hilang sebelum template siap.
  if (!isTaskWhatsAppReady()) return { processed: 0, sent: 0 };
  const pending = await prisma.notification.findMany({
    where: { wa_sent_at: null, created_at: { gte: new Date(Date.now() - WHATSAPP_DISPATCH_WINDOW_MS) } },
    orderBy: { created_at: 'asc' },
    take: limit,
    select: {
      id: true,
      type: true,
      title: true,
      registration: { select: { registration_no: true, title: true } },
      user: { select: { name: true, whatsapp_number: true, status: true, roles: { select: { role: { select: { code: true } } } } } },
    },
  });
  let sent = 0;
  for (const notification of pending) {
    const { count } = await prisma.notification.updateMany({
      where: { id: notification.id, wa_sent_at: null },
      data: { wa_sent_at: new Date() },
    });
    const user = notification.user;
    const isTask = user?.roles?.some(({ role }) => WHATSAPP_TASK_TYPES[role.code]?.includes(notification.type));
    if (!count || !isTask || user.status !== 'ACTIVE' || !user.whatsapp_number?.trim()) continue;
    try {
      // shortcut: gagal kirim tidak diulang (at-most-once), tambah kolom percobaan bila butuh retry.
      const reg = notification.registration;
      await sendWhatsAppTaskNotification({
        to: user.whatsapp_number,
        recipientName: user.name,
        title: notification.title,
        manuscript: reg ? [reg.registration_no, reg.title].filter(Boolean).join(' – ') : null,
      });
      sent += 1;
    } catch (error) {
      console.error(`[WhatsAppTask] Notifikasi ${notification.id} gagal dikirim:`, error.message);
    }
  }
  return { processed: pending.length, sent };
}
