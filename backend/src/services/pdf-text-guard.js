// Pengaman global untuk semua surat PDF (pdf-lib).
// Setiap drawText satu baris yang akan melewati batas kanan kertas otomatis
// diperkecil ukurannya (maks. sampai 75%), lalu dipotong dengan "..." bila
// masih terlalu panjang. Dengan begitu tidak ada tulisan yang keluar kertas,
// walaupun datanya (nama, judul, catatan) jauh lebih panjang dari perkiraan.
// Paragraf panjang tetap sebaiknya dibungkus dengan wrapText di tiap surat.
import { PDFPage } from 'pdf-lib';

const SAFE_EDGE = 28; // jarak minimum (pt) dari tepi kanan kertas
const MIN_SCALE = 0.75;

if (!PDFPage.prototype.__lpmqTextGuard) {
  const original = PDFPage.prototype.drawText;

  PDFPage.prototype.drawText = function guardedDrawText(text, options = {}) {
    const font = options.font;
    if (!font || typeof text !== 'string' || text.includes('\n') || options.rotate || options.maxWidth) {
      return original.call(this, text, options);
    }
    const size = options.size ?? 24;
    const pageW = this.getWidth();
    let width = font.widthOfTextAtSize(text, size);
    let x = options.x ?? 0;
    // Teks rata tengah yang terlalu lebar akan mendapat x negatif: tarik ke margin kiri.
    if (x < SAFE_EDGE && x + width > SAFE_EDGE) {
      const centered = Math.abs(x + width / 2 - pageW / 2) < 2;
      x = SAFE_EDGE;
      options = { ...options, x };
      if (centered && width > pageW - 2 * SAFE_EDGE) options.__recenter = true;
    }
    const available = pageW - SAFE_EDGE - x;
    if (available <= 0) return original.call(this, text, options);
    if (width <= available) return original.call(this, text, options);

    let fitSize = Math.max(size * MIN_SCALE, size * (available / width));
    let fitText = text;
    width = font.widthOfTextAtSize(fitText, fitSize);
    if (width > available) {
      while (fitText.length > 1 && font.widthOfTextAtSize(`${fitText}...`, fitSize) > available) {
        fitText = fitText.slice(0, -1);
      }
      fitText = `${fitText.trimEnd()}...`;
    }
    const { __recenter, ...rest } = options;
    if (__recenter) rest.x = (pageW - font.widthOfTextAtSize(fitText, fitSize)) / 2;
    return original.call(this, fitText, { ...rest, size: fitSize });
  };

  PDFPage.prototype.__lpmqTextGuard = true;
}
