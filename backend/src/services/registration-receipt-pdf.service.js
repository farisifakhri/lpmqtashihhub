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

  const meta = reg.foreign_metadata || {};
  const publisherName = reg.publisher?.legal_name || reg.publisher?.name || 'PT. CORDOBA INTERNASIONAL INDONESIA';
  const publisherId = reg.publisher?.id ? String(reg.publisher.id).slice(0, 8) : '2019116';
  // Draf belum bernomor: nomor registrasi baru terbit saat pengajuan dikirim.
  const regNo = reg.registration_no || 'Belum bernomor (draf)';
  const regKey = (reg.registration_no || String(reg.id || 'dok')).replace(/[^a-zA-Z0-9]/g, '') || 'dok';
  const pjNama = meta.penanggung_jawab_produk || reg.publisher?.name || 'Usman el-Qurthuby';

  const manuscripts = Array.isArray(reg.manuscripts) ? reg.manuscripts : [];
  let title = reg.title || "Al-Qur'an Tajwid Praktis";
  let sizeStr = '';
  let oplahStr = '';
  let jenisNaskahStr = '';

  if (manuscripts.length > 0) {
    if (manuscripts.length === 1) {
      title = manuscripts[0].title || title;
    } else {
      title = `${title} (${manuscripts.length} naskah)`;
    }

    const allVariants = manuscripts.flatMap((m) => m.variants || []);
    if (allVariants.length > 0) {
      sizeStr = [...new Set(allVariants.map((v) => v.ukuran))].join(', ');
      const totalOplah = allVariants.reduce((sum, v) => sum + Number(v.oplah || 0), 0);
      oplahStr = Number(totalOplah).toLocaleString('id-ID');
    }

    const allItemNames = [
      ...new Set(
        manuscripts.flatMap((m) => (m.items || []).map((mi) => mi.item?.name || mi.item_id).filter(Boolean))
      ),
    ];
    if (allItemNames.length > 0) {
      jenisNaskahStr = allItemNames.map((name, i) => `${i + 1}. ${name}`).join(', ');
    }
  }

  // Fallbacks untuk registrasi lama / parsial
  if (!sizeStr) {
    const sizes = meta.sizes || [];
    sizeStr = sizes.length > 0 ? (sizes[0].ukuran || '21,0 x 29,7') : (meta.ukuran || '21,0 x 29,7');
  }
  if (!oplahStr) {
    const sizes = meta.sizes || [];
    const oplahNum = sizes.length > 0 ? (sizes[0].oplah || 10000) : (meta.oplah || 10000);
    oplahStr = Number(oplahNum).toLocaleString('id-ID');
  }
  if (!jenisNaskahStr) {
    const jenisNaskahRaw = meta.jenis_naskah;
    jenisNaskahStr = Array.isArray(jenisNaskahRaw)
      ? jenisNaskahRaw.map((j, i) => `${i + 1}. ${String(j).replace(/^[123]\.\s*/, '')}`).join(', ')
      : (jenisNaskahRaw || "1. Al-Qur'an 30 Juz, 2. Audio/Visual, 3. Kode Tajwid, 3. Tajwid Warna, 3. Waqaf Ibtida'");
  }

  const jenisMushaf = meta.jenis_mushaf || 'Mushaf Standar Usmani';
  const percetakan = meta.nama_percetakan || 'PT. Gramedia Printing';
  const deskripsi = meta.deskripsi_mushaf || reg.description || "Al-Qur'an mushaf dengan panduan waqaf ibtida-jeda, panduan kode tajwid praktis disertai pembahasan materi tajwid praktis.";

  const categoryLabel = reg.registration_category === 'EXTENSION'
    ? 'Perpanjangan Surat Tanda Tashih'
    : reg.registration_category === 'FOREIGN_MANUSCRIPT'
    ? 'Tanda tashih mushaf luar negeri'
    : 'Tanda tashih mushaf baru';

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

  y = drawColonRow(page1, y, 'Nama Penerbit', publisherName, 190);
  y = drawColonRow(page1, y, 'ID Penerbit', publisherId, 190);
  y = drawColonRow(page1, y, 'Nama Produk/Mushaf', title, 190);
  y = drawColonRow(page1, y, 'Nama Penanggung Jawab Produk/Mushaf', pjNama, 190);
  y = drawColonRow(page1, y, 'Ukuran', sizeStr, 190);
  y = drawColonRow(page1, y, 'Oplah', oplahStr, 190);
  y = drawColonRow(page1, y, 'Jenis Naskah', jenisNaskahStr, 190);
  y = drawColonRow(page1, y, 'Jenis Mushaf', jenisMushaf, 190);
  y = drawColonRow(page1, y, 'Nama Percetakan', percetakan, 190);
  y = drawColonRow(page1, y, 'Deskripsi Mushaf', deskripsi, 190);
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

  const materiTambahanStr = Array.isArray(meta.materi_tambahan) && meta.materi_tambahan.length > 0
    ? meta.materi_tambahan.join(', ')
    : '-';
  y = drawColonRow(page1, y, 'Materi tambahan pada mushaf', materiTambahanStr, 190);
  y = drawColonRow(page1, y, 'Penanggung Jawab materi tambahan', meta.penanggung_jawab_materi || '-', 190);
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

  const baseUrl = 'https://tashih.kemenag.go.id/uploads/proses_pentashihan';
  y = drawColonRow(page1, y, 'Surat Permohonan Tanda tashih mushaf baru *', `${baseUrl}/permohonan-${regKey}.pdf`, 190);
  y = drawColonRow(page1, y, 'Gambar cover mushaf *', `${baseUrl}/cover-${regKey}.jpg`, 190);
  y = drawColonRow(page1, y, 'Gambar dokumen naskah *', `${baseUrl}/naskah-${regKey}.jpg`, 190);
  y = drawColonRow(page1, y, 'Apakah Sudah dilakukan Tashih Internal? *', 'Sudah', 190);
  y = drawColonRow(page1, y, 'Bukti Tashih Internal', `${baseUrl}/tashih-internal-${regKey}.pdf`, 190);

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
  const labelHeight = 380;
  const labelBottomY = labelTopY - labelHeight; // 412

  const black = rgb(0.1, 0.1, 0.1);
  const headerBg = rgb(0.96, 0.97, 0.98);

  // Outer border box (label container)
  page.drawRectangle({
    x: margin,
    y: labelBottomY,
    width: labelWidth,
    height: labelHeight,
    borderWidth: 2,
    borderColor: black,
    color: rgb(1, 1, 1),
  });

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
  const isDummy = rawVariant === 'dumi' || rawVariant === 'dummy' || rawVariant === 'naskah_dumi';
  const isRevision = rawVariant === 'perbaikan' || rawVariant === 'revision' || rawVariant === 'naskah_perbaikan' || (!isDummy && rawVariant !== 'perdana' && (reg.status === 'REVISION_REQUIRED' || (reg.revision_round && reg.revision_round > 0)));
  const revisionRound = options.revisionRound || reg.revision_round || (isRevision || isDummy ? 1 : 0);

  let h3 = "Pengiriman Berkas Pendaftaran Mushaf Al-Qur'an";
  let h3Color = rgb(0.08, 0.38, 0.28);
  if (isDummy) {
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
      { text: safeText(publisherName, bold).toUpperCase().slice(0, 55), bold: true },
      { text: safeText(publisherAddress, font).slice(0, 75) },
      { text: `U.p. ${safeText(pjNama, font)}  |  Telp/WA: ${safeText(pjWa, font)}`.slice(0, 70) },
    ],
  };
  const isOutgoingToPublisher = isDummy || isRevision;
  const recipientParty = isOutgoingToPublisher ? publisherParty : lpmqParty;
  const senderParty = isOutgoingToPublisher ? lpmqParty : publisherParty;

  const drawPartyLines = (party, xText, startY) => {
    let y = startY;
    for (const line of party.lines) {
      page.drawText(line.text, { x: xText, y, font: line.bold ? bold : font, size: line.bold ? 8.5 : 8, color: black });
      y -= 14;
    }
  };

  const col1W = 100;
  const col2W = labelWidth - col1W;

  // Row 1: Penerima (Height ~ 85)
  const row1H = 85;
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

  drawPartyLines(recipientParty, margin + col1W + 12, curY - 18);

  curY = row1Y;

  // Row 2: Pengirim (Height ~ 75)
  const row2H = 75;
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

  drawPartyLines(senderParty, margin + col1W + 12, curY - 18);

  curY = row2Y;

  // Row 3: Detail Barang (Height ~ 120)
  const row3H = 120;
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

  let itemTitle = "Mushaf Al-Qur'an";
  let itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}`;
  let volumeDesc = `Jumlah: ${volumeCount} Jilid / Juz (Master Naskah Fisik A4 per juz)`;
  let footerNotice = '* Tempelkan label ini secara jelas pada bagian luar kardus atau paket pengiriman fisik naskah.';

  if (isDummy) {
    itemTitle = "Naskah Dumi Cetak Akhir (Model / Mock-up Mushaf)";
    itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}  |  Tahap: Dumi Final (Iterasi #${revisionRound})`;
    volumeDesc = `Jumlah: ${volumeCount || 1} Eksemplar Dumi Lengkap (Sesuai Ketentuan Sidang Tashih)`;
    footerNotice = '* Tempelkan label ini pada paket naskah dumi yang dikembalikan LPMQ kepada penerbit.';
  } else if (isRevision) {
    itemTitle = "Naskah Fisik Perbaikan (Koreksi Lafazh, Rasm & Tanda Baca)";
    itemSubTitle = `No. Pendaftaran: ${safeText(regNo, bold)}  |  Perbaikan Ke-${revisionRound}`;
    volumeDesc = `Jumlah: ${volumeCount} Jilid / Juz (Naskah Perbaikan Dilengkapi Lembar Koreksi)`;
    footerNotice = '* Tempelkan label ini pada paket naskah perbaikan yang dikembalikan LPMQ kepada penerbit.';
  }

  let textY = curY - 18;
  page.drawText(itemTitle, { x: margin + col1W + 12, y: textY, font: bold, size: 8.5, color: black });
  textY -= 16;
  page.drawText(itemSubTitle, { x: margin + col1W + 12, y: textY, font: bold, size: 8.5, color: black });
  textY -= 16;
  page.drawText(`Nama mushaf: ${safeText(namaMushaf, font)}`.slice(0, 65), { x: margin + col1W + 12, y: textY, font, size: 8, color: black });
  textY -= 18;
  page.drawText(volumeDesc, { x: margin + col1W + 12, y: textY, font: bold, size: 8.5, color: h3Color });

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

