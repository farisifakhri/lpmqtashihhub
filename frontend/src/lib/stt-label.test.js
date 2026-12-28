import { describe, expect, it } from 'vitest';
import { checkLabel, isLabelPage } from './stt-label';

const TOKEN = 'b3c0c262-d2e5-427b-a8e9-8a330acd3a96';
const STT = { token: TOKEN, codes: ['1l111', 'KODE-2'] };
const link = (host = 'https://tashihv2.lpmqkemenag.id', token = TOKEN) => `${host}/verify-documents/${token}`;
const check = (page) => checkLabel([{ qr: link(), lines: ['1l111'], ...page }], STT);

describe('checkLabel', () => {
  it('cocok bila QR resmi dan kodenya terdaftar', () => {
    expect(check({})).toMatchObject({ verdict: 'same', items: [{ code: '1l111', problem: null }] });
  });

  it.each([
    ['QR ke situs peniru', { qr: link('https://tashihv2-lpmqkemenag.id') }, 'changed'],
    ['QR ke subdomain peniru', { qr: link('https://lpmqkemenag.id.palsu.com') }, 'changed'],
    ['QR berisi token saja', { qr: TOKEN }, 'changed'],
    ['QR milik STT lain', { qr: link(undefined, TOKEN.replace('b3', 'aa')) }, 'changed'],
    ['kode mirip (I besar, bukan l kecil)', { lines: ['1I111'] }, 'changed'],
    ['teks tambahan', { lines: ['1l111', 'ASLI'] }, 'changed'],
    ['QR tidak terbaca', { qr: null }, 'unreadable'],
    ['kode tidak terbaca', { lines: [] }, 'unreadable'],
  ])('%s', (_name, page, verdict) => expect(check(page).verdict).toBe(verdict));

  it('satu label bermasalah menggagalkan seluruh berkas', () => {
    expect(checkLabel([{ qr: link(), lines: ['1l111'] }, { qr: link(), lines: ['PALSU'] }], STT).verdict).toBe('changed');
  });
});

it('label dikenali dari rasio halamannya, juga bila diperbesar; surat A4 bukan label', () => {
  expect(isLabelPage({ width: 62.36, height: 90.71, lines: ['1l111'] })).toBe(true);
  expect(isLabelPage({ width: 420, height: 220, lines: ['1l111'] })).toBe(true);
  expect(isLabelPage({ width: 595.28, height: 841.89, lines: [] })).toBe(false);
  expect(isLabelPage({ width: 220, height: 320, lines: ['a', 'b', 'c'] })).toBe(false);
});
