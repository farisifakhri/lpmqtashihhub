import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { dispatchPendingWhatsAppNotifications } from '../../src/services/notification.service.js';
import { whatsAppProvider } from '../../src/services/whatsapp-provider.service.js';
import { ENV } from '../../src/config/env.js';

const role = (code) => [{ role: { code } }];

test('dispatchPendingWhatsAppNotifications hanya mengirim ke verifikator/distributor/dokumentator, sekali per notifikasi', async () => {
  const originals = { findMany: prisma.notification.findMany, updateMany: prisma.notification.updateMany, driver: ENV.WHATSAPP_DRIVER };
  ENV.WHATSAPP_DRIVER = 'mock';
  const claimed = [];
  prisma.notification.findMany = async () => [
    { id: 'n-1', title: 'Penugasan pentashihan baru', user: { name: 'Ahmad', whatsapp_number: '081234567890', status: 'ACTIVE', roles: role('VERIFIKATOR') } },
    { id: 'n-2', title: 'Tugas lain', user: { name: 'Budi', whatsapp_number: null, status: 'ACTIVE', roles: role('DISTRIBUTOR') } },
    { id: 'n-3', title: 'Sudah diklaim worker lain', user: { name: 'Citra', whatsapp_number: '081200000000', status: 'ACTIVE', roles: role('DOKUMENTATOR') } },
    { id: 'n-4', title: 'Notifikasi penerbit', user: { name: 'Dedi', whatsapp_number: '081211111111', status: 'ACTIVE', roles: role('PENERBIT') } },
  ];
  prisma.notification.updateMany = async ({ where }) => { claimed.push(where.id); return { count: where.id === 'n-3' ? 0 : 1 }; };
  const before = whatsAppProvider.sentMessages.length;
  try {
    assert.deepEqual(await dispatchPendingWhatsAppNotifications(), { processed: 4, sent: 1 });
    assert.deepEqual(claimed, ['n-1', 'n-2', 'n-3', 'n-4']);
    const sentNow = whatsAppProvider.sentMessages.slice(before);
    assert.equal(sentNow.length, 1);
    assert.equal(sentNow[0].to, '6281234567890');
    assert.equal(sentNow[0].payload.title, 'Penugasan pentashihan baru');
  } finally {
    prisma.notification.findMany = originals.findMany;
    prisma.notification.updateMany = originals.updateMany;
    ENV.WHATSAPP_DRIVER = originals.driver;
  }
});

test('dispatchPendingWhatsAppNotifications tidak mengklaim notifikasi bila template Qontak belum diisi', async () => {
  const originals = { findMany: prisma.notification.findMany, driver: ENV.WHATSAPP_DRIVER, template: ENV.QONTAK_TASK_TEMPLATE_UUID };
  let queried = false;
  prisma.notification.findMany = async () => { queried = true; return []; };
  ENV.WHATSAPP_DRIVER = 'qontak';
  ENV.QONTAK_TASK_TEMPLATE_UUID = null;
  try {
    assert.deepEqual(await dispatchPendingWhatsAppNotifications(), { processed: 0, sent: 0 });
    assert.equal(queried, false);
  } finally {
    prisma.notification.findMany = originals.findMany;
    ENV.WHATSAPP_DRIVER = originals.driver;
    ENV.QONTAK_TASK_TEMPLATE_UUID = originals.template;
  }
});
