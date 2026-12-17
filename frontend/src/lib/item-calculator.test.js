import { describe, expect, it } from 'vitest';
import { normalizeLegacyToItemCodes } from './item-calculator';

describe('normalizeLegacyToItemCodes tanpa tebakan kata kunci', () => {
  it('tanpa Data Induk tidak ada kode yang ditebak (termasuk JUZ30 bawaan)', () => {
    expect(normalizeLegacyToItemCodes(["1. Al-Qur'an 30 Juz", '3. Tajwid Warna'])).toEqual([]);
  });

  it('pilihan yang tidak ada / tidak aktif di Data Induk dibuang, bukan ditebak', () => {
    const masterItems = [
      { id: 'u1', code: 'MUSHAF_TAFSIR', name: "Mushaf Al-Qur'an dan Tafsirnya", group_number: 1, status: 'ACTIVE' },
      { id: 'u2', code: 'TERJEMAH', name: 'Terjemah', group_number: 3, status: 'INACTIVE' },
    ];
    expect(normalizeLegacyToItemCodes(["1. Mushaf Al-Qur'an dan Tafsirnya", '3. Terjemah', '3. Tajwid Warna'], { masterItems }))
      .toEqual(['MUSHAF_TAFSIR']);
  });

  it('label memakai nomor kelompok Data Induk saat nama sama di dua kelompok', () => {
    const masterItems = [
      { id: 'a1', code: 'AUDIO_DASAR', name: 'Audio', group_number: 1 },
      { id: 'a2', code: 'AUDIO_MEDIA', name: 'Audio', group_number: 2 },
    ];
    expect(normalizeLegacyToItemCodes(['2. Audio'], { masterItems })).toEqual(['AUDIO_MEDIA']);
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

describe('kalkulator layar = kalkulator server (parameter Data Induk)', async () => {
  const front = await import('./item-calculator');
  const back = await import('../../../backend/src/utils/item-calculator.js');
  const master = [
    { code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR', fee_per_unit: 1250000, unit_fee_rate: 1, duration_initial: 20, duration_revision: 8, duration_dummy: 4 },
    { code: 'MUSHAF_SAKU', name: 'Mushaf Saku', group_number: 1, role: 'DASAR', fee_per_unit: 750000, unit_fee_rate: 1, duration_initial: 10, duration_revision: 5, duration_dummy: 2 },
    { code: 'TERJEMAH', name: 'Terjemah', group_number: 3, role: 'TAMBAHAN', fee_per_unit: 600000, unit_fee_rate: 1, duration_initial: 8, duration_revision: 5, duration_dummy: 4 },
    { code: 'ASBABUN_NUZUL', name: 'Asbabun Nuzul', group_number: 3, role: 'TAMBAHAN', fee_per_unit: 400000, unit_fee_rate: 2, duration_initial: 6, duration_revision: 3, duration_dummy: 2 },
    { code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR', fee_per_unit: 0, unit_fee_rate: 1, duration_initial: 1, duration_revision: 1, duration_dummy: 1, service_kind: 'CETAK' },
  ];
  const pick = (r) => ({
    dasar_code: r.dasar_code, fee: r.fee, unit_fee: r.unit_fee, sla_initial: r.sla_initial,
    sla_revision: r.sla_revision, sla_dummy: r.sla_dummy, layanan_display: r.layanan_display, items: r.items,
  });
  const cases = [
    [['JUZ30', 'TERJEMAH'], {}],
    [['MUSHAF_SAKU', 'ASBABUN_NUZUL', 'CETAK'], { variantCount: 3 }],
    [['CETAK', 'MUSHAF_SAKU', 'TERJEMAH', 'ASBABUN_NUZUL'], { isExtensionOrTambahOplah: true }],
  ];

  it.each(cases)('kode %j menghasilkan angka yang sama', (codes, options) => {
    const opts = { ...options, masterItems: master };
    expect(pick(front.calculateItemTarifAndSla(codes, opts))).toEqual(pick(back.calculateItemTarifAndSla(codes, opts)));
  });

  it('item baru dari admin dihitung dengan tarif & HK dari parameternya (bukan 30 Juz)', () => {
    const calc = front.calculateItemTarifAndSla(['MUSHAF_SAKU', 'ASBABUN_NUZUL', 'CETAK'], { masterItems: master });
    expect(calc.dasar_code).toBe('MUSHAF_SAKU');
    expect(calc.fee).toBe(750000 + 800000);
    expect(calc.sla_initial).toBe(16);
    expect(calc.layanan_display).toBe('Mushaf Saku (+ Asbabun Nuzul)');
  });
});

describe('normalizeLegacyToItemCodes mengikuti kelompok Data Induk', () => {
  const master = [
    { id: 'u-juz', code: 'JUZ30', name: "Al-Qur'an 30 Juz", group_number: 1, role: 'DASAR' },
    { id: 'u-saku', code: 'MUSHAF_SAKU', name: 'Mushaf Saku', group_number: 1, role: 'DASAR' },
    { id: 'u-cetak', code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR' },
    { id: 'u-asb', code: 'ASBABUN_NUZUL', name: 'Asbabun Nuzul', group_number: 3, role: 'TAMBAHAN' },
  ];

  it('item baru dari admin dipakai apa adanya sebagai jenis naskah, media tidak dianggap jenis naskah', () => {
    const codes = normalizeLegacyToItemCodes(['1. Mushaf Saku', '3. Asbabun Nuzul', '2. Cetak'], { masterItems: master });
    expect(codes).toEqual(expect.arrayContaining(['MUSHAF_SAKU', 'ASBABUN_NUZUL', 'CETAK']));
    expect(codes).not.toContain('JUZ30');
  });
});

describe('normalizeLegacyToItemCodes dengan Data Induk', () => {
  it('jenis naskah bernama "...dan Tafsirnya" tidak menambah kode TAFSIR yang tidak dipilih', () => {
    const master = [
      { id: 'u1', code: 'MUSHAF_TAFSIR', name: "Mushaf Al-Qur'an dan Tafsirnya", group_number: 1, role: 'DASAR' },
      { id: 'u2', code: 'CETAK', name: 'Cetak', group_number: 2, role: 'DASAR' },
    ];
    const codes = normalizeLegacyToItemCodes(["1. Mushaf Al-Qur'an dan Tafsirnya", '2. Cetak'], { masterItems: master });
    expect(codes.sort()).toEqual(['CETAK', 'MUSHAF_TAFSIR']);
  });
});
