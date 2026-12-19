import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { markAllNotificationsRead, listMyNotifications } from '../../src/services/notification.service.js';

test('markAllNotificationsRead hanya menandai notifikasi belum dibaca milik user sendiri', async () => {
  const original = prisma.notification.updateMany;
  let args;
  prisma.notification.updateMany = async (a) => { args = a; return { count: 3 }; };
  try {
    assert.deepEqual(await markAllNotificationsRead({ id: 'u-1' }), { count: 3 });
    assert.deepEqual(args.where, { user_id: 'u-1', read_at: null });
    assert.ok(args.data.read_at instanceof Date);
  } finally { prisma.notification.updateMany = original; }
});

test('listMyNotifications menyertakan nomor dan judul naskah untuk subjudul panel', async () => {
  const original = prisma.notification.findMany;
  let args;
  prisma.notification.findMany = async (a) => { args = a; return []; };
  try {
    await listMyNotifications({ id: 'u-1' });
    assert.deepEqual(args.include, { registration: { select: { registration_no: true, title: true } } });
    assert.equal(args.where.user_id, 'u-1');
  } finally { prisma.notification.findMany = original; }
});
