import { describe, it, expect } from 'vitest';
import { toPegon, toArabicDigits, masehiPegon, hijriPegon } from './pegon';

describe('toPegon', () => {
  it('memakai kamus untuk istilah baku dan aturan huruf untuk kata lain', () => {
    expect(toPegon("Mushaf Al-Qur'an 30 Juz")).toBe('مصحف القران 30 جزء');
    expect(toPegon('Pondok Modern Gontor, Ponorogo')).toBe('ڤوندوك مودرن ڬونتور، ڤونوروڬو');
    expect(toPegon('perluasan')).toBe('ڤرلواسن');
  });

  it('mempertahankan angka dan ukuran', () => {
    expect(toPegon('14,8 x 21 cm')).toBe('14,8 x 21 چ م');
    expect(toArabicDigits(toPegon('14,8 x 21 cm'))).toBe('١٤،٨ x ٢١ چ م');
  });

  it('mengembalikan string kosong untuk isian kosong', () => {
    expect(toPegon('   ')).toBe('');
  });
});

describe('tanggal Pegon', () => {
  it('menulis tanggal Masehi dengan nama bulan Pegon', () => {
    expect(masehiPegon('2026-08-07')).toBe('7 اڬوستوس 2026 م');
  });

  it('menghitung tanggal Hijriah dari tanggal Masehi', () => {
    expect(hijriPegon('2026-08-07')).toBe('24 صفر 1448 ه');
  });

  it('mengabaikan tanggal tidak valid', () => {
    expect(masehiPegon('7/8/2026')).toBe('');
    expect(hijriPegon('')).toBe('');
  });
});
