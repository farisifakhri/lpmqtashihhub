import { describe, expect, it } from 'vitest';
import { normalizeLegacyToItemCodes } from './item-calculator';

describe('normalizeLegacyToItemCodes tajwid items', () => {
  it('maps Tajwid Warna to its active item code', () => {
    expect(normalizeLegacyToItemCodes(["1. Al-Qur'an 30 Juz", '3. Tajwid Warna']))
      .toEqual(['JUZ30', 'TAJWID_WARNA']);
  });

  it('maps Kode Tajwid to its active item code', () => {
    expect(normalizeLegacyToItemCodes(["1. Al-Qur'an 30 Juz", '3. Kode Tajwid']))
      .toEqual(['JUZ30', 'TAJWID_KODE']);
  });

  it('keeps the previous combined item code for legacy labels', () => {
    expect(normalizeLegacyToItemCodes(["1. Al-Qur'an 30 Juz", '3. Tajwid Warna / Kode Tajwid']))
      .toEqual(['JUZ30', 'TAJWID']);
  });
});

describe('normalizeLegacyToItemCodes with Data Induk items', () => {
  const masterItems = [
    { id: 'u-juz30', code: 'JUZ30', name: "Al-Qur'an 30 Juz", role: 'DASAR', group_number: 1 },
    { id: 'u-yasin', code: 'YASIN', name: 'Surah Yasin dan Bacaan Tahlil', role: 'DASAR', group_number: 1 },
    { id: 'u-tafsir', code: 'TAFSIR', name: 'Tafsir', role: 'TAMBAHAN', group_number: 3 },
    { id: 'u-baru', code: 'BARU', name: 'Item Baru Super Admin', role: 'DASAR', group_number: 1 },
  ];

  it('does not add JUZ30 when Yasin + Tafsir are chosen', () => {
    expect(normalizeLegacyToItemCodes(['1. Surah Yasin dan Bacaan Tahlil', '3. Tafsir'], { masterItems }))
      .toEqual(['YASIN', 'TAFSIR']);
  });

  it('resolves legacy UUID values to codes without falling back to JUZ30', () => {
    expect(normalizeLegacyToItemCodes(['u-yasin', 'u-tafsir'], { masterItems }))
      .toEqual(['YASIN', 'TAFSIR']);
  });

  it('uses a new DASAR item added by super admin as the only dasar', () => {
    expect(normalizeLegacyToItemCodes(['1. Item Baru Super Admin'], { masterItems }))
      .toEqual(['BARU']);
  });
});
