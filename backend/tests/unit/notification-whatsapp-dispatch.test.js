import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { dispatchPendingWhatsAppNotifications } from '../../src/services/notification.service.js';
import { whatsAppProvider } from '../../src/services/whatsapp-provider.service.js';
import { ENV } from '../../src/config/env.js';

const role = (code) => [{ role: { code } }];

test('dispatchPendingWhatsAppNotifications hanya mengirim tugas milik verifikator/distributor/dokumentator, sekali per notifikasi', async () => {
  const originals = { findMany: prisma.notification.findMany, updateMany: prisma.notification.updateMany, driver: ENV.WHATSAPP_DRIVER };
  ENV.WHATSAPP_DRIVER = 'mock';
  const claimed = [];
  prisma.notification.findMany = async () => [
    { id: 'n-1', type: 'ASSIGNMENT', title: 'Penugasan pentashihan baru', payload: { link: '/internal/tashih?assignment_id=a-1' }, registration: { registration_no: 'REG-2026-0123', title: 'Mushaf 30 Juz' }, user: { name: 'Ahmad', whatsapp_number: '081234567890', status: 'ACTIVE', roles: role('VERIFIKATOR') } },
    { id: 'n-2', type: 'HANDOVER_PENDING', title: 'Tugas lain', user: { name: 'Budi', whatsapp_number: null, status: 'ACTIVE', roles: role('DISTRIBUTOR') } },
    { id: 'n-3', type: 'STT_ISSUED', title: 'Sudah diklaim worker lain', user: { name: 'Citra', whatsapp_number: '081200000000', status: 'ACTIVE', roles: role('DOKUMENTATOR') } },
    { id: 'n-4', type: 'STT_ISSUED', title: 'Notifikasi penerbit', user: { name: 'Dedi', whatsapp_number: '081211111111', status: 'ACTIVE', roles: role('PENERBIT') } },
    { id: 'n-5', type: 'ASSIGNMENT_REVOKED', title: 'Penugasan dicabut', user: { name: 'Eka', whatsapp_number: '081222222222', status: 'ACTIVE', roles: role('VERIFIKATOR') } },
    { id: 'n-6', type: 'READY_FOR_STT', title: 'Tugas distributor, bukan dokumentator', user: { name: 'Fajar', whatsapp_number: '081233333333', status: 'ACTIVE', roles: role('DOKUMENTATOR') } },
  ];
  prisma.notification.updateMany = async ({ where }) => { claimed.push(where.id); return { count: where.id === 'n-3' ? 0 : 1 }; };
  const before = whatsAppProvider.sentMessages.length;
  try {
    assert.deepEqual(await dispatchPendingWhatsAppNotifications(), { processed: 6, sent: 1 });
    assert.deepEqual(claimed, ['n-1', 'n-2', 'n-3', 'n-4', 'n-5', 'n-6']);
    const sentNow = whatsAppProvider.sentMessages.slice(before);
    assert.equal(sentNow.length, 1);
    assert.equal(sentNow[0].to, '6281234567890');
    assert.equal(sentNow[0].payload.title, 'Penugasan pentashihan baru');
    assert.equal(sentNow[0].payload.manuscript, 'REG-2026-0123 – Mushaf 30 Juz');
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

test('sendWhatsAppTaskNotification qontak mengirim 3 isian body tanpa variabel tombol (tombol template statis)', async () => {
  const { sendWhatsAppTaskNotification } = await import('../../src/services/whatsapp-provider.service.js');
  const saved = { d: ENV.WHATSAPP_DRIVER, t: ENV.QONTAK_ACCESS_TOKEN, c: ENV.QONTAK_CHANNEL_INTEGRATION_ID, u: ENV.QONTAK_TASK_TEMPLATE_UUID };
  const originalFetch = globalThis.fetch;
  Object.assign(ENV, { WHATSAPP_DRIVER: 'qontak', QONTAK_ACCESS_TOKEN: 'tok', QONTAK_CHANNEL_INTEGRATION_ID: 'chan', QONTAK_TASK_TEMPLATE_UUID: 'task-tpl' });
  let body;
  globalThis.fetch = async (_url, init) => { body = JSON.parse(init.body); return new Response('{"data":{"id":"m-1"}}', { status: 201 }); };
  try {
    await sendWhatsAppTaskNotification({ to: '081234567890', recipientName: 'Ahmad', title: 'Tugas A', manuscript: null });
    assert.equal(body.message_template_id, 'task-tpl');
    assert.deepEqual(body.parameters.body.map(p => p.value_text), ['Ahmad', 'Tugas A', '-']);
    assert.equal('buttons' in body.parameters, false);
  } finally {
    Object.assign(ENV, { WHATSAPP_DRIVER: saved.d, QONTAK_ACCESS_TOKEN: saved.t, QONTAK_CHANNEL_INTEGRATION_ID: saved.c, QONTAK_TASK_TEMPLATE_UUID: saved.u });
    globalThis.fetch = originalFetch;
  }
});
