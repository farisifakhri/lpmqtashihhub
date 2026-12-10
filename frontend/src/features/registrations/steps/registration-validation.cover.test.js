import { describe, it, expect } from 'vitest';
import { validateSelectedFileContent, COVER_IMAGE_MIMES, COVER_IMAGE_EXTENSIONS, COVER_MAX_BYTES } from './registration-validation';

const cover = { allowedExtensions: COVER_IMAGE_EXTENSIONS, allowedMimes: COVER_IMAGE_MIMES, maxBytes: COVER_MAX_BYTES, fieldLabel: 'Gambar Cover / Sampul Mushaf', expectedKind: 'coverImage' };
const ftyp = (brand) => new Uint8Array([0, 0, 0, 0x18, ...'ftyp'.split('').map(c => c.charCodeAt(0)), ...brand.split('').map(c => c.charCodeAt(0)), 0, 0, 0, 0]);
const bmp = () => { const b = new Uint8Array(30); b[0] = 66; b[1] = 77; new DataView(b.buffer).setUint32(2, 30, true); return b; };

describe('validasi cover: semua format gambar, maks 5 MB', () => {
  it.each([
    ['cover.gif', 'image/gif', new TextEncoder().encode('GIF89a......')],
    ['cover.bmp', 'image/bmp', bmp()],
    ['cover.tiff', 'image/tiff', new Uint8Array([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0])],
    ['cover.avif', 'image/avif', ftyp('avif')],
    ['IMG_1.HEIC', '', ftyp('heic')],
    ['cover.png', 'image/png', new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])],
  ])('menerima %s', async (name, type, bytes) => {
    expect(await validateSelectedFileContent(new File([bytes], name, { type }), cover)).toBeNull();
  });

  it('menerima 4,5 MB dan menolak lebih dari 5 MB', async () => {
    const png = (size) => { const b = new Uint8Array(size); b.set([137, 80, 78, 71, 13, 10, 26, 10]); return new File([b], 'c.png', { type: 'image/png' }); };
    expect(await validateSelectedFileContent(png(4.5 * 1024 * 1024), cover)).toBeNull();
    expect(await validateSelectedFileContent(png(COVER_MAX_BYTES + 1), cover)).toMatch(/melebihi batas 5 MB/);
  });

  it('menolak SVG dan berkas bukan gambar yang diberi ekstensi gambar', async () => {
    expect(await validateSelectedFileContent(new File(['<svg onload="x"/>'], 'c.svg', { type: 'image/svg+xml' }), cover)).toMatch(/tidak didukung/);
    expect(await validateSelectedFileContent(new File(['MZ executable'], 'c.gif', { type: 'image/gif' }), cover)).toMatch(/tidak sesuai|bukan gambar/);
  });

  it('isian gambar biasa (bukan cover) tetap hanya PNG/JPEG/WEBP', async () => {
    const gif = new File([new TextEncoder().encode('GIF89a......')], 'logo.gif', { type: 'image/gif' });
    expect(await validateSelectedFileContent(gif, { ...cover, expectedKind: 'image' })).not.toBeNull();
  });
});
