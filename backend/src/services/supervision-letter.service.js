// PDF surat tugas pengawasan & laporan kegiatan. Semua isi berasal dari data beku, jadi hasil render ulang lewat QR selalu sama.
import './pdf-text-guard.js';
import { fileURLToPath } from 'node:url';
import { readFile } from 'node:fs/promises';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { drawLetterQr } from './letter-link.service.js';

const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const PAGE_W = 595;
const LEFT = 60;
const RIGHT = 535;
const SIZE = 10;
const LEAD = 14;
const ink = rgb(0.08, 0.08, 0.08);
const line = rgb(0.6, 0.6, 0.6);

const LABELS = {
  WILAYAH: 'Wilayah', REGIONAL: 'Regional', NASIONAL: 'Nasional',
  PEMBINAAN_PENTASHIHAN: 'Pembinaan pentashihan', PELAKU_USAHA: 'Pembinaan pelaku usaha', PENGGUNA: 'Pembinaan pengguna', BIMBINGAN: 'Bimbingan prosedur dan materi',
  LURING: 'Luring', DARING: 'Daring', HIBRIDA: 'Hibrida',
  PENTASHIHAN: 'Pentashihan', PENERBITAN_PENCETAKAN: 'Penerbitan dan pencetakan', PEREDARAN: 'Peredaran',
  KETUA: 'Ketua', ANGGOTA: 'Anggota', KRITIS: 'Kritis', MAYOR: 'Mayor', MINOR: 'Minor',
};
const label = value => LABELS[value] || value || '-';

/** Font baku PDF hanya memuat Latin: transliterasi (ḥ, ā) disederhanakan, sisanya diganti spasi. */
export const printable = value => String(value ?? '-')
  .replace(/[\u2018\u2019\u02BC\u02BB]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2010-\u2015]/g, '-').replace(/[\u2022\u00B7]/g, '-').replace(/\u2026/g, '...')
  .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7E\n]/g, ' ');

/** Huruf Arab tidak dapat dicetak; ditolak saat disimpan agar tidak hilang diam-diam di PDF. */
export const hasUnprintable = value => /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/.test(String(value ?? ''));

const dateLabel = value => {
  const [year, month, day] = String(value || '').split('-').map(Number);
  return year ? `${day} ${MONTHS[month - 1]} ${year}` : '-';
};
export const period = data => (data.starts_on === data.ends_on ? dateLabel(data.starts_on) : `${dateLabel(data.starts_on)} s.d. ${dateLabel(data.ends_on)}`);
const place = data => [data.location, data.province].filter(Boolean).join(', ') || '-';

async function createLetter() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(await readFile(letterheadLogo));
  const state = { page: pdf.addPage([PAGE_W, 842]), y: 706 };

  const center = (text, y, f, size, from = 0) => state.page.drawText(text, { x: from + (PAGE_W - from - f.widthOfTextAtSize(text, size)) / 2, y, font: f, size, color: ink });
  state.page.drawImage(logo, { x: 45, y: 744, width: 58, height: 54 });
  center('KEMENTERIAN AGAMA REPUBLIK INDONESIA', 788, bold, 13, 73);
  center("LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN", 773, bold, 11, 73);
  center("Gedung Bayt Al-Qur'an & Museum Istiqlal Jl. Raya TMII Pintu I Jakarta Timur 13560", 760, font, 8.5, 73);
  center('Website: http://lajnah.kemenag.go.id  Email: lajnah@kemenag.go.id', 749, font, 8.5, 73);
  state.page.drawLine({ start: { x: 30, y: 728 }, end: { x: PAGE_W - 30, y: 728 }, thickness: 1.2, color: ink });

  const room = height => { if (state.y - height < 60) { state.page = pdf.addPage([PAGE_W, 842]); state.y = 782; } };
  const wrap = (text, width, f, size) => printable(text).split('\n').flatMap(paragraph => {
    const lines = [''];
    for (const word of paragraph.split(/\s+/)) {
      const candidate = `${lines.at(-1)} ${word}`.trim();
      if (lines.at(-1) && f.widthOfTextAtSize(candidate, size) > width) lines.push(word);
      else lines[lines.length - 1] = candidate;
    }
    return lines;
  });
  const text = (value, { x = LEFT, width = RIGHT - x, f = font, size = SIZE } = {}) => {
    for (const row of wrap(value, width, f, size)) {
      room(LEAD);
      state.page.drawText(row, { x, y: state.y, font: f, size, color: ink });
      state.y -= LEAD;
    }
  };
  const title = (value, number) => {
    center(value, state.y, bold, 13);
    state.y -= 16;
    center(`Nomor: ${printable(number)}`, state.y, font, SIZE);
    state.y -= 26;
  };
  const heading = (value, keep = LEAD * 3) => { room(keep); state.y -= 8; text(value, { f: bold, size: 11 }); state.y -= 2; };
  const facts = rows => rows.forEach(([name, value]) => {
    room(LEAD);
    state.page.drawText(name, { x: LEFT, y: state.y, font, size: SIZE, color: ink });
    state.page.drawText(':', { x: LEFT + 115, y: state.y, font, size: SIZE, color: ink });
    text(value || '-', { x: LEFT + 125 });
  });
  const table = (columns, rows) => {
    const size = 8.5;
    const drawRow = (cells, f) => {
      const lines = cells.map((cell, index) => wrap(cell, columns[index].width - 8, f, size));
      const height = Math.max(...lines.map(item => item.length)) * 11 + 6;
      room(height);
      let x = LEFT;
      columns.forEach(({ width }, index) => {
        state.page.drawRectangle({ x, y: state.y - height + 10, width, height, borderColor: line, borderWidth: 0.6 });
        lines[index].forEach((row, order) => state.page.drawText(row, { x: x + 4, y: state.y - order * 11, font: f, size, color: ink }));
        x += width;
      });
      state.y -= height;
    };
    drawRow(columns.map(item => item.label), bold);
    rows.forEach(cells => drawRow(cells.map(cell => (cell ?? '-')), font));
    state.y -= 8;
  };
  /** Foto dua kolom dengan proporsi asli; mengembalikan nama berkas yang tidak dapat ditampilkan sebagai gambar. */
  const photos = async files => {
    const images = [];
    const others = [];
    for (const { name, mime_type: mime, bytes } of files) {
      try {
        if (!bytes || !['image/jpeg', 'image/png'].includes(mime)) throw new Error('bukan foto');
        images.push(mime === 'image/png' ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes));
      } catch { others.push(name || 'Berkas tanpa nama'); } // satu foto rusak tidak boleh menggagalkan laporan
    }
    const width = (RIGHT - LEFT - 15) / 2;
    for (let index = 0; index < images.length; index += 2) {
      const row = images.slice(index, index + 2).map(image => ({ image, ...image.scaleToFit(width, 170) }));
      const height = Math.max(...row.map(item => item.height));
      room(height + LEAD * 2);
      const top = state.y + SIZE;
      row.forEach((item, column) => {
        const x = LEFT + column * (width + 15);
        state.page.drawImage(item.image, { x: x + (width - item.width) / 2, y: top - height + (height - item.height) / 2, width: item.width, height: item.height });
        const caption = `Foto ${index + column + 1}`;
        state.page.drawText(caption, { x: x + (width - font.widthOfTextAtSize(caption, 8.5)) / 2, y: top - height - 12, font, size: 8.5, color: ink });
      });
      state.y -= height + LEAD * 2;
    }
    return others;
  };
  // Pengesahan elektronik: QR membuka surat asli di sistem.
  const sign = async (kind, id, dateText, name, nip) => {
    room(130);
    state.y -= 14;
    const x = 330;
    text(`Jakarta, ${dateText}`, { x });
    text("Kepala Lajnah Pentashihan Mushaf Al-Qur'an", { x });
    await drawLetterQr(pdf, state.page, kind, id, { x, y: state.y - 58, size: 62 });
    state.y -= 74;
    text(name, { x, f: bold });
    if (nip) text(`NIP. ${nip}`, { x });
  };
  return { pdf, state, bold, text, title, heading, facts, table, photos, sign };
}

const teamTable = (letter, members) => letter.table(
  [{ label: 'No.', width: 30 }, { label: 'Nama', width: 245 }, { label: 'NIP', width: 120 }, { label: 'Peran', width: 80 }],
  members.map((member, index) => [index + 1, member.name, member.nip, label(member.role)]),
);

export async function renderAssignmentLetter(id, data) {
  const letter = await createLetter();
  letter.title('SURAT TUGAS', data.letter_no);
  letter.text("Kepala Lajnah Pentashihan Mushaf Al-Qur'an menugaskan nama-nama berikut:");
  letter.state.y -= 8;
  teamTable(letter, data.members);
  letter.text('untuk melaksanakan kegiatan pengawasan mushaf dengan rincian sebagai berikut:');
  letter.state.y -= 4;
  letter.facts([
    ['Kegiatan', data.title], ['Nomor kegiatan', data.activity_no], ['Objek pengawasan', label(data.object_type)], ['Lokasi', place(data)], ['Waktu', period(data)],
  ]);
  letter.state.y -= 8;
  letter.text('Tim melaksanakan tugas dengan penuh tanggung jawab dan menyampaikan laporan tertulis setelah kegiatan selesai.');
  await letter.sign('surat-tugas', id, dateLabel(data.approved_on), data.approver.name, data.approver.nip);
  return letter.pdf.save();
}

export async function renderActivityReport(id, data, isDraft, documentation = []) {
  const letter = await createLetter();
  const coaching = data.kind === 'PEMBINAAN';
  if (isDraft) letter.state.page.drawText('DRAF - BELUM DISAHKAN KEPALA LPMQ', { x: LEFT, y: 714, font: letter.bold, size: 8, color: rgb(0.75, 0.1, 0.1) });
  letter.state.y -= isDraft ? 12 : 0;
  letter.title(coaching ? 'LAPORAN KEGIATAN PEMBINAAN' : 'LAPORAN KEGIATAN PENGAWASAN', data.activity_no);
  letter.facts([
    ['Judul kegiatan', data.title],
    ...(coaching ? [['Jenis pembinaan', label(data.coaching_type)], ['Metode', label(data.method)]] : [['Objek pengawasan', label(data.object_type)], ['Surat tugas', data.letter_no]]),
    ['Skala', label(data.scale)], ['Lokasi', place(data)], ['Waktu', period(data)], ['Tujuan', data.objective],
  ]);
  letter.heading('Tim pelaksana');
  teamTable(letter, data.members);
  if (coaching) {
    letter.heading('Peserta');
    letter.table(
      [{ label: 'No.', width: 30 }, { label: 'Nama', width: 325 }, { label: 'Kehadiran', width: 120 }],
      data.participants.map((item, index) => [index + 1, item.name, item.attendance]),
    );
    if (data.materials.length) { letter.heading('Materi'); data.materials.forEach(item => letter.text(`- ${item}`)); }
  } else {
    letter.heading('Hasil pemeriksaan');
    letter.table(
      [{ label: 'Tanggal', width: 65 }, { label: 'Mushaf', width: 130 }, { label: 'Penerbit', width: 100 }, { label: 'Tempat', width: 80 }, { label: 'Temuan', width: 100 }],
      data.inspections.map(item => [dateLabel(item.date), item.stt_number ? `${item.mushaf} (STT ${item.stt_number})` : item.mushaf, item.publisher, item.place,
        item.findings.map(finding => `${finding.finding_no} ${label(finding.severity)}: ${finding.error_type}`).join('\n') || 'Tidak ada']),
    );
  }
  letter.heading('Ringkasan pelaksanaan');
  letter.text(data.summary);
  letter.heading('Rekomendasi');
  letter.text(data.recommendation || 'Belum diisi.');
  if (coaching) {
    letter.heading('Dokumentasi', documentation.some(item => item.bytes) ? 230 : undefined); // judul tidak terpisah dari baris foto pertama
    if (!documentation.length) letter.text('Belum ada dokumentasi.');
    const others = await letter.photos(documentation);
    if (others.length) letter.text(`Berkas lain yang tersimpan pada sistem: ${others.join(', ')}.`);
  } else {
    letter.state.y -= 6;
    letter.text(`Dokumentasi: ${data.documentation_count} berkas tersimpan pada sistem.`);
  }
  if (!isDraft) await letter.sign('laporan-kegiatan', id, dateLabel(data.ratified_on), data.ratifier.name, data.ratifier.nip);
  return letter.pdf.save();
}
