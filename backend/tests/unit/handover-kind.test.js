import test from 'node:test';
import assert from 'node:assert/strict';
import { PDFDocument } from 'pdf-lib';
import { attachHandoverKind } from '../../src/services/handover.service.js';
import { handoverKindText, renderHandoverPdf } from '../../src/services/handover-pdf.service.js';
import { pdfTextLines } from './pdf-text.js';

const letter = (registration_id, created_at, revision_kind, revision_round) => ({
  registration_id, version: revision_round, created_at: new Date(created_at), content_snapshot: { revision_kind, revision_round },
});

const fakeDb = (letters) => ({
  officialDocument: {
    findMany: async ({ where }) => letters
      .filter(l => where.registration_id.in.includes(l.registration_id))
      .sort((a, b) => a.created_at - b.created_at),
  },
});

test('Jenis naskah BAST mengikuti Surat Pengembalian terakhir sebelum BAST dibuat', async () => {
  const db = fakeDb([
    letter('r1', '2026-11-10T00:00:00Z', 'NASKAH_PERBAIKAN', 1),
    letter('r1', '2026-11-20T00:00:00Z', 'NASKAH_DUMI', 2),
  ]);
  const items = [
    { id: 'awal', registration_id: 'r1', created_at: new Date('2026-11-01T00:00:00Z'), registration: { registration_type: 'NEW' } },
    { id: 'perbaikan', registration_id: 'r1', created_at: new Date('2026-11-15T00:00:00Z') },
    { id: 'dumi', registration_id: 'r1', created_at: new Date('2026-11-25T00:00:00Z') },
    { id: 'perpanjangan', registration_id: 'r2', created_at: new Date('2026-11-25T00:00:00Z'), registration: { registration_type: 'EXTENSION' } },
  ];
  await attachHandoverKind(items, db);
  const byId = Object.fromEntries(items.map(h => [h.id, h]));

  assert.deepEqual(
    [byId.awal.manuscript_kind, byId.awal.revision_round, byId.awal.tashih_stage],
    ['MASTER_AWAL', null, 'INITIAL'],
  );
  assert.deepEqual(
    [byId.perbaikan.manuscript_kind, byId.perbaikan.revision_round, byId.perbaikan.tashih_stage],
    ['NASKAH_PERBAIKAN', 1, 'REVISION'],
  );
  assert.deepEqual(
    [byId.dumi.manuscript_kind, byId.dumi.revision_round, byId.dumi.tashih_stage],
    ['NASKAH_DUMI', 2, 'DUMMY'],
  );
  // Perpanjangan tanpa Surat Pengembalian: master awal yang langsung masuk sidang dumi.
  assert.deepEqual(
    [byId.perpanjangan.manuscript_kind, byId.perpanjangan.tashih_stage],
    ['MASTER_AWAL', 'DUMMY'],
  );
});

test('Satu BAST (detail) juga diberi jenis naskah; jenis pendaftaran bisa dari parameter', async () => {
  const one = { id: 'x', registration_id: 'r9', created_at: new Date('2026-11-01T00:00:00Z') };
  const result = await attachHandoverKind(one, fakeDb([]), 'EXTENSION');
  assert.equal(result, one);
  assert.equal(one.manuscript_kind, 'MASTER_AWAL');
  assert.equal(one.tashih_stage, 'DUMMY');
});

test('Teks jenis naskah pada PDF BAST', async () => {
  assert.equal(handoverKindText({ manuscript_kind: 'NASKAH_DUMI', revision_round: 3, tashih_stage: 'DUMMY' }), 'Naskah Dumi (Iterasi #3) - Sidang Dumi');
  assert.equal(handoverKindText({ manuscript_kind: 'NASKAH_PERBAIKAN', revision_round: 1, tashih_stage: 'REVISION' }), 'Naskah Perbaikan (Iterasi #1) - Sidang Perbaikan');
  assert.equal(handoverKindText({ manuscript_kind: 'MASTER_AWAL', tashih_stage: 'INITIAL' }), 'Master Fisik Awal - Sidang Perdana');
  assert.equal(handoverKindText({ manuscript_kind: 'MASTER_AWAL', tashih_stage: 'DUMMY' }), 'Master Fisik Awal - Sidang Dumi (Perpanjangan)');

  const bytes = await renderHandoverPdf({
    receipt_no: 'BAST-ADM-DIST-REG-001', status: 'PENDING', handed_over_at: new Date('2026-11-25T07:00:00Z'),
    volume_count: 30, condition: 'BAIK', manuscript_kind: 'NASKAH_DUMI', revision_round: 3, tashih_stage: 'DUMMY',
    from_user: { name: 'Admin', nip: '1' }, to_user: { name: 'Distributor', nip: '2' },
    registration: { registration_no: 'REG-001', title: 'Mushaf Uji', publisher: { legal_name: 'Penerbit Uji' }, service_type: { name: 'Pentashihan' } },
  });
  assert.ok((await PDFDocument.load(bytes)).getPageCount() >= 1);
});

test('BAST menyebut Super Admin yang mewakili petugas tahapnya, di data dan di PDF', async () => {
  const roles = { sa: ['SUPERADMIN'], ha: ['ADMIN_INTERNAL'], ganda: ['SUPERADMIN', 'ADMIN_INTERNAL'] };
  const db = {
    ...fakeDb([]),
    userRole: { findMany: async ({ where }) => where.user_id.in.flatMap(id => roles[id].map(code => ({ user_id: id, role: { code } }))) },
  };
  const make = (from_user_id, stage) => ({ from_user_id, stage, registration_id: 'r1', created_at: new Date() });
  const items = [make('sa', 'ADMIN_TO_DISTRIBUTION'), make('sa', 'VERIFICATION_TO_DISTRIBUTION'), make('ha', 'ADMIN_TO_DISTRIBUTION'), make('ganda', 'ADMIN_TO_DISTRIBUTION')];
  await attachHandoverKind(items, db);
  assert.deepEqual(items.map(h => h.acting_for), ['Helper Admin', 'Verifikator', null, null]);

  const base = { handed_over_at: new Date(), status: 'PENDING', from_user: { name: 'Super Admin LPMQ', nip: '1' }, to_user: { name: 'Rina', nip: '2' }, registration: {} };
  const text = async (h) => (await pdfTextLines(await renderHandoverPdf({ ...base, ...h }))).join('\n');
  assert.match(await text(items[0]), /Super Admin, mewakili Helper Admin Pentashihan/);
  assert.doesNotMatch(await text(items[2]), /mewakili/);
});
