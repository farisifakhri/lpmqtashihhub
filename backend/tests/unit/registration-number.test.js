import test from 'node:test';
import assert from 'node:assert/strict';
import { generateRegistrationNo } from '../../src/services/registration.service.js';

const txWith = (numbers) => ({
  registration: {
    findMany: async ({ where }) => numbers
      .filter(no => no.startsWith(where.registration_no.startsWith))
      .map(registration_no => ({ registration_no })),
  },
});

test('Nomor registrasi melanjutkan urutan sepanjang tahun, bukan per bulan', async () => {
  const tx = txWith(['REG-202609-0040', 'REG-202611-0016', 'REG-202612-0003']);
  assert.equal(await generateRegistrationNo(tx, new Date('2026-12-09T03:00:00Z')), 'REG-202612-0041');
});

test('Nomor urut kembali ke 0001 setiap 1 Januari menurut WIB', async () => {
  const tx = txWith(['REG-202612-0350']);
  // 31 Des 2026 23.30 WIB masih tahun 2026
  assert.equal(await generateRegistrationNo(tx, new Date('2026-12-31T16:30:00Z')), 'REG-202612-0351');
  // 1 Jan 2027 00.30 WIB (masih 31 Des menurut UTC) sudah tahun baru
  assert.equal(await generateRegistrationNo(tx, new Date('2026-12-31T17:30:00Z')), 'REG-202701-0001');
});

test('Nomor demo/uji dan format lain tidak memengaruhi urutan', async () => {
  const tx = txWith(['REG-DEMO-07-HANDOVER', 'REG-UJI-DIST-01', 'REG-2026-LAMA', 'REG-202602-0005']);
  assert.equal(await generateRegistrationNo(tx, new Date('2026-03-01T01:00:00Z')), 'REG-202603-0006');
});

test('Tahun pertama tanpa nomor sama sekali dimulai dari 0001', async () => {
  assert.equal(await generateRegistrationNo(txWith([]), new Date('2027-05-10T01:00:00Z')), 'REG-202705-0001');
});
