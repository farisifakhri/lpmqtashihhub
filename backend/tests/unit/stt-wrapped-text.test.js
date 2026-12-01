import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawWrappedText } from '../../src/services/official-document.service.js';

// Font tiruan: setiap karakter selebar 1 pt agar pembungkusan mudah diperkirakan.
const font = { widthOfTextAtSize: (text) => text.length };
const pageRecorder = () => {
  const drawn = [];
  return { drawn, drawText: (text, opts) => drawn.push({ text, y: opts.y }) };
};

test('paragraf panjang dibungkus dan y berikutnya turun sesuai jumlah baris (tidak menimpa baris di bawahnya)', () => {
  const page = pageRecorder();
  const next = drawWrappedText(page, 'satu dua tiga empat lima', { x: 0, y: 100, font, size: 8, width: 10, lineHeight: 11 });
  assert.deepEqual(page.drawn, [
    { text: 'satu dua', y: 100 },
    { text: 'tiga empat', y: 89 }, // tepat 10 pt: masih muat
    { text: 'lima', y: 78 },
  ]);
  assert.equal(next, 67);
});

test('teks pendek tetap satu baris dan huruf non-ASCII tidak dibuang', () => {
  const page = pageRecorder();
  const next = drawWrappedText(page, 'Penerbit Café Müller', { x: 0, y: 50, font, size: 8, width: 100, lineHeight: 11 });
  assert.deepEqual(page.drawn, [{ text: 'Penerbit Café Müller', y: 50 }]);
  assert.equal(next, 39);
});
