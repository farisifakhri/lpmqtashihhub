import { prisma } from '../config/database.js';
import { countApprovals } from './supervision-activity.service.js';
import { countFindingTasks } from './supervision-finding.service.js';
import { buildVerificationAssignmentWhere } from './verification-intake.service.js';
import { buildMasterIntakeQueueWhere } from './queue-filters.js';
import { buildPaymentWhere } from './payment.service.js';
import { buildRegistrationScopeWhere } from './registration.service.js';
import { parafSigners, assignedPemarafIds, OPEN_DISTRIBUTION_PARAF } from './paraf.service.js';
import { listMyParafQueue } from './paraf-queue.service.js';
import { countAssignedComplaints } from './complaint.service.js';

/**
 * Badge notifikasi sidebar: jumlah pekerjaan yang menunggu tindakan pada tiap menu.
 *
 * Setiap antrean memakai filter yang sama dengan halaman tujuan menu (builder dibagi
 * bersama dengan service daftar antrean), sehingga angka badge selalu sama dengan isi
 * halaman yang dibuka. Antrean hanya dihitung untuk peran yang menampilkannya di sidebar
 * (lihat badgeKey di Sidebar.jsx); menu yang memakai countKey dihitung oleh queue.config.js.
 */

const isPublisherOnly = user => user.roles.includes('PENERBIT') && !user.roles.includes('SUPERADMIN');

const registrationCount = (user, extraWhere) =>
  prisma.registration.count({ where: { ...buildRegistrationScopeWhere(user), ...extraWhere } });

// Dokumen verifikasi yang menunggu tanda tangan user ini dan sudah tiba gilirannya (sign_order).
async function countMyPendingSignatures(user) {
  const pending = await prisma.verificationDocumentSignatory.findMany({
    where: { signer_user_id: user.id, status: 'PENDING', document: { status: { in: ['APPROVED', 'SIGNING'] } } },
    select: {
      sign_order: true,
      document: { select: { signatories: { select: { sign_order: true, status: true } } } },
    },
  });
  return pending.filter(mine =>
    !mine.document.signatories.some(other => other.sign_order < mine.sign_order && other.status !== 'SIGNED'),
  ).length;
}

export const SIDEBAR_BADGES = [
  // Admin: permohonan master perlu disusun suratnya (DIAJUKAN) atau dikirim ke penerbit (DITANDATANGANI)
  {
    key: 'master_requests_pending',
    roles: ['ADMIN_INTERNAL', 'SUPERADMIN'],
    count: () => prisma.masterMushafRequest.count({ where: { status: { in: ['DIAJUKAN', 'DITANDATANGANI'] } } }),
  },
  // Super Admin memakai countKey master_intake_pending untuk naskah yang sama.
  {
    key: 'master_intake',
    roles: ['ADMIN_INTERNAL'],
    count: user => registrationCount(user, { AND: [buildMasterIntakeQueueWhere()] }),
  },

  // Verifikator: tugas verifikasi, TTE gilirannya, bukti bayar yang menunggu validasi
  {
    key: 'verification_assigned',
    roles: ['VERIFIKATOR'],
    count: user => prisma.verificationAssignment.count({
      where: { ...buildVerificationAssignmentWhere({}, user), status: { in: ['ASSIGNED', 'IN_PROGRESS'] } },
    }),
  },
  {
    key: 'signatures_pending',
    roles: ['VERIFIKATOR'],
    count: countMyPendingSignatures,
  },
  {
    key: 'payments_pending_verification',
    roles: ['VERIFIKATOR'],
    count: user => prisma.paymentRecord.count({ where: buildPaymentWhere({ status: 'PAID' }, user) }),
  },

  // Pemaraf: keputusan distributor yang menunjuknya dan belum ia paraf. Kepala: paraf lengkap, menunggu pengesahannya.
  {
    key: 'distribution_paraf_pending',
    roles: ['KEPALA_LPMQ'],
    count: async user => {
      if (!user.isPemaraf) {
        return prisma.approvalParaf.count({ where: { ...OPEN_DISTRIBUTION_PARAF, signed_at: { not: null } } });
      }
      const pending = await prisma.approvalParaf.findMany({
        where: { subject_type: 'DISTRIBUTOR_REVIEW', signed_at: null },
        select: { signers: true, pemaraf_id: true, signed_at: true, assigned_ids: true },
      });
      return pending.filter(paraf => (assignedPemarafIds(paraf)?.includes(user.id) ?? true)
        && !parafSigners(paraf).some(signer => signer.id === user.id)).length;
    },
  },
  // Isi halaman Antrean Paraf/Pengesahan dari keempat alur (surat hasil, keputusan sidang, STT, surat master):
  // untuk Pemaraf yang menunggu parafnya, untuk Kepala yang parafnya lengkap dan menunggu pengesahannya.
  {
    key: 'paraf_queue_mine',
    roles: ['KEPALA_LPMQ'],
    count: async user => (await listMyParafQueue(user)).length,
  },

  {
    // Menu Pengaduan: aduan yang ditugaskan kepada pengguna dan belum selesai
    key: 'assigned_complaints',
    roles: ['VERIFIKATOR', 'DISTRIBUTOR', 'DOKUMENTATOR', 'PENTASHIH'],
    count: countAssignedComplaints,
  },

  // Pembinaan & pengawasan: temuan yang menunggu keputusan verifikator, kotak persetujuan Kepala
  { key: 'supervision_findings', roles: ['PENTASHIH'], count: countFindingTasks },
  { key: 'supervision_approvals', roles: ['KEPALA_LPMQ'], when: user => !user.isPemaraf, count: countApprovals },

  // Pengesahan STT & dokumentasi
  {
    key: 'stt_ready',
    roles: ['ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR'],
    count: user => registrationCount(user, { status: 'READY_FOR_STT' }),
  },
  {
    key: 'documentation_pending',
    roles: ['ADMIN_INTERNAL', 'DOKUMENTATOR'],
    count: user => registrationCount(user, { status: { in: ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS'] } }),
  },
];

/**
 * Mengembalikan peta { kunci_badge: jumlah } hanya untuk antrean yang boleh diakses user.
 * Antrean yang gagal dihitung dilewati agar satu kesalahan tidak menghilangkan semua badge.
 */
export async function getSidebarBadges(user) {
  const roles = user?.roles || [];
  if (isPublisherOnly(user) && !user.publisherId) return {};

  // Pengguna multi-role (mis. Verifikator+Pentashih): hanya tampilkan badge untuk peran
  // yang sedang aktif agar tidak membingungkan saat berganti peran.
  const activeRole = user?.activeRole && roles.includes(user.activeRole) ? user.activeRole : null;
  const eligibleRoles = activeRole && roles.length > 1 ? [activeRole] : roles;

  const visible = SIDEBAR_BADGES.filter(badge =>
    badge.roles.some(role => eligibleRoles.includes(role)) && (!badge.when || badge.when(user)),
  );
  const results = await Promise.allSettled(visible.map(badge => badge.count(user)));

  const badges = {};
  results.forEach((result, index) => {
    if (result.status === 'fulfilled') badges[visible[index].key] = result.value;
    else console.error(`[sidebar-badge] Gagal menghitung antrean ${visible[index].key}:`, result.reason?.message || result.reason);
  });
  return badges;
}
