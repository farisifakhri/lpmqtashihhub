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
