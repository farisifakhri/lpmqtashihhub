import { prisma } from '../config/database.js';
import { fail, revisionResubmitted } from './workflow-utils.js';

export async function assertManuscriptAccess(reg, user, write = false, db = prisma) {
  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  if (user.roles.includes('SUPERADMIN')) return;
  if (user.roles.includes('PENERBIT')) {
    if (!user.publisherId || reg.publisher_id !== user.publisherId) fail(403, 'Akses berkas ditolak.');
    if (write && !['DRAFT', 'REVISION_REQUIRED'].includes(reg.status)) fail(409, 'Naskah tidak dapat ditambahkan pada tahap ini. Unggah naskah saat pengajuan masih draf atau setelah petugas meminta perbaikan kepada penerbit.');
    if (write && reg.status === 'REVISION_REQUIRED' && await revisionResubmitted(db, reg.id)) fail(409, 'Perbaikan sudah diajukan ulang; berkas naskah terkunci.');
    return;
  }
  if (write) fail(403, 'Berkas naskah hanya dapat ditambahkan oleh penerbit atau administrator.');
  const isSupervisory = user.roles.includes('KEPALA_LPMQ') || user.roles.includes('ADMIN_INTERNAL');
  const verification = (user.roles.includes('VERIFIKATOR') || user.roles.includes('VERIFICATOR') || isSupervisory) && (
    isSupervisory ||
    reg.core_verifier_id === user.id ||
    Boolean(await db.verificationAssignment.findFirst({
      where: { registration_id: reg.id, verifier_id: user.id },
    }))
  );
  const assignment = user.roles.includes('PENTASHIH') && await db.assignment.findFirst({
    where: { registration_id: reg.id, assignee_id: user.id, status: { in: ['ASSIGNED', 'IN_PROGRESS', 'OVERDUE'] } },
  });
  // Distributor dan dokumentator membaca naskah tim intinya, sama dengan cakupan Arsip Dokumen.
  const coreTeam = (user.roles.includes('DISTRIBUTOR') && reg.core_distributor_id === user.id)
    || (user.roles.includes('DOKUMENTATOR') && reg.core_documenter_id === user.id);
  if (!verification && !assignment && !coreTeam) fail(403, 'Anda belum memiliki penugasan aktif untuk membaca naskah ini, atau tugas Anda sudah selesai. Hubungi pengelola penugasan jika Anda masih perlu mengaksesnya.');
}
