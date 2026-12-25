// Membuka surat asli dari token QR (lihat letter-link.service.js). Surat dirender ulang dari data
// resmi memakai loader yang sama dengan unduhan biasa; akses dibuka oleh tanda tangan token.
import { prisma } from '../config/database.js';
import { fail } from './workflow-utils.js';
import { parseLetterToken } from './letter-link.service.js';
import { generateReceiptPdf } from './registration.service.js';
import { getPhysicalMasterReceipt } from './verification-intake.service.js';
import { renderPhysicalMasterReceiptPdf } from './physical-master-receipt-pdf.service.js';
import { getHandoverDetail } from './handover.service.js';
import { renderHandoverPdf } from './handover-pdf.service.js';
import { getInternalLetterPdf } from './master-request.service.js';
import { getPublisherCertificatePdf } from './publisher-registration.service.js';
import { renderDraft } from './official-document.service.js';
import { getAssignmentLetterPdf, getReportPdf } from './supervision-activity.service.js';

// Token sah setara izin baca surat itu saja; loader lama mensyaratkan user, jadi pakai peran internal penuh.
const SYSTEM = { id: null, roles: ['SUPERADMIN'], publisherId: null };

const loaders = {
  'bukti-daftar': async (id) => {
    const { buffer, filename } = await generateReceiptPdf(id, SYSTEM);
    return { bytes: buffer, filename };
  },
  'tanda-terima-fisik': async (id) => {
    // QR lama hanya memuat ID pengajuan; tanpa waktu terima yang dibuka adalah tanda terima terakhir.
    const [registrationId, receivedAt] = id.split('~');
    const receipt = await getPhysicalMasterReceipt(registrationId, SYSTEM, receivedAt);
    return { bytes: await renderPhysicalMasterReceiptPdf(receipt), filename: `tanda-terima-${receipt.registration_no}.pdf` };
  },
  bast: async (id) => {
    const handover = await getHandoverDetail(id, SYSTEM);
    return { bytes: await renderHandoverPdf(handover), filename: `${handover.receipt_no || `BAST-${handover.id}`}.pdf` };
  },
  'surat-master': async (id) => {
    // QR hanya tercetak pada surat bertanda tangan; draf tidak boleh terbuka lewat tautan publik.
    const signed = await prisma.masterMushafRequest.findUnique({ where: { id }, select: { signed_at: true } });
    if (!signed?.signed_at) fail(404, 'Surat tidak ditemukan.');
    const { content, filename } = await getInternalLetterPdf(id);
    return { bytes: content, filename };
  },
  'hasil-dumi': async (id) => {
    // Surat Penerbitan STT: hanya yang sudah terbit (bersama STT) yang boleh dibuka lewat QR.
    const letter = await prisma.officialDocument.findUnique({ where: { id } });
    if (letter?.document_type !== 'DUMMY_RESULT_LETTER' || letter.status !== 'ISSUED') fail(404, 'Surat tidak ditemukan.');
    return { bytes: await renderDraft(letter), filename: `${letter.document_no}.pdf` };
  },
  'hasil-sidang': async (id) => {
    // Surat hasil sidang (perbaikan/dumi) final sejak keputusan sidang disimpan dan dikirim ke penerbit.
    const letter = await prisma.officialDocument.findUnique({ where: { id } });
    if (letter?.document_type !== 'REVISION_RETURN_LETTER') fail(404, 'Surat tidak ditemukan.');
    return { bytes: await renderDraft(letter), filename: `${letter.document_no}.pdf` };
  },
  // Keduanya 404 sampai rencana disetujui / laporan disahkan.
  'surat-tugas': getAssignmentLetterPdf,
  'laporan-kegiatan': id => getReportPdf(id),
  'sertifikat-penerbit': async (id) => {
    const { content, filename } = await getPublisherCertificatePdf(id, null);
    return { bytes: content, filename };
  },
};

export async function openOriginalLetter(token) {
  const parsed = parseLetterToken(token);
  if (!parsed) fail(404, 'Surat tidak ditemukan atau kode QR tidak sah.');
  const { bytes, filename } = await loaders[parsed.kind](parsed.id);
  return { bytes: Buffer.from(bytes), filename: filename.replace(/[^A-Za-z0-9._-]/g, '-') };
}
