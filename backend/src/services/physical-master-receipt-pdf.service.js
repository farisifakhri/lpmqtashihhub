import './pdf-text-guard.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { drawLetterQr, masterReceiptLetterId } from './letter-link.service.js';
import { officer } from '../utils/officials.js';

const logoPath = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));

const printable = value =>
  String(value ?? '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E]/g, ' ');

// Label baca manusia untuk kode yang tersimpan (sama dengan pilihan di halaman penerimaan & glosarium frontend).
const BINDING_LABELS = { PER_JUZ: 'Per Juz', JILID_LEPAS: 'Jilid lepas' };
const CONDITION_LABELS = { BAIK: 'Baik & lengkap', LENGKAP: 'Lengkap', LENGKAP_CATATAN: 'Ada catatan', CUKUP: 'Cukup, dapat disidangkan', CACAT: 'Cacat / buram' };
export const conditionText = condition => CONDITION_LABELS[condition] || condition || CONDITION_LABELS.BAIK;
const COURIER_LABELS = {
  LOKET_LPMQ: 'Serah langsung ke Kantor LPMQ',
  POS_INDONESIA: 'Pos Indonesia',
  JNE: 'JNE Express',
  TIKI: 'TIKI',
  SICEPAT: 'SiCepat Ekspres',
  JNT: 'J&T Express',
  ANTERAJA: 'Anteraja',
  LAINNYA: 'Kurir / ekspedisi lainnya',
  OTHER: 'Kurir / ekspedisi lainnya',
};
const hasValue = value => Boolean(value && String(value).trim() && String(value).trim() !== '-');

export function deliveryText(reg) {
  const courier = reg.physical_master_intake?.delivery_method || reg.dispatch_courier || 'LOKET_LPMQ';
  const label = COURIER_LABELS[courier] || courier;
  return courier !== 'LOKET_LPMQ' && hasValue(reg.dispatch_tracking_no) ? `${label} (No. Resi ${reg.dispatch_tracking_no.trim()})` : label;
}

// Catatan lama berisi resi otomatis ("No. Resi: ...") sudah tampil di baris Cara Penyerahan.
const officerNote = notes => (hasValue(notes) && !/^No\. Resi:/i.test(notes.trim()) ? notes.trim() : null);

export async function renderPhysicalMasterReceiptPdf(reg) {
  const intake = reg.physical_master_intake;
  if (intake?.status !== 'RECEIVED' || !intake.receipt_no) {
    throw new Error('Tanda terima master fisik belum diterbitkan.');
  }

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logo = await pdf.embedPng(await readFile(logoPath));
  const page = pdf.addPage([595, 842]); // A4 portrait

  const margin = 45;
  const contentWidth = 595 - margin * 2; // 505
  let y = 842 - 42;

  // Warna Formal Pemerintahan
  const black = rgb(0.08, 0.08, 0.08);
  const darkGreen = rgb(0.05, 0.32, 0.22);
  const darkGray = rgb(0.25, 0.25, 0.25);
  const tableBorder = rgb(0.4, 0.4, 0.4);

  // 1. Kop Surat Resmi Kemenag LPMQ (Centered)
  page.drawImage(logo, { x: margin, y: 744, width: 54, height: 50 });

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

  // Garis Pemisah Kop Surat Resmi
  y = 728;
  page.drawLine({
    start: { x: margin, y },
    end: { x: 595 - margin, y },
    thickness: 1.8,
    color: black,
  });
  y -= 18;

  // 2. Judul & Nomor Tanda Terima
  const title = 'TANDA TERIMA PENYERAHAN MASTER FISIK MUSHAF AL-QUR\'AN';
  page.drawText(title, {
    x: (595 - bold.widthOfTextAtSize(title, 11)) / 2,
    y,
    font: bold,
    size: 11,
    color: black,
  });
  y -= 14;

  const receiptNoStr = `Nomor: ${printable(intake.receipt_no)}`;
  page.drawText(receiptNoStr, {
    x: (595 - bold.widthOfTextAtSize(receiptNoStr, 9.5)) / 2,
    y,
    font: bold,
    size: 9.5,
    color: darkGreen,
  });
  y -= 18;

  // 3. Kalimat Pengantar Formal
  const dateFormatted = intake.received_at
    ? new Date(intake.received_at).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      }) + ' WIB'
    : '-';

  const introText =
    `Pada hari ini, bertempat di Kantor Layanan Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) Jakarta, telah diterima master fisik mushaf Al-Qur'an untuk permohonan Surat Tanda Tashih dengan rincian sebagai berikut:`;

  const words = introText.split(' ');
  let lineBuf = '';
  for (const w of words) {
    const candidate = lineBuf ? `${lineBuf} ${w}` : w;
    if (font.widthOfTextAtSize(candidate, 8.5) > contentWidth) {
      page.drawText(lineBuf, { x: margin, y, font, size: 8.5, color: black });
      y -= 12;
      lineBuf = w;
    } else {
      lineBuf = candidate;
    }
  }
  if (lineBuf) {
    page.drawText(lineBuf, { x: margin, y, font, size: 8.5, color: black });
    y -= 14;
  }

  // 4. Data Rincian Penerimaan Fisik
  const note = officerNote(intake.notes);
  const receiver = officer(intake.received_by);
  const rows = [
    ['Nomor Registrasi Permohonan', reg.registration_no || '-'],
    ['Tanggal & Waktu Penerimaan', dateFormatted],
    ['Nama Pemohon / Penerbit', reg.publisher?.legal_name || 'Penerbit Terdaftar'],
    ['Nama Produk / Judul Naskah', reg.title || '-'],
    ['Jenis Layanan Pentashihan', reg.fee_sla_snapshot?.layanan_display || reg.service_type?.name || 'Pentashihan Mushaf'],
    ['Jumlah Master Fisik', `${intake.volume_count ?? '-'} jilid`],
    ['Format & Penjilidan', `${intake.format || 'A4'} / ${BINDING_LABELS[intake.binding_method] || intake.binding_method || 'Per Juz'}`],
    ['Cara Penyerahan', deliveryText(reg)],
    ['Kondisi Naskah saat Diterima', conditionText(intake.condition)],
    ['Petugas Penerima Naskah', receiver?.name || 'Petugas LPMQ'],
    ...(note ? [['Catatan Pemeriksaan Naskah', note]] : []),
  ].map((row, i) => [String(i + 1), ...row]);

  const colNoW = 24;
  const colLabelW = 165;
  const rowHeight = 19;
  const valLineH = 10;
  const tableStartY = y;
  const maxValW = contentWidth - colNoW - colLabelW - 12;
  const splitVal = (val) => {
    const lines = [];
    let buf = '';
    for (const w of printable(val).split(' ')) {
      const cand = buf ? `${buf} ${w}` : w;
      if (buf && font.widthOfTextAtSize(cand, 8) > maxValW) { lines.push(buf); buf = w; } else buf = cand;
    }
    lines.push(buf);
    return lines;
  };
  let rowBottom = tableStartY;

  for (let i = 0; i < rows.length; i++) {
    const [no, label, val] = rows[i];
    const valLines = splitVal(val);
    const rowTop = rowBottom;
    rowBottom -= rowHeight + (valLines.length - 1) * valLineH;
    const textY = rowTop - rowHeight + 6;
    const curRowY = rowBottom;

    // Garis horizontal pembatas baris
    page.drawLine({
      start: { x: margin, y: curRowY },
      end: { x: margin + contentWidth, y: curRowY },
      thickness: 0.5,
      color: tableBorder,
    });

    // No
    page.drawText(printable(no), {
      x: margin + 6,
      y: textY,
      size: 8,
      font,
      color: black,
    });

    // Label
    page.drawText(printable(label), {
      x: margin + colNoW + 6,
      y: textY,
      size: 8,
      font: bold,
      color: black,
    });

    // Nilai: dibungkus ke beberapa baris, tinggi baris tabel ikut bertambah
    valLines.forEach((line, li) => {
      page.drawText(line, {
        x: margin + colNoW + colLabelW + 6,
        y: textY - li * valLineH,
        size: 8,
        font,
        color: black,
      });
    });
  }

  // Bingkai luar tabel
  const tableTotalH = tableStartY - rowBottom;
  page.drawRectangle({
    x: margin,
    y: tableStartY - tableTotalH,
    width: contentWidth,
    height: tableTotalH,
    borderColor: tableBorder,
    borderWidth: 0.8,
  });

  // Garis vertikal pembatas kolom
  page.drawLine({
    start: { x: margin + colNoW, y: tableStartY },
    end: { x: margin + colNoW, y: tableStartY - tableTotalH },
    thickness: 0.5,
    color: tableBorder,
  });
  page.drawLine({
    start: { x: margin + colNoW + colLabelW, y: tableStartY },
    end: { x: margin + colNoW + colLabelW, y: tableStartY - tableTotalH },
    thickness: 0.5,
    color: tableBorder,
  });

  y = tableStartY - tableTotalH - 16;

  // 5. Klausul Pernyataan Resmi
  const statement = [
    'Master cetak fisik di atas telah diperiksa kelengkapan fisiknya dan dinyatakan diterima di Penerimaan Naskah',
    'Lajnah Pentashihan Mushaf Al-Qur\'an untuk diproses sesuai tahapan layanan pentashihan.',
    'Harap simpan lembar tanda terima ini sebagai bukti sah penyerahan dokumen fisik.',
  ];
  for (const st of statement) {
    page.drawText(st, {
      x: margin,
      y,
      size: 8,
      font,
      color: black,
    });
    y -= 11;
  }

  y -= 12;

  // 6. Pengesahan Dua Kolom (Serah Terima Resmi)
  // Tanggal tetap (bukan hari ini) agar surat yang dirender ulang lewat QR sama dengan yang dulu diunduh.
  const currentDateIndo = new Date(intake.received_at || reg.created_at || Date.now()).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

  const colLeftX = margin + 20;
  const colRightX = 595 - margin - 190;
  // QR surat asli di antara dua kolom tanda tangan.
  await drawLetterQr(pdf, page, 'tanda-terima-fisik', masterReceiptLetterId(reg.id, intake.received_at), { x: 272, y: y - 60 });
  page.drawText('Pindai: surat asli', { x: 266, y: y - 69, size: 6.5, font: italic, color: darkGray });

  page.drawText('Yang menyerahkan,', {
    x: colLeftX,
    y,
    size: 8.5,
    font: bold,
    color: black,
  });
  page.drawText(`Jakarta, ${currentDateIndo}`, {
    x: colRightX,
    y,
    size: 8.5,
    font,
    color: black,
  });
  y -= 11;

  page.drawText('Pemohon / Penerbit,', {
    x: colLeftX,
    y,
    size: 8,
    font,
    color: black,
  });
  page.drawText('Petugas Penerima Naskah LPMQ,', {
    x: colRightX,
    y,
    size: 8,
    font: bold,
    color: black,
  });

  y -= 52;

  // Nama Penandatangan
  const publisherSigner = printable(reg.publisher?.legal_name || 'Pemohon');
  page.drawText(`( ${publisherSigner.slice(0, 32)} )`, {
    x: colLeftX,
    y,
    size: 8,
    font: bold,
    color: black,
  });

  const officerSigner = printable(receiver?.name || 'Petugas LPMQ');
  page.drawText(`( ${officerSigner} )`, {
    x: colRightX,
    y,
    size: 8,
    font: bold,
    color: black,
  });
  y -= 10;

  page.drawText('Materai / Tanda Tangan', {
    x: colLeftX + 15,
    y,
    size: 7,
    font: italic,
    color: darkGray,
  });
  const officerNip = receiver?.nip;
  page.drawText(hasValue(officerNip) ? `NIP. ${printable(officerNip)}` : 'NIP. .................................................', {
    x: colRightX,
    y,
    size: 7.5,
    font,
    color: darkGray,
  });

  // 7. Catatan Kaki Resmi
  const footerY = 32;
  page.drawLine({
    start: { x: margin, y: footerY + 12 },
    end: { x: 595 - margin, y: footerY + 12 },
    thickness: 0.5,
    color: tableBorder,
  });
  page.drawText('Dokumen ini merupakan tanda terima resmi LPMQ yang dicatat otomatis dalam basis data sistem pentashihan.', {
    x: margin,
    y: footerY + 3,
    size: 6.5,
    font: italic,
    color: darkGray,
  });
  page.drawText('Kementerian Agama Republik Indonesia - Badan Moderasi Beragama dan Pengembangan Sumber Daya Manusia - Lajnah Pentashihan Mushaf Al-Qur\'an.', {
    x: margin,
    y: footerY - 5,
    size: 6.5,
    font: italic,
    color: darkGray,
  });

  return Buffer.from(await pdf.save());
}
