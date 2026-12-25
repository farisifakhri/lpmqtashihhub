import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import { ENV } from '../config/env.js';
import { verifyDocumentUrl } from './letter-link.service.js';

// STT format Pegon (mengikuti template "STT 2026 - DT 107 ID 91"): satu halaman per volume/ukuran,
// isian Pegon disusun distributor saat membuat draf.
const bundledFont = (name) => fileURLToPath(new URL(`../../assets/fonts/${name}`, import.meta.url));
const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));
const PAGE_W = 595;
const RIGHT = 512;
const LEFT = 83;
const BLACK = '#141414';

const KEPALA_PEGON = 'د/ حاج عبد العزيز صدقي';
// shortcut: susunan Tim Pelaksana ditulis tetap sesuai template 2026; pindahkan ke pengaturan bila tim berganti.
const TIM_PELAKSANA = [
  'د/ حاج احسن سخاء محمد', 'د/ حاج مخلص محمد حنفي', 'د/ حاج عبد المهيمن زين', 'د/ حاج احمد فطاني',
  'د/ حاج علي نوردين', 'د/ حاج احمد حسن الحكيم', 'د/ حاجة رملة ويدايتي', 'د/ حاجة ام حسن الخاتمة',
  'حاج أ. بدري يونردي', 'حاج مزمور شعراني', 'د/ حاج ديني هديني احمد عارفين', 'د/ حاج فخر الرازي عبد الله',
  'د/ حاج زين العارفين مذكور', 'د/ حاج احمد بدر الدين اصلح', 'د/ حاج حسب الله ديمان', 'د/ عبد الحكيم شكري',
  'حاج احمد خطيب حميد', 'حاج امام متقين مسلم', 'حاج مصطفى اجيف', 'احمد زيني نور',
  'احمد نور قمري عزيز', 'انطان جيلاني رشيد', 'حاجة سميعة خطيب', 'حاجة ايدا زلفيا خير الدين',
  'حاجة توتي نور حياتي', 'مستقيم كوسرين', 'محمد زمراني احباب', 'احمد فلاح الدين',
  'محمد رشيد اوابين', 'محمد منذر', 'باڬوس اجي هاندرييان', 'الفي زكية درمانيتا',
  'الفيتا ايكا رحمة', 'امي مسرورة', 'نادية الحكمة صحفي', 'لطيفة رحمي',
];
const arabicDigits = (n) => String(n).replace(/(\d),(\d)/g, '$1،$2').replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);

// fontkit menyusun huruf tiap kata dari kanan ke kiri; urutan antar-kata diatur di sini
// dengan menaruh kata pertama paling kanan (angka/Latin di dalam kata tetap kiri ke kanan).
export const splitWords = (text) => String(text || '').trim().split(/\s+/).filter(Boolean);
export const wordsWidth = (doc, words) => words.reduce((sum, w) => sum + doc.widthOfString(w), 0)
  + Math.max(words.length - 1, 0) * doc.widthOfString(' ');

// Angka Arab (١٤،٨) tanpa huruf ikut dibalik fontkit sebagai teks RTL; dibalik dulu agar tampil berurutan.
const ARABIC_LETTER = /[ء-يٱ-ۓ]/;
const ARABIC_DIGIT = /[٠-٩]/;
// Tanda baca penutup tidak ikut dibalik: tempatnya di ujung kiri kalimat ("٢٩ x ٢٠."), bukan di antara angka.
export const visualWord = (word) => (ARABIC_DIGIT.test(word) && !ARABIC_LETTER.test(word)
  ? word.replace(/^(.*?)([.،؛:]*)$/, (_, digits, mark) => [...digits].reverse().join('') + mark)
  : word);

export const drawRtlWords = (doc, rawWords, right, y) => {
  let x = right;
  // Seluruh teks Arab memakai angka Arab (١٢٣) agar seragam, termasuk tanggal dan isian bebas distributor.
  for (const word of rawWords.map((w) => visualWord(arabicDigits(w)))) {
    x -= doc.widthOfString(word);
    doc.text(word, x, y, { lineBreak: false });
    x -= doc.widthOfString(' ');
  }
};

const rtlCentered = (doc, text, y) => {
  const words = splitWords(text);
  drawRtlWords(doc, words, (PAGE_W + wordsWidth(doc, words)) / 2, y);
};

// Paragraf rata kanan yang dibungkus per kata; mengembalikan y setelah baris terakhir.
const rtlParagraph = (doc, text, { right, left, y, lineHeight }) => {
  let line = [];
  for (const word of splitWords(text)) {
    if (line.length && wordsWidth(doc, [...line, word]) > right - left) {
      drawRtlWords(doc, line, right, y);
      y += lineHeight;
      line = [];
    }
    line.push(word);
  }
  if (line.length) { drawRtlWords(doc, line, right, y); y += lineHeight; }
  return y;
};

const latinCentered = (doc, text, y, options = {}) => doc.text(text, LEFT, y, { width: RIGHT - LEFT, align: 'center', ...options });

const renderVolumePage = (doc, volume, { draft, documentNo, qrBuffer }) => {
  try { doc.image(letterheadLogo, (PAGE_W - 62) / 2, 18, { width: 62 }); } catch { /* logo opsional */ }

  doc.fillColor(BLACK).font('Times-Bold').fontSize(11);
  latinCentered(doc, 'KEMENTERIAN AGAMA REPUBLIK INDONESIA', 90);
  latinCentered(doc, "LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", 103);
  if (draft) {
    doc.fillColor('#bf1a1a').font('Helvetica-Bold').fontSize(7.5);
    latinCentered(doc, 'DRAF - BELUM DITETAPKAN / BELUM DITANDATANGANI', 118);
  }
  doc.fillColor(BLACK).font('Helvetica-Bold').fontSize(13);
  latinCentered(doc, 'Tanda Tashih', 129);
  doc.fontSize(9.5);
  latinCentered(doc, `No: ${documentNo}`, 149, { underline: true });
  latinCentered(doc, `Kode: ${volume.kode}`, 161);

  doc.font('Pegon').fontSize(14);
  rtlCentered(doc, 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ', 174);
  doc.font('Pegon-Bold').fontSize(15);
  rtlCentered(doc, 'تندا تصحيح', 197);

  doc.font('Pegon').fontSize(14);
  const lineHeight = 22;
  let y = rtlParagraph(doc, `لجنه ڤنتصحيحن مصحف القران كمنتريان اڬاما ريڤوبليك اندونيسيا تله منتصحيح ${volume.jenis_mushaf_pegon} يڠ دتربتكن اوليه:`, {
    right: RIGHT, left: LEFT, y: 226, lineHeight,
  });
  const labelRight = RIGHT - 28;
  const valueRight = RIGHT - 110;
  for (const [label, value] of [['ڤنربيت', volume.penerbit_pegon], ['اكورن', `${volume.ukuran_pegon}.`]]) {
    drawRtlWords(doc, [label], labelRight, y);
    drawRtlWords(doc, [':'], valueRight + 6, y);
    y = rtlParagraph(doc, value, { right: valueRight, left: LEFT, y, lineHeight });
  }
  y = rtlParagraph(doc, 'تندا تصحيح ايني برلاكو سلاما دوا تهون سجاك تڠڬال دتتڤكن.', { right: RIGHT, left: LEFT, y, lineHeight });

  // Tanggal: "جاكرتا،" di kanan, Hijriah di atas garis dan Masehi di bawahnya
  y += 14;
  drawRtlWords(doc, ['جاكرتا،'], RIGHT, y + 10);
  const dateRight = RIGHT - doc.widthOfString('جاكرتا،') - 12;
  drawRtlWords(doc, splitWords(volume.hijri_pegon), dateRight, y);
  // Garis selebar tanggal terpanjang (Hijriah/Masehi), bukan panjang tetap.
  const dateWidth = Math.max(...[volume.hijri_pegon, volume.masehi_pegon].map((t) => wordsWidth(doc, splitWords(arabicDigits(t)))));
  doc.moveTo(dateRight - dateWidth - 4, y + 20).lineTo(dateRight + 4, y + 20).lineWidth(0.7).strokeColor(BLACK).stroke();
  drawRtlWords(doc, splitWords(volume.masehi_pegon), dateRight, y + 21);

  y += 52;
  rtlCentered(doc, 'كڤالا', y);
  // Tempat ${ttd_pengirim}: QR tanda tangan elektronik setelah ditetapkan
  if (qrBuffer) {
    doc.image(qrBuffer, (PAGE_W - 54) / 2, y + 20, { width: 54 });
  } else if (draft) {
    doc.fillColor('#808080').font('Helvetica-Oblique').fontSize(8);
    latinCentered(doc, '(Tanda Tangan Draf)', y + 42);
    doc.fillColor(BLACK);
  }
  y += 84;
  doc.font('Pegon-Bold').fontSize(14);
  rtlCentered(doc, KEPALA_PEGON, y);
  doc.font('Pegon').fontSize(12);
  rtlCentered(doc, 'تيم ڤلكسنا ڤنتصحيحن مصحف القران', y + 18);

  // Daftar Tim Pelaksana: 3 kolom x 12 baris, dibaca dari kolom kanan
  doc.fontSize(11);
  const columnRights = [RIGHT, RIGHT - 143, RIGHT - 286];
  const columnWidth = 136;
  const rowTop = y + 42;
  columnRights.forEach((right, column) => {
    let rowY = rowTop;
    TIM_PELAKSANA.slice(column * 12, column * 12 + 12).forEach((name, index) => {
      rowY = rtlParagraph(doc, `${arabicDigits(column * 12 + index + 1)} - ${name}`, { right, left: right - columnWidth, y: rowY, lineHeight: 16.5 });
    });
  });
};

// Font yang diatur tapi filenya hilang tidak boleh menggagalkan dokumen: kembali ke Amiri bawaan.
const fontOr = (configured, fallback) => (configured && existsSync(configured) ? configured : bundledFont(fallback));
export const pegonFontPath = () => fontOr(ENV.STT_PEGON_FONT, 'Amiri-Regular.ttf');

/** Pecah teks Pegon menjadi baris (daftar kata) yang muat dalam `width`, untuk digambar dengan drawRtlWords. */
export const wrapRtlLines = (doc, text, width) => {
  const lines = [];
  let line = [];
  for (const word of splitWords(text)) {
    if (line.length && wordsWidth(doc, [...line, word]) > width) { lines.push(line); line = []; }
    line.push(word);
  }
  if (line.length) lines.push(line);
  return lines;
};

export async function renderPegonSttPdf(document, snap, { draft = false } = {}) {
  const volumes = snap.stt_volumes;
  let qrBuffer = null;
  if (!draft && document.qr_token) {
    qrBuffer = await QRCode.toBuffer(verifyDocumentUrl(document.qr_token), { margin: 1, width: 200, errorCorrectionLevel: 'M' });
  }

  const doc = new PDFDocument({ size: 'A4', margin: 0, autoFirstPage: false });
  doc.registerFont('Pegon', pegonFontPath());
  doc.registerFont('Pegon-Bold', fontOr(ENV.STT_PEGON_FONT_BOLD || ENV.STT_PEGON_FONT, 'Amiri-Bold.ttf'));
  const chunks = [];
  doc.on('data', (chunk) => chunks.push(chunk));
  const done = new Promise((resolve, reject) => { doc.on('end', resolve); doc.on('error', reject); });

  const baseNo = document.document_no || 'DRAF-STT';
  volumes.forEach((volume, index) => {
    doc.addPage();
    // Satu paket STT, tiap volume diberi akhiran nomor sendiri bila lebih dari satu.
    renderVolumePage(doc, volume, { draft, documentNo: volumes.length > 1 ? `${baseNo}/V${index + 1}` : baseNo, qrBuffer });
  });
  doc.end();
  await done;
  return Buffer.concat(chunks);
}
