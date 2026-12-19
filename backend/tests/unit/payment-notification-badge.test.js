import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { confirmPayment } from '../../src/services/payment.service.js';
import { getQueueCounts } from '../../src/controllers/queue.controller.js';
import { getSidebarBadges } from '../../src/services/sidebar-badge.service.js';

function stubTransaction(setup) {
  const originalTransaction = prisma.$transaction;
  prisma.$transaction = async (fn) => {
    const tx = setup();
    return fn(tx);
  };
  return () => {
    prisma.$transaction = originalTransaction;
  };
}

test('confirmPayment mengirim notifikasi ke semua SUPERADMIN aktif dan verifikator tanpa duplikasi multi-role', async () => {
  const notificationsCreated = [];
  const restore = stubTransaction(() => ({
    $queryRaw: async () => [],
    paymentRecord: {
      findUnique: async () => ({
        id: 'pay-1',
        registration_id: 'reg-1',
        billing_no: 'BILL-REG001',
        amount: 2500000,
        status: 'UNPAID',
      }),
      update: async ({ data }) => ({
        id: 'pay-1',
        registration_id: 'reg-1',
        billing_no: 'BILL-REG001',
        amount: 2500000,
        ...data,
      }),
    },
    registration: {
      findUnique: async () => ({
        id: 'reg-1',
        registration_no: 'REG-2026-001',
        title: 'Mushaf Standar Kemenag',
        publisher_id: 'pub-1',
        status: 'AWAITING_PAYMENT',
      }),
      updateMany: async () => ({ count: 1 }),
    },
    storedFile: {
      findUnique: async () => ({ id: 'file-receipt-1', owner_id: 'user-pub-1' }),
    },
    statusHistory: {
      create: async () => ({}),
    },
    auditLog: {
      create: async () => ({}),
    },
    verificationAssignment: {
      findFirst: async () => ({ verifier_id: 'user-sa-and-verif' }),
    },
    publisher: {
      findUnique: async () => ({ legal_name: 'PT Pustaka Quran' }),
    },
    user: {
      findMany: async () => [
        { id: 'user-sa-only' },
        { id: 'user-sa-and-verif' },
      ],
    },
    notification: {
      createMany: async ({ data }) => {
        notificationsCreated.push(...data);
        return { count: data.length };
      },
    },
  }));

  try {
    const updated = await confirmPayment(
      'pay-1',
      { receipt_file_id: 'file-receipt-1', external_ref: 'NTPN-998877' },
      { id: 'user-pub-1', publisherId: 'pub-1', roles: ['PENERBIT'] },
      { ip: '127.0.0.1' },
    );

    assert.equal(updated.status, 'PAID');
    assert.equal(notificationsCreated.length, 2);
    assert.deepEqual(
      notificationsCreated.map(n => n.user_id).sort(),
      ['user-sa-and-verif', 'user-sa-only'],
    );
    for (const notif of notificationsCreated) {
      assert.equal(notif.type, 'PAYMENT_SUBMITTED');
      assert.equal(notif.registration_id, 'reg-1');
      assert.match(notif.title, /Konfirmasi Pembayaran PNBP Baru: REG-2026-001/);
      assert.equal(notif.payload.link, '/internal/payments');
      assert.equal(notif.payload.billing_no, 'BILL-REG001');
      assert.equal(notif.payload.publisher_name, 'PT Pustaka Quran');
      assert.equal(notif.payload.external_ref, 'NTPN-998877');
      assert.match(notif.payload.notes, /PT Pustaka Quran/);
      assert.match(notif.payload.notes, /BILL-REG001/);
      assert.match(notif.payload.notes, /NTPN-998877/);
    }
  } finally {
    restore();
  }
});

test('endpoint queue-counts dan sidebar-badge mengembalikan jumlah pembayaran PAID untuk SUPERADMIN dan berkurang setelah diverifikasi', async () => {
  const paymentRows = [
    { id: 'p-1', status: 'PAID' },
    { id: 'p-2', status: 'PAID' },
    { id: 'p-3', status: 'VERIFIED' },
  ];

  const orig = {
    regCount: prisma.registration.count,
    pubRegCount: prisma.publisherRegistration.count,
    paymentCount: prisma.paymentRecord.count,
    vaCount: prisma.verificationAssignment.count,
    handoverCount: prisma.physicalManuscriptHandover.count,
    assignCount: prisma.assignment.count,
    sigFindMany: prisma.verificationDocumentSignatory.findMany,
    masterCount: prisma.masterMushafRequest.count,
  };

  prisma.registration.count = async () => 0;
  prisma.publisherRegistration.count = async () => 0;
  prisma.paymentRecord.count = async ({ where }) => paymentRows.filter(r => r.status === where.status).length;
  prisma.verificationAssignment.count = async () => 0;
  prisma.physicalManuscriptHandover.count = async () => 0;
  prisma.assignment.count = async () => 0;
  prisma.verificationDocumentSignatory.findMany = async () => [];
  prisma.masterMushafRequest.count = async () => 0;

  try {
    const callQueueCounts = async () => {
      let jsonBody;
      await getQueueCounts(
        { activeRole: 'SUPERADMIN', user: { id: 'sa-1', roles: ['SUPERADMIN'] } },
        { status() { return this; }, json(body) { jsonBody = body; return this; } },
        (err) => { throw err; },
      );
      return jsonBody.data;
    };

    const initialCounts = await callQueueCounts();
    assert.equal(initialCounts.payment_verification_pending, 2);

    const initialBadges = await getSidebarBadges({ id: 'ver-1', roles: ['VERIFIKATOR'] });
    assert.equal(initialBadges.payments_pending_verification, 2);

    // Simulasikan 1 pembayaran diverifikasi menjadi VERIFIED dan 1 lagi ditolak ke UNPAID
    paymentRows[0].status = 'VERIFIED';
    let afterVerifyCounts = await callQueueCounts();
    assert.equal(afterVerifyCounts.payment_verification_pending, 1);

    paymentRows[1].status = 'UNPAID';
    afterVerifyCounts = await callQueueCounts();
    assert.equal(afterVerifyCounts.payment_verification_pending, 0);
  } finally {
    prisma.registration.count = orig.regCount;
    prisma.publisherRegistration.count = orig.pubRegCount;
    prisma.paymentRecord.count = orig.paymentCount;
    prisma.verificationAssignment.count = orig.vaCount;
    prisma.physicalManuscriptHandover.count = orig.handoverCount;
    prisma.assignment.count = orig.assignCount;
    prisma.verificationDocumentSignatory.findMany = orig.sigFindMany;
    prisma.masterMushafRequest.count = orig.masterCount;
  }
});
