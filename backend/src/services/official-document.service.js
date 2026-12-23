import './pdf-text-guard.js';
import { randomUUID, createHash } from 'node:crypto';
import { pendingSurveysForRegistration } from './survey.service.js';
import { decisionLabel, documentTypeLabel, workStatusLabel } from '../utils/user-messages.js';
import { fileURLToPath } from 'node:url';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { prisma } from '../config/database.js';
import { getNextDocumentNumber } from './document-number.service.js';
import { fail, requireRole, registration, requireStatus, audit, move, requireCoreTeamMember, documenterRecipientIds, rejectExtensionOfRevokedStt } from './workflow-utils.js';
import { readStoredFile } from './storage.service.js';
import { drawLetterQr, verifyDocumentUrl } from './letter-link.service.js';
import { renderSttLabelPdf } from './stt-label.service.js';
import { renderPegonSttPdf } from './stt-pegon-pdf.service.js';
import { renderTashihLetter } from './tashih-letter-pdf.service.js';
import { resolveDesignatedPemaraf, designatedParafStatus, reconcileApprovalParafs, pemarafGateActive, ACTIVE_PEMARAF, assertCanDispense, hasParafedPersonally, findParaf } from './paraf.service.js';

const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));


// Oplah dirinci per ukuran (mis. 1.000 / 1.000 / 1.000 Eksemplar), tidak dijumlahkan.
function formatOplahPerUkuran(sizesList, totalOplah) {
  const perUkuran = sizesList.map((s) => Number(s.oplah) || 0).filter((n) => n > 0);
  if (perUkuran.length > 0) return `${perUkuran.map((n) => n.toLocaleString('id-ID')).join(' / ')} Eksemplar`;
  return totalOplah > 0 ? `${totalOplah.toLocaleString('id-ID')} Eksemplar` : 'Sesuai Kuota Terdaftar';
}
export function formatIndonesianDate(d) {
  if (!d) return '-';
  const date = new Date(d);
  if (isNaN(date.getTime())) return '-';
  const months = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];
  return `${date.getDate()} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// Dumi lolos dan keputusannya masih menunggu paraf/pengesahan: distributor boleh menyiapkan & mengajukan draf STT
// lebih awal dan Pemaraf boleh memarafnya bersamaan. Pengesahan Kepala atas STT menunggu keputusan sidang disahkan.
export const awaitingDumiPassDecision = async (tx, reg) => {
  if (reg?.status !== 'TASHIH_IN_PROGRESS' || !tx.approvalParaf?.findUnique || !tx.assignment?.findFirst) return false;
  const paraf = await findParaf(tx, 'DISTRIBUTOR_REVIEW', reg.id);
  if (!paraf || paraf.head_approved_at || paraf.payload?.result !== 'PASSED') return false;
  const last = await tx.assignment.findFirst({
    where: { registration_id: reg.id, status: { not: 'REVOKED' } }, orderBy: { created_at: 'desc' }, select: { stage: true },
  });
  return last?.stage === 'DUMMY';
};
const requireSttDraftStatus = async (tx, reg) => {
  if (!await awaitingDumiPassDecision(tx, reg)) requireStatus(reg, ['READY_FOR_STT', 'STT_ISSUED']);
};

export const createDocument = (id, data, user, req = null) => prisma.$transaction(async tx => {
  requireRole(user, ['ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR', 'SUPERADMIN']);
  const reg = await registration(tx, id);
  // Surat revisi/dumi hanya terbit dari keputusan sidang yang diparaf Pemaraf yang ditunjuk dan disahkan Kepala LPMQ.
  if (data.document_type === 'REVISION_RETURN_LETTER' && await pemarafGateActive(tx)) {
    fail(409, 'Surat revisi/dumi terbit otomatis dari keputusan sidang setelah diparaf Pemaraf yang ditunjuk dan disahkan Kepala LPMQ.');
  }
  if (data.document_type === 'SURAT_TANDA_TASHIH') {
    // Draf STT disusun langsung oleh distributor (tanpa perantara Admin) lewat tabel isian per volume.
    // Super Admin / Admin hanya memantau prosesnya.
    requireRole(user, ['DISTRIBUTOR']);
    if (!data.stt_volumes?.length) fail(422, 'Isi tabel STT per volume terlebih dahulu.');
    await requireSttDraftStatus(tx, reg);
    const verifiedPayment = await tx.paymentRecord.findFirst({
      where: { registration_id: id, status: 'VERIFIED' },
    });
    if (!verifiedPayment && reg.status !== 'STT_ISSUED') {
      fail(409, 'Draf Surat Tanda Tashih (STT) baru dapat dibuat setelah setoran PNBP diverifikasi lunas.');
    }
  } else {
    requireStatus(reg, ['READY_FOR_STT']);
  }
  if (reg.core_team_number && !user.roles.includes('ADMIN_INTERNAL') && !user.roles.includes('SUPERADMIN') && ![reg.core_distributor_id, reg.core_documenter_id].includes(user.id)) fail(403, 'Dokumen ini hanya dapat dibuat oleh tim inti pengajuan.');
  const source = await tx.registration.findUnique({ where: { id }, include: {
    publisher: true,
    verification_assignments: { select: { notes: true, decision: true, verifier: { select: { name: true } } } },
    assignments: { include: { reviews: true, assignee: { select: { name: true } }, team: { select: { name: true, decree_no: true } } } },
  } });
  const last = await tx.officialDocument.findFirst({ where: { registration_id: id, document_type: data.document_type }, orderBy: { version: 'desc' } });
  if (last) {
    if (last.status === 'ISSUED') {
      fail(409, data.document_type === 'SURAT_TANDA_TASHIH'
        ? 'Surat Tanda Tashih (STT) untuk pengajuan ini sudah diterbitkan.'
        : 'Dokumen yang telah ditetapkan tidak dapat dibuat ulang melalui aksi draf.');
    }
    if (last.status === 'DRAFT' && data.document_type === 'SURAT_TANDA_TASHIH') {
      if (data.reuse_existing_draft) {
        return last;
      }
      fail(409, 'Draf Surat Tanda Tashih (STT) untuk pengajuan ini sudah ada dan masih aktif. Silakan gunakan atau selesaikan draf yang sudah tersedia.');
    }
  }

  const meta = (typeof reg.foreign_metadata === 'object' && reg.foreign_metadata !== null)
    ? reg.foreign_metadata
    : (typeof reg.foreign_metadata === 'string' ? JSON.parse(reg.foreign_metadata || '{}') : {});

  const sizesList = Array.isArray(meta.sizes) ? meta.sizes : [];
  const totalOplah = sizesList.reduce((acc, curr) => acc + (Number(curr.oplah) || 0), 0) || Number(meta.oplah) || 0;
  const sizesFormatted = sizesList.length > 0
    ? sizesList.map(s => `${s.ukuran || 'Standar'} (${Number(s.oplah || 0).toLocaleString('id-ID')} Eks)`).join(', ')
    : (meta.ukuran ? `${meta.ukuran} (${totalOplah.toLocaleString('id-ID')} Eks)` : 'Standar');

  const snapshot = {
    title: reg.title,
    registration_no: reg.registration_no,
    publisher: source?.publisher?.legal_name || 'Penerbit Terdaftar',
    publisher_address: source?.publisher?.address || '-',
    publisher_phone: source?.publisher?.phone || '-',
    publisher_email: source?.publisher?.email || '-',
    nomor_naskah: meta.nomor_surat_permohonan || meta.nomor_naskah || reg.registration_no,
    tanggal_naskah: meta.tanggal_surat_permohonan || formatIndonesianDate(reg.created_at),
    nama_pengirim: meta.penanggung_jawab_produk || source?.publisher?.contact_person || source?.publisher?.legal_name || 'Pimpinan Penerbit',
    ttd_pengirim: meta.jabatan_pengirim || 'Direktur / Penanggung Jawab',
    jenis_mushaf: meta.jenis_mushaf || 'Mushaf Standar Indonesia (Usmani)',
    sizes_formatted: sizesFormatted,
    oplah_formatted: formatOplahPerUkuran(sizesList, totalOplah),
    total_oplah: totalOplah,
    fee_sla: reg.fee_sla_snapshot,
    verification: source?.verification_assignments || [],
    assignments: (source?.assignments || []).map(item => ({
      stage: item.stage,
      iteration: item.iteration,
      status: item.status,
      due_at: item.due_at,
    })),
    ...(data.stt_volumes ? { stt_volumes: data.stt_volumes.map((volume, index) => ({ volume: index + 1, ...volume })) } : {}),
  };
  const document = await tx.officialDocument.create({ data: {
    registration_id: id, document_type: data.document_type, document_no: `DRAFT-${randomUUID()}`,
    version: (last?.version || 0) + 1, content_snapshot: JSON.parse(JSON.stringify(snapshot)),
  } });
  await audit(tx, user, 'CREATE_DOCUMENT_DRAFT', 'OfficialDocument', document.id, document, req);
  return document;
}, { isolationLevel: 'ReadCommitted' });

export async function getDocument(id, user) {
  const document = await prisma.officialDocument.findUnique({ where: { id }, include: { registration: { select: { publisher_id: true, core_team_number: true, core_distributor_id: true, core_documenter_id: true } } } });
  if (!document) fail(404, 'Dokumen tidak ditemukan.');
  requireRole(user, ['PENERBIT', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN']);
  if (user.roles.includes('PENERBIT') && !user.roles.some(role => ['ADMIN_INTERNAL', 'DOKUMENTATOR', 'SUPERADMIN'].includes(role))
    && (!user.publisherId || document.registration.publisher_id !== user.publisherId)) fail(403, 'Dokumen ini bukan milik penerbit Anda.');
  if (document.registration.core_team_number && !user.roles.some(role => ['PENERBIT', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN'].includes(role))
    && ![document.registration.core_distributor_id, document.registration.core_documenter_id].includes(user.id)) fail(403, 'Dokumen ini bukan tugas Anda.');
  return document;
}

// Membungkus teks per kata dan mengembalikan y baris berikutnya, agar paragraf panjang tidak menimpa
// baris di bawahnya (maxWidth bawaan pdf-lib membungkus tanpa memberi tahu jumlah barisnya).
// Tidak memakai wrapText surat master karena fungsi itu membuang huruf non-ASCII (mis. "é") yang sah di WinAnsi.
export function drawWrappedText(page, text, { x, y, font, size, width, lineHeight, color }) {
  const lines = [];
  let line = '';
  for (const word of String(text).split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && font.widthOfTextAtSize(candidate, size) > width) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  lines.forEach((text, index) => page.drawText(text, { x, y: y - index * lineHeight, font, size, color }));
  return y - Math.max(lines.length, 1) * lineHeight;
}

export async function renderSttPdf(document, { draft = false } = {}) {
  let initialSnap = document.content_snapshot;
  if (!initialSnap && document.registration_id) {
    const reg = await prisma.registration.findUnique({
      where: { id: document.registration_id },
      include: { publisher: true },
    });
    const meta = (typeof reg?.foreign_metadata === 'object' && reg?.foreign_metadata !== null)
      ? reg.foreign_metadata
      : (typeof reg?.foreign_metadata === 'string' ? JSON.parse(reg?.foreign_metadata || '{}') : {});
    const sizesList = Array.isArray(meta.sizes) ? meta.sizes : [];
    const totalOplah = sizesList.reduce((acc, curr) => acc + (Number(curr.oplah) || 0), 0) || Number(meta.oplah) || 0;
    const sizesFormatted = sizesList.length > 0
      ? sizesList.map(s => `${s.ukuran || 'Standar'} (${Number(s.oplah || 0).toLocaleString('id-ID')} Eks)`).join(', ')
      : (meta.ukuran ? `${meta.ukuran} (${totalOplah.toLocaleString('id-ID')} Eks)` : 'Standar');

    initialSnap = {
      title: reg?.title || 'Dokumen Resmi',
      registration_no: reg?.registration_no || '-',
      publisher: reg?.publisher?.legal_name || 'Penerbit Terdaftar',
      nomor_naskah: meta.nomor_surat_permohonan || meta.nomor_naskah || reg?.registration_no || '-',
      tanggal_naskah: meta.tanggal_surat_permohonan || formatIndonesianDate(reg?.created_at),
      nama_pengirim: meta.penanggung_jawab_produk || reg?.publisher?.contact_person || reg?.publisher?.legal_name || 'Pimpinan Penerbit',
      ttd_pengirim: meta.jabatan_pengirim || 'Direktur / Penanggung Jawab',
      jenis_mushaf: meta.jenis_mushaf || 'Mushaf Standar Indonesia (Usmani)',
      sizes_formatted: sizesFormatted,
      oplah_formatted: formatOplahPerUkuran(sizesList, totalOplah),
      total_oplah: totalOplah,
    };
    document.content_snapshot = initialSnap;
  }

  const snap = typeof document.content_snapshot === 'string'
    ? JSON.parse(document.content_snapshot)
    : (document.content_snapshot || {});
  // Draf baru (isian volume Pegon dari distributor) memakai format STT Pegon; draf lama tetap format Latin.
  if (Array.isArray(snap.stt_volumes) && snap.stt_volumes.length) return renderPegonSttPdf(document, snap, { draft });

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);

  const validateSnapshotEncoding = (obj) => {
    if (!obj) return;
    if (typeof obj === 'string') {
      for (const char of obj) {
        try { font.encodeText(char); }
        catch {
          fail(422, 'PDF draf belum dapat dibuat karena ada karakter, misalnya huruf Arab, yang belum didukung. Data draf tetap tersimpan. Hubungi administrator untuk dukungan huruf pada dokumen; jangan mengubah isi naskah hanya untuk mengatasi kendala ini.');
        }
      }
    } else if (typeof obj === 'object') {
      for (const val of Object.values(obj)) {
        validateSnapshotEncoding(val);
      }
    }
  };
  validateSnapshotEncoding(snap);

  let logo = null;
  try {
    logo = await pdf.embedPng(await readFile(letterheadLogo));
  } catch {}

  const page = pdf.addPage([595, 842]);
  const margin = 45;
  const contentWidth = 595 - margin * 2;
  const black = rgb(0.08, 0.08, 0.08);

  if (logo) {
    page.drawImage(logo, { x: margin, y: 744, width: 54, height: 50 });
  }

  const kopLines = [
    { text: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA', font: bold, size: 12 },
    { text: "LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", font: bold, size: 12 },
    { text: "Gedung Bayt Al-Qur'an & Museum Istiqlal, Jalan Raya TMII Pintu I Jakarta Timur 13560", font, size: 8 },
    { text: 'Telp: (021) 87798807, 8416466, 8416467, 8416468 Fax: (021) 87798807', font, size: 8 },
    { text: 'Website: http://lajnah.kemenag.go.id Email : lajnah@kemenag.go.id', font, size: 8 },
  ];

  let curY = 786;
  for (const item of kopLines) {
    const textW = item.font.widthOfTextAtSize(item.text, item.size);
    page.drawText(item.text, {
      x: (595 - textW) / 2,
      y: curY,
      font: item.font,
      size: item.size,
      color: black,
    });
    curY -= item.size === 12 ? 14 : 11;
  }

  page.drawLine({ start: { x: margin, y: 728 }, end: { x: 595 - margin, y: 728 }, thickness: 1.8, color: black });

  if (draft) {
    page.drawText('DRAF - BELUM DITETAPKAN / BELUM DITANDATANGANI', {
      x: margin,
      y: 714,
      font: bold,
      size: 8,
      color: rgb(0.75, 0.1, 0.1),
    });
  }

  let y = draft ? 698 : 708;
  const titleText = 'SURAT TANDA TASHIH';
  page.drawText(titleText, {
    x: (595 - bold.widthOfTextAtSize(titleText, 13)) / 2,
    y,
    font: bold,
    size: 13,
    color: black,
  });

  y -= 15;
  const docNoText = `Nomor: ${document.document_no || 'DRAF-STT'}`;
  page.drawText(docNoText, {
    x: (595 - bold.widthOfTextAtSize(docNoText, 9.5)) / 2,
    y,
    font: bold,
    size: 9.5,
    color: black,
  });

  y -= 22;
  const introText = "Lajnah Pentashihan Mushaf Al-Qur'an Kementerian Agama Republik Indonesia, setelah memeriksa dan meneliti naskah master mushaf Al-Qur'an berdasarkan permohonan dari:";
  y = drawWrappedText(page, introText, { x: margin, y, font, size: 8.5, width: contentWidth, lineHeight: 11, color: black }) - 6;
  const nomorNaskah = snap.nomor_naskah || snap.registration_no || '-';
  const tanggalNaskah = snap.tanggal_naskah || formatIndonesianDate(document.created_at);
  const namaPengirim = snap.nama_pengirim || snap.publisher || 'Pimpinan Penerbit';
  const ttdPengirim = snap.ttd_pengirim || 'Direktur / Penanggung Jawab';

  const metaRows = [
    ['Penerbit Pemohon', snap.publisher || '-'],
    ['Surat Permohonan', `Nomor: ${nomorNaskah}, Tanggal: ${tanggalNaskah}`],
    ['Penanggung Jawab', `${namaPengirim} (${ttdPengirim})`],
    ['Judul Master Naskah', snap.title || '-'],
    ['Jenis / Standar Rasm', snap.jenis_mushaf || "Mushaf Standar Indonesia (Rasm Usmani)"],
    ['Format / Ukuran Cetak', snap.sizes_formatted || 'Sesuai spesifikasi pendaftaran'],
    ['Jumlah Oplah Izin', snap.oplah_formatted || (snap.total_oplah ? `${Number(snap.total_oplah).toLocaleString('id-ID')} Eksemplar` : 'Sesuai kuota permohonan')],
  ];

  for (const [k, v] of metaRows) {
    page.drawText(k, { x: margin + 10, y, font: bold, size: 8.5, color: black });
    page.drawText(':', { x: margin + 130, y, font: bold, size: 8.5, color: black });
    const after = drawWrappedText(page, v, { x: margin + 140, y, font, size: 8.5, width: contentWidth - 140, lineHeight: 11, color: black });
    y = Math.min(y - 13, after - 2);
  }

  y -= 4;
  page.drawText('MEMUTUSKAN DAN MENETAPKAN:', { x: margin, y, font: bold, size: 8.5, color: black });
  y -= 13;
  const penetapanText = "Master naskah mushaf Al-Qur'an tersebut di atas dinyatakan TELAH DITASHIH dan diberikan izin penerbitan/pencetakan dengan ketentuan sebagai berikut:";
  y = drawWrappedText(page, penetapanText, { x: margin, y, font, size: 8.5, width: contentWidth, lineHeight: 11, color: black }) - 5;
  const validFrom = formatIndonesianDate(document.issued_at || document.created_at || new Date());
  const validUntil = formatIndonesianDate(document.valid_until || new Date(Date.now() + 2 * 365 * 24 * 60 * 60 * 1000));

  const terms = [
    `1. Masa Berlaku: Surat Tanda Tashih ini berlaku selama 2 (dua) tahun kalender terhitung sejak tanggal ditetapkan (${validFrom} s.d. ${validUntil}).`,
    `2. Kewajiban Eksemplar: Penerbit WAJIB menyerahkan 5 (lima) eksemplar terbitan final (cetakan pertama) kepada Lajnah Pentashihan Mushaf Al-Qur'an paling lambat 1 (satu) bulan kalender setelah pelaksanaan pencetakan selesai.`,
    `3. Pelaporan Pencetakan: Penerbit WAJIB mengisi dan menyampaikan laporan realisasi pencetakan secara berkala melalui Sistem Layanan Pentashihan LPMQ untuk pencatatan kuota oplah.`,
    `4. Imprint & Tanda Tashih: Setiap mushaf yang dicetak wajib mencantumkan Tanda Tashih dan Tanda Verifikasi Elektronik (QR Code) resmi LPMQ pada halaman imprint/kolofon.`,
    `5. Ketentuan Hukum: Apabila di kemudian hari ditemukan kesalahan cetak atau ketidaksesuaian dengan master yang telah ditashih, penerbit wajib menarik dan memperbaiki cetakan tersebut, dan Surat Tanda Tashih ini dapat ditinjau kembali atau dibatalkan.`,
  ];

  for (const term of terms) {
    y = drawWrappedText(page, term, { x: margin + 10, y, font, size: 7.8, width: contentWidth - 10, lineHeight: 10.5, color: black }) - 3;
  }

  y -= 6;
  const sigX = 330;
  page.drawText('Ditetapkan di Jakarta', { x: sigX, y, font, size: 8.5, color: black });
  y -= 12;
  page.drawText(`Pada tanggal ${validFrom}`, { x: sigX, y, font, size: 8.5, color: black });
  y -= 13;
  page.drawText("Kepala Lajnah Pentashihan Mushaf Al-Qur'an", { x: sigX, y, font: bold, size: 8.5, color: black });
  y -= 11;
  page.drawText('Kementerian Agama Republik Indonesia,', { x: sigX, y, font, size: 8.5, color: black });

  if (!draft && document.qr_token) {
    try {
      const qrDataUrl = await QRCode.toDataURL(verifyDocumentUrl(document.qr_token), { margin: 1, width: 200, errorCorrectionLevel: 'M' });
      const qrImage = await pdf.embedPng(Buffer.from(qrDataUrl.replace(/^data:image\/png;base64,/, ''), 'base64'));
      page.drawImage(qrImage, { x: sigX - 68, y: y - 52, width: 52, height: 52 });
    } catch {}
  } else if (draft) {
    page.drawText('(Tanda Tangan Draf)', { x: sigX, y: y - 24, font: italic, size: 8, color: rgb(0.5, 0.5, 0.5) });
  }

  y -= 54;
  page.drawText('Dr. H. Abdul Aziz Sidqi, M.Ag.', { x: sigX, y, font: bold, size: 9, color: black });
  y -= 11;
  page.drawText('NIP. 197106061998031006', { x: sigX, y, font, size: 8.5, color: black });

  return Buffer.from(await pdf.save());
}

export async function renderDraft(document) {
  if (document.document_type === 'SURAT_TANDA_TASHIH') {
    return renderSttPdf(document, { draft: document.status !== 'ISSUED' });
  }

  let initialSnap = document.content_snapshot;
  if (!initialSnap) {
    if (document.registration_id) {
      const reg = await prisma.registration.findUnique({
        where: { id: document.registration_id },
        include: { publisher: { select: { legal_name: true } } },
      });
      initialSnap = {
        title: reg?.title || 'Dokumen Resmi',
        registration_no: reg?.registration_no || '-',
        publisher: reg?.publisher?.legal_name || 'Penerbit Terdaftar',
      };
      document.content_snapshot = initialSnap;
    } else {
      fail(409, 'PDF draf belum tersedia untuk dokumen ini.');
    }
  }
  if (['DUMMY_RESULT_LETTER', 'REVISION_RETURN_LETTER'].includes(document.document_type)) {
    const letterSnap = typeof document.content_snapshot === 'string' ? JSON.parse(document.content_snapshot) : (document.content_snapshot || {});
    return renderTashihLetter(document, letterSnap);
  }
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  let logo = null;
  try {
    logo = await pdf.embedPng(await readFile(letterheadLogo));
  } catch {}

  let page;
  let y;
  const newPage = () => {
    page = pdf.addPage([595, 842]);
    if (logo) {
      page.drawImage(logo, { x: 45, y: 744, width: 54, height: 50 });
      const kopLines = [
        { text: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA', font: bold, size: 12 },
        { text: "LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", font: bold, size: 12 },
        { text: "Gedung Bayt Al-Qur'an & Museum Istiqlal, Jalan Raya TMII Pintu I Jakarta Timur 13560", font, size: 8 },
        { text: 'Telp: (021) 87798807, 8416466, 8416467, 8416468 Fax: (021) 87798807', font, size: 8 },
        { text: 'Website: http://lajnah.kemenag.go.id Email : lajnah@kemenag.go.id', font, size: 8 },
      ];

      let curY = 786;
      for (const item of kopLines) {
        const textW = item.font.widthOfTextAtSize(item.text, item.size);
        page.drawText(item.text, {
          x: (595 - textW) / 2,
          y: curY,
          font: item.font,
          size: item.size,
          color: rgb(0.08, 0.08, 0.08),
        });
        curY -= item.size === 12 ? 14 : 11;
      }

      page.drawLine({ start: { x: 45, y: 728 }, end: { x: 550, y: 728 }, thickness: 1.8, color: rgb(0.08, 0.08, 0.08) });
      y = 708;
    } else {
      y = 780;
    }
    if (document.status !== 'ISSUED') {
      page.drawText('DRAF - BELUM DITETAPKAN / BELUM DITANDATANGANI', { x: 45, y: y + 8, font: bold, size: 8.5, color: rgb(0.75, 0.1, 0.1) });
    }
    y -= 10;
  };

  newPage();

  const snap = typeof document.content_snapshot === 'string'
    ? JSON.parse(document.content_snapshot)
    : (document.content_snapshot || {});

  const validateSnapshotEncoding = (obj) => {
    if (!obj) return;
    if (typeof obj === 'string') {
      for (const char of obj) {
        // Pemisah baris/tab tidak digambar langsung: printLine mencetak per baris.
        if (char === '\n' || char === '\r' || char === '\t') continue;
        try { font.encodeText(char); }
        catch {
          fail(422, 'PDF draf belum dapat dibuat karena ada karakter, misalnya huruf Arab, yang belum didukung. Data draf tetap tersimpan. Hubungi administrator untuk dukungan huruf pada dokumen; jangan mengubah isi naskah hanya untuk mengatasi kendala ini.');
        }
      }
    } else if (typeof obj === 'object') {
      for (const val of Object.values(obj)) {
        validateSnapshotEncoding(val);
      }
    }
  };
  validateSnapshotEncoding(snap);

  const printLine = (text, isBold = false, size = 10, indent = 42) => {
    const activeFont = isBold ? bold : font;
    const str = String(text ?? '');
    for (const character of str) {
      try { activeFont.encodeText(character); }
      catch {
        fail(422, 'PDF draf belum dapat dibuat karena ada karakter, misalnya huruf Arab, yang belum didukung. Data draf tetap tersimpan. Hubungi administrator untuk dukungan huruf pada dokumen; jangan mengubah isi naskah hanya untuk mengatasi kendala ini.');
      }
    }
    // Bungkus baris panjang agar tidak keluar kertas; baris lanjutan sejajar setelah ": ".
    const maxW = page.getWidth() - 42 - indent;
    const colon = str.indexOf(': ');
    const hang = colon > 0 && colon < 30 ? activeFont.widthOfTextAtSize(str.slice(0, colon + 2), size) : 0;
    let line = '';
    let first = true;
    const flush = () => {
      if (y < 60) newPage();
      page.drawText(line, { x: indent + (first ? 0 : hang), y, font: activeFont, size });
      y -= size + 5;
      first = false;
    };
    for (const word of str.split(' ')) {
      const candidate = line ? `${line} ${word}` : word;
      const limit = maxW - (first ? 0 : hang);
      if (line && activeFont.widthOfTextAtSize(candidate, size) > limit) {
        flush();
        line = word;
      } else {
        line = candidate;
      }
    }
    flush();
  };

  const docTitle = document.document_type === 'BERITA_ACARA_TASHIH'
    ? 'BERITA ACARA SIDANG PENTASHIHAN (DRAF)'
    : `${documentTypeLabel(document.document_type).toUpperCase()} (DRAF)`;

  printLine(docTitle, true, 13);
  printLine(`Nomor Dokumen: ${document.document_no}  |  Versi: ${document.version}`, false, 9);
  y -= 8;

  printLine('INFORMASI NASKAH MUSHAF AL-QURAN', true, 10);
  printLine(`Judul Naskah       : ${snap.title || '-'}`, false, 9, 52);
  printLine(`Nomor Registrasi   : ${snap.registration_no || '-'}`, false, 9, 52);
  printLine(`Penerbit Pemohon   : ${snap.publisher || '-'}`, false, 9, 52);
  y -= 8;

  if (snap.verification && snap.verification.length > 0) {
    printLine('RINGKASAN VERIFIKASI AWAL', true, 10);
    snap.verification.forEach((v, idx) => {
      printLine(`${idx + 1}. Verifikator: ${v.verifier?.name || '-'} | Keputusan: ${v.decision ? decisionLabel(v.decision) : 'Sesuai'}`, false, 9, 52);
      if (v.notes) printLine(`   Catatan: ${v.notes}`, false, 8, 52);
    });
    y -= 8;
  }

  if (snap.assignments && snap.assignments.length > 0) {
    printLine('RIWAYAT SIDANG PENTASHIHAN', true, 10);
    snap.assignments.forEach((a, idx) => {
      printLine(`${idx + 1}. Anggota Sidang: ${a.assignee || '-'} (${a.team?.name || 'Tim Pentashihan'}) - Status: ${workStatusLabel(a.status)}`, false, 9, 52);
    });
    y -= 8;
  }

  printLine('KETERANGAN DRAF RESMI', true, 10);
  printLine('Dokumen ini merupakan salinan pratinjau resmi draf penetapan LPMQ.', false, 9, 52);
  printLine('Pemberian tanda tangan digital Kepala LPMQ dan penerbitan STT definitif dilakukan setelah seluruh tahapan SOP selesai.', false, 9, 52);

  return Buffer.from(await pdf.save());
}

const isPublisherOnly = (user) => Boolean(user) && user.roles.includes('PENERBIT')
  && !user.roles.some(r => ['ADMIN_INTERNAL', 'SUPERADMIN', 'DOKUMENTATOR'].includes(r));

// Penerbit baru dapat meninjau maupun mengunduh STT setelah Survei Kepuasan Masyarakat terisi
// (Pedoman Menteri PANRB 9/2024).
const requireSurveysAnswered = async (document, action) => {
  const belum = await pendingSurveysForRegistration(document.registration_id);
  if (!belum.length) return;
  const error = new Error(`Isi survei kepuasan layanan terlebih dahulu sebelum ${action}: ${belum.join(', ')}.`);
  error.statusCode = 409;
  error.code = 'SURVEY_REQUIRED';
  throw error;
};

// Label cover baru ada setelah STT terbit dan survei penerbit terisi; berlaku untuk semua peran, termasuk petugas.
export async function sttLabelPdf(document, shape) {
  if (document.document_type !== 'SURAT_TANDA_TASHIH') fail(409, 'Label tashih hanya tersedia untuk Surat Tanda Tashih (STT).');
  if (document.status !== 'ISSUED') fail(409, 'Label tashih hanya tersedia untuk STT yang sudah terbit dan tidak dicabut.');
  if (document.valid_until && document.valid_until < new Date()) {
    fail(409, 'Masa berlaku STT sudah berakhir. Ajukan perpanjangan STT untuk mendapatkan label baru.');
  }
  await requireSurveysAnswered(document, 'mengunduh label tashih');
  return renderSttLabelPdf(document, shape);
}

// Existing issued PDFs are downloaded unchanged: never generate an official
// document from a draft or bypass the pending issuance/signature SOP.
export async function documentPdf(document, user = null, { forDownload = false } = {}) {
  const isPublisher = isPublisherOnly(user);

  if (isPublisher && ['SURAT_TANDA_TASHIH', 'DUMMY_RESULT_LETTER'].includes(document.document_type)) {
    await requireSurveysAnswered(document, `${forDownload ? 'mengunduh' : 'membuka'} STT`);
  }

  if (['REVISION_RETURN_LETTER', 'DUMMY_RESULT_LETTER'].includes(document.document_type) && !document.file_id) {
    if (isPublisher && document.document_type === 'DUMMY_RESULT_LETTER' && document.status !== 'ISSUED') {
      fail(409, 'Surat Penerbitan Surat Tanda Tashih terbit bersamaan dengan Surat Tanda Tashih.');
    }
    return renderDraft(document);
  }

  // Untuk dokumen yang belum berstatus ISSUED. STT yang dicabut tetap dibuka petugas dari arsip aslinya, bukan sebagai draf.
  if (document.status !== 'ISSUED' && (isPublisher || document.status !== 'REVOKED')) {
    if (isPublisher) {
      // Penerbit hanya boleh mengunduh draf Berita Acara Sidang Tashih (B-06 / workflow review)
      if (document.document_type === 'BERITA_ACARA_TASHIH' && document.status === 'DRAFT') {
        return renderDraft(document);
      }
      fail(409, 'Dokumen belum diterbitkan atau sudah tidak berlaku. Hubungi pengelola layanan.');
    }
    return renderDraft(document);
  }

  if (document.valid_until && document.valid_until < new Date()) {
    fail(409, 'Masa berlaku STT sudah berakhir. Penerbit perlu mengajukan ulang mushaf untuk perpanjangan tanda tashih.');
  }

  if (!document.file_id) {
    if (isPublisher) fail(409, 'Berkas PDF resmi belum tersedia. Hubungi pengelola layanan.');
    return renderDraft(document);
  }

  const file = await prisma.storedFile.findUnique({ where: { id: document.file_id } });
  if (!file || file.mime_type !== 'application/pdf') {
    if (isPublisher) fail(409, 'Berkas PDF resmi belum tersedia. Hubungi pengelola layanan.');
    return renderDraft(document);
  }

  let bytes;
  try {
    bytes = await readStoredFile(file.id);
  } catch (error) {
    if (error.code === 'ENOENT') {
      if (isPublisher) fail(409, 'Berkas PDF resmi belum tersedia. Hubungi pengelola layanan.');
      return renderDraft(document);
    }
    throw error;
  }

  if (createHash('sha256').update(bytes).digest('hex') !== file.checksum) {
    fail(409, 'Integritas berkas tidak dapat diverifikasi. Hubungi pengelola layanan.');
  }
  return bytes;
}

// Alur pengesahan STT: draf diserahkan -> SEMUA Pemaraf yang ditunjuk (dan masih aktif) memaraf, urutan bebas,
// masing-masing sekali -> baru tanda tangan Kepala LPMQ. Tidak ada slot Paraf 1/Paraf 2 dan bukan Tata Usaha.
export const STT_KEPALA_TITLE = "Kepala Lajnah Pentashihan Mushaf Al-Qur'an";
export const STT_PARAF_TITLE = 'Pemaraf';
// Dokumen lama mencatat paraf di paraf_1/paraf_2 (wajib 2); dokumen baru di parafs[] dengan paraf_required.
export const sttParafsOf = (tuWorkflow) => tuWorkflow?.parafs
  || [tuWorkflow?.paraf, tuWorkflow?.paraf_1, tuWorkflow?.paraf_2].filter(Boolean);
export const sttParafRequired = (tuWorkflow, activeCount = null) => {
  const baseRequired = tuWorkflow?.paraf_required ?? 2;
  if (typeof activeCount === 'number' && activeCount > 0) {
    return Math.min(baseRequired, activeCount);
  }
  return baseRequired;
};
export const isSttParafComplete = (tuWorkflow, activeCount = null) => {
  if (!tuWorkflow?.submitted_at && !tuWorkflow?.paraf_1) return false;
  const required = sttParafRequired(tuWorkflow, activeCount);
  return sttParafsOf(tuWorkflow).length >= required;
};
// Status paraf STT: dengan penunjukan -> setiap Pemaraf ditunjuk yang masih aktif wajib memaraf (set, bukan jumlah);
// dokumen lama tanpa penunjukan (atau paraf_1/paraf_2) tetap berbasis jumlah.
const sttParafStatus = async (tx, tuWorkflow) => {
  const parafs = sttParafsOf(tuWorkflow);
  const assigned = tuWorkflow?.pemaraf_ids;
  if (Array.isArray(assigned) && assigned.length && tx.user?.findMany) {
    const status = await designatedParafStatus(tx, assigned, parafs.map(p => p.signed_by?.id).filter(Boolean));
    return { ...status, complete: Boolean(tuWorkflow?.submitted_at) && (tuWorkflow.status === 'PARAF_COMPLETED' || status.complete) };
  }
  const activeCount = tx.user?.count ? await tx.user.count({ where: ACTIVE_PEMARAF }) : 2;
  return { required: sttParafRequired(tuWorkflow, activeCount), done: parafs.length, complete: isSttParafComplete(tuWorkflow, activeCount) || (Boolean(tuWorkflow?.submitted_at) && tuWorkflow.status === 'PARAF_COMPLETED') };
};

// Dipanggil setelah akun Pemaraf berubah status/peran: menyegarkan paraf (approval maupun draf STT) yang menunjuknya,
// menyimpan kelengkapan yang tercapai tanpa paraf baru, dan memberi tahu Kepala LPMQ.
export const reconcileParafsForUser = async (tx, userId) => {
  await reconcileApprovalParafs(tx, userId);
  const docs = await tx.officialDocument.findMany({ where: { document_type: 'SURAT_TANDA_TASHIH', status: 'DRAFT' }, include: { registration: true } });
  for (const doc of docs) {
    const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
    const tu = snapshot.tu_workflow;
    if (!tu?.submitted_at || !Array.isArray(tu.pemaraf_ids) || !tu.pemaraf_ids.includes(userId)) continue;
    if (tu.status === 'PARAF_COMPLETED') continue;
    const { required, complete } = await sttParafStatus(tx, tu);
    if (!complete && required === tu.paraf_required) continue;
    tu.paraf_required = required;
    if (complete) tu.status = 'PARAF_COMPLETED';
    await tx.officialDocument.update({ where: { id: doc.id }, data: { content_snapshot: snapshot } });
    if (!complete) continue;
    const heads = await tx.user.findMany({ where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } }, select: { id: true } });
    await tx.notification.createMany({ data: heads.map(head => ({
      user_id: head.id, registration_id: doc.registration_id, type: 'STT_READY_FOR_SIGNATURE',
      title: `Draf STT telah selesai diparaf & siap disahkan: ${doc.registration?.registration_no || doc.document_no}`,
      payload: {
        document_id: doc.id,
        link: `/internal/signatures?tab=NEED_MY_SIGN&document_id=${doc.id}`,
      },
    })) });
  }
};
const isKepalaSignatory = (sig) => sig.name_position_snapshot?.endsWith(`(${STT_KEPALA_TITLE})`);

export const submitToTu = (documentId, data, user, req) => prisma.$transaction(async tx => {
  // Distributor menunjuk Pemaraf dan mengajukan langsung ke Kepala; Admin / Super Admin hanya memantau.
  requireRole(user, ['DISTRIBUTOR', 'DOKUMENTATOR']);
  const doc = await tx.officialDocument.findUnique({
    where: { id: documentId },
    include: { registration: true, signatories: true },
  });
  if (!doc) fail(404, 'Dokumen draf STT tidak ditemukan.');
  requireCoreTeamMember(doc.registration, user);
  if (doc.status !== 'DRAFT') fail(409, 'Dokumen tidak dalam status draf.');
  if (doc.registration?.status) await requireSttDraftStatus(tx, doc.registration);

  const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
  if (snapshot.tu_workflow?.submitted_at || sttParafsOf(snapshot.tu_workflow).length > 0) {
    fail(409, 'Dokumen draf STT sudah diserahkan ke Pemaraf dan tidak dapat disubmit ulang.');
  }

  // Pengaju menunjuk minimal 1 Pemaraf aktif (bukan dirinya); hanya mereka yang memaraf sebelum Kepala LPMQ mengesahkan.
  const pemarafUsers = await resolveDesignatedPemaraf(tx, data?.pemaraf_ids, { excludeUserId: user.id });
  if (!pemarafUsers) {
    fail(400, 'Belum ada akun Pemaraf yang aktif. Aktifkan akun Pemaraf sebelum menyerahkan draf STT.');
  }
  const kepala = await tx.user.findFirst({
    where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } },
    select: { id: true, name: true },
  });
  if (!kepala) fail(400, 'Akun Kepala LPMQ aktif tidak ditemukan pada sistem. Pastikan akun pimpinan telah dikonfigurasi.');

  const kepalaSig = (doc.signatories || []).find(isKepalaSignatory);
  if (!kepalaSig) {
    await tx.documentSignatory.create({
      data: {
        official_document_id: doc.id,
        signer_user_id: kepala.id,
        name_position_snapshot: `${kepala.name} (${STT_KEPALA_TITLE})`,
        method: 'INTERNAL_APPROVAL',
        signing_status: 'PENDING',
      },
    });
  }

  snapshot.tu_workflow = {
    submitted_at: new Date().toISOString(),
    submitted_by: { id: user.id, name: user.name },
    status: 'SUBMITTED_TO_PEMARAF',
    // seluruh Pemaraf yang ditunjuk wajib memaraf sebelum dokumen masuk ke Kepala LPMQ
    paraf_required: pemarafUsers.length,
    pemaraf_ids: pemarafUsers.map(pemaraf => pemaraf.id),
    parafs: [],
    ...(data?.notes ? { notes: data.notes } : {}),
  };

  const updated = await tx.officialDocument.update({
    where: { id: doc.id },
    data: { content_snapshot: snapshot },
    include: { signatories: true },
  });

  await tx.notification.createMany({ data: pemarafUsers.map(pemaraf => ({
    user_id: pemaraf.id,
    registration_id: doc.registration_id,
    type: 'PARAF_REQUIRED',
    title: `Draf STT menunggu paraf Anda: ${doc.registration?.registration_no || doc.document_no}`,
    payload: {
      document_id: doc.id,
      link: `/internal/signatures?tab=NEED_MY_SIGN&document_id=${doc.id}`,
    },
  })) });

  await audit(tx, user, 'SUBMIT_STT_TO_PEMARAF', 'OfficialDocument', doc.id, snapshot, req);
  return updated;
}, { isolationLevel: 'ReadCommitted' });

export const parafDocument = (documentId, data, user, req) => prisma.$transaction(async tx => {
  // Hanya akun berperan Pemaraf yang membubuhkan paraf (bukan Tata Usaha, Kepala, atau Super Admin).
  if (!user.isPemaraf) fail(403, 'Hanya akun dengan peran Pemaraf yang dapat membubuhkan paraf pada draf STT.');
  const doc = await tx.officialDocument.findUnique({
    where: { id: documentId },
    include: { signatories: true, registration: true },
  });
  if (!doc) fail(404, 'Dokumen STT tidak ditemukan.');
  if (doc.status !== 'DRAFT') fail(409, 'Dokumen tidak dalam status draf.');
  // Paraf STT kartu terpisah dari paraf keputusan sidang, tetapi boleh dibubuhkan bersamaan (dumi lolos menunggu paraf).
  if (doc.registration?.status) await requireSttDraftStatus(tx, doc.registration);

  const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
  if (!snapshot.tu_workflow?.submitted_at) fail(409, 'Draf STT belum diserahkan ke Pemaraf.');
  const parafs = sttParafsOf(snapshot.tu_workflow);
  if ((await sttParafStatus(tx, snapshot.tu_workflow)).complete) fail(409, 'Draf STT ini sudah diparaf seluruh Pemaraf yang ditunjuk.');
  if (parafs.some(paraf => paraf.signed_by?.id === user.id)) fail(409, 'Anda sudah membubuhkan paraf pada draf STT ini.');
  if (snapshot.tu_workflow.submitted_by?.id === user.id) fail(403, 'Pengaju tidak dapat memaraf draf STT yang ia ajukan sendiri.');
  const assigned = snapshot.tu_workflow.pemaraf_ids;
  if (Array.isArray(assigned) && !assigned.includes(user.id)) fail(403, 'Anda tidak ditunjuk sebagai Pemaraf untuk draf STT ini.');

  const now = new Date();
  await tx.documentSignatory.create({
    data: {
      official_document_id: doc.id,
      signer_user_id: user.id,
      name_position_snapshot: `${user.name} (${STT_PARAF_TITLE})`,
      method: 'INTERNAL_APPROVAL',
      signing_status: 'SIGNED',
      signed_at: now,
    },
  });

  snapshot.tu_workflow.parafs = [...parafs, {
    signed_by: { id: user.id, name: user.name, nip: user.nip || '-' },
    signed_at: now.toISOString(),
    notes: data?.notes || 'Disetujui dan dibubuhi paraf Pemaraf.',
  }];
  const { required, complete: isComplete } = await sttParafStatus(tx, snapshot.tu_workflow);
  snapshot.tu_workflow.paraf_required = required;
  snapshot.tu_workflow.status = isComplete ? 'PARAF_COMPLETED' : 'PARAF_IN_PROGRESS';

  const updated = await tx.officialDocument.update({
    where: { id: doc.id },
    data: { content_snapshot: snapshot },
    include: { signatories: true },
  });

  if (isComplete) {
    const kepalaUsers = await tx.user.findMany({
      where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } },
      select: { id: true },
    });
    if (kepalaUsers.length > 0) {
      await tx.notification.createMany({
        data: kepalaUsers.map(kepala => ({
          user_id: kepala.id,
          registration_id: doc.registration_id,
          type: 'STT_READY_FOR_SIGNATURE',
          title: `Draf STT telah selesai diparaf & siap disahkan: ${doc.registration?.registration_no || doc.document_no}`,
          payload: {
            document_id: doc.id,
            link: `/internal/signatures?tab=NEED_MY_SIGN&document_id=${doc.id}`,
          },
        })),
      });
    }
  }

  await audit(tx, user, 'PARAF_STT', 'OfficialDocument', doc.id, { notes: data?.notes }, req);
  return updated;
}, { isolationLevel: 'ReadCommitted' });

// Penunjukan ulang Pemaraf untuk draf STT bila ada Pemaraf berhalangan (paraf yang sudah masuk dipertahankan)
export const reassignSttPemaraf = (documentId, data, user, req) => prisma.$transaction(async tx => {
  requireRole(user, ['DISTRIBUTOR', 'DOKUMENTATOR']);
  const doc = await tx.officialDocument.findUnique({
    where: { id: documentId },
    include: { registration: true },
  });
  if (!doc) fail(404, 'Dokumen draf STT tidak ditemukan.');
  requireCoreTeamMember(doc.registration, user);
  if (doc.status !== 'DRAFT') fail(409, 'Hanya draf dokumen yang dapat ditunjuk ulang Pemarafnya.');

  const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
  if (!snapshot.tu_workflow?.submitted_at) {
    fail(409, 'Draf STT belum diserahkan ke Pemaraf.');
  }

  if ((await sttParafStatus(tx, snapshot.tu_workflow)).complete) {
    fail(409, 'Paraf STT sudah lengkap. Penunjukan ulang tidak dapat dilakukan.');
  }

  if (!data?.reason || data.reason.trim().length < 10) {
    fail(400, 'Alasan penunjukan ulang Pemaraf wajib diisi (minimal 10 karakter).');
  }

  const newPemarafUsers = await resolveDesignatedPemaraf(tx, data?.pemaraf_ids, { excludeUserId: user.id });
  if (!newPemarafUsers) {
    fail(400, 'Pilih minimal 1 Pemaraf aktif untuk penunjukan ulang.');
  }

  const existingParafs = sttParafsOf(snapshot.tu_workflow);
  const newPemarafIds = newPemarafUsers.map(p => p.id);

  snapshot.tu_workflow.pemaraf_ids = newPemarafIds;
  snapshot.tu_workflow.paraf_required = newPemarafIds.length;
  snapshot.tu_workflow.reassigned_at = new Date().toISOString();
  snapshot.tu_workflow.reassigned_by = { id: user.id, name: user.name, reason: data.reason.trim() };

  // Kirim notifikasi ke Pemaraf baru yang belum membubuhkan paraf
  const uninitialedNew = newPemarafUsers.filter(p => !existingParafs.some(ep => ep.signed_by?.id === p.id));
  if (uninitialedNew.length > 0) {
    await tx.notification.createMany({
      data: uninitialedNew.map(pemaraf => ({
        user_id: pemaraf.id,
        registration_id: doc.registration_id,
        type: 'PARAF_REQUIRED',
        title: `Draf STT dialihkan untuk paraf Anda: ${doc.registration?.registration_no || doc.document_no}`,
        payload: {
          document_id: doc.id,
          link: `/internal/signatures?tab=NEED_MY_SIGN&document_id=${doc.id}`,
        },
      })),
    });
  }

  const updated = await tx.officialDocument.update({
    where: { id: doc.id },
    data: { content_snapshot: snapshot },
  });

  await audit(tx, user, 'REASSIGN_STT_PEMARAF', 'OfficialDocument', doc.id, {
    reason: data.reason.trim(),
    pemaraf_ids: newPemarafIds,
  }, req);

  return updated;
}, { isolationLevel: 'ReadCommitted' });

// Penimpaan (override) darurat paraf STT oleh Kepala LPMQ (pengesah utama) atau Super Admin
export const overrideSttParaf = (documentId, data, user, req) => prisma.$transaction(async tx => {
  assertCanDispense(user);
  // Alur STT: Super Admin hanya memantau, dispensasi paraf hanya oleh Kepala LPMQ.
  requireRole(user, ['KEPALA_LPMQ']);
  if (!data?.reason || data.reason.trim().length < 10) {
    fail(400, 'Alasan penimpaan paraf darurat wajib diisi (minimal 10 karakter).');
  }

  const doc = await tx.officialDocument.findUnique({
    where: { id: documentId },
    include: { signatories: true, registration: true },
  });
  if (!doc) fail(404, 'Dokumen STT tidak ditemukan.');
  if (doc.status !== 'DRAFT') fail(409, 'Dokumen tidak dalam status draf.');
  if (doc.registration?.status) requireStatus(doc.registration, ['READY_FOR_STT', 'STT_ISSUED']);

  const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
  if (!snapshot.tu_workflow?.submitted_at) fail(409, 'Draf STT belum diserahkan ke Pemaraf.');

  const now = new Date();
  const parafs = sttParafsOf(snapshot.tu_workflow);
  const actorRoleLabel = user?.roles?.includes('KEPALA_LPMQ') ? 'KEPALA LPMQ' : 'SUPERADMIN';
  const nextParafs = [
    ...parafs,
    {
      signed_by: {
        id: user.id,
        name: `[DISPENSASI ${actorRoleLabel}] ${user.name}`,
        nip: user.nip || '-',
      },
      signed_at: now.toISOString(),
      notes: `[DISPENSASI DARURAT] ${data.reason.trim()}`,
      dispensation: true,
    },
  ];

  snapshot.tu_workflow.parafs = nextParafs;
  snapshot.tu_workflow.paraf_required = nextParafs.length;
  snapshot.tu_workflow.status = 'PARAF_COMPLETED';

  const updated = await tx.officialDocument.update({
    where: { id: doc.id },
    data: { content_snapshot: snapshot },
    include: { signatories: true },
  });

  await audit(tx, user, 'OVERRIDE_PARAF_EMERGENCY', 'OfficialDocument', doc.id, {
    reason: data.reason.trim(),
    paraf_sebelumnya: parafs.length,
  }, req);

  const kepalaUsers = await tx.user.findMany({
    where: { status: 'ACTIVE', roles: { some: { role: { code: 'KEPALA_LPMQ' } } } },
    select: { id: true },
  });
  if (kepalaUsers.length > 0) {
    await tx.notification.createMany({
      data: kepalaUsers.map(kepala => ({
        user_id: kepala.id,
        registration_id: doc.registration_id,
        type: 'STT_READY_FOR_SIGNATURE',
        title: `Draf STT (Dispensasi Super Admin) siap disahkan: ${doc.registration?.registration_no || doc.document_no}`,
        payload: {
          document_id: doc.id,
          link: `/internal/signatures?tab=NEED_MY_SIGN&document_id=${doc.id}`,
        },
      })),
    });
  }

  return updated;
}, { isolationLevel: 'ReadCommitted' });

export const signDocument = async (id, user, req) => {
  requireRole(user, ['KEPALA_LPMQ']);
  if (user.isPemaraf) fail(403, 'Pengesahan STT hanya oleh Kepala LPMQ. Pemaraf membubuhkan paraf sebelum pengesahan.');
  return prisma.$transaction(async tx => {
    const doc = await tx.officialDocument.findUnique({
      where: { id },
      include: { signatories: true, registration: true },
    });
  if (!doc) fail(404, 'Dokumen tidak ditemukan.');
  if (doc.document_type !== 'SURAT_TANDA_TASHIH') {
    fail(409, 'Dokumen belum dapat ditetapkan karena format resmi dan alur penandatanganan masih menunggu keputusan stakeholder. Dokumen tetap berstatus draf; hubungi pengelola layanan untuk informasi tindak lanjut.');
  }
  if (doc.status === 'ISSUED') fail(409, 'Dokumen ini sudah resmi diterbitkan.');
  if (doc.status === 'REVOKED') fail(409, 'STT ini sudah dicabut dan tidak dapat disahkan kembali.');
  await rejectExtensionOfRevokedStt(tx, doc.registration?.previous_registration_id);
  // Draf STT boleh disiapkan saat keputusan dumi menunggu paraf, tetapi baru dapat disahkan setelah keputusan itu disahkan.
  if (await awaitingDumiPassDecision(tx, doc.registration)) {
    fail(409, 'STT belum dapat disahkan karena keputusan sidang dumi masih menunggu paraf/pengesahan. Sahkan keputusan distributor terlebih dahulu.');
  }

  const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
  if (!(await sttParafStatus(tx, snapshot.tu_workflow)).complete) {
    fail(409, 'Surat Tanda Tashih (STT) baru dapat disahkan setelah dibubuhi paraf oleh seluruh Pemaraf.');
  }

  const parafs = sttParafsOf(snapshot.tu_workflow);
  if (hasParafedPersonally(parafs, user.id)) {
    fail(403, 'Kepala LPMQ yang menandatangani tidak boleh merupakan Pemaraf yang telah membubuhkan paraf pada dokumen ini.');
  }

  const now = new Date();
  const validUntil = new Date(now.getTime() + 2 * 365 * 24 * 60 * 60 * 1000); // 2 tahun kalender

  const year = now.getFullYear();
  const cleanId = doc.id.replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
  const officialDocNo = doc.document_no.startsWith('DRAFT-')
    ? `STT/LPMQ/${year}/${cleanId}`
    : doc.document_no;

  // Dicocokkan dengan jabatan Kepala secara tepat: nama akun lain bisa saja memuat kata "LPMQ"/"Kepala".
  const kepalaSig = doc.signatories.find(isKepalaSignatory);
  if (kepalaSig) {
    if (kepalaSig.signer_user_id && kepalaSig.signer_user_id !== user.id && !user.roles?.includes('SUPERADMIN')) {
      fail(403, 'Anda tidak terdaftar sebagai penandatangan Kepala LPMQ untuk dokumen ini.');
    }
    await tx.documentSignatory.update({
      where: { id: kepalaSig.id },
      data: {
        signing_status: 'SIGNED',
        signed_at: now,
        method: 'INTERNAL_APPROVAL',
      },
    });
  }

  snapshot.final_signature = {
    signed_by: { id: user.id, name: 'Dr. H. Abdul Aziz Sidqi, M.Ag.', nip: '197106061998031006', title: 'Kepala Lajnah Pentashihan Mushaf Al-Qur\'an' },
    signed_at: now.toISOString(),
    method: 'INTERNAL_DIGITAL_SIGNATURE',
    valid_until: validUntil.toISOString(),
  };

  const updatedDoc = await tx.officialDocument.update({
    where: { id },
    data: {
      document_no: officialDocNo,
      status: 'ISSUED',
      issued_at: now,
      valid_until: validUntil,
      qr_token: randomUUID(),
      content_snapshot: snapshot,
    },
    include: { signatories: true },
  });

  // Buat dan simpan berkas PDF resmi STT
  try {
    const pdfBytes = await renderSttPdf(updatedDoc, { draft: false });
    const storageRoot = fileURLToPath(new URL('../../storage/private/', import.meta.url));
    const fileId = randomUUID();
    await mkdir(storageRoot, { recursive: true });
    const filename = path.join(storageRoot, fileId);
    await writeFile(filename, pdfBytes, { flag: 'wx' });

    await tx.storedFile.create({
      data: {
        id: fileId,
        owner_id: user.id,
        mime_type: 'application/pdf',
        file_size: pdfBytes.length,
        checksum: createHash('sha256').update(pdfBytes).digest('hex'),
      },
    });

    await tx.officialDocument.update({
      where: { id: updatedDoc.id },
      data: { file_id: fileId },
    });
    updatedDoc.file_id = fileId;
  } catch (pdfErr) {
    console.warn(`[STT Official PDF] Berkas fisik tidak disimpan saat ini: ${pdfErr.message}. Dokumen tetap resmi diterbitkan.`);
  }

  // Surat Penerbitan Surat Tanda Tashih terbit bersamaan dengan STT; lampiran & alamat dibekukan dari STT ini.
  const dumiLetters = !tx.officialDocument.findMany ? [] : await tx.officialDocument.findMany({
    where: { registration_id: doc.registration_id, document_type: 'DUMMY_RESULT_LETTER', status: { not: 'ISSUED' } },
  });
  for (const letter of dumiLetters) {
    const letterSnap = typeof letter.content_snapshot === 'string' ? JSON.parse(letter.content_snapshot) : (letter.content_snapshot || {});
    await tx.officialDocument.update({
      where: { id: letter.id },
      data: { status: 'ISSUED', issued_at: now, document_no: await getNextDocumentNumber(tx, 'SURAT_PENERBITAN_STT', now), content_snapshot: {
        ...letterSnap,
        stt_no: officialDocNo,
        stt_count: Array.isArray(snapshot.stt_volumes) && snapshot.stt_volumes.length ? snapshot.stt_volumes.length : 1,
        publisher_address: letterSnap.publisher_address || (snapshot.publisher_address !== '-' ? snapshot.publisher_address : null) || null,
      } },
    });
  }

  const reg = await registration(tx, doc.registration_id);
  if (reg.status !== 'STT_ISSUED') {
    await move(tx, reg, 'STT_ISSUED', user, 'Surat Tanda Tashih (STT) resmi telah disahkan dan diterbitkan oleh Kepala LPMQ', req);
  }

  const publisherUser = await tx.publisher.findUnique({
    where: { id: reg.publisher_id },
    select: { user_id: true },
  });
  if (publisherUser?.user_id) {
    await tx.notification.create({
      data: {
        user_id: publisherUser.user_id,
        registration_id: reg.id,
        type: 'STT_ISSUED',
        title: 'Surat Tanda Tashih (STT) Resmi Terbit',
        payload: {
          document_id: doc.id,
          document_no: officialDocNo,
          link: '/publisher/documents',
          message: `Surat Tanda Tashih untuk ${reg.title} telah diterbitkan dan berlaku selama 2 tahun.`,
        },
      },
    });
  }

  // Dokumentator tim inti mulai bekerja setelah STT terbit: menunggu 5 eksemplar lalu mengarsipkan.
  for (const documenterId of await documenterRecipientIds(tx, reg)) {
    await tx.notification.create({
      data: {
        user_id: documenterId,
        registration_id: reg.id,
        type: 'STT_ISSUED',
        title: 'STT Terbit: Siapkan Penerimaan 5 Eksemplar & Arsip',
        payload: {
          document_id: doc.id,
          document_no: officialDocNo,
          link: `/internal/documents?id=${reg.id}`,
          message: `STT ${officialDocNo} untuk ${reg.title} telah terbit. Terima 5 eksemplar hasil cetak dari penerbit lalu catat lokasi arsipnya.`,
        },
      },
    });
  }

  await audit(tx, user, 'SIGN_OFFICIAL_DOCUMENT', 'OfficialDocument', id, { document_no: officialDocNo, valid_until: validUntil }, req);
  return updatedDoc;
}, { isolationLevel: 'ReadCommitted' });
};

// Pencabutan STT oleh Kepala LPMQ: QR di STT dan di cover mushaf langsung menampilkan "TIDAK BERLAKU (DICABUT)".
export const revokeDocument = (id, data, user, req) => {
  requireRole(user, ['KEPALA_LPMQ']);
  if (user.isPemaraf) fail(403, 'Pencabutan STT hanya oleh Kepala LPMQ.');
  return prisma.$transaction(async tx => {
    const found = await tx.officialDocument.findUnique({ where: { id }, select: { registration_id: true, document_type: true } });
    if (!found) fail(404, 'Dokumen tidak ditemukan.');
    if (found.document_type !== 'SURAT_TANDA_TASHIH') fail(409, 'Hanya Surat Tanda Tashih (STT) yang dapat dicabut.');
    // Kunci pengajuan dulu, baru baca status terkini, agar dua pencabutan bersamaan tidak tercatat ganda.
    const reg = await registration(tx, found.registration_id);
    const doc = await tx.officialDocument.findUnique({ where: { id } });
    if (doc.status === 'REVOKED') fail(409, 'STT ini sudah dicabut.');
    if (doc.status !== 'ISSUED') fail(409, 'Hanya STT yang sudah terbit yang dapat dicabut.');

    const snapshot = typeof doc.content_snapshot === 'string' ? JSON.parse(doc.content_snapshot) : (doc.content_snapshot || {});
    const revocation = { reason: data.reason, revoked_at: new Date().toISOString(), revoked_by: { id: user.id, name: user.name } };
    const revoked = await tx.officialDocument.update({
      where: { id },
      data: { status: 'REVOKED', content_snapshot: { ...snapshot, revocation } },
    });

    const publisher = await tx.publisher.findUnique({ where: { id: reg.publisher_id }, select: { user_id: true } });
    if (publisher?.user_id) {
      await tx.notification.create({
        data: {
          user_id: publisher.user_id,
          registration_id: reg.id,
          type: 'DOCUMENT_REVOKED',
          title: 'Surat Tanda Tashih (STT) Dicabut',
          payload: {
            document_id: id,
            document_no: doc.document_no,
            link: '/publisher/documents',
            message: `STT ${doc.document_no} untuk ${reg.title} dicabut oleh Kepala LPMQ. Alasan: ${data.reason}`,
          },
        },
      });
    }
    await audit(tx, user, 'REVOKE_OFFICIAL_DOCUMENT', 'OfficialDocument', id, { document_no: doc.document_no, status: 'REVOKED', ...revocation }, req, { status: doc.status });
    return revoked;
  }, { isolationLevel: 'ReadCommitted' });
};
