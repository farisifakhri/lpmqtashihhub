import './pdf-text-guard.js';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { fail, sidangFindings } from './workflow-utils.js';
import { drawLetterQr } from './letter-link.service.js';

// Surat dinas hasil tashih, mengikuti template "PENERBITAN TANDA TASHIH 2026":
// - DUMMY_RESULT_LETTER  : Penerbitan Surat Tanda Tashih (dumi lulus -> paraf -> terbit bersama STT).
// - REVISION_RETURN_LETTER: Hasil sidang ke penerbit (naskah perbaikan / naskah dumi).
const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));
const KEPALA_TITLE = "Kepala Lajnah Pentashihan Mushaf Al-Qur'an";
const KEPALA_NAME = 'Dr. H. Abdul Aziz Sidqi, M.Ag.';
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const UNSUPPORTED = 'PDF draf belum dapat dibuat karena ada karakter, misalnya huruf Arab, yang belum didukung. Data draf tetap tersimpan. Hubungi administrator untuk dukungan huruf pada dokumen; jangan mengubah isi naskah hanya untuk mengatasi kendala ini.';

const PAGE_W = 595;
const PAGE_H = 842;
const LEFT = 70;
const RIGHT = 535;
const WIDTH = RIGHT - LEFT;
const SIZE = 10.5;
const LEAD = 14;
const ink = rgb(0.08, 0.08, 0.08);

const dateLabel = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? `${date.getDate()} ${MONTHS[date.getMonth()]} ${date.getFullYear()}` : '';
};
const appUrl = () => (ENV.PUBLIC_APP_URL || 'https://tashih.kemenag.go.id').replace(/\/$/, '');

// Surat lama belum menyimpan temuan sidang: ambil dari penugasan iterasi yang sama dengan putaran surat.
// shortcut: iterasi diasumsikan = putaran surat (iterasi naik tiap pengembalian), cukup untuk surat lama saja.
async function legacyFindings(document, snap) {
  if (document.document_type !== 'REVISION_RETURN_LETTER' || Array.isArray(snap.findings) || !document.registration_id) return undefined;
  const iteration = Number(snap.revision_round || document.version || 1);
  const assignments = await prisma.assignment.findMany({
    where: { registration_id: document.registration_id, iteration },
    include: { reviews: true, juz_items: true },
  });
  return sidangFindings(assignments);
}

// Jumlah ukuran STT & alamat penerbit dibekukan saat surat terbit; untuk draf diambil dari data terkini.
async function liveFacts(document, snap) {
  if (!document.registration_id || (snap.stt_count && snap.publisher_address && snap.publisher)) return {};
  const [stt, reg] = await Promise.all([
    prisma.officialDocument.findFirst({
      where: { registration_id: document.registration_id, document_type: 'SURAT_TANDA_TASHIH' },
      orderBy: { version: 'desc' }, select: { content_snapshot: true },
    }),
    prisma.registration.findUnique({ where: { id: document.registration_id }, select: { publisher: { select: { address: true, legal_name: true } } } }),
  ]);
  const volumes = stt?.content_snapshot?.stt_volumes;
  return {
    stt_count: Array.isArray(volumes) && volumes.length ? volumes.length : undefined,
    publisher_address: reg?.publisher?.address || undefined,
    // Surat lama terbit tanpa nama penerbit (relasi tidak termuat): ambil dari data terkini.
    publisher: reg?.publisher?.legal_name || undefined,
  };
}

export async function renderTashihLetter(document, snap) {
  const isIssuance = document.document_type === 'DUMMY_RESULT_LETTER';
  const facts = { ...(await liveFacts(document, snap)), ...Object.fromEntries(Object.entries(snap).filter(([, v]) => v != null && v !== '')) };
  const findings = Array.isArray(snap.findings) ? snap.findings : (await legacyFindings(document, snap)) || [];

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);
  const check = (text) => {
    for (const char of String(text ?? '')) {
      try { font.encodeText(char); } catch { fail(422, UNSUPPORTED); }
    }
    return String(text ?? '');
  };
  let logo = null;
  try { logo = await pdf.embedPng(await readFile(letterheadLogo)); } catch {}

  let page;
  let y;
  const addPage = (withKop) => {
    page = pdf.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - 70;
    if (!withKop) return;
    if (logo) page.drawImage(logo, { x: 45, y: 744, width: 58, height: 54 });
    const kop = [
      ['KEMENTERIAN AGAMA REPUBLIK INDONESIA', bold, 13, 15],
      ["LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", bold, 11, 13],
      ["Gedung Bayt Al-Qur'an & Museum Istiqlal Jl. Raya TMII Pintu I Jakarta Timur 13560", font, 8.5, 10.5],
      ['Telp. : (021) 87798807, 8416466, 8416467, 8416468, Fax. (021) 87798807', font, 8.5, 10.5],
      ['Website: http://lajnah.kemenag.go.id  Email: lajnah@kemenag.go.id', font, 8.5, 10.5],
    ];
    let ky = 788;
    const centerX = 45 + 58 + (PAGE_W - 45 - 58 - 30) / 2;
    for (const [text, f, size, lead] of kop) {
      page.drawText(text, { x: centerX - f.widthOfTextAtSize(text, size) / 2, y: ky, font: f, size, color: ink });
      ky -= lead;
    }
    page.drawLine({ start: { x: 30, y: 728 }, end: { x: PAGE_W - 30, y: 728 }, thickness: 1.2, color: ink });
    y = 706;
  };
  const room = (height) => { if (y - height < 60) addPage(false); };

  // Paragraf rata kiri-kanan: baris terakhir rata kiri. `first` = indentasi baris pertama.
  const paragraph = (text, { x = LEFT, width = WIDTH, first = 0, f = font, size = SIZE } = {}) => {
    const words = check(text).replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
    let lineWords = [];
    let indent = first;
    const flush = (last) => {
      room(LEAD);
      const avail = width - indent;
      const used = lineWords.reduce((sum, w) => sum + f.widthOfTextAtSize(w, size), 0);
      const gap = !last && lineWords.length > 1
        ? (avail - used) / (lineWords.length - 1)
        : f.widthOfTextAtSize(' ', size);
      let cx = x + indent;
      for (const word of lineWords) {
        page.drawText(word, { x: cx, y, font: f, size, color: ink });
        cx += f.widthOfTextAtSize(word, size) + gap;
      }
      y -= LEAD;
      lineWords = [];
      indent = 0;
    };
    for (const word of words) {
      const candidate = [...lineWords, word].join(' ');
      if (lineWords.length && f.widthOfTextAtSize(candidate, size) > width - indent) flush(false);
      lineWords.push(word);
    }
    if (lineWords.length) flush(true);
  };
  const numbered = (items, x) => items.forEach((item, index) => {
    room(LEAD);
    page.drawText(`${index + 1}.`, { x, y, font, size: SIZE, color: ink });
    paragraph(item, { x: x + 18, width: RIGHT - x - 18 });
  });

  addPage(true);
  const issued = document.status === 'ISSUED';
  if (isIssuance && !issued) {
    page.drawText('DRAF - TERBIT BERSAMA SURAT TANDA TASHIH SETELAH DISAHKAN KEPALA LPMQ', { x: LEFT, y: y + 8, font: bold, size: 8, color: rgb(0.75, 0.1, 0.1) });
    y -= 8;
  }

  const kind = facts.revision_kind === 'NASKAH_DUMI' ? 'dumi' : 'perbaikan';
  const hal = isIssuance
    ? 'Penerbitan Surat Tanda Tashih'
    : (kind === 'dumi' ? 'Hasil Sidang Pentashihan dan Pengiriman Naskah Dumi' : 'Hasil Sidang Pentashihan dan Pengembalian Naskah Perbaikan');
  const sttCount = Number(facts.stt_count) || 1;
  const meta = [
    // Draf belum bernomor: nomor surat keluar diberikan saat terbit.
    ['Nomor', document.document_no && !/^(DRAFT|PSTT)-/.test(document.document_no) ? document.document_no : '-'],
    ['Sifat', 'Biasa'],
    ['Lampiran', isIssuance ? `${sttCount} Surat Tanda Tashih` : '-'],
    ['Hal', hal],
  ];
  const letterDate = dateLabel(isIssuance ? (document.issued_at || facts.created_at || document.created_at) : (facts.created_at || document.created_at));
  if (letterDate) page.drawText(letterDate, { x: RIGHT - font.widthOfTextAtSize(letterDate, SIZE), y, font, size: SIZE, color: ink });
  for (const [label, value] of meta) {
    page.drawText(label, { x: LEFT, y, font, size: SIZE, color: ink });
    page.drawText(`: ${check(value)}`, { x: LEFT + 65, y, font, size: SIZE, color: ink });
    y -= LEAD - 1;
  }
  y -= 22;

  page.drawText(`Yth. Pimpinan ${check(facts.publisher || 'Penerbit')}`, { x: LEFT, y, font, size: SIZE, color: ink });
  y -= LEAD - 1;
  paragraph(`di ${facts.publisher_address || 'Tempat'}`, { width: WIDTH * 0.75 });
  y -= LEAD;
  page.drawText("Assalamu'alaikum wr.wb.", { x: LEFT, y, font: italic, size: SIZE, color: ink });
  y -= LEAD * 1.6;

  const title = facts.title || '-';
  const regNo = facts.registration_no || '-';
  const site = appUrl();
  const bodyX = LEFT + 55;
  if (isIssuance) {
    paragraph(`Menindaklanjuti permohonan Surat Tanda Tashih ${title} yang Saudara ajukan dan terdaftar dengan nomor registrasi ${regNo}, bersama ini kami sampaikan bahwa setelah Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) melakukan proses pentashihan dan melaksanakan sidang penetapan tanda tashih, LPMQ menetapkan bahwa pemohon berhak mendapatkan surat Tanda Tashih.`, { first: 55 });
    y -= LEAD * 0.7;
    paragraph('Selanjutnya, kami sampaikan hal penting terkait Surat Tanda Tashih sebagai berikut:', { x: bodyX, width: RIGHT - bodyX });
    numbered([
      'Tidak diperkenankan mengubah atau mengedit file master mushaf.',
      'Menggunakan surat Tanda Tashih dimaksud sesuai dengan ketentuan yang berlaku,',
      `Mengecek qr code pada bagian bawah Surat Tanda Tashih sebelum dicetak masal. Bila ditemukan kesalahan informasi pada halaman ${site}/, mohon melapor kepada LPMQ melalui fitur pengaduan pada Sistem Informasi Tashih (${site}) untuk diperbaiki,`,
      'Mengirimkan 5 eksemplar mushaf hasil cetak ke kantor LPMQ sebagai dokumentasi,',
      `Mengisi laporan pencetakan pada Sistem Informasi Tashih (${site}).`,
    ], bodyX + 4);
  } else {
    const round = Number(facts.revision_round || document.version || 1);
    // Naskah yang disidang (bukan naskah yang diminta berikutnya); surat lama tanpa sidang_stage ditebak seperti di frontend.
    const stage = facts.sidang_stage || (facts.revision_kind === 'NASKAH_DUMI' ? (round === 1 ? 'INITIAL' : 'DUMMY') : 'REVISION');
    const stageLabel = { INITIAL: 'naskah awal', REVISION: 'naskah perbaikan', DUMMY: 'naskah dumi' }[stage] || 'naskah perbaikan';
    paragraph(`Menindaklanjuti permohonan Surat Tanda Tashih ${title} yang Saudara ajukan dan terdaftar dengan nomor registrasi ${regNo}, bersama ini kami sampaikan hasil sidang pentashihan ${stageLabel} (iterasi ke-${round}) yang dilaksanakan oleh Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) dengan catatan sebagai berikut:`, { first: 55 });
    y -= LEAD * 0.4;
    const notes = String(facts.notes || '').split(/\r\n|\r|\n/).map(line => line.replace(/\t/g, ' ').trim()).filter(Boolean);
    const lines = [...findings, ...notes.filter(line => !findings.includes(line))];
    if (lines.length) numbered(lines, bodyX + 4);
    else paragraph(`Naskah perlu ${kind === 'dumi' ? 'dilanjutkan ke tahap naskah dumi' : 'diperbaiki'} sesuai hasil sidang pentashihan.`, { x: bodyX, width: RIGHT - bodyX });
    y -= LEAD * 0.7;
    paragraph('Selanjutnya, kami mohon Saudara menindaklanjuti hal-hal sebagai berikut:', { x: bodyX, width: RIGHT - bodyX });
    numbered(kind === 'dumi' ? [
      'Menyesuaikan naskah dumi (cetak) dengan catatan hasil sidang pentashihan di atas,',
      `Mengirimkan naskah dumi cetak beserta rekapitulasi tindak lanjut catatan ke kantor LPMQ dan mengonfirmasi pengirimannya melalui Sistem Informasi Tashih (${site}),`,
      'Tidak mencetak mushaf secara massal sebelum Surat Tanda Tashih diterbitkan.',
    ] : [
      'Memperbaiki naskah sesuai catatan hasil sidang pentashihan,',
      `Mengirimkan naskah awal dan naskah yang telah diperbaiki beserta rekapitulasi perbaikan ke kantor LPMQ dan mengonfirmasi pengirimannya melalui Sistem Informasi Tashih (${site}).`,
    ], bodyX + 4);
  }
  y -= LEAD * 0.7;
  paragraph('Demikian, atas perhatian dan kerja samanya kami ucapkan terima kasih.', { x: bodyX, width: RIGHT - bodyX });

  // Blok tanda tangan: surat penerbitan ditandatangani Kepala; surat hasil sidang oleh Kepala bila keputusannya
  // disahkan lewat paraf, selain itu a.n. Kepala oleh distributor yang memutuskan.
  room(150);
  y -= LEAD * 1.8;
  const sigX = 315;
  const byHead = isIssuance || Boolean(facts.pemaraf_name);
  page.drawText("Wassalamu'alaikum wr.wb", { x: sigX, y, font: italic, size: SIZE, color: ink });
  y -= LEAD;
  if (!byHead) {
    page.drawText(`a.n. ${KEPALA_TITLE}`, { x: sigX, y, font, size: SIZE - 1, color: ink });
    y -= LEAD;
    page.drawText('Koordinator Distribusi Sidang Tashih', { x: sigX, y, font, size: SIZE, color: ink });
  } else {
    page.drawText(KEPALA_TITLE, { x: sigX, y, font, size: SIZE, color: ink });
  }
  const qrY = y - 66;
  if (isIssuance ? issued : true) {
    await drawLetterQr(pdf, page, isIssuance ? 'hasil-dumi' : 'hasil-sidang', document.id, { x: sigX, y: qrY, size: 58 });
    page.drawText('Pindai untuk membuka', { x: sigX + 64, y: qrY + 34, font: italic, size: 7.5, color: rgb(0.35, 0.35, 0.35) });
    page.drawText('surat asli di sistem LPMQ.', { x: sigX + 64, y: qrY + 24, font: italic, size: 7.5, color: rgb(0.35, 0.35, 0.35) });
  } else {
    page.drawText('(Tanda Tangan Draf)', { x: sigX, y: qrY + 26, font: italic, size: 8.5, color: rgb(0.5, 0.5, 0.5) });
  }
  y = qrY - 16;
  const signer = byHead ? (facts.kepala_name || KEPALA_NAME) : (facts.distributor_name || 'Koordinator Distribusi LPMQ');
  page.drawText(check(signer), { x: sigX, y, font: bold, size: SIZE, color: ink });

  return Buffer.from(await pdf.save());
}
