import { describe, it, expect } from 'vitest';
import { linesFromItems, diffLines, diffBlocks, compareVerdict } from './letter-diff';

const item = (str, x, y, width = str.length * 5) => ({ str, transform: [1, 0, 0, 1, x, y], width, height: 10 });

describe('linesFromItems', () => {
  it('menyusun baris dari atas ke bawah dan kiri ke kanan', () => {
    const lines = linesFromItems([item('Nomor:', 50, 700), item('Perihal', 50, 680), item('001/LPMQ', 100, 700.8)]);
    expect(lines).toEqual(['Nomor: 001/LPMQ', 'Perihal']);
  });

  it('menyatukan teks yang dipecah per huruf oleh editor PDF', () => {
    const letters = [...'Jakarta'].map((ch, i) => item(ch, 50 + i * 5, 500, 5));
    expect(linesFromItems(letters)).toEqual(['Jakarta']);
  });
});

describe('diffLines', () => {
  it('tidak ada perubahan bila hanya spasi/huruf besar yang berbeda', () => {
    expect(diffLines(['Nomor : 001', 'Perihal'], ['Nomor: 001', 'PERIHAL'])).toEqual([]);
  });

  it('mendeteksi baris yang diubah, dihapus, dan ditambah', () => {
    const original = ['Kepala', 'Biaya Rp 1.000.000', 'Catatan lama', 'Penutup'];
    const uploaded = ['Kepala', 'Biaya Rp 100.000', 'Penutup', 'Baris sisipan'];
    expect(diffLines(original, uploaded)).toEqual([
      { type: 'changed', before: 'Biaya Rp 1.000.000', after: 'Biaya Rp 100.000' },
      { type: 'removed', before: 'Catatan lama' },
      { type: 'added', after: 'Baris sisipan' },
    ]);
  });
});

describe('diffBlocks', () => {
  const blank = (w, h) => new Uint8ClampedArray(w * h * 4).fill(255);

  it('menandai hanya blok yang pikselnya berubah', () => {
    const a = blank(16, 8);
    const b = blank(16, 8);
    for (let x = 9; x < 13; x += 1) b.set([0, 0, 0, 255], (2 * 16 + x) * 4);
    expect(diffBlocks(a, b, 16, 8, 8)).toEqual({ changed: [[8, 0]], total: 2 });
  });

  it('mengabaikan selisih warna kecil (anti-alias)', () => {
    const a = blank(8, 8);
    const b = blank(8, 8).map((v) => v - 20);
    expect(diffBlocks(a, b, 8, 8, 8).changed).toEqual([]);
  });
});

describe('compareVerdict', () => {
  const base = { uploadedLines: ['a'], changes: [], visualRatio: 0, pageCountDiffers: false };
  it.each([
    [base, 'same'],
    [{ ...base, uploadedLines: [] }, 'scan'],
    [{ ...base, changes: [{ type: 'added', after: 'x' }] }, 'changed'],
    [{ ...base, visualRatio: 0.05 }, 'visual'],
    [{ ...base, pageCountDiffers: true }, 'visual'],
  ])('%#', (input, expected) => expect(compareVerdict(input)).toBe(expected));
});
