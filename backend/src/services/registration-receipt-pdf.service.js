import './pdf-text-guard.js';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { drawLetterQr } from './letter-link.service.js';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const letterheadLogo = fileURLToPath(new URL('../assets/lpmq-letterhead.png', import.meta.url));

function safeText(value, font) {
  const text = String(value ?? '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ');
  for (const character of text) {
    try {
      font.encodeText(character);
    } catch {
      return text.replace(/[^\x00-\x7F]/g, '');
    }
  }
  return text;
}

// Bungkus teks ke beberapa baris sesuai lebar kolom, agar data tidak pernah terpotong.
// Kata yang lebih panjang dari satu baris (mis. nomor tanpa spasi) dipecah per karakter.
export function wrapText(text, font, size, maxWidth) {
  const fits = (t) => font.widthOfTextAtSize(t, size) <= maxWidth;
  const lines = [];
  let line = '';
  for (const word of String(text ?? '').split(/\s+/).filter(Boolean)) {
    const candidate = line ? `${line} ${word}` : word;
    if (fits(candidate)) { line = candidate; continue; }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (line && !fits(line + ch)) { lines.push(line); line = ''; }
      line += ch;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

/**
 * Menggambar Kop Surat Resmi Kementerian Agama RI dengan tulisan di tengah (Centered)
 */
export function drawCenteredKop(page, logo, font, bold, width, margin) {
  if (logo) {
    page.drawImage(logo, { x: margin, y: 744, width: 54, height: 50 });
  }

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
      x: (width - textW) / 2,
      y: currentY,
      font: item.font,
      size: item.size,
      color: rgb(0.08, 0.08, 0.08),
    });
    currentY -= item.size === 12 ? 14 : 11;
  }

  const lineY = 728;
  page.drawLine({
    start: { x: margin, y: lineY },
    end: { x: width - margin, y: lineY },
    thickness: 1.8,
    color: rgb(0.08, 0.08, 0.08),
  });

  return lineY - 18;
}

const dash = (value) => (value === undefined || value === null || String(value).trim() === '' ? '-' : String(value).trim());
// Pilihan jenis naskah disimpan sebagai label "kelompok. nama" (1 = jenis naskah, 2 = media, 3 = fitur tambahan).
const jenisGroup = (values, group) => values
  .filter((value) => String(value).startsWith(`${group}.`))
  .map((value) => String(value).replace(/^\d+\.\s*/, ''));

/**
 * Isi tanda terima permohonan, diambil apa adanya dari isian penerbit (foreign_metadata) dan data permohonan.
 * Field yang tidak diisi tampil "-"; tidak ada nilai contoh/karangan. reg.uploaded_files: { [fileId]: { file_name } }.
 */
export function buildReceiptFields(reg) {
  const meta = reg.foreign_metadata || {};
  const manuscripts = Array.isArray(reg.manuscripts) ? reg.manuscripts : [];
  const files = reg.uploaded_files || {};
  const categoryLabel = reg.registration_category === 'EXTENSION'
    ? 'Perpanjangan Surat Tanda Tashih'
    : reg.registration_category === 'FOREIGN_MANUSCRIPT'
    ? 'Tanda tashih mushaf luar negeri'
    : 'Tanda tashih mushaf baru';

  const variants = manuscripts.flatMap((m) => m.variants || []);
  const sizes = variants.length ? variants : (Array.isArray(meta.sizes) ? meta.sizes : []);
  const ukuran = [...new Set(sizes.map((v) => String(v.ukuran || '').replace(/\s+/g, ' ').trim()).filter(Boolean))].join(', ');
  // Oplah dirinci per ukuran (1.000 / 1.000 / 1.000), tidak dijumlahkan.
  const oplahPerUkuran = sizes.map((v) => Number(v.oplah || 0)).filter((n) => n > 0).map((n) => n.toLocaleString('id-ID')).join(' / ');

  const jenis = Array.isArray(meta.jenis_naskah) ? meta.jenis_naskah : [];
  const itemNames = [...new Set(manuscripts.flatMap((m) => (m.items || []).map((mi) => mi.item?.name).filter(Boolean)))];
  const jenisUtama = jenis.length ? jenisGroup(jenis, 1) : itemNames;
  const fileName = (id) => (id ? files[id]?.file_name || 'Terunggah' : 'Belum diunggah');
  const tashihInternal = meta.sudah_tashih_internal === true || meta.sudah_tashih_internal === 'true';

  let title = reg.title || meta.nama_mushaf || meta.nama_produk || '-';
  if (manuscripts.length === 1 && manuscripts[0].title) title = manuscripts[0].title;
  if (manuscripts.length > 1) title = `${title} (${manuscripts.length} naskah)`;

  return {
    regNo: reg.registration_no || 'Belum bernomor (draf)',
    categoryLabel,
    manuscripts,
    dataMushaf: [
      ['Nama Penerbit', dash(reg.publisher?.legal_name || reg.publisher?.name)],
      ['Nomor Induk Penerbit', dash(reg.publisher?.nomor_induk_penerbit)],
      ['Nama Produk/Mushaf', dash(title)],
      ['Nama Penanggung Jawab Produk/Mushaf', dash(meta.penanggung_jawab_produk)],
      ['No. WhatsApp Penanggung Jawab', dash(meta.penanggung_jawab_wa)],
      ['Email Penanggung Jawab', dash(meta.penanggung_jawab_email)],
      ['Ukuran', dash(ukuran)],
      ['Oplah', oplahPerUkuran || '-'],
      ['Jenis Naskah', dash(jenisUtama.join(', '))],
      ['Fitur / Konten Tambahan Naskah', dash(jenisGroup(jenis, 3).join(', '))],
      ['Media Penerbitan', dash(jenisGroup(jenis, 2).join(', '))],
      ['Jenis Mushaf', dash(meta.jenis_mushaf)],
      ['Nama Percetakan', dash(meta.nama_percetakan)],
      ['Alamat Percetakan', dash(meta.alamat_percetakan)],
      ['Rencana Pencetakan', dash(meta.rencana_pencetakan)],
      ['Deskripsi Mushaf', dash(meta.deskripsi_mushaf || reg.description)],
    ],
    materiTambahan: [
      ['Materi tambahan pada mushaf', dash(Array.isArray(meta.materi_tambahan) ? meta.materi_tambahan.join(', ') : meta.materi_tambahan)],
      ['Penanggung Jawab materi tambahan', dash(meta.penanggung_jawab_materi_tambahan || meta.penanggung_jawab_materi)],
    ],
    dokumen: [
      [`Surat Permohonan ${categoryLabel} *`, fileName(meta.surat_permohonan_file_id)],
      ['Gambar cover mushaf *', fileName(meta.cover_file_id)],
      ['Gambar contoh halaman naskah *', fileName(meta.contoh_halaman_file_id)],
      ['Apakah Sudah dilakukan Tashih Internal? *', tashihInternal ? 'Sudah' : 'Belum'],
      ...(tashihInternal ? [['Bukti Tashih Internal', fileName(meta.bukti_tashih_internal_file_id)]] : []),
    ],
  };
}

export async function renderRegistrationReceiptPdf(reg) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await pdf.embedPng(await readFile(letterheadLogo));

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const margin = 45;
  const contentWidth = pageWidth - margin * 2; // 505.28

  const black = rgb(0.08, 0.08, 0.08);
  const darkGreen = rgb(0.05, 0.32, 0.22);
  const darkGray = rgb(0.25, 0.25, 0.25);

  const f = buildReceiptFields(reg);
  const { regNo, categoryLabel, manuscripts } = f;

  const dateIndo = new Date(reg.created_at || Date.now()).toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });

  // Helper baris teks titik dua rata kiri
  const drawColonRow = (page, yPos, labelText, valueText, colWidth = 190) => {
    page.drawText(safeText(labelText, bold), {
      x: margin,
      y: yPos,
      font: font,
      size: 8.5,
      color: black,
    });
    page.drawText(':', {
      x: margin + colWidth,
      y: yPos,
      font: font,
      size: 8.5,
      color: black,
    });

    const maxValW = contentWidth - colWidth - 15;
    // Kata tanpa spasi yang lebih lebar dari kolom (mis. URL) dipecah per karakter.
    const words = [];
    for (const w of String(valueText || '-').split(' ')) {
      let rest = w;
      while (rest && font.widthOfTextAtSize(rest, 8.5) > maxValW) {
        let cut = rest.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), 8.5) > maxValW) cut--;
        words.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      if (rest) words.push(rest);
    }
    let line = '';
    let curY = yPos;

    for (const w of words) {
      const candidate = line ? `${line} ${w}` : w;
      if (font.widthOfTextAtSize(candidate, 8.5) > maxValW && line) {
        page.drawText(safeText(line, font), {
          x: margin + colWidth + 12,
          y: curY,
          font: font,
          size: 8.5,
          color: black,
        });
        curY -= 11.5;
        line = w;
      } else {
        line = candidate;
      }
    }
    if (line) {
      page.drawText(safeText(line, font), {
        x: margin + colWidth + 12,
        y: curY,
        font: font,
        size: 8.5,
        color: black,
      });
    }
    return curY - 13;
  };

  // ==========================================
  // HALAMAN 1: Bukti Pendaftaran Mushaf Al-Qur'an
  // ==========================================
  const page1 = pdf.addPage([pageWidth, pageHeight]);
  let y = drawCenteredKop(page1, logo, font, bold, pageWidth, margin);

  // Judul Dokumen (Centered)
  const docTitle = "Bukti Pendaftaran Mushaf Al-Qur'an";
  page1.drawText(docTitle, {
    x: (pageWidth - bold.widthOfTextAtSize(docTitle, 11)) / 2,
    y: y,
    font: bold,
    size: 11,
    color: black,
  });
  y -= 24;

  y = drawColonRow(page1, y, 'Nomor Pendaftaran mushaf', regNo, 190);
  y = drawColonRow(page1, y, 'Jenis Pendaftaran mushaf', categoryLabel, 190);
  y -= 8;

  // I. Informasi Data Mushaf
  page1.drawText('I. Informasi Data Mushaf', {
    x: margin,
    y: y,
    font: bold,
    size: 9.5,
    color: black,
  });
  y -= 14;

  for (const [label, value] of f.dataMushaf) y = drawColonRow(page1, y, label, value, 190);
  if (manuscripts.length > 1) {
    for (const m of manuscripts) {
      const itemNames = (m.items || []).map((mi) => mi.item?.name).filter(Boolean).join(', ') || '-';
      const varStr = (m.variants || []).map((v) => `${v.ukuran} (${Number(v.oplah).toLocaleString('id-ID')} eks)`).join(', ') || '-';
      y = drawColonRow(page1, y, `Naskah #${m.seq_number}`, `${m.title} | ${itemNames} | ${varStr}`, 190);
    }
  }
  y -= 8;

  // II. Informasi Data Materi Tambahan pada Mushaf
  page1.drawText('II. Informasi Data Materi Tambahan pada Mushaf', {
    x: margin,
    y: y,
    font: bold,
    size: 9.5,
    color: black,
  });
  y -= 14;

  for (const [label, value] of f.materiTambahan) y = drawColonRow(page1, y, label, value, 190);
  y -= 8;

  // III. Informasi Dokumen Mushaf
  page1.drawText('III. Informasi Dokumen Mushaf', {
    x: margin,
    y: y,
    font: bold,
    size: 9.5,
    color: black,
  });
  y -= 14;

  for (const [label, value] of f.dokumen) y = drawColonRow(page1, y, label, value, 190);

  // ==========================================
  // HALAMAN 2: Pernyataan Penerbit
  // ==========================================
  const page2 = pdf.addPage([pageWidth, pageHeight]);
  y = pageHeight - 50;

  const declarationHeader = 'PERNYATAAN PENERBIT';
  page2.drawText(declarationHeader, {
    x: (pageWidth - bold.widthOfTextAtSize(declarationHeader, 11)) / 2,
    y,
    font: bold,
    size: 11,
    color: black,
  });
  y -= 30;

  const pernyataan = 'Dengan ini penerbit menyatakan bahwa data-data yang tertera pada BUKTI PENDAFTARAN ' + categoryLabel + ' ini adalah benar. Jika data yang diisikan ternyata tidak benar, terbukti palsu, dan atau ternyata tidak memenuhi persyaratan maka LPMQ dapat membatalkan proses pentashihan dan atau mencabut Tanda Tashih mushaf yang didaftarkan ini.';
  const wordsPernyataan = pernyataan.split(' ');
  let pBuf = '';
  for (const w of wordsPernyataan) {
    const candidate = pBuf ? pBuf + ' ' + w : w;
    if (font.widthOfTextAtSize(safeText(candidate, font), 8.5) > contentWidth) {
      page2.drawText(safeText(pBuf, font), { x: margin, y, font, size: 8.5, color: black });
      y -= 12;
      pBuf = w;
    } else {
      pBuf = candidate;
    }
  }
  if (pBuf) {
    page2.drawText(safeText(pBuf, font), { x: margin, y, font, size: 8.5, color: black });
    y -= 20;
  }

  page2.drawText(dateIndo, { x: margin, y, font, size: 8.5, color: black });
  y -= 45;
  page2.drawText('(..................................................................................)', { x: margin, y, font, size: 8.5, color: black });
  y -= 12;
  page2.drawText('Tandatangani, nama jelas dan stempel penerbit', { x: margin, y, font: bold, size: 8, color: black });

  // Petunjuk lampiran dan QR validasi tetap menjadi bagian dari bukti pendaftaran.
  page2.drawText("* BUKTI PENDAFTARAN MUSHAF AL-QUR'AN INI WAJIB DILAMPIRKAN KETIKA MENGIRIM", {
    x: margin,
    y: 168,
    font: bold,
    size: 8,
    color: black,
  });
  page2.drawText("  NASKAH FISIK MUSHAF AL-QUR'AN YANG TELAH DIDAFTARKAN.", {
    x: margin,
    y: 156,
    font: bold,
    size: 8,
    color: black,
  });

  const qrBoxX = pageWidth - margin - 150;
  await drawLetterQr(pdf, page2, 'bukti-daftar', reg.id, { x: qrBoxX + 45, y: 80, size: 60 });
  page2.drawText('Validasi Pendaftaran Resmi', {
    x: qrBoxX + 25,
    y: 70,
    font: bold,
    size: 7.5,
    color: darkGreen,
  });
  page2.drawText('Kemenag RI - LPMQ Hub', {
    x: qrBoxX + 32,
    y: 60,
    font,
    size: 7,
    color: darkGray,
  });

  return Buffer.from(await pdf.save());
}

/**
 * Menggambar Label Pengiriman Master Fisik Naskah ke LPMQ (Sesuai Halaman 4 Dokumen Resmi)
 */
export async function renderShippingLabelPdf(reg, options = {}) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const italic = await pdf.embedFont(StandardFonts.HelveticaOblique);

  let logoImage = null;
  try {
    const logoBytes = await readFile(letterheadLogo);
    logoImage = await pdf.embedPng(logoBytes);
  } catch {
    // optional logo fallback
  }

  const pageWidth = 595;
  const pageHeight = 842;
  const page = pdf.addPage([pageWidth, pageHeight]);

  const margin = 40;
  const labelWidth = pageWidth - 2 * margin; // 515
  const labelTopY = pageHeight - 50; // 792

  const black = rgb(0.1, 0.1, 0.1);
  const headerBg = rgb(0.96, 0.97, 0.98);

  // Header Logo & Text inside label
  if (logoImage) {
    page.drawImage(logoImage, {
      x: margin + 15,
      y: labelTopY - 55,
      width: 48,
      height: 44,
    });
  }

  const h1 = 'SISTEM INFORMASI LAYANAN TASHIH';
  const h2 = 'KEMENTERIAN AGAMA REPUBLIK INDONESIA';
  const rawVariant = (options.variant || reg.revision_kind || (reg.status === 'REVISION_REQUIRED' || reg.revision_source === 'TASHIH_REVISION' || (reg.revision_round && reg.revision_round > 0) ? 'perbaikan' : 'perdana')).toString().toLowerCase();
  // Eksemplar: 5 mushaf hasil cetak dikirim penerbit ke LPMQ setelah STT terbit (arah penerbit -> LPMQ).
  const isExemplar = rawVariant === 'eksemplar';
  const isDummy = rawVariant === 'dumi' || rawVariant === 'dummy' || rawVariant === 'naskah_dumi';
  const isRevision = !isExemplar && (rawVariant === 'perbaikan' || rawVariant === 'revision' || rawVariant === 'naskah_perbaikan' || (!isDummy && rawVariant !== 'perdana' && (reg.status === 'REVISION_REQUIRED' || (reg.revision_round && reg.revision_round > 0))));
  const revisionRound = options.revisionRound || reg.revision_round || (isRevision || isDummy ? 1 : 0);

  let h3 = "Pengiriman Berkas Pendaftaran Mushaf Al-Qur'an";
  let h3Color = rgb(0.08, 0.38, 0.28);
  if (isExemplar) {
    h3 = 'Pengiriman 5 Eksemplar Mushaf Hasil Cetak (Dokumentasi STT)';
  } else if (isDummy) {
    h3 = `Pengiriman Naskah Dumi (Pemeriksaan Cetak Akhir) - Iterasi #${revisionRound}`;
    h3Color = rgb(0.08, 0.22, 0.55);
  } else if (isRevision) {
    h3 = `Pengiriman Naskah Perbaikan (Koreksi Sidang) - Iterasi #${revisionRound}`;
    h3Color = rgb(0.65, 0.25, 0.05);
  }

  page.drawText(h1, {
    x: (pageWidth - bold.widthOfTextAtSize(h1, 11)) / 2,
    y: labelTopY - 22,
    font: bold,
    size: 11,
    color: black,
  });
  page.drawText(h2, {
    x: (pageWidth - bold.widthOfTextAtSize(h2, 11)) / 2,
    y: labelTopY - 36,
    font: bold,
    size: 11,
    color: black,
  });
  page.drawText(h3, {
    x: (pageWidth - bold.widthOfTextAtSize(h3, 10)) / 2,
    y: labelTopY - 54,
    font: bold,
    size: 10,
    color: h3Color,
  });

  // Garis bawah header label
  let curY = labelTopY - 66;
  page.drawLine({
    start: { x: margin, y: curY },
    end: { x: margin + labelWidth, y: curY },
    thickness: 1.5,
    color: black,
  });

  // Extract real data
  const meta = reg.foreign_metadata || {};
  const publisher = reg.publisher || {};
  const regNo = reg.registration_no || 'Belum bernomor (draf)';
  const namaMushaf = reg.title || meta.nama_mushaf || meta.judul_mushaf || "Mushaf Al-Qur'an Standar Indonesia";
  const publisherName = publisher.legal_name || publisher.brand_name || publisher.name || meta.nama_penerbit || meta.nama_pemohon || 'Penerbit Terdaftar';
  // Alamat tujuan boleh diisi manual oleh petugas saat profil penerbit belum lengkap;
  // nilai itu hanya dipakai untuk label ini dan tidak mengubah data penerbit.
  const addressOverride = typeof options.publisherAddress === 'string' ? options.publisherAddress.trim() : '';
  const rawPublisherAddress = addressOverride || publisher.address || publisher.legal_address || meta.alamat_penerbit || meta.alamat || '';
  const publisherAddress = rawPublisherAddress || '[ALAMAT PENERBIT BELUM TERDATA - ISI MANUAL]';
  const pjNama = meta.penanggung_jawab_produk || meta.nama_pj || meta.contact_person || publisher.legal_name || 'Penanggung Jawab Produk';
  const pjWa = meta.penanggung_jawab_wa || meta.no_telp || meta.no_wa || meta.telepon || publisher.phone || publisher.contact_phone || '-';
  const volumeCount = reg.physical_master_intake?.volume_count || reg.physical_volume_count || (reg.physical_master?.volume_count) || 30;
  const jenisMushaf = reg.fee_sla_snapshot?.layanan_display || reg.service_type?.name || meta.jenis_mushaf || "Mushaf Al-Qur'an Standar Usmani";
  const kategori = reg.service_type?.category?.name || meta.kategori_pendaftaran || reg.registration_category || 'Tanda Tashih Baru';

  // Arah kiriman mengikuti varian: naskah perbaikan/dumi dipulangkan LPMQ -> penerbit,
  // pendaftaran perdana dikirim penerbit -> LPMQ. Label yang terbalik membuat paket salah alamat.
  const lpmqParty = {
    lines: [
      { text: "Lajnah Pentashihan Mushaf Al-Qur'an Kementerian Agama Republik Indonesia", bold: true },
      { text: 'Layanan Permohonan Tanda Tashih' },
      { text: "Gedung Bayt Al-Qur'an & Museum Istiqlal Jalan Raya TMII Pintu I Jakarta Timur 13560" },
      { text: 'Telp: (021) 8416468 - 8416466' },
    ],
  };
  const publisherParty = {
    lines: [
      { text: safeText(publisherName, bold).toUpperCase(), bold: true },
      { text: safeText(publisherAddress, font) },
      { text: `U.p. ${safeText(pjNama, font)}` },
      { text: `Telp/WA: ${safeText(pjWa, font)}` },
    ],
  };
  // toPublisher=false: penerbit mengirim naskah perbaikan/dumi ke LPMQ; default staf memulangkannya ke penerbit.
  const isOutgoingToPublisher = (isDummy || isRevision) && options.toPublisher !== false;
  const recipientParty = isOutgoingToPublisher ? publisherParty : lpmqParty;
  const senderParty = isOutgoingToPublisher ? lpmqParty : publisherParty;

  const col1W = 100;
  const col2W = labelWidth - col1W;
  const textMaxW = col2W - 24;
  const lineGap = 14;
  // Tinggi baris mengikuti jumlah baris teks (minimal tinggi lama), jadi isi tidak keluar kotak.
  const rowHeightFor = (lineCount, minH) => Math.max(minH, 18 + lineCount * lineGap + 6);
  const layoutParty = (party) => party.lines.flatMap((line) => {
    const f = line.bold ? bold : font;
    const size = line.bold ? 8.5 : 8;
    return wrapText(line.text, f, size, textMaxW).map((text) => ({ text, f, size }));
  });

  const drawPartyLines = (lines, xText, startY) => {
    let y = startY;
    for (const line of lines) {
      page.drawText(line.text, { x: xText, y, font: line.f, size: line.size, color: black });
      y -= lineGap;
    }
  };

  const recipientLines = layoutParty(recipientParty);
  const senderLines = layoutParty(senderParty);

  // Row 1: Penerima (Height ~ 85)
  const row1H = rowHeightFor(recipientLines.length, 85);
  const row1Y = curY - row1H;
  page.drawRectangle({
    x: margin,
    y: row1Y,
    width: col1W,
    height: row1H,
    color: headerBg,
    borderColor: black,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin + col1W,
    y: row1Y,
    width: col2W,
    height: row1H,
    color: rgb(1, 1, 1),
    borderColor: black,
    borderWidth: 1,
  });
  page.drawText('Penerima', { x: margin + 12, y: curY - 20, font: bold, size: 9, color: black });

  drawPartyLines(recipientLines, margin + col1W + 12, curY - 18);

  curY = row1Y;

  // Row 2: Pengirim (Height ~ 75)
  const row2H = rowHeightFor(senderLines.length, 75);
  const row2Y = curY - row2H;
  page.drawRectangle({
    x: margin,
    y: row2Y,
    width: col1W,
    height: row2H,
    color: headerBg,
    borderColor: black,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin + col1W,
    y: row2Y,
    width: col2W,
    height: row2H,
    color: rgb(1, 1, 1),
    borderColor: black,
    borderWidth: 1,
  });
  page.drawText('Pengirim', { x: margin + 12, y: curY - 20, font: bold, size: 9, color: black });

  drawPartyLines(senderLines, margin + col1W + 12, curY - 18);

  curY = row2Y;

  let itemTitle = "Mushaf Al-Qur'an";
  let itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}`;
  let volumeDesc = `Jumlah: ${volumeCount} Jilid / Juz (Master Naskah Fisik A4 per juz)`;
  let footerNotice = '* Tempelkan label ini secara jelas pada bagian luar kardus atau paket pengiriman fisik naskah.';

  if (isExemplar) {
    itemTitle = "Mushaf Al-Qur'an Hasil Cetak (Eksemplar Dokumentasi)";
    volumeDesc = 'Jumlah: 5 Eksemplar Mushaf Hasil Cetak';
    footerNotice = '* Tempelkan label ini pada paket 5 eksemplar hasil cetak yang dikirim penerbit ke LPMQ.';
  } else if (isDummy) {
    itemTitle = "Naskah Dumi Cetak Akhir (Model / Mock-up Mushaf)";
    itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}  |  Tahap: Dumi Final (Iterasi #${revisionRound})`;
    volumeDesc = `Jumlah: ${volumeCount || 1} Eksemplar Dumi Lengkap (Sesuai Ketentuan Sidang Tashih)`;
    footerNotice = isOutgoingToPublisher
      ? '* Tempelkan label ini pada paket naskah dumi yang dikembalikan LPMQ kepada penerbit.'
      : '* Tempelkan label ini pada paket naskah dumi yang dikirim penerbit ke LPMQ.';
  } else if (isRevision) {
    itemTitle = "Naskah Fisik Perbaikan (Koreksi Lafazh, Rasm & Tanda Baca)";
    itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}  |  Perbaikan Ke-${revisionRound}`;
    volumeDesc = `Jumlah: ${volumeCount} Jilid / Juz (Naskah Perbaikan Dilengkapi Lembar Koreksi)`;
    footerNotice = isOutgoingToPublisher
      ? '* Tempelkan label ini pada paket naskah perbaikan yang dikembalikan LPMQ kepada penerbit.'
      : '* Tempelkan label ini pada paket naskah perbaikan yang dikirim penerbit ke LPMQ.';
  }

  const detailLines = [
    ...wrapText(itemTitle, bold, 8.5, textMaxW).map((text) => ({ text, f: bold, size: 8.5, color: black })),
    ...wrapText(itemSubTitle, bold, 8.5, textMaxW).map((text) => ({ text, f: bold, size: 8.5, color: black })),
    ...wrapText(`Nama mushaf: ${safeText(namaMushaf, font)}`, font, 8, textMaxW).map((text) => ({ text, f: font, size: 8, color: black })),
    ...wrapText(volumeDesc, bold, 8.5, textMaxW).map((text) => ({ text, f: bold, size: 8.5, color: h3Color })),
  ];
  // Row 3: Detail Barang (Height ~ 120)
  const row3H = Math.max(120, 18 + detailLines.length * 16 + 6);
  const row3Y = curY - row3H;
  page.drawRectangle({
    x: margin,
    y: row3Y,
    width: col1W,
    height: row3H,
    color: headerBg,
    borderColor: black,
    borderWidth: 1,
  });
  page.drawRectangle({
    x: margin + col1W,
    y: row3Y,
    width: col2W,
    height: row3H,
    color: rgb(1, 1, 1),
    borderColor: black,
    borderWidth: 1,
  });
  page.drawText('Detail barang', { x: margin + 12, y: curY - 20, font: bold, size: 9, color: black });

  let textY = curY - 18;
  for (const line of detailLines) {
    page.drawText(line.text, { x: margin + col1W + 12, y: textY, font: line.f, size: line.size, color: line.color });
    textY -= 16;
  }

  // Kotak luar label (hanya garis) digambar setelah tinggi semua baris diketahui.
  const labelBottomY = row3Y - 34;
  page.drawRectangle({
    x: margin,
    y: labelBottomY,
    width: labelWidth,
    height: labelTopY - labelBottomY,
    borderWidth: 2,
    borderColor: black,
  });

  // Footer inside box
  const boxFooterY = labelBottomY + 12;
  page.drawText(footerNotice, {
    x: margin + 12,
    y: boxFooterY,
    font: italic,
    size: 7,
    color: rgb(0.3, 0.3, 0.3),
  });
  page.drawText('LPMQ Kemenag RI', {
    x: margin + labelWidth - 95,
    y: boxFooterY,
    font: bold,
    size: 7.5,
    color: black,
  });

  // Cutting guide below box
  const cutY = labelBottomY - 25;
  page.drawLine({
    start: { x: margin, y: cutY },
    end: { x: margin + labelWidth, y: cutY },
    thickness: 1,
    color: rgb(0.5, 0.5, 0.5),
  });
  page.drawText('--- Gunting / potong pada garis panduan ini sebelum ditempelkan pada paket pengiriman fisik ---', {
    x: (pageWidth - italic.widthOfTextAtSize('--- Gunting / potong pada garis panduan ini sebelum ditempelkan pada paket pengiriman fisik ---', 7.5)) / 2,
    y: cutY - 14,
    font: italic,
    size: 7.5,
    color: rgb(0.4, 0.4, 0.4),
  });

  return Buffer.from(await pdf.save());
}

