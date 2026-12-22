import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';
import { assertManuscriptAccess } from './file-access.service.js';
import { readStoredFile } from './storage.service.js';
import { canReadSupervisionFile } from './supervision-finding.service.js';

export async function readPrivateFile(id, user) {
  let file = await prisma.storedFile.findUnique({ where: { id } });
  if (!file) {
    const mFile = await prisma.manuscriptFile.findUnique({ where: { id } });
    if (mFile?.file_id) {
      file = await prisma.storedFile.findUnique({ where: { id: mFile.file_id } });
    }
  }
  if (!file) fail(404, 'Berkas tidak ditemukan.');

  if (file.owner_id !== user.id && !user.roles.includes('SUPERADMIN')) {
    const manuscript = await prisma.manuscriptFile.findFirst({ where: { file_id: file.id }, include: { registration: true } });
    if (manuscript) {
      await assertManuscriptAccess(manuscript.registration, user);
    } else {
      // Pengecekan kerahasiaan berkas rekapan pentashih (Keputusan 8 Okt: hanya pentashih terkait, distributor, dan admin internal)
      // Kolom eksplisit recap_file_id di tabel tashih_reviews (B-06 / audit security) dengan fallback backwards-compatibility
      const recapReview = await prisma.tashihReview.findFirst({
        where: {
          OR: [
            { recap_file_id: file.id },
            { notes: { contains: `[RECAP_FILE:${file.id}]` } },
          ],
        },
        include: { assignment: true },
      });
      const pubRecap = recapReview ? null : await prisma.publisherRevisionRecap.findFirst({
        where: { recap_file_id: file.id },
        include: { registration: { select: { id: true, publisher_id: true } } },
      });
      if (pubRecap) {
        // Rekap perbaikan penerbit: penerbit pemilik, petugas sidang, dan pentashih yang ditugaskan pada naskah ini.
        const reg = pubRecap.registration;
        const isStaff = ['SUPERADMIN', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ'].some(r => user.roles.includes(r));
        const isOwnerPublisher = user.roles.includes('PENERBIT') && reg?.publisher_id === user.publisherId;
        const isAssignedPentashih = !isStaff && !isOwnerPublisher && user.roles.includes('PENTASHIH')
          ? await prisma.assignment.findFirst({ where: { registration_id: reg?.id, assignee_id: user.id } })
          : null;
        if (!isStaff && !isOwnerPublisher && !isAssignedPentashih) {
          fail(403, 'Akses berkas rekap perbaikan penerbit ditolak.');
        }
      } else if (recapReview) {
        const isAuthorizedRecapReader =
          file.owner_id === user.id ||
          recapReview.assignment?.assignee_id === user.id ||
          user.roles.includes('SUPERADMIN') ||
          user.roles.includes('ADMIN_INTERNAL') ||
          user.roles.includes('DISTRIBUTOR');
        if (!isAuthorizedRecapReader) {
          fail(403, 'Akses berkas rekapan telaah pentashih bersifat rahasia dan dibatasi hanya untuk Pentashih terkait, Distributor, dan Helper Admin.');
        }
      } else {
        const receipt = await prisma.paymentRecord.findFirst({
          where: { receipt_file_id: file.id },
          include: { registration: true },
        });
        const isOwnerPublisher = receipt && user.roles.includes('PENERBIT') && receipt.registration?.publisher_id === user.publisherId;
        const vDoc = await prisma.verificationDocument.findFirst({
          where: { file_id: file.id },
          include: { registration: true },
        });
        const isVDocPublisher = vDoc && user.roles.includes('PENERBIT') && vDoc.registration?.publisher_id === user.publisherId;
        const relatedRegistration = receipt?.registration || vDoc?.registration;
        const isSupervisory = user.roles.includes('SUPERADMIN') || user.roles.includes('KEPALA_LPMQ') || user.roles.includes('ADMIN_INTERNAL');
        const isAssignedVerifier = relatedRegistration && user.roles.includes('VERIFIKATOR')
          ? await prisma.verificationAssignment.findFirst({
              where: { registration_id: relatedRegistration.id, verifier_id: user.id },
            })
          : null;

        if (!isOwnerPublisher && !isVDocPublisher && file.owner_id !== user.id && !isSupervisory && !isAssignedVerifier
          && !(await canReadSupervisionFile(file.id, user))) {
          fail(403, 'Akses berkas ditolak.');
        }
      }
    }
  }

  return { file, bytes: await readStoredFile(file.id) };
}
