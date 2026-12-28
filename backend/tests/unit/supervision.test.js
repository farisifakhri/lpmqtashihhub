import test from 'node:test';
import assert from 'node:assert/strict';
import { assertActionReady, canRunAction, draftReport } from '../../src/services/supervision-activity.service.js';
import { stripJpegMetadata } from '../../src/services/supervision-finding.service.js';
import { printable, renderAssignmentLetter } from '../../src/services/supervision-letter.service.js';
import { sttThreshold } from '../../src/services/supervision-reminder.service.js';
import { timeliness } from '../../src/services/tashih-recap.service.js';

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

test('draf laporan memakai tanggal Indonesia', () => {
  const watch = { ...activity, kind: 'PENGAWASAN', title: 'Pasar', ends_on: '2026-12-25' };
  assert.match(draftReport(watch), /pada 25 Desember 2026 dengan 0 pemeriksaan/);
  assert.match(draftReport({ ...watch, ends_on: '2026-12-26' }), /pada 25 Desember 2026 s\.d\. 26 Desember 2026/);
});
