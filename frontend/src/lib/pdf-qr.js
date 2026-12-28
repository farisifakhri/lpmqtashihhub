// Membaca QR verifikasi STT dan merender pratinjau PDF di browser (issue log #40).
// Build legacy: build standar pdfjs v6 memakai Uint8Array#toHex (Chrome 140+/Safari 18.2+); legacy menyertakan polyfill.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import workerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import jsQR from 'jsqr';
import { sttTokenFromText } from './stt-token';
import { linesFromItems, diffBlocks } from './letter-diff';
import { isLabelPage } from './stt-label';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

// Di pdfjs v6 destroy() hanya ada pada loading task, bukan pada dokumen.
const withPdf = async (bytes, use) => {
  const task = pdfjs.getDocument({ data: bytes });
  try {
    return await use(await task.promise);
  } finally {
    task.destroy();
  }
};

const renderPage = async (pdf, pageNo, scale) => {
  const page = await pdf.getPage(pageNo);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  return canvas;
};

const pageNumbers = (pdf, maxPages) => Array.from({ length: Math.min(pdf.numPages, maxPages) }, (_, index) => index + 1);

const readQr = (canvas) => {
  const image = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  return jsQR(image.data, canvas.width, canvas.height)?.data || null;
};

// shortcut: hanya 5 halaman pertama dan skala 2/3; naikkan bila hasil pindai buram sering gagal terbaca.
export const findSttTokenInPdf = (bytes, { maxPages = 5, scales = [2, 3] } = {}) => withPdf(bytes, async (pdf) => {
  for (const pageNo of pageNumbers(pdf, maxPages)) {
    for (const scale of scales) {
      const token = sttTokenFromText(readQr(await renderPage(pdf, pageNo, scale)));
      if (token) return token;
    }
  }
  return null;
});

/** Isi QR, teks, dan gambar tiap halaman label tashih; null bila PDF ini bukan label. */
export const readLabelPages = (bytes, { heights = [400, 700] } = {}) => withPdf(bytes, async (pdf) => {
  const pages = [];
  for (const pageNo of pageNumbers(pdf, pdf.numPages)) {
    const page = await pdf.getPage(pageNo);
    const { width, height } = page.getViewport({ scale: 1 });
    const lines = linesFromItems((await page.getTextContent()).items);
    if (!isLabelPage({ width, height, lines })) return null;
    let canvas;
    let qr = null;
    // Dirender ke tinggi tetap (bukan skala) karena label bisa sekecil 22 mm atau sudah diperbesar.
    for (const target of heights) {
      canvas = await renderPage(pdf, pageNo, target / height);
      qr = readQr(canvas);
      if (qr) break;
    }
    pages.push({ qr, lines, image: canvas.toDataURL('image/png') });
  }
  return pages;
});

// Pratinjau berupa gambar agar tetap tampil di peramban ponsel yang tidak dapat menampilkan PDF di dalam iframe.
export const renderPdfPreview = (bytes, { maxPages = 5, scale = 1.5 } = {}) => withPdf(bytes, async (pdf) => {
  const pages = [];
  for (const pageNo of pageNumbers(pdf, maxPages)) pages.push((await renderPage(pdf, pageNo, scale)).toDataURL('image/png'));
  return pages;
});

/** Seluruh baris teks PDF (lintas halaman) untuk dibandingkan dengan surat asli. */
export const extractPdfLines = (bytes, { maxPages = 20 } = {}) => withPdf(bytes, async (pdf) => {
  const lines = [];
  for (const pageNo of pageNumbers(pdf, maxPages)) {
    lines.push(...linesFromItems((await (await pdf.getPage(pageNo)).getTextContent()).items));
  }
  return lines;
});

const pixelsOf = (canvas, width, height) => canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, width, height).data;

/**
 * Merender surat asli dan unggahan per halaman, lalu menandai area berbeda (merah) pada halaman unggahan.
 * Halaman unggahan diskalakan ke lebar surat asli agar ukuran kertas berbeda tetap sebanding.
 */
// shortcut: hanya 5 halaman pertama dan bagian yang tumpang tindih; surat LPMQ umumnya 1–2 halaman.
export const comparePdfVisual = (originalBytes, uploadedBytes, { maxPages = 5, scale = 1.5, block = 8 } = {}) =>
  withPdf(originalBytes, (original) => withPdf(uploadedBytes, async (uploaded) => {
    const pages = [];
    let changedBlocks = 0;
    let totalBlocks = 0;
    for (const pageNo of pageNumbers(uploaded, maxPages)) {
      if (pageNo > original.numPages) {
        pages.push({ uploaded: (await renderPage(uploaded, pageNo, scale)).toDataURL('image/png'), original: null, changed: true });
        continue;
      }
      const originalCanvas = await renderPage(original, pageNo, scale);
      // Skala dari ukuran halaman (bukan kanvas yang sudah dibulatkan) agar halaman sama ukuran dirender identik.
      const widthOf = async (pdf) => (await pdf.getPage(pageNo)).getViewport({ scale: 1 }).width;
      const uploadedCanvas = await renderPage(uploaded, pageNo, scale * ((await widthOf(original)) / (await widthOf(uploaded))));
      const width = Math.min(originalCanvas.width, uploadedCanvas.width);
      const height = Math.min(originalCanvas.height, uploadedCanvas.height);
      const { changed, total } = diffBlocks(pixelsOf(originalCanvas, width, height), pixelsOf(uploadedCanvas, width, height), width, height, block);
      const ctx = uploadedCanvas.getContext('2d');
      ctx.fillStyle = 'rgba(220, 38, 38, 0.35)';
      changed.forEach(([x, y]) => ctx.fillRect(x, y, block, block));
      changedBlocks += changed.length;
      totalBlocks += total;
      pages.push({ uploaded: uploadedCanvas.toDataURL('image/png'), original: originalCanvas.toDataURL('image/png'), changed: changed.length > 0 });
    }
    return {
      pages,
      visualRatio: totalBlocks ? changedBlocks / totalBlocks : 0,
      pageCountDiffers: original.numPages !== uploaded.numPages,
    };
  }));
