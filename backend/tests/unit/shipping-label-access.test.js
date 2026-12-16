import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { generateShippingLabelPdf } from '../../src/services/registration.service.js';

// Distributor mengunduh label ini saat mengirim naskah perbaikan/dumi kembali ke penerbit.

const REG = {
  id: 'reg-1',
  registration_no: 'REG-2026-0099',
  title: "Mushaf Al-Qur'an Standar Indonesia",
  status: 'REVISION_REQUIRED',
  revision_round: 2,
  publisher_id: 'pub-1',
  publisher: { legal_name: 'PT Percetakan Menara Kudus', address: 'Jl. Menara No. 25, Kudus', phone: '081234567890' },
  service_type: { name: 'Mushaf Standar Usmani', category: { name: 'Tanda Tashih Baru' } },
  physical_master_intake: { volume_count: 30 },
  foreign_metadata: {},
};

const withPrisma = async ({ lastLetter = null, reg = REG, submission = null, masterRequest = null } = {}, fn) => {
  const originals = {
    find: prisma.registration.findUnique,
    update: prisma.registration.update,
    doc: prisma.officialDocument.findFirst,
    submission: prisma.publisherRegistration.findUnique,
    master: prisma.masterMushafRequest.findFirst,
  };
  prisma.registration.findUnique = async () => reg;
  prisma.registration.update = async () => reg;
  prisma.officialDocument.findFirst = async () => lastLetter;
  prisma.publisherRegistration.findUnique = async () => submission;
  prisma.masterMushafRequest.findFirst = async () => masterRequest;
  try {
    return await fn();
  } finally {
    prisma.registration.findUnique = originals.find;
    prisma.registration.update = originals.update;
    prisma.officialDocument.findFirst = originals.doc;
    prisma.publisherRegistration.findUnique = originals.submission;
    prisma.masterMushafRequest.findFirst = originals.master;
  }
};

const REG_TANPA_ALAMAT = { ...REG, publisher: { ...REG.publisher, address: null } };
const PERBAIKAN = { content_snapshot: { revision_kind: 'NASKAH_PERBAIKAN', revision_round: 1 } };

test('profil penerbit kosong: label tetap terbentuk dari alamat pendaftaran penerbit', async () => {
  await withPrisma({ reg: REG_TANPA_ALAMAT, lastLetter: PERBAIKAN, submission: { address: 'Jl. Menara No. 25, Kudus' } }, async () => {
    const { buffer } = await generateShippingLabelPdf('reg-1', { roles: ['DISTRIBUTOR'], publisherId: null }, { variant: 'perbaikan' });
    assert.ok(buffer.length > 1000, 'PDF label harus terbentuk tanpa alamat manual');
  });
});

test('tanpa alamat di data penerbit mana pun, label perbaikan meminta alamat manual', async () => {
  await withPrisma({ reg: REG_TANPA_ALAMAT, lastLetter: PERBAIKAN }, async () => {
    await assert.rejects(
      () => generateShippingLabelPdf('reg-1', { roles: ['DISTRIBUTOR'], publisherId: null }, { variant: 'perbaikan' }),
      (error) => error.statusCode === 422 && error.code === 'PUBLISHER_ADDRESS_REQUIRED',
    );
  });
});

test('distributor boleh mengunduh label pengiriman naskah perbaikan', async () => {
  await withPrisma({
    lastLetter: { content_snapshot: { revision_kind: 'NASKAH_PERBAIKAN', revision_round: 2 } },
  }, async () => {
    const { buffer, filename } = await generateShippingLabelPdf('reg-1', { roles: ['DISTRIBUTOR'], publisherId: null });
    assert.ok(buffer.length > 1000, 'PDF label harus terbentuk');
    assert.match(filename, /^Label-Pengiriman-Perbaikan-REG-2026-0099-Iterasi-2\.pdf$/);
  });
});

test('nama berkas menandai naskah dumi beserta nomor iterasinya', async () => {
  await withPrisma({
    lastLetter: { content_snapshot: { revision_kind: 'NASKAH_DUMI', revision_round: 3 } },
  }, async () => {
    const { filename } = await generateShippingLabelPdf('reg-1', { roles: ['DISTRIBUTOR'], publisherId: null });
    assert.match(filename, /^Label-Pengiriman-Dumi-REG-2026-0099-Iterasi-3\.pdf$/);
  });
});

test('penerbit lain tetap ditolak mengunduh label milik pengajuan orang', async () => {
  await withPrisma({}, async () => {
    await assert.rejects(
      () => generateShippingLabelPdf('reg-1', { roles: ['PENERBIT'], publisherId: 'pub-lain' }),
      (error) => error.statusCode === 403,
    );
  });
});

test('pentashih bukan pihak yang mengirim naskah, jadi tidak boleh mengunduh label', async () => {
  await withPrisma({}, async () => {
    await assert.rejects(
      () => generateShippingLabelPdf('reg-1', { roles: ['PENTASHIH'], publisherId: null }),
      (error) => error.statusCode === 403,
    );
  });
});

test('penerbit mengunduh label perbaikan miliknya tanpa wajib alamat: arahnya ke LPMQ', async () => {
  await withPrisma({ reg: REG_TANPA_ALAMAT, lastLetter: PERBAIKAN }, async () => {
    const { buffer, filename } = await generateShippingLabelPdf('reg-1', { roles: ['PENERBIT'], publisherId: 'pub-1' }, { variant: 'perbaikan' });
    assert.equal(buffer.subarray(0, 5).toString(), '%PDF-');
    assert.match(filename, /^Label-Pengiriman-Perbaikan-/);
  });
});
