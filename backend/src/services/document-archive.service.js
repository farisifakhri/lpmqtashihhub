import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';
import { buildRegistrationScopeWhere } from './registration.service.js';

export async function listDocumentArchive(registrationId, user, db = prisma) {
  const registration = await db.registration.findUnique({
    where: { id: registrationId },
    select: {
      id: true,
      publisher_id: true,
      registration_no: true,
      title: true,
      created_at: true,
      foreign_metadata: true,
      publisher: { select: { legal_name: true } },
      manuscript_files: {
        where: { type: 'SURAT_PERMOHONAN' },
        orderBy: { version: 'desc' },
        take: 1,
      },
    },
  });
  if (!registration) fail(404, 'Pengajuan tidak ditemukan.');

  // Cakupan sama dengan daftar permohonan: naskah yang tampil di Arsip Dokumen selalu bisa dibuka arsipnya.
  const inScope = await db.registration.findFirst({ where: { id: registrationId, ...buildRegistrationScopeWhere(user) }, select: { id: true } });
  if (!inScope) fail(403, 'Akses arsip dokumen ditolak.');

  const [verification, official] = await Promise.all([
    db.verificationDocument.findMany({
      where: { registration_id: registrationId },
      select: {
        id: true, document_type: true, document_no: true, version: true,
        status: true, content_snapshot: true, file_id: true, created_at: true, updated_at: true, sent_at: true,
        created_by: { select: { name: true } },
      },
      orderBy: [{ document_type: 'asc' }, { version: 'desc' }],
    }),
    db.officialDocument.findMany({
      where: { registration_id: registrationId },
      select: {
        id: true, document_type: true, document_no: true, version: true,
        status: true, content_snapshot: true, file_id: true, created_at: true,
      },
      orderBy: [{ document_type: 'asc' }, { version: 'desc' }],
    }),
  ]);
  const permohonanFileId = registration.manuscript_files?.[0]?.file_id || registration.foreign_metadata?.surat_permohonan_file_id;
  const applicationDocs = permohonanFileId ? [{
    id: `app-permohonan-${registration.id}`,
    document_type: 'SURAT_PERMOHONAN',
    document_no: `SP-${registration.registration_no || registration.id.slice(0, 8)}`,
    version: 1,
    status: 'ISSUED',
    source: 'APPLICATION',
    file_id: permohonanFileId,
    created_at: registration.created_at,
    content_snapshot: {
      title: `Surat Permohonan Tanda Tashih — ${registration.title || ''}`,
      publisher_name: registration.publisher?.legal_name || 'Penerbit',
      notes: 'Surat permohonan resmi tanda tashih naskah mushaf yang diajukan penerbit saat pendaftaran.',
    },
  }] : [];

  // Penerbit hanya melihat surat yang boleh dibukanya (aturan sama dengan documentPdf & getVerificationDocument); sisanya tetap internal.
  const isPublisherOnly = user.roles?.includes('PENERBIT')
    && !user.roles.some(role => ['ADMIN_INTERNAL', 'SUPERADMIN', 'DOKUMENTATOR'].includes(role));
  const visibleOfficial = isPublisherOnly
    ? official.filter(item => item.status === 'ISSUED' || item.document_type === 'REVISION_RETURN_LETTER'
        || (item.document_type === 'BERITA_ACARA_TASHIH' && item.status === 'DRAFT'))
      // Kode STT (isi label) hanya keluar lewat berkas STT/label yang dijaga gerbang survei.
      .map(item => (item.content_snapshot?.stt_volumes ? { ...item, content_snapshot: { ...item.content_snapshot, stt_volumes: undefined } } : item))
    : official;
  const visibleVerification = isPublisherOnly ? verification.filter(item => ['SENT', 'ISSUED'].includes(item.status)) : verification;

  return [
    ...applicationDocs,
    ...visibleVerification.map(item => ({ ...item, source: 'VERIFICATION' })),
    ...visibleOfficial.map(item => ({ ...item, source: 'OFFICIAL' })),
  ];
}
