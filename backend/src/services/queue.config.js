import {
  buildAdminPublisherRegistrationWhere,
  buildMasterIntakeQueueWhere,
  buildUnassignedVerificationWhere,
  buildVerificationAssignmentsWhere,
  buildMyAssignmentsWhere,
  buildHeadVerificationSignatureWhere,
  buildHeadSttSignatureWhere,
} from './queue-filters.js';
import { buildVerificationAssignmentWhere } from './verification-intake.service.js';
import { buildHandoverWhere } from './handover.service.js';
import { buildRegistrationScopeWhere } from './registration.service.js';
import { listMyParafQueue } from './paraf-queue.service.js';
import { buildPaymentWhere } from './payment.service.js';

const adminQueues = [
  {
    key: 'publisher_registration_pending',
    model: 'publisherRegistration',
    sidebarItem: '1. Pendaftaran Penerbit',
    tab: 'DIAJUKAN',
    buildWhere: () => buildAdminPublisherRegistrationWhere({ status: 'DIAJUKAN' }),
  },
  {
    key: 'master_intake_pending',
    model: 'registration',
    sidebarItem: '2. Intake Master Fisik',
    tab: 'Belum diterima + revisi fisik awal',
    buildWhere: () => buildMasterIntakeQueueWhere(),
  },
  {
    key: 'verification_assignment_pending',
    model: 'registration',
    sidebarItem: '3. Penugasan Verifikator',
    tab: 'NEED_ASSIGNMENT / UNASSIGNED',
    buildWhere: () => buildUnassignedVerificationWhere(),
  },
];

const verifierQueues = [
  {
    key: 'verification_assigned',
    model: 'verificationAssignment',
    sidebarItem: 'Tugas Verifikasi',
    tab: 'ASSIGNED',
    buildWhere: user => buildVerificationAssignmentsWhere({ status: 'ASSIGNED' }, user, { scopeToVerifier: true }),
  },
  {
    key: 'verification_ready_to_send',
    model: 'verificationAssignment',
    sidebarItem: 'Siap Dikirim',
    tab: 'READY_TO_SEND',
    buildWhere: user => buildVerificationAssignmentsWhere({ status: 'READY_TO_SEND' }, user, { scopeToVerifier: true }),
  },
  {
    key: 'verification_bast_ready',
    model: 'verificationAssignment',
    sidebarItem: 'Siap Serah Terima',
    tab: 'BAST_READY',
    buildWhere: user => buildVerificationAssignmentsWhere({ handover_ready: 'true' }, user, { scopeToVerifier: true }),
  },
  {
    key: 'payment_verification_pending',
    model: 'paymentRecord',
    sidebarItem: 'Verifikasi Pembayaran',
    tab: 'Perlu Verifikasi (PAID)',
    buildWhere: user => ({
      status: 'PAID',
      registration: {
        status: 'PAYMENT_VERIFICATION',
        verification_assignments: {
          some: {
            verifier_id: user.id,
            status: 'COMPLETED',
            decision: 'PASSED',
          },
        },
      },
    }),
  },
];

const getPublisherId = user => {
  if (!user?.publisherId) {
    const error = new Error('Akun penerbit belum terhubung ke profil penerbit.');
    error.statusCode = 403;
    throw error;
  }
  return user.publisherId;
};

const publisherQueues = [
  {
    key: 'publisher_revision_pending',
    model: 'registration',
    sidebarItem: 'Permohonan Saya',
    tab: 'Perlu Tindakan (revisi, koreksi, penolakan)',
    buildWhere: user => ({
      publisher_id: getPublisherId(user),
      status: { in: ['REVISION_REQUIRED', 'REJECTED', 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED'] },
    }),
  },
  {
    key: 'publisher_billing_unpaid',
    model: 'paymentRecord',
    sidebarItem: 'Tagihan',
    tab: 'Menunggu Bayar (UNPAID)',
    buildWhere: user => ({
      status: 'UNPAID',
      registration: { publisher_id: getPublisherId(user) },
    }),
  },
  {
    key: 'publisher_finding_pending',
    model: 'finding',
    sidebarItem: 'Temuan Pengawasan',
    tab: 'Menunggu Tanggapan',
    buildWhere: user => ({ publisher_id: getPublisherId(user), status: 'MENUNGGU_PENERBIT' }),
  },
];

const pentashihQueues = [
  {
    key: 'tashih_active',
    model: 'assignment',
    sidebarItem: 'Tugas Saya',
    tab: 'Tugas Sidang Awal + Tashih Revisi & Dumi (aktif)',
    buildWhere: user => ({
      ...buildMyAssignmentsWhere(user, { status: 'ACTIVE' }),
      reviews: { none: {} },
    }),
  },
];

const kepalaQueues = [
  {
    key: 'verification_approval_pending',
    model: 'verificationAssignment',
    sidebarItem: 'Persetujuan Verifikasi',
    tab: 'WAITING_APPROVAL',
    buildWhere: user => buildVerificationAssignmentWhere(
      { registration_status: 'WAITING_VERIFICATION_APPROVAL' },
      user,
    ),
    // Pemaraf: hanya surat hasil yang masih menunggu parafnya; yang sudah ia paraf tidak menyalakan badge.
    count: async (db, user) => (user.isPemaraf
      ? (await listMyParafQueue(user)).filter(item => item.type === 'VERIFICATION_RESULT').length
      : db.verificationAssignment.count({ where: buildVerificationAssignmentWhere({ registration_status: 'WAITING_VERIFICATION_APPROVAL' }, user) })),
  },
  {
    key: 'head_signature_pending',
    sidebarItem: 'Pusat Tanda Tangan (TTE)',
    tab: 'NEED_MY_SIGN',
    count: async (db, user) => {
      const [verificationCount, sttCount] = await Promise.all([
        db.verificationDocument.count({ where: buildHeadVerificationSignatureWhere(user) }),
        db.officialDocument.count({ where: buildHeadSttSignatureWhere(user) }),
      ]);
      return verificationCount + sttCount;
    },
  },
];

const superadminQueues = [
  ...adminQueues,
  {
    key: 'payment_verification_pending',
    model: 'paymentRecord',
    sidebarItem: '4. Pembayaran PNBP',
    tab: 'Perlu Verifikasi (PAID)',
    buildWhere: user => buildPaymentWhere({ status: 'PAID' }, user),
  },
];

export const QUEUE_CONFIG = {
  ADMIN_INTERNAL: adminQueues,
  SUPERADMIN: superadminQueues,
  VERIFIKATOR: verifierQueues,
  PENERBIT: publisherQueues,
  PENTASHIH: pentashihQueues,
  KEPALA_LPMQ: kepalaQueues,
  DISTRIBUTOR: [
    {
      key: 'distribution_handover_pending',
      model: 'physicalManuscriptHandover',
      sidebarItem: 'Penerimaan Master Fisik',
      tab: 'HANDOVER / PENDING',
      buildWhere: user => buildHandoverWhere(
        { status: 'PENDING' },
        { id: user.id, roles: ['DISTRIBUTOR'] },
      ),
    },
    {
      key: 'distribution_team_pending',
      model: 'registration',
      sidebarItem: 'Penugasan Tim Sidang',
      tab: 'ASSIGNMENT / WAITING_DISTRIBUTION',
      buildWhere: user => ({
        ...buildRegistrationScopeWhere({ id: user.id, roles: ['DISTRIBUTOR'] }),
        status: 'WAITING_DISTRIBUTION',
      }),
    },
  ],
};
