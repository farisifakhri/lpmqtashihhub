import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { assertActionReady, canRunAction, createActivity, draftReport, updateActivity } from '../../src/services/supervision-activity.service.js';
import { stripJpegMetadata } from '../../src/services/supervision-finding.service.js';
import { printable, renderActivityReport, renderAssignmentLetter } from '../../src/services/supervision-letter.service.js';
import { sttThreshold } from '../../src/services/supervision-reminder.service.js';
import { timeliness } from '../../src/services/tashih-recap.service.js';
import { createActivitySchema, updateActivitySchema } from '../../src/validators/supervision.validator.js';
import { pdfTextLines } from './pdf-text.js';

const kepala = { id: 'kepala', roles: ['KEPALA_LPMQ'] };
const activity = { status: 'DIAJUKAN', kind: 'PEMBINAAN', created_by_id: 'kepala', members: [{ user_id: 'a', role: 'KETUA' }], starts_on: '2026-12-25', participants: [], inspections: [], files: [] };

test('rencana tidak dapat disetujui pembuatnya sendiri maupun Pemaraf', () => {
  assert.equal(canRunAction('setujui', activity, kepala), false);
  assert.equal(canRunAction('setujui', { ...activity, created_by_id: 'a' }, kepala), true);
  assert.equal(canRunAction('setujui', { ...activity, created_by_id: 'a' }, { ...kepala, isPemaraf: true }), false);
});

test('rencana pembinaan wajib memiliki ketua tim dan peserta di tab Peserta sebelum diajukan', () => {
  assert.throws(() => assertActionReady('ajukan', { ...activity, members: [] }), { statusCode: 422, message: /ketua tim/ });
  assert.throws(() => assertActionReady('ajukan', activity), { statusCode: 422, message: /tab Peserta/ });
  assert.doesNotThrow(() => assertActionReady('ajukan', { ...activity, participants: [{ id: 'p1' }] }));
});

test('validator dan createActivity/updateActivity menyinkronkan sasaran penerbit terverifikasi serta menolak penerbit belum terverifikasi', async () => {
  const staff = { id: 'lead-1', roles: ['PENTASHIH'] };
  const verifiedPublishers = [
    { id: 'pub-1', legal_name: 'PT Mushaf Satu', verification_status: 'VERIFIED' },
    { id: 'pub-2', legal_name: 'PT Mushaf Dua', verification_status: 'VERIFIED' },
  ];
  const unverifiedId = 'pub-unverified';

  const parsedCreate = createActivitySchema.body.parse({
    kind: 'PEMBINAAN', title: 'Pembinaan Wilayah', scale: 'WILAYAH', province: 'DKI Jakarta',
    starts_on: '2026-12-28', ends_on: '2026-12-29', coaching_type: 'PELAKU_USAHA', method: 'LURING',
    members: [{ user_id: 'lead-1', role: 'KETUA' }],
    target_publisher_ids: ['pub-1', 'pub-1', 'pub-2'],
  });
  assert.deepEqual(parsedCreate.target_publisher_ids, ['pub-1', 'pub-2']);

  const parsedUpdate = updateActivitySchema.body.parse({
    title: 'Pembinaan Wilayah', scale: 'WILAYAH', province: 'DKI Jakarta',
    starts_on: '2026-12-28', ends_on: '2026-12-29', coaching_type: 'PELAKU_USAHA', method: 'LURING',
    members: [{ user_id: 'lead-1', role: 'KETUA' }],
    target_publisher_ids: ['pub-2'],
  });
  assert.deepEqual(parsedUpdate.target_publisher_ids, ['pub-2']);

  const origTx = prisma.$transaction;
  const origFindUnique = prisma.supervisionActivity.findUnique;
  const origAuditFindMany = prisma.auditLog.findMany;

  let currentActivity = null;
  let deletedParticipantArgs = null;
  let createdManyParticipants = null;

  const mockFindPublishers = async ({ where }) => {
    const requested = where?.id?.in || [];
    return verifiedPublishers.filter(p => requested.includes(p.id) && p.verification_status === where.verification_status);
  };

  const makeTx = () => ({
    $queryRaw: async () => [],
    documentNumberSequence: { upsert: async () => ({ last_number: 1 }) },
    user: { count: async ({ where }) => where.id.in.length },
    publisher: { findMany: mockFindPublishers },
    supervisionActivity: {
      findUnique: async () => currentActivity,
      create: async ({ data }) => {
        currentActivity = {
          id: 'act-1',
          status: 'DRAF',
          ...data,
          created_by: { id: 'lead-1', name: 'Lead' },
          approved_by: null,
          ratified_by: null,
          instrument: null,
          members: (data.members?.create || []).map(m => ({ ...m, user: { id: m.user_id, name: 'Lead', nip: null } })),
          participants: (data.participants?.create || []).map((p, idx) => ({
            id: `part-${idx + 1}`,
            publisher_id: p.publisher_id,
            user_id: null,
            name: p.name,
            attendance: 'DIUNDANG',
            publisher: { id: p.publisher_id, legal_name: p.name, user_id: `u-${p.publisher_id}` },
            user: null,
          })),
          materials: [],
          files: [],
          inspections: [],
          findings: [],
        };
        return currentActivity;
      },
      update: async ({ data }) => {
        currentActivity = {
          ...currentActivity,
          ...data,
          members: (data.members?.create || []).map(m => ({ ...m, user: { id: m.user_id, name: 'Lead', nip: null } })),
        };
        return currentActivity;
      },
    },
    supervisionMember: { deleteMany: async () => ({ count: 1 }) },
    supervisionParticipant: {
      deleteMany: async args => { deletedParticipantArgs = args; return { count: args.where.id.in.length }; },
      createMany: async ({ data }) => { createdManyParticipants = data; return { count: data.length }; },
    },
    auditLog: { create: async () => ({}) },
  });

  prisma.$transaction = async fn => fn(makeTx());
  prisma.supervisionActivity.findUnique = async () => currentActivity;
  prisma.auditLog.findMany = async () => [];

  try {
    // 1. Tolak penerbit yang belum terverifikasi / tidak ditemukan (HTTP 400) pada create
    await assert.rejects(
      () => createActivity({ ...parsedCreate, target_publisher_ids: ['pub-1', unverifiedId] }, staff),
      { statusCode: 400 },
    );

    // 2. Create sukses dengan penerbit terverifikasi langsung membuat SupervisionParticipant
    const created = await createActivity({ ...parsedCreate, target_publisher_ids: ['pub-1'] }, staff);
    assert.deepEqual(created.participants.map(p => p.publisher_id), ['pub-1']);

    // Simulasikan ada peserta tambahan non-penerbit (mis. pentashih dari tab Peserta) agar teruji tidak terhapus
    currentActivity.participants.push({
      id: 'part-pentashih',
      publisher_id: null,
      user_id: 'pentashih-9',
      name: 'Pentashih Sembilan',
      attendance: 'HADIR',
      publisher: null,
      user: { id: 'pentashih-9', name: 'Pentashih Sembilan' },
    });
    currentActivity.participants.push({
      id: 'part-pub-keep',
      publisher_id: 'pub-2',
      user_id: null,
      name: 'PT Mushaf Dua',
      attendance: 'KONFIRMASI',
      publisher: { id: 'pub-2', legal_name: 'PT Mushaf Dua', user_id: 'u-pub-2' },
      user: null,
    });

    // Simulasikan update menjadi ['pub-2', 'pub-1'] -> wait: uji remove pub-1, keep pub-2, add nothing vs add pub-3!
    // Uji: dari ['pub-1', 'pub-2', pentashih-9] diubah ke ['pub-2']:
    // pub-1 dihapus, pub-2 tetap dipertahankan (tidak dihapus/dibuat ulang), pentashih-9 tetap ada.
    deletedParticipantArgs = null;
    createdManyParticipants = null;
    await updateActivity('act-1', { ...parsedUpdate, target_publisher_ids: ['pub-2'] }, staff);
    assert.deepEqual(deletedParticipantArgs, { where: { id: { in: ['part-1'] }, activity_id: 'act-1' } });
    assert.equal(createdManyParticipants, null);

    // Uji: menambah kembali 'pub-1' sementara 'pub-2' tetap terpilih
    currentActivity.participants = currentActivity.participants.filter(p => p.id !== 'part-1');
    deletedParticipantArgs = null;
    createdManyParticipants = null;
    await updateActivity('act-1', { ...parsedUpdate, target_publisher_ids: ['pub-2', 'pub-1'] }, staff);
    assert.equal(deletedParticipantArgs, null);
    assert.deepEqual(createdManyParticipants, [{ activity_id: 'act-1', publisher_id: 'pub-1', name: 'PT Mushaf Satu' }]);

    // Uji: tolak HTTP 400 saat update memakai ID penerbit belum terverifikasi
    await assert.rejects(
      () => updateActivity('act-1', { ...parsedUpdate, target_publisher_ids: [unverifiedId] }, staff),
      { statusCode: 400 },
    );
  } finally {
    prisma.$transaction = origTx;
    prisma.supervisionActivity.findUnique = origFindUnique;
    prisma.auditLog.findMany = origAuditFindMany;
  }
});

test('kegiatan tidak dapat dimulai sebelum tanggal mulai', () => {
  assert.throws(() => assertActionReady('mulai', activity, '2026-12-24'), { statusCode: 422 });
  assert.doesNotThrow(() => assertActionReady('mulai', activity, '2026-12-25'));
});

test('ambang peringatan STT memakai batas terdekat', () => {
  const now = new Date('2026-12-22T00:00:00Z');
  const after = days => new Date(now.getTime() + days * 86_400_000);
  assert.deepEqual([91, 90, 31, 30, 7, 1, 0].map(days => sttThreshold(after(days), now)), [null, 90, 90, 30, 7, 7, null]);
});

test('ketepatan telaah: tepat waktu, terlambat, atau belum dapat dinilai', () => {
  const now = new Date('2026-12-22T00:00:00Z');
  const row = { status: 'COMPLETED', due_at: '2026-12-20', completed_at: '2026-12-19' };
  assert.equal(timeliness(row, now), 'Tepat Waktu');
  assert.equal(timeliness({ ...row, completed_at: '2026-12-21' }, now), 'Terlambat');
  assert.equal(timeliness({ ...row, completed_at: null }, now), null);
  assert.equal(timeliness({ ...row, completed_at: null, status: 'IN_PROGRESS' }, now), 'Terlambat');
  assert.equal(timeliness({ ...row, status: 'REVOKED' }, now), null);
});

test('metadata JPEG (EXIF) pelapor dibuang tanpa mengubah segmen gambar', () => {
  const exif = Buffer.concat([Buffer.from([0xff, 0xe1, 0x00, 0x08]), Buffer.from('GPS-ku')]);
  const table = Buffer.from([0xff, 0xdb, 0x00, 0x03, 0x01]);
  const scan = Buffer.from([0xff, 0xda, 0x00, 0x02, 0xff, 0xe1, 0xff, 0xd9]);
  const clean = stripJpegMetadata(Buffer.concat([Buffer.from([0xff, 0xd8]), exif, table, scan]));
  assert.deepEqual(clean, Buffer.concat([Buffer.from([0xff, 0xd8]), table, scan]));
});

test('teks PDF: transliterasi disederhanakan dan surat dengan teks panjang tetap terbuat', async () => {
  assert.equal(printable('Muṣḥaf “A” – ā'), 'Mushaf "A" - a');
  const bytes = await renderAssignmentLetter('id-1', {
    letter_no: 'B-0001', activity_no: 'PW-0001', title: 'kata '.repeat(300), object_type: 'PEREDARAN', location: 'Pasar', province: null, starts_on: '2026-12-22', ends_on: '2026-12-23',
    members: Array.from({ length: 30 }, (_, index) => ({ name: `Pentashih ${index}`, nip: null, role: index ? 'ANGGOTA' : 'KETUA' })), approver: { name: 'Kepala', nip: null }, approved_on: '2026-12-22',
  });
  assert.equal(Buffer.from(bytes).subarray(0, 5).toString(), '%PDF-');
});

test('laporan pembinaan menampilkan foto dokumentasi; PDF dan foto rusak disebut namanya', async () => {
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const data = { kind: 'PEMBINAAN', activity_no: 'PB-0001', title: 'Pembinaan', starts_on: '2026-12-22', ends_on: '2026-12-22', members: [], participants: [], materials: [], summary: 'Selesai.', documentation_count: 5 };
  const photo = { name: 'foto.png', mime_type: 'image/png', bytes: png };
  const text = (await pdfTextLines(await renderActivityReport('id-1', data, true, [
    photo, photo, photo, { name: 'daftar-hadir.pdf', mime_type: 'application/pdf', bytes: null }, { name: 'rusak.jpg', mime_type: 'image/jpeg', bytes: Buffer.from('rusak') },
  ]))).join('\n');
  assert.match(text, /Foto 3/);
  assert.doesNotMatch(text, /Foto 4|5 berkas/);
  assert.match(text, /daftar-hadir\.pdf, rusak\.jpg/);
});

test('draf laporan memakai tanggal Indonesia', () => {
  const watch = { ...activity, kind: 'PENGAWASAN', title: 'Pasar', ends_on: '2026-12-25' };
  assert.match(draftReport(watch), /pada 25 Desember 2026 dengan 0 pemeriksaan/);
  assert.match(draftReport({ ...watch, ends_on: '2026-12-26' }), /pada 25 Desember 2026 s\.d\. 26 Desember 2026/);
});
