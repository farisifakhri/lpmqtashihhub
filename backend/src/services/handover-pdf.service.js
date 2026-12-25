import './pdf-text-guard.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { drawLetterQr } from './letter-link.service.js';
import { conditionText } from './physical-master-receipt-pdf.service.js';
import { officer } from '../utils/officials.js';

const logoPath = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));

const printable = value =>
  String(value ?? '-')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[^\x20-\x7E]/g, ' ');

const dateTime = value =>
  value
    ? `${new Date(value).toLocaleString('id-ID', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        timeZone: 'Asia/Jakarta',
      })} WIB`
    : '-';

// Jenis naskah fisik dan sidang yang menyusul (diisi attachHandoverKind).
export const handoverKindText = ({ manuscript_kind: kind, revision_round: round, tashih_stage: stage }) => {
  const iterasi = round ? ` (Iterasi #${round})` : '';
  if (kind === 'NASKAH_DUMI') return `Naskah Dumi${iterasi} - Sidang Dumi`;
  if (kind === 'NASKAH_PERBAIKAN') return `Naskah Perbaikan${iterasi} - Sidang Perbaikan`;
  return stage === 'DUMMY' ? 'Master Fisik Awal - Sidang Dumi (Perpanjangan)' : 'Master Fisik Awal - Sidang Perdana';
};

export async function renderHandoverPdf(handover) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const logo = await pdf.embedPng(await readFile(logoPath));

  const margin = 45;
  const contentWidth = 595 - margin * 2; // 505

  // Warna Formal Pemerintahan
  const black = rgb(0.08, 0.08, 0.08);
  const darkGreen = rgb(0.05, 0.32, 0.22);
  const darkGray = rgb(0.25, 0.25, 0.25);
  const tableBorder = rgb(0.4, 0.4, 0.4);

  let page;
  let y;

  const addPage = () => {
    page = pdf.addPage([595, 842]);
    y = 842 - 42;

    // Kop Surat Resmi Kemenag LPMQ (Centered)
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
  };

  addPage();

  // 1. Judul & Nomor BAST
  const title = 'BERITA ACARA SERAH TERIMA MASTER FISIK MUSHAF AL-QUR\'AN';
  page.drawText(title, {
    x: (595 - bold.widthOfTextAtSize(title, 11)) / 2,
    y,
    font: bold,
    size: 11,
    color: black,
  });
  y -= 14;

  const bastNo = `Nomor: ${printable(handover.receipt_no || '-')}`;
  page.drawText(bastNo, {
    x: (595 - bold.widthOfTextAtSize(bastNo, 9.5)) / 2,
    y,
    font: bold,
    size: 9.5,
    color: darkGreen,
  });
  y -= 18;

  // 2. Paragraf Pengantar
  const handoverDate = handover.handed_over_at
    ? new Date(handover.handed_over_at).toLocaleDateString('id-ID', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Asia/Jakarta',
      })
    : 'hari ini';

  const introText = `Pada hari ini, ${handoverDate}, bertempat di Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) Kementerian Agama RI, kami yang bertanda tangan di bawah ini:`;

  // Tulis paragraf dengan pembungkusan baris agar tidak keluar dari batas kertas.
  const drawWrapped = (text, { size, lineGap, afterGap, useFont = font }) => {
    let lineBuf = '';
    const flush = (gap) => {
      page.drawText(lineBuf, { x: margin, y, font: useFont, size, color: black });
      y -= gap;
    };
    for (const w of printable(text).split(' ')) {
      const candidate = lineBuf ? `${lineBuf} ${w}` : w;
      if (lineBuf && useFont.widthOfTextAtSize(candidate, size) > contentWidth) {
        flush(lineGap);
        lineBuf = w;
      } else {
        lineBuf = candidate;
      }
    }
    if (lineBuf) flush(afterGap);
  };

  drawWrapped(introText, { size: 8.5, lineGap: 12, afterGap: 14 });

  // 3. Identitas Pihak Pertama & Kedua
  const drawParty = (no, roleTitle, name, nip, partyType) => {
    page.drawText(`${no}. Nama`, { x: margin + 8, y, font: bold, size: 8, color: black });
    page.drawText(`: ${printable(name)}`, { x: margin + 70, y, font, size: 8, color: black });
    y -= 11;

    page.drawText('   NIP', { x: margin + 8, y, font: bold, size: 8, color: black });
    page.drawText(`: ${printable(nip || '-')}`, { x: margin + 70, y, font, size: 8, color: black });
    y -= 11;

    page.drawText('   Jabatan', { x: margin + 8, y, font: bold, size: 8, color: black });
    page.drawText(`: ${roleTitle}`, { x: margin + 70, y, font, size: 8, color: black });
    y -= 11;

    page.drawText(`   selaku ${partyType}`, { x: margin + 8, y, font: italic, size: 7.5, color: darkGray });
    y -= 13;
  };

  // Naskah perbaikan/dumi diserahkan Helper Admin; master awal oleh verifikator.
  const giverRole = handover.acting_for
    ? `Super Admin, mewakili ${handover.acting_for}`
    : handover.stage === 'ADMIN_TO_DISTRIBUTION' ? 'Helper Admin' : 'Verifikator';
  const giver = officer(handover.from_user) || { name: 'Petugas LPMQ', nip: '-' };
  const receiver = officer(handover.to_user) || { name: 'Petugas LPMQ', nip: '-' };
  drawParty('1', `${giverRole} Pentashihan Mushaf Al-Qur'an`, giver.name, giver.nip, 'PIHAK PERTAMA (yang menyerahkan)');
  drawParty('2', 'Distributor Naskah Pentashihan', receiver.name, receiver.nip, 'PIHAK KEDUA (yang menerima)');

  drawWrapped(
    'PIHAK PERTAMA menyerahkan kepada PIHAK KEDUA, dan PIHAK KEDUA menyatakan telah menerima dari PIHAK PERTAMA naskah master fisik mushaf Al-Qur\'an dengan rincian sebagai berikut:',
    { size: 8, lineGap: 11, afterGap: 14 },
  );

  // 4. Tabel Rincian Naskah BAST
  const statusLabel =
    handover.status === 'RECEIVED'
      ? 'Telah Diterima Resmi oleh Distributor'
      : handover.status === 'RETURNED'
      ? 'Dikembalikan untuk Perbaikan Fisik'
      : 'Menunggu Pemeriksaan dan Penerimaan Distributor';

  const tableRows = [
    ['1', 'Nomor Registrasi', handover.registration?.registration_no || '-'],
    ['2', 'Judul Naskah Mushaf', handover.registration?.title || '-'],
    ['3', 'Nama Pemohon / Penerbit', handover.registration?.publisher?.legal_name || '-'],
    ['4', 'Jenis Layanan', handover.registration?.service_type?.name || 'Pentashihan'],
    ...(handover.manuscript_kind ? [['5', 'Jenis Naskah Fisik', handoverKindText(handover)]] : []),
    ['5', 'Jumlah Master Fisik', `${handover.volume_count ?? '-'} jilid`],
    ['6', 'Kondisi Naskah Fisik', conditionText(handover.condition)],
    ['7', 'Status Serah Terima', statusLabel],
    ['8', 'Waktu Penyerahan', dateTime(handover.handed_over_at)],
  ];

  if (handover.received_at) {
    tableRows.push(['9', 'Waktu Diterima', dateTime(handover.received_at)]);
  }
  if (handover.tashih_due_at) {
    tableRows.push(['10', 'Tenggat Waktu Pentashihan', dateTime(handover.tashih_due_at)]);
  }
  if (handover.notes) {
    tableRows.push(['11', 'Catatan Tambahan', handover.notes]);
  }
  // Nomor baris berurutan walau sebagian baris opsional tidak muncul.
  tableRows.forEach((row, idx) => { row[0] = String(idx + 1); });

  const colNoW = 24;
  const colLabelW = 160;
  const rowHeight = 17.5;
  const valLineH = 10;
  const tableStartY = y;
  const maxValW = contentWidth - colNoW - colLabelW - 12;
  const splitVal = (val, f) => {
    const lines = [];
    let buf = '';
    for (const w of printable(val).split(' ')) {
      const cand = buf ? `${buf} ${w}` : w;
      if (buf && f.widthOfTextAtSize(cand, 8) > maxValW) { lines.push(buf); buf = w; } else buf = cand;
    }
    lines.push(buf);
    return lines;
  };
  let rowBottom = tableStartY;

  for (let i = 0; i < tableRows.length; i++) {
    const [no, label, val] = tableRows[i];
    const isHighlight = label === 'Status Serah Terima';
    const valLines = splitVal(val, isHighlight ? bold : font);
    const thisRowH = rowHeight + (valLines.length - 1) * valLineH;
    const rowTop = rowBottom;
    rowBottom -= thisRowH;
    const textY = rowTop - 12;
    const curRowY = rowBottom;

    page.drawLine({
      start: { x: margin, y: curRowY },
      end: { x: margin + contentWidth, y: curRowY },
      thickness: 0.5,
      color: tableBorder,
    });

    page.drawText(printable(no), {
      x: margin + 6,
      y: textY,
      size: 8,
      font,
      color: black,
    });

    page.drawText(printable(label), {
      x: margin + colNoW + 6,
      y: textY,
      size: 8,
      font: bold,
      color: black,
    });

    valLines.forEach((line, li) => {
      page.drawText(line, {
        x: margin + colNoW + colLabelW + 6,
        y: textY - li * valLineH,
        size: 8,
        font: isHighlight ? bold : font,
        color: isHighlight ? darkGreen : black,
      });
    });
  }

  const tableTotalH = tableStartY - rowBottom;
  page.drawRectangle({
    x: margin,
    y: tableStartY - tableTotalH,
    width: contentWidth,
    height: tableTotalH,
    borderColor: tableBorder,
    borderWidth: 0.8,
  });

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

  y = tableStartY - tableTotalH - 14;

  // 5. Penutup BAST
  drawWrapped(
    'Demikian Berita Acara Serah Terima ini dibuat dengan sebenarnya dalam rangkap yang sah untuk dipergunakan sebagaimana mestinya.',
    { size: 7.5, lineGap: 10, afterGap: 18 },
  );

  // 6. Pengesahan Dua Belah Pihak
  const colLeftX = margin + 20;
  const colRightX = 595 - margin - 200;
  // QR surat asli di antara dua kolom tanda tangan.
  await drawLetterQr(pdf, page, 'bast', handover.id, { x: 262, y: y - 56, size: 46 });
  page.drawText('Pindai: surat asli', { x: 254, y: y - 65, size: 6.5, font: italic, color: darkGray });

  page.drawText('PIHAK PERTAMA (Yang Menyerahkan)', {
    x: colLeftX,
    y,
    size: 8,
    font: bold,
    color: black,
  });
  page.drawText('PIHAK KEDUA (Yang Menerima)', {
    x: colRightX,
    y,
    size: 8,
    font: bold,
    color: black,
  });
  y -= 10;

  page.drawText(`${giverRole} Pentashihan,`, {
    x: colLeftX,
    y,
    size: 7.5,
    font,
    color: darkGray,
  });
  page.drawText('Distributor Naskah Pentashihan,', {
    x: colRightX,
    y,
    size: 7.5,
    font,
    color: darkGray,
  });

  y -= 45;

  const giverName = printable(giver.name);
  page.drawText(`( ${giverName} )`, {
    x: colLeftX,
    y,
    size: 8,
    font: bold,
    color: black,
  });

  const receiverName = printable(
    handover.status === 'RECEIVED' ? receiver.name : 'Menunggu Konfirmasi Penerimaan'
  );
  page.drawText(`( ${receiverName} )`, {
    x: colRightX,
    y,
    size: 8,
    font: bold,
    color: black,
  });
  y -= 10;

  page.drawText(`NIP. ${printable(giver.nip)}`, {
    x: colLeftX,
    y,
    size: 7.5,
    font,
    color: darkGray,
  });
  page.drawText(
    handover.status === 'RECEIVED' ? `NIP. ${printable(receiver.nip)}` : 'Belum konfirmasi',
    {
      x: colRightX,
      y,
      size: 7.5,
      font,
      color: darkGray,
    }
  );

  // 7. Catatan Kaki Resmi
  const footerY = 32;
  page.drawLine({
    start: { x: margin, y: footerY + 12 },
    end: { x: 595 - margin, y: footerY + 12 },
    thickness: 0.5,
    color: tableBorder,
  });
  page.drawText('Berita Acara Serah Terima (BAST) ini diterbitkan secara otomatis dari data alur kerja pentashihan mushaf Al-Qur\'an LPMQ.', {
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
