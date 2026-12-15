import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';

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
  });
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
