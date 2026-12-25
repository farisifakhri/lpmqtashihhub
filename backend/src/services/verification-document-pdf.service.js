import './pdf-text-guard.js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import QRCode from 'qrcode';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { fail } from './workflow-utils.js';
import { decisionLabel } from '../utils/user-messages.js';
import { KEPALA_NAME, KEPALA_NIP, KEPALA_TITLE, kepalaSigner, officer } from '../utils/officials.js';
import { readStoredFile } from './storage.service.js';

const storageRoot = fileURLToPath(new URL('../../storage/private/', import.meta.url));
const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));
const label = {
  NOTA_DINAS_VERIFIKASI: 'NOTA DINAS PENUGASAN VERIFIKASI',
  SURAT_HASIL_VERIFIKASI: 'SURAT HASIL VERIFIKASI',
  SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI: 'SURAT PEMBERITAHUAN HASIL VERIFIKASI',
  BERITA_ACARA_VERIFIKASI: 'BERITA ACARA VERIFIKASI',
};
// Verifikator pada surat bila akun pemeriksanya bukan nama orang (keputusan UAT U-03).
const DEFAULT_VERIFIER = { name: 'Ahmad Falahudin, S.S', nip: '199409252022031001' };

// "9 Desember 2026 Pukul 08.21 WIB"; weekday=true -> "Rabu, 9 Desember 2026 Pukul 08.21 WIB"
export function jakartaDateTimeLabel(value, weekday = false) {
  const d = new Date(value);
  const datePart = d.toLocaleDateString('id-ID', {
    ...(weekday ? { weekday: 'long' } : {}), day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta',
  });
  const hm = new Date(d.getTime() + 7 * 3600000).toISOString().slice(11, 16).replace(':', '.');
  return `${datePart} Pukul ${hm} WIB`;
}

/** Nama penerbit + distributor & dokumentator tim inti, untuk snapshot lembar disposisi. */
// Label kategori sesuai pilihan penerbit saat pendaftaran.
export const categoryLabel = category => ({
  EXTENSION: 'Perpanjangan Tanda Tashih',
  FOREIGN_MANUSCRIPT: 'Tanda Tashih Mushaf Luar Negeri',
}[category] || 'Tanda Tashih Baru');

export async function dispositionTeamSnapshot(tx, registrationId) {
  const reg = await tx.registration.findUnique({
    where: { id: registrationId },
    select: { core_distributor_id: true, core_documenter_id: true, registration_category: true, registration_type: true, publisher: { select: { legal_name: true } } },
  });
  const ids = [reg?.core_distributor_id, reg?.core_documenter_id].filter(Boolean);
  const users = ids.length ? await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } }) : [];
  const nameOf = id => users.find(u => u.id === id)?.name || null;
  return {
    publisher_name: reg?.publisher?.legal_name || null,
    category_label: categoryLabel(reg?.registration_category || reg?.registration_type),
    distributor_name: nameOf(reg?.core_distributor_id),
    documenter_name: nameOf(reg?.core_documenter_id),
  };
}

// Snapshot lama tidak memuat identitas penerbit, NIP verifikator, dan lama layanan: lengkapi dari data terkini.
async function letterFacts(document, snap) {
  if (!document.registration_id || document.document_type === 'NOTA_DINAS_VERIFIKASI') return {};
  const [reg, verifier] = await Promise.all([
    prisma.registration.findUnique({
      where: { id: document.registration_id },
      select: { registration_category: true, registration_type: true, fee_sla_snapshot: true, publisher: { select: { legal_name: true, address: true, nomor_induk_penerbit: true } } },
    }),
    snap.verifier_id ? prisma.user.findUnique({ where: { id: snap.verifier_id }, select: { nip: true } }) : null,
  ]);
  return {
    publisher_name: reg?.publisher?.legal_name,
    publisher_address: reg?.publisher?.address,
    publisher_no: reg?.publisher?.nomor_induk_penerbit,
    category_label: categoryLabel(reg?.registration_category || reg?.registration_type),
    service_days: reg?.fee_sla_snapshot?.sla_initial_days,
    stt_count: reg?.fee_sla_snapshot?.total_variant_count,
    verifier_nip: verifier?.nip,
  };
}

export const fileHash = bytes => createHash('sha256').update(bytes).digest('hex');
export const verificationUrl = token => `${ENV.PUBLIC_APP_URL?.replace(/\/$/, '')}/verify-internal/${token}`;

function safeText(value, font) {
  const text = String(value ?? '')
    .replace(/[\u2018\u2019\u02BC\u02BB]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2022\u25CF\u25AA]/g, '-')
    .replace(/[\u2713\u2714]/g, '[v]');
  let result = '';
  for (const character of text) {
    try {
      font.encodeText(character);
      result += character;
    } catch {
      result += '?';
    }
  }
  return result;
}

export async function renderVerificationPdf(document, { draft = false, approver = null, approvedAt = null, pemarafName = null } = {}) {
  if (!draft && !ENV.PUBLIC_APP_URL) fail(503, 'PUBLIC_APP_URL perlu diatur sebelum QR dokumen diterbitkan.');

  let effectivePemarafName = pemarafName;
  if (!draft && !effectivePemarafName && prisma?.approvalParaf) {
    try {
      const paraf = await prisma.approvalParaf.findUnique({
        where: {
          subject_type_subject_id: {
            subject_type: 'VERIFICATION_RESULT',
            subject_id: document.assignment_id || document.id,
          },
        },
      });
      if (paraf?.pemaraf_id) {
        const u = await prisma.user.findUnique({ where: { id: paraf.pemaraf_id }, select: { name: true } });
        effectivePemarafName = u?.name || null;
      }
    } catch {
      // non-fatal
    }
  }
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logo = await pdf.embedPng(await readFile(letterheadLogo));

  const margin = 45;
  const contentWidth = 595 - margin * 2; // 505
  const black = rgb(0.08, 0.08, 0.08);
  const darkGreen = rgb(0.05, 0.32, 0.22);
  const darkGray = rgb(0.25, 0.25, 0.25);
  const tableBorder = rgb(0.4, 0.4, 0.4);

  let page;
  let y;

  const newPage = () => {
    page = pdf.addPage([595, 842]);
    y = 842 - 42;

    // Kop Surat Resmi Kemenag LPMQ (Centered)
    page.drawImage(logo, { x: margin, y: 744, width: 54, height: 50 });

    const lines = [
      { text: 'KEMENTERIAN AGAMA REPUBLIK INDONESIA', font: bold, size: 12 },
      { text: "LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", font: bold, size: 12 },
      { text: "Gedung Bayt Al-Qur'an & Museum Istiqlal, Jalan Raya TMII Pintu I Jakarta Timur 13560", font, size: 8 },
      { text: 'Telp: (021) 87798807, 8416466, 8416467, 8416468 Fax: (021) 87798807', font, size: 8 },
      { text: 'Website: http://lajnah.kemenag.go.id Email : lajnah@kemenag.go.id', font, size: 8 },
    ];

    let currentY = 786;
    for (const item of lines) {
      const textW = item.font.widthOfTextAtSize(item.text, item.size);
      page.drawText(item.text, {
        x: (595 - textW) / 2,
        y: currentY,
        font: item.font,
        size: item.size,
        color: black,
      });
      currentY -= item.size === 12 ? 14 : 11;
    }

    // Garis Pemisah Kop Surat Resmi
    y = 728;
    page.drawLine({
      start: { x: margin, y },
      end: { x: 595 - margin, y },
      thickness: 1.8,
      color: black,
    });
    y -= 18;

    if (draft) {
      page.drawText('DRAF - BELUM DISETUJUI', {
        x: 410,
        y: 808,
        font: bold,
        size: 8.5,
        color: rgb(0.75, 0.1, 0.1),
      });
    }
  };

  const line = (value, emphasized = false, size = 9, indent = 0) => {
    const face = emphasized ? bold : font;
    const text = safeText(value, face);
    const words = text.split(/\s+/);
    let row = '';
    const maxW = contentWidth - indent;

    const flush = () => {
      if (y < 85) newPage();
      page.drawText(row, { x: margin + indent, y, font: face, size, color: black });
      y -= size + 5;
      row = '';
    };

    for (const word of words) {
      if (face.widthOfTextAtSize(word, size) > maxW) {
        if (row) flush();
        let chunk = '';
        for (const char of word) {
          if (face.widthOfTextAtSize(chunk + char, size) > maxW) {
            row = chunk;
            flush();
            chunk = char;
          } else {
            chunk += char;
          }
        }
        row = chunk;
        continue;
      }
      const candidate = row ? `${row} ${word}` : word;
      if (face.widthOfTextAtSize(candidate, size) > maxW && row) flush();
      row = row ? `${row} ${word}` : word;
    }
    if (row) flush();
  };

  const snapshot = document.content_snapshot || {};
  const content = { ...(await letterFacts(document, snapshot)), ...Object.fromEntries(Object.entries(snapshot).filter(([, value]) => value != null && value !== '')) };
  // NIP selalu milik nama yang tercetak; akun tanpa NIP dicetak "-", bukan NIP pegawai lain.
  const verifier = officer({ name: content.verifier_name, nip: content.verifier_nip }) || DEFAULT_VERIFIER;
  const kepala = kepalaSigner(approver);
  const date =
    approvedAt ||
    (content.assigned_at
      ? new Date(content.assigned_at)
      : new Date(content.submitted_at || content.saved_at || Date.now()));
  const dateLabel = date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

  newPage();

  if (document.document_type === 'NOTA_DINAS_VERIFIKASI') {
    // Judul Lembar Disposisi Resmi
    const title = 'LEMBAR DISPOSISI PENUGASAN VERIFIKASI, DISTRIBUSI, DAN DOKUMENTASI';
    page.drawText(title, {
      x: (595 - bold.widthOfTextAtSize(title, 11)) / 2,
      y,
      font: bold,
      size: 11,
      color: black,
    });
    y -= 13;

    const memoNo = `Nomor: ${safeText(document.document_no || 'Belum diberi nomor', bold)}`;
    page.drawText(memoNo, {
      x: (595 - bold.widthOfTextAtSize(memoNo, 9)) / 2,
      y,
      font: bold,
      size: 9,
      color: darkGreen,
    });
    y -= 16;

    const dueLabel = content.due_at ? jakartaDateTimeLabel(content.due_at, true) : '-';
    const assignedLabel = jakartaDateTimeLabel(date);

    // 1. Bar Sifat & Tanggal (dua baris agar tanggal+jam muat)
    const barH = 30;
    page.drawRectangle({
      x: margin,
      y: y - barH,
      width: contentWidth,
      height: barH,
      color: rgb(0.95, 0.97, 0.96),
      borderColor: tableBorder,
      borderWidth: 0.5,
    });

    page.drawText('SIFAT: SEGERA / PRIORITAS', {
      x: margin + 8,
      y: y - 13,
      font: bold,
      size: 7.5,
      color: darkGreen,
    });
    page.drawText(`TANGGAL PENUGASAN : ${assignedLabel}`, {
      x: margin + 200,
      y: y - 12,
      font: font,
      size: 7.5,
      color: black,
    });
    page.drawText(`TARGET SLA : ${dueLabel}`, {
      x: margin + 200,
      y: y - 24,
      font: bold,
      size: 7.5,
      color: black,
    });
    y -= barH + 8;

    // Helper untuk Section Box
    const drawSectionHeader = (secTitle, boxY, boxW) => {
      page.drawRectangle({
        x: margin,
        y: boxY - 16,
        width: boxW,
        height: 16,
        color: rgb(0.92, 0.94, 0.96),
        borderColor: tableBorder,
        borderWidth: 0.5,
      });
      page.drawText(secTitle, {
        x: margin + 8,
        y: boxY - 12,
        font: bold,
        size: 7.5,
        color: black,
      });
    };

    // 2. Data Pengajuan & Naskah Mushaf
    const dataBoxH = 68;
    page.drawRectangle({
      x: margin,
      y: y - dataBoxH,
      width: contentWidth,
      height: dataBoxH,
      color: rgb(1, 1, 1),
      borderColor: tableBorder,
      borderWidth: 0.5,
    });
    drawSectionHeader('1. DATA PENGAJUAN & NASKAH MUSHAF', y, contentWidth);

    const regSpecs = [
      ['Nomor Registrasi', safeText(content.registration_no || '-', bold), 'Tanda Terima LPMQ', safeText(`${content.physical_receipt_no || '-'} (${content.volume_count || '-'} jilid)`, font)],
      ['Judul Naskah Mushaf', safeText(content.title || '-', bold), 'Status Alur', 'Terdaftar (Siap Verifikasi)'],
      ['Nama Pemohon / Penerbit', safeText(content.publisher_name || '-', font), 'Kategori', content.category_label || 'Tanda Tashih Baru'],
    ];

    let rowY = y - 30;
    for (const [l1, v1, l2, v2] of regSpecs) {
      page.drawText(l1, { x: margin + 8, y: rowY, font: font, size: 7.5, color: darkGray });
      page.drawText(':', { x: margin + 105, y: rowY, font: font, size: 7.5, color: black });
      page.drawText(v1, { x: margin + 112, y: rowY, font: l1.includes('Judul') || l1.includes('Nomor') ? bold : font, size: 7.5, color: black });

      page.drawText(l2, { x: margin + 300, y: rowY, font: font, size: 7.5, color: darkGray });
      page.drawText(':', { x: margin + 395, y: rowY, font: font, size: 7.5, color: black });
      page.drawText(v2, { x: margin + 402, y: rowY, font, size: 7.5, color: black });
      rowY -= 14;
    }
    y -= dataBoxH + 8;

    // 3. Disposisi Diteruskan Kepada
    const dispBoxH = 70;
    page.drawRectangle({
      x: margin,
      y: y - dispBoxH,
      width: contentWidth,
      height: dispBoxH,
      color: rgb(1, 1, 1),
      borderColor: tableBorder,
      borderWidth: 0.5,
    });
    drawSectionHeader('2. DISPOSISI PENUGASAN DITERUSKAN KEPADA', y, contentWidth);

    const dispRows = [
      ['Verifikator', content.verifier_name],
      ['Distributor', content.distributor_name],
      ['Dokumentator', content.documenter_name],
    ];
    let dispY = y - 29;
    for (const [dLabel, dName] of dispRows) {
      page.drawText(dLabel, { x: margin + 8, y: dispY, font: font, size: 7.5, color: darkGray });
      page.drawText(':', { x: margin + 105, y: dispY, font: font, size: 7.5, color: black });
      page.drawText(safeText(dName || '-', bold), { x: margin + 112, y: dispY, font: bold, size: 8.5, color: darkGreen });
      dispY -= 12;
    }

    page.drawText('Unit Kerja / Penugasan', { x: margin + 8, y: dispY, font: font, size: 7.5, color: darkGray });
    page.drawText(':', { x: margin + 105, y: dispY, font: font, size: 7.5, color: black });
    page.drawText('Tim Verifikasi, Tim Distribusi, dan Tim Dokumentasi Naskah', { x: margin + 112, y: dispY, font, size: 7.5, color: black });
    y -= dispBoxH + 8;

    // 4. Petunjuk & Instruksi Kerja Verifikasi
    const sopBoxH = 88;
    page.drawRectangle({
      x: margin,
      y: y - sopBoxH,
      width: contentWidth,
      height: sopBoxH,
      color: rgb(1, 1, 1),
      borderColor: tableBorder,
      borderWidth: 0.5,
    });
    drawSectionHeader('3. PETUNJUK & INSTRUKSI KERJA VERIFIKASI (SOP PENTASHIHAN)', y, contentWidth);

    const sops = [
      '[X]  1. Periksa kelengkapan administrasi permohonan, legalitas pemohon, dan file digital (sampul & sampel).',
      '[X]  2. Periksa kesesuaian master cetak fisik A4 per juz (1-30 juz) dengan data tanda terima LPMQ.',
      '[X]  3. Telaah kaidah rasm Usmani standar Indonesia, kelengkapan harakat, tanda waqaf, dan tanda baca.',
      '[X]  4. Tuangkan seluruh butir telaah ke dalam Berita Acara Hasil Verifikasi Naskah Master Mushaf Al-Qur\'an.',
      '[X]  5. Tuntaskan telaah dan sampaikan rekomendasi (Lolos / Perlu Perbaikan) sesuai batas waktu SLA (2 hari kerja).',
    ];

    // Kotak SOP: tinggi = header + 13pt per butir.
    const drawSopBox = (secTitle, items) => {
      const boxH = 28 + (items.length - 1) * 13 + 8;
      page.drawRectangle({
        x: margin,
        y: y - boxH,
        width: contentWidth,
        height: boxH,
        color: rgb(1, 1, 1),
        borderColor: tableBorder,
        borderWidth: 0.5,
      });
      drawSectionHeader(secTitle, y, contentWidth);
      let itemY = y - 28;
      for (const item of items) {
        page.drawText(item, { x: margin + 12, y: itemY, font, size: 7.5, color: black });
        itemY -= 13;
      }
      y -= boxH + 8;
    };

    let sopY = y - 28;
    for (const item of sops) {
      page.drawText(item, { x: margin + 12, y: sopY, font, size: 7.5, color: black });
      sopY -= 13;
    }
    y -= sopBoxH + 8;

    drawSopBox('4. PETUNJUK & INSTRUKSI KERJA PENTASHIHAN MUSHAF AL-QUR\'AN (SOP PENTASHIHAN)', [
      '[X]  1. Distributor membagikan naskah master yang lolos verifikasi kepada tim pentashih sesuai pembagian juz.',
      '[X]  2. Pentashih menelaah rasm, harakat, tanda waqaf, dan tanda baca per juz sesuai Mushaf Standar Indonesia.',
      '[X]  3. Catat seluruh temuan kesalahan pada lembar koreksi dan rekap hasil telaah per juz.',
      '[X]  4. Laksanakan sidang pentashihan dan tetapkan keputusan (Lolos / Perlu Perbaikan) dalam berita acara.',
    ]);

    drawSopBox('5. PETUNJUK & INSTRUKSI KERJA DOKUMENTASI PENTASHIHAN MUSHAF AL-QUR\'AN (SOP PENTASHIHAN)', [
      '[X]  1. Dokumentasikan proses verifikasi, distribusi, dan sidang pentashihan naskah master.',
      '[X]  2. Arsipkan naskah master, lembar koreksi, dan berita acara hasil pentashihan secara lengkap.',
      '[X]  3. Unggah dokumen hasil pentashihan dan perbaikan ke sistem secara tepat waktu.',
    ]);

    // 5. Catatan / Arahan Khusus
    const noteText = safeText(
      content.notes
        ? (content.reassignment_reason ? `[Pengalihan Tugas: ${content.reassignment_reason}] ${content.notes}` : content.notes)
        : (content.reassignment_reason
            ? `Pengalihan Tugas: ${content.reassignment_reason}. Laksanakan telaah sesuai SOP.`
            : 'Laksanakan verifikasi administrasi dan teknis naskah master fisik, proses pentashihan, dan dokumentasi secara cermat dan seksama sesuai SOP Pentashihan Mushaf Al-Qur\'an.'),
      font
    );

    const noteBoxH = 50;
    page.drawRectangle({
      x: margin,
      y: y - noteBoxH,
      width: contentWidth,
      height: noteBoxH,
      color: rgb(1, 1, 1),
      borderColor: tableBorder,
      borderWidth: 0.5,
    });
    drawSectionHeader('6. CATATAN / INSTRUKSI KHUSUS', y, contentWidth);

    // Bungkus per kata sesuai lebar kotak; maks 2 baris (tinggi kotak tetap).
    const noteLines = [''];
    for (const word of noteText.split(/\s+/)) {
      const cand = noteLines.at(-1) ? `${noteLines.at(-1)} ${word}` : word;
      if (noteLines.at(-1) && italic.widthOfTextAtSize(cand, 7.5) > contentWidth - 24) noteLines.push(word);
      else noteLines[noteLines.length - 1] = cand;
    }
    noteLines.slice(0, 2).forEach((txt, i) => {
      page.drawText(txt, { x: margin + 12, y: y - 30 - i * 12, font: italic, size: 7.5, color: black });
    });
    y -= noteBoxH + 20;

    // Penandatangan Disposisi
    // Penandatangan Disposisi Resmi Kedinasan LPMQ Kemenag RI
    const signX = 595 - margin - 220;
    page.drawText(`Jakarta, ${dateLabel}`, { x: signX, y, font, size: 8, color: black });
    y -= 12;
    // Disposisi diterbitkan sistem (Helper Admin/Super Admin) atas nama Kepala LPMQ.
    page.drawText(`${KEPALA_TITLE},`, { x: signX, y, font: bold, size: 8, color: black });
    y -= 50;
    page.drawText(safeText(KEPALA_NAME, bold), { x: signX, y, font: bold, size: 8.5, color: black });
    y -= 10;
    page.drawText(`NIP. ${KEPALA_NIP}`, { x: signX, y, font, size: 7.5, color: darkGray });

    // Footer Catatan Resmi
    const footerY = 32;
    page.drawLine({
      start: { x: margin, y: footerY + 10 },
      end: { x: 595 - margin, y: footerY + 10 },
      thickness: 0.5,
      color: tableBorder,
    });
    page.drawText('Dokumen Lembar Disposisi Resmi Kedinasan LPMQ Kementerian Agama RI.', {
      x: margin,
      y: footerY + 2,
      size: 6.5,
      font: italic,
      color: darkGray,
    });
    page.drawText('Otomatis dicatat dan diaudit dalam Sistem Informasi Penjaminan Mutu & Pentashihan Mushaf Al-Qur\'an.', {
      x: margin,
      y: footerY - 6,
      size: 6.5,
      font: italic,
      color: darkGray,
    });

  } else if (['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(document.document_type)) {
    // Header Surat Resmi
    const colRightX = 595 - margin - 180;
    page.drawText(`Jakarta, ${dateLabel}`, { x: colRightX, y, font, size: 8.5, color: black });
    y -= 4;

    const letterMetas = [
      ['Nomor', document.document_no || 'Belum diberi nomor'],
      ['Sifat', 'Biasa'],
      ['Lampiran', content.billing_file_id ? '1 (satu) berkas billing SIMPONI' : '-'],
      ['Hal', content.decision === 'PASSED'
        ? 'Pemberitahuan Hasil Verifikasi Lolos & Billing PNBP'
        : content.decision === 'REJECTED'
        ? 'Pemberitahuan Penolakan Permohonan Naskah'
        : 'Pemberitahuan Hasil Verifikasi (Perlu Perbaikan)'],
    ];

    for (const [lLabel, lVal] of letterMetas) {
      page.drawText(lLabel, { x: margin, y, font, size: 8.5, color: black });
      page.drawText(':', { x: margin + 55, y, font, size: 8.5, color: black });
      page.drawText(safeText(lVal, lLabel === 'Nomor' ? bold : font), { x: margin + 65, y, font: lLabel === 'Nomor' ? bold : font, size: 8.5, color: black });
      y -= 13;
    }
    y -= 8;

    // Alamat Penerima
    page.drawText(`Yth. Pimpinan ${safeText(content.publisher_name || 'Penerbit', bold)}`, { x: margin, y, font: bold, size: 8.5, color: black });
    y -= 12;
    page.drawText(`di ${safeText(content.publisher_address || 'Tempat', font)}`, { x: margin, y, font, size: 8.5, color: black });
    y -= 16;

    line("Assalamu'alaikum wr. wb.");
    y -= 6;

    for (const paragraph of String(content.letter_text || content.notes || '').split(/\r?\n/)) {
      if (paragraph.trim()) {
        line(paragraph);
        y -= 4;
      } else {
        y -= 6;
      }
    }

    if (content.decision === 'PASSED' && content.billing_no) {
      y -= 10;
      // Kotak Rincian Billing PNBP Resmi
      const boxStartY = y;
      const boxH = 68;
      page.drawRectangle({
        x: margin,
        y: boxStartY - boxH,
        width: contentWidth,
        height: boxH,
        borderColor: tableBorder,
        borderWidth: 0.8,
      });

      page.drawText('INFORMASI PEMBAYARAN PNBP (SIMPONI KEMENKEU RI)', {
        x: margin + 10,
        y: boxStartY - 14,
        font: bold,
        size: 8,
        color: darkGreen,
      });

      page.drawText(`Kode Billing SIMPONI : ${safeText(content.billing_no, bold)}`, {
        x: margin + 10,
        y: boxStartY - 28,
        font: bold,
        size: 8.5,
        color: black,
      });

      page.drawText(`Jumlah Tagihan         : Rp ${Number(content.billing_amount || 0).toLocaleString('id-ID')}`, {
        x: margin + 10,
        y: boxStartY - 40,
        font,
        size: 8,
        color: black,
      });

      const expDate = content.billing_expires_at
        ? new Date(content.billing_expires_at).toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }) + ' WIB'
        : '7 (tujuh) hari kalender';
      page.drawText(`Batas Waktu Bayar    : ${expDate}`, {
        x: margin + 10,
        y: boxStartY - 52,
        font,
        size: 7.5,
        color: darkGray,
      });

      y = boxStartY - boxH - 12;
      line('Gunakan kode billing di atas untuk melakukan penyetoran PNBP melalui teller bank, ATM, atau internet banking, kemudian unggah bukti NTPN sah pada portal LPMQ.');
      y -= 6;
    }

    line('Demikian surat pemberitahuan ini kami sampaikan. Atas perhatian dan kerja sama Saudara, kami ucapkan terima kasih.');
    y -= 6;
    line("Wassalamu'alaikum wr. wb.");
    y -= 22;

    // Tanda Tangan Resmi Dua Kolom (Verifikator & Kepala LPMQ)
    const signLeftX = margin + 10;
    const signRightX = 595 - margin - 220;

    page.drawText('Verifikator Pemeriksa,', { x: signLeftX, y, font, size: 8, color: black });
    page.drawText('Kepala Lajnah Pentashihan Mushaf Al-Qur\'an,', { x: signRightX, y, font: bold, size: 8, color: black });

    // Stempel / Paraf Digital Verifikator
    page.drawRectangle({
      x: signLeftX,
      y: y - 35,
      width: 105,
      height: 25,
      color: rgb(0.96, 0.98, 0.96),
      borderColor: rgb(0.2, 0.6, 0.35),
      borderWidth: 0.6,
    });
    page.drawText('[ Terverifikasi Sah ]', {
      x: signLeftX + 10,
      y: y - 27,
      font: bold,
      size: 7,
      color: rgb(0.1, 0.5, 0.25),
    });

    // QR Validasi Sah Kepala LPMQ (jika bukan draf)
    if (!draft && document.qr_token) {
      try {
        const qrData = await QRCode.toDataURL(verificationUrl(document.qr_token), { errorCorrectionLevel: 'M', margin: 1, width: 128 });
        const qrImg = await pdf.embedPng(Buffer.from(qrData.split(',')[1], 'base64'));
        page.drawImage(qrImg, { x: signRightX + 20, y: y - 38, width: 32, height: 32 });
      } catch (_) {}
    }

    y -= 45;
    page.drawText(safeText(verifier.name, bold), { x: signLeftX, y, font: bold, size: 8, color: black });
    page.drawText(safeText(kepala.name, bold), { x: signRightX, y, font: bold, size: 8, color: black });
    y -= 10;
    page.drawText(`NIP. ${verifier.nip}`, { x: signLeftX, y, font, size: 7.5, color: darkGray });
    page.drawText(`NIP. ${kepala.nip}`, { x: signRightX, y, font, size: 7.5, color: darkGray });
  } else if (document.document_type === 'BERITA_ACARA_VERIFIKASI') {
    // BERITA ACARA HASIL VERIFIKASI NASKAH MASTER
    const baTitle1 = 'BERITA ACARA';
    const baTitle2 = 'HASIL VERIFIKASI NASKAH MASTER';
    page.drawText(baTitle1, {
      x: (595 - bold.widthOfTextAtSize(baTitle1, 10)) / 2,
      y,
      font: bold,
      size: 10,
      color: black,
    });
    y -= 13;
    page.drawText(baTitle2, {
      x: (595 - bold.widthOfTextAtSize(baTitle2, 10)) / 2,
      y,
      font: bold,
      size: 10,
      color: black,
    });
    y -= 14;

    const docNoText = `Nomor: ${safeText(document.document_no || 'Belum diberi nomor', bold)}`;
    page.drawText(docNoText, {
      x: (595 - bold.widthOfTextAtSize(docNoText, 9)) / 2,
      y,
      font: bold,
      size: 9,
      color: darkGreen,
    });
    y -= 18;

    const introBa = `Pada hari ini ${dateLabel}, telah dilaksanakan pemeriksaan dan telaah terhadap naskah master Mushaf Al-Qur'an sebagai berikut:`;
    page.drawText(introBa, { x: margin, y, font, size: 8, color: black });
    y -= 15;

    const specs = [
      ['Nama Penerbit', content.publisher_name || '-'],
      ['Nomor Induk Penerbit', content.publisher_no || '-'],
      ['Nama Produk/Mushaf', content.title || '-'],
      ['Nomor pendaftaran mushaf', content.registration_no || '-'],
      ['Jenis pendaftaran mushaf', content.category_label || 'Tanda tashih mushaf baru'],
    ];

    for (const [sLabel, sVal] of specs) {
      page.drawText(sLabel, { x: margin, y, font, size: 8, color: black });
      page.drawText(':', { x: margin + 140, y, font, size: 8, color: black });
      page.drawText(safeText(sVal, font), { x: margin + 150, y, font, size: 8, color: black });
      y -= 13;
    }
    y -= 6;

    page.drawText('Dengan hasil pemeriksaan dan telaah sebagai berikut:', { x: margin, y, font, size: 8.5, color: black });
    y -= 12;

    const checkRows = [
      ['1.', 'Kelengkapan Juz', ['COMPLETENESS_JUZ', 'REGISTRATION_DATA']],
      ['2.', 'Kelengkapan Surah', ['COMPLETENESS_SURAH', 'DIGITAL_FILES']],
      ['3.', 'Urutan Halaman', ['PAGE_ORDER', 'PHYSICAL_MASTER']],
      ['4.', 'Kesesuaian Dengan Kaidah Penulisan Mushaf Standar Indonesia', ['MSI_CONFORMITY', 'MANUSCRIPT_CONTENT']],
      ['5.', 'Kesesuaian Dengan Kaidah Tajwid Warna', ['TAJWID_COLOR', 'MANUSCRIPT_CONTENT']],
      ['6.', 'Kesesuaian Dengan Terjemah Kemenag', ['TRANSLATION_KEMENAG', 'MANUSCRIPT_CONTENT']],
      ['7.', "Kesesuaian Dengan Pedoman Penulisan Al-Qur'an Braille Kemenag", ['BRAILLE_PEDOMAN', 'MANUSCRIPT_CONTENT']],
      ['8.', 'Kesesuaian Dengan Pedoman Transliterasi', ['TRANSLITERATION_PEDOMAN', 'MANUSCRIPT_CONTENT']],
    ];

    const col1W = 26;
    const col2W = 310;
    const col3W = 55;
    const thH = 17;

    page.drawRectangle({ x: margin, y: y - thH, width: contentWidth, height: thH, borderColor: tableBorder, borderWidth: 0.8 });
    page.drawText('No', { x: margin + 6, y: y - 11.5, font: bold, size: 8, color: black });
    page.drawText('Jenis Pemeriksaan', { x: margin + col1W + 6, y: y - 11.5, font: bold, size: 8, color: black });
    page.drawText('Ceklis', { x: margin + col1W + col2W + 10, y: y - 11.5, font: bold, size: 8, color: black });
    page.drawText('Keterangan', { x: margin + col1W + col2W + col3W + 10, y: y - 11.5, font: bold, size: 8, color: black });
    y -= thH;

    const checklistData = Array.isArray(content.checklist) ? content.checklist : [];

    for (const [no, label, codes] of checkRows) {
      const rowH = 16.5;
      const matched = checklistData.find(c => Array.isArray(codes) ? codes.includes(c.code) : c.code === codes);
      const isNa = matched?.result === 'TIDAK_BERLAKU';
      const isSesuai = !isNa && (content.decision === 'PASSED' || matched?.result === 'SESUAI');
      const note = matched?.notes || (isSesuai ? 'Sesuai' : (isNa ? 'Tidak Berlaku' : '-'));

      page.drawRectangle({ x: margin, y: y - rowH, width: contentWidth, height: rowH, borderColor: tableBorder, borderWidth: 0.5 });
      page.drawLine({ start: { x: margin + col1W, y }, end: { x: margin + col1W, y: y - rowH }, thickness: 0.5, color: tableBorder });
      page.drawLine({ start: { x: margin + col1W + col2W, y }, end: { x: margin + col1W + col2W, y: y - rowH }, thickness: 0.5, color: tableBorder });
      page.drawLine({ start: { x: margin + col1W + col2W + col3W, y }, end: { x: margin + col1W + col2W + col3W, y: y - rowH }, thickness: 0.5, color: tableBorder });

      page.drawText(no, { x: margin + 6, y: y - 11.5, font, size: 7.5, color: black });
      page.drawText(safeText(label, font), { x: margin + col1W + 6, y: y - 11.5, font, size: 7.5, color: black });
      page.drawText(isSesuai ? '[ V ]' : '[   ]', { x: margin + col1W + col2W + 14, y: y - 11.5, font: bold, size: 7.5, color: darkGreen });
      page.drawText(safeText(note, font), { x: margin + col1W + col2W + col3W + 8, y: y - 11.5, font, size: 7.5, color: black });
      y -= rowH;
    }
    y -= 12;

    const isLolos = content.decision === 'PASSED';
    page.drawText('Naskah tersebut dinyatakan', { x: margin, y, font: bold, size: 8.5, color: black });
    y -= 13;
    page.drawText(`[ ${isLolos ? 'V' : ' '} ]  Lolos verifikasi           [ ${!isLolos ? 'V' : ' '} ]  Tidak lolos verifikasi`, { x: margin, y, font: bold, size: 8.5, color: black });
    y -= 16;

    page.drawText("Rencana tindak lanjut Pelayanan Pentashihan Mushaf Al-Qur'an sebagai berikut:", { x: margin, y, font: bold, size: 8, color: black });
    y -= 12;
    page.drawText(`[ ${!isLolos ? 'V' : ' '} ] Dikembalikan ke penerbit`, { x: margin, y, font, size: 8, color: black });
    y -= 11;
    page.drawText(`[ ${isLolos ? 'V' : ' '} ] Dilakukan pentashihan dengan ketentuan sebagai berikut:`, { x: margin, y, font, size: 8, color: black });
    y -= 11;
    page.drawText(`    Waktu Layanan Pentashihan : ${content.service_days ? `${content.service_days} hari kerja` : '-'}`, { x: margin + 15, y, font, size: 7.5, color: black });
    y -= 11;
    page.drawText(`    Jumlah Surat Tanda Tashih : ${content.stt_count || 1} Surat Tanda Tashih`, { x: margin + 15, y, font, size: 7.5, color: black });
    y -= 11;
    if (content.billing_no) {
      page.drawText(`    Ketentuan PNBP : Kode Billing ${content.billing_no} | Total Rp ${Number(content.billing_amount || 0).toLocaleString('id-ID')}`, { x: margin + 15, y, font: bold, size: 7.5, color: black });
    } else {
      page.drawText('    Ketentuan PNBP : Sesuai tarif ketetapan PNBP PP Kemenag RI', { x: margin + 15, y, font, size: 7.5, color: black });
    }
    y -= 18;

    page.drawText('Demikian Berita Acara ini dibuat agar dapat dipergunakan sebagaimana mestinya.', { x: margin, y, font, size: 8, color: black });
    y -= 16;

    const signRightX = 595 - margin - 180;
    page.drawText(`Jakarta, ${dateLabel}`, { x: signRightX, y, font, size: 8, color: black });
    y -= 11;
    page.drawText('Mengetahui :', { x: signRightX, y, font: bold, size: 8, color: black });
    y -= 11;
    page.drawText('Verifikator LPMQ,', { x: signRightX, y, font: bold, size: 8, color: black });

    page.drawRectangle({
      x: signRightX,
      y: y - 32,
      width: 105,
      height: 24,
      color: rgb(0.96, 0.98, 0.96),
      borderColor: rgb(0.2, 0.6, 0.35),
      borderWidth: 0.6,
    });
    page.drawText('[ Terverifikasi Sah ]', {
      x: signRightX + 10,
      y: y - 25,
      font: bold,
      size: 7,
      color: rgb(0.1, 0.5, 0.25),
    });

    y -= 42;
    page.drawText(safeText(verifier.name, bold), { x: signRightX, y, font: bold, size: 8, color: black });
    y -= 10;
    page.drawText(`NIP. ${verifier.nip}`, { x: signRightX, y, font, size: 7.5, color: darkGray });

  } else {
    // Dokumen Jenis Lain
    const docTitle = label[document.document_type] || document.document_type;
    page.drawText(docTitle, {
      x: (595 - bold.widthOfTextAtSize(docTitle, 11)) / 2,
      y,
      font: bold,
      size: 11,
      color: black,
    });
    y -= 14;

    page.drawText(`Nomor: ${safeText(document.document_no || 'Belum diberi nomor', bold)}`, {
      x: (595 - bold.widthOfTextAtSize(`Nomor: ${document.document_no || 'Belum diberi nomor'}`, 9.5)) / 2,
      y,
      font: bold,
      size: 9.5,
      color: darkGreen,
    });
    y -= 18;

    line(`Nomor Registrasi : ${content.registration_no || '-'}`);
    line(`Judul Naskah     : ${content.title || '-'}`);
    line(`Keputusan        : ${decisionLabel(content.decision)}`);
    line(`Verifikator      : ${content.verifier_name || '-'}`);
    y -= 10;

    for (const paragraph of String(content.letter_text || content.notes || '').split(/\r?\n/)) {
      line(paragraph || ' ');
      y -= 3;
    }
  }

  y -= 14;
  line(draft ? 'Status Dokumen: Draf (Belum Ditetapkan / Belum Disetujui)' : 'Status Dokumen: Disetujui dan Ditetapkan Secara Elektronik', true, 8);

  if (!draft) {
    if (effectivePemarafName) {
      line(`Pemaraf           : ${effectivePemarafName}`, false, 7.5);
    }
    line(`Pejabat Penyetuju : ${document.document_type === 'NOTA_DINAS_VERIFIKASI' ? KEPALA_NAME : kepala.name}`, false, 7.5);
    line(`Waktu Persetujuan : ${approvedAt ? jakartaDateTimeLabel(approvedAt) : '-'}`, false, 7.5);
    const qrData = await QRCode.toDataURL(verificationUrl(document.qr_token), { errorCorrectionLevel: 'M', margin: 1, width: 256 });
    const qr = await pdf.embedPng(Buffer.from(qrData.split(',')[1], 'base64'));
    if (y < 120) newPage();
    page.drawImage(qr, { x: margin, y: y - 75, width: 70, height: 70 });
    page.drawText('Pindai QR code ini untuk memeriksa keaslian dan status integritas dokumen pada arsip resmi LPMQ.', { x: margin + 80, y: y - 28, font, size: 7.5, color: darkGray });
    page.drawText('Dokumen diterbitkan secara elektronik oleh Sistem Informasi Layanan Pentashihan Mushaf Al-Qur\'an.', { x: margin + 80, y: y - 40, font: italic, size: 7, color: darkGray });
  }

  // Paket B-04: Dokumen kode billing berisi surat lolos verifikasi dan berkas billing SIMPONI
  if (['SURAT_HASIL_VERIFIKASI', 'SURAT_PEMBERITAHUAN_HASIL_VERIFIKASI'].includes(document.document_type) && content.decision === 'PASSED' && content.billing_file_id) {
    try {
      const billingBytes = await readStoredFile(content.billing_file_id);
      if (billingBytes && billingBytes.length > 0) {
        const billingPdf = await PDFDocument.load(billingBytes);
        const copiedPages = await pdf.copyPages(billingPdf, billingPdf.getPageIndices());
        for (const copiedPage of copiedPages) {
          pdf.addPage(copiedPage);
        }
      }
    } catch (err) {
      console.warn('[B-04] Gagal melampirkan berkas billing ke PDF surat hasil verifikasi:', err?.message || err);
    }
  }

  return Buffer.from(await pdf.save());
}

// Call inside the same database transaction that approves the document. The caller
// removes paths in createdFiles if that transaction fails.
export async function archiveVerificationPdf(tx, document, user, approvedAt, createdFiles) {
  const bytes = await renderVerificationPdf(document, { approver: user, approvedAt });
  const id = randomUUID();
  await mkdir(storageRoot, { recursive: true });
  const filename = path.join(storageRoot, id);
  await writeFile(filename, bytes, { flag: 'wx' });
  createdFiles.push(filename);
  await tx.storedFile.create({ data: {
    id, owner_id: user.id, mime_type: 'application/pdf', file_size: bytes.length, checksum: fileHash(bytes),
  } });
  return id;
}

export async function cleanupGeneratedFiles(filenames) {
  await Promise.all(filenames.map(name => unlink(name).catch(() => {})));
}

export async function readVerifiedPdf(document) {
  if (!document.file_id) fail(409, 'PDF final belum tersedia.');
  const file = await prisma.storedFile.findUnique({ where: { id: document.file_id } });
  if (!file || file.mime_type !== 'application/pdf') fail(409, 'Arsip PDF final tidak ditemukan.');
  let bytes;
  try { bytes = await readStoredFile(file.id); }
  catch (error) { if (error.code === 'ENOENT') fail(409, 'Arsip PDF final tidak ditemukan.'); throw error; }
  if (fileHash(bytes) !== file.checksum) fail(409, 'Integritas arsip PDF tidak cocok dengan checksum yang tersimpan.');
  return bytes;
}

/** PDF arsip final dokumen verifikasi yang sudah diterbitkan, untuk QR publik. */
export async function publicVerifiedPdf(token) {
  await publicVerification(token);
  const doc = await prisma.verificationDocument.findUnique({ where: { qr_token: token } });
  const filename = `${doc.document_no || doc.document_type}-v${doc.version}.pdf`.replace(/[^A-Za-z0-9._-]/g, '-');
  return { bytes: await readVerifiedPdf(doc), filename };
}

export async function publicVerification(token, candidate = null) {
  if (!/^[0-9a-f-]{36}$/i.test(token)) fail(404, 'Dokumen tidak ditemukan.');
  const doc = await prisma.verificationDocument.findUnique({ where: { qr_token: token }, include: {
    created_by: { select: { name: true } }, approved_by: { select: { name: true, nip: true } },
  } });
  if (!doc || !doc.file_id || !doc.approved_at) fail(404, 'Dokumen belum diterbitkan untuk verifikasi publik.');
  const archive = await prisma.storedFile.findUnique({ where: { id: doc.file_id } });
  let archiveMatches = false;
  if (archive?.mime_type === 'application/pdf') {
    try { archiveMatches = fileHash(await readStoredFile(archive.id)) === archive.checksum; }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const superseded = await prisma.verificationDocument.findFirst({ where: {
    registration_id: doc.registration_id, document_type: doc.document_type, version: { gt: doc.version },
    approved_at: { not: null },
  }, select: { version: true }, orderBy: { version: 'desc' } });
  return {
    document_type: doc.document_type, document_no: doc.document_no, version: doc.version,
    status: doc.status, created_by: doc.created_by?.name || null,
    // Disposisi diterbitkan sistem atas nama Kepala LPMQ, sama seperti di PDF.
    approved_by: doc.document_type === 'NOTA_DINAS_VERIFIKASI' ? KEPALA_NAME : kepalaSigner(doc.approved_by).name,
    approved_at: doc.approved_at,
    superseded_by_version: superseded?.version || null,
    archive_integrity: archiveMatches ? 'MATCH' : 'MISMATCH',
    checked_file_integrity: candidate ? (archiveMatches && fileHash(candidate) === archive.checksum ? 'MATCH' : 'MISMATCH') : null,
    verification_type: 'LPMQ_INTERNAL',
  };
}
