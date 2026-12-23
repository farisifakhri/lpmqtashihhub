import { fileURLToPath } from 'node:url';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { verifyDocumentUrl } from './letter-link.service.js';

// Label tashih untuk cover mushaf: logo Tashih, QR yang sama dengan QR di STT, dan kode STT.
// Portrait untuk punggung mushaf, landscape untuk pojok cover depan. Ukuran dalam milimeter.
const logoTashih = fileURLToPath(new URL('../assets/logo-tashih.png', import.meta.url));
const MM = 72 / 25.4;
// QR 18 mm + tepi putih 2 mm: ukuran terkecil dengan modul >= 0,43 mm agar tetap terbaca kamera HP.
const QR_MM = 18;
const LAYOUTS = {
  portrait: { size: [22, 32], logo: { x: 3.5, y: 1.5, width: 15 }, qr: { x: 2, y: 8.7 }, kode: { x: 2, y: 28, width: 18 } },
  landscape: { size: [42, 22], logo: { x: 22, y: 4, width: 18 }, qr: { x: 2, y: 2 }, kode: { x: 22, y: 15, width: 18 } },
};

// QR digambar sebagai vektor agar tetap tajam saat label diperbesar percetakan.
const drawQr = (doc, url, { x, y }) => {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const cell = QR_MM / modules.size;
  for (let row = 0; row < modules.size; row += 1) {
    for (let col = 0; col < modules.size; col += 1) {
      if (modules.get(row, col)) doc.rect((x + col * cell) * MM, (y + row * cell) * MM, cell * MM, cell * MM);
    }
  }
  doc.fill('#000000');
};

/** Satu halaman PDF per ukuran mushaf, tepat seukuran label. */
export async function renderSttLabelPdf(document, shape) {
  const { size, logo, qr, kode } = LAYOUTS[shape];
  const snap = typeof document.content_snapshot === 'string' ? JSON.parse(document.content_snapshot) : (document.content_snapshot || {});
  // STT format lama tidak punya kode per ukuran, jadi memakai nomor STT.
  const codes = snap.stt_volumes?.length ? snap.stt_volumes.map((volume) => volume.kode) : [document.document_no];

  const doc = new PDFDocument({ size: size.map((mm) => mm * MM), margin: 0, autoFirstPage: false });
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });

  for (const code of codes) {
    doc.addPage();
    doc.roundedRect(0.25 * MM, 0.25 * MM, (size[0] - 0.5) * MM, (size[1] - 0.5) * MM, 1.2 * MM).lineWidth(0.25 * MM).fillAndStroke('#FFFFFF', '#14201b');
    doc.image(logoTashih, logo.x * MM, logo.y * MM, { width: logo.width * MM });
    drawQr(doc, verifyDocumentUrl(document.qr_token), qr);
    // shortcut: kode dikecilkan agar muat satu baris (12 karakter = 7 pt); bagi dua baris bila format kode melebihi 20 karakter.
    doc.font('Courier-Bold').fontSize(7);
    doc.fontSize(Math.min(7, (7 * kode.width * MM) / doc.widthOfString(code)));
    doc.fillColor('#14201b').text(code, kode.x * MM + (kode.width * MM - doc.widthOfString(code)) / 2, kode.y * MM, { lineBreak: false });
  }
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
