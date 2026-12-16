import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateCoreTeam, consumeRotationTurn, pointerHistory, teamSnapshotForVerifier, suggestNextCoreTeam } from '../../src/services/core-team.service.js';

// Aturan tim inti: tim pada giliran tetap dipakai. Posisi yang akunnya nonaktif (mis. cuti) diisi petugas
// posisi yang sama dari tim berikutnya (distributor tim 1 cuti -> distributor tim 2).
const roster = [
  { version: 1, team_number: 1, verifier_id: 'v1', distributor_id: 'd1', documenter_id: 'k1' },
  { version: 1, team_number: 2, verifier_id: 'v2', distributor_id: 'd2', documenter_id: 'k2' },
  { version: 1, team_number: 3, verifier_id: 'v3', distributor_id: 'd3', documenter_id: 'k3' },
];

const fakeTx = ({ inactive = [], nextTeam = 1, enabled = true } = {}) => {
  const calls = { registrationUpdate: null, rotationUpdate: null, audits: [] };
  const tx = {
    $queryRaw: async () => [],
    coreTeamRotation: {
      findUnique: async () => ({ id: 1, active_version: 1, enabled, next_team_number: nextTeam }),
      update: async ({ data }) => { calls.rotationUpdate = data; return data; },
    },
    coreTeamRoster: {
      findUnique: async ({ where }) => roster.find(r => r.team_number === where.version_team_number.team_number) || null,
      findFirst: async ({ where }) => roster.find(r => !where.team_number || r.team_number > where.team_number.gt) || roster[0],
      findMany: async () => roster,
      count: async () => roster.length,
    },
    user: {
      findMany: async ({ where }) => where.id.in.filter(id => !inactive.includes(id)).map(id => ({ id })),
    },
    registration: { update: async ({ data }) => { calls.registrationUpdate = data; return data; } },
    auditLog: { create: async ({ data }) => { calls.audits.push(data); return data; } },
  };
  return { tx, calls };
};
const actor = { id: 'sistem', name: 'Sistem', roles: ['PENERBIT'] };
const members = (s) => [s.core_verifier_id, s.core_distributor_id, s.core_documenter_id];

test('tim pada giliran aktif semua: pengajuan memakai ketiga anggota tim itu, rotasi maju', async () => {
  const { tx, calls } = fakeTx({ nextTeam: 2 });
  const snapshot = await allocateCoreTeam(tx, 'reg-1', actor);
  assert.equal(snapshot.core_team_number, 2);
  assert.deepEqual(members(snapshot), ['v2', 'd2', 'k2']);
  assert.equal(calls.rotationUpdate.next_team_number, 3);
});

test('distributor tim 1 cuti: tim 1 tetap dipakai, distributornya diisi distributor tim 2', async () => {
  const { tx, calls } = fakeTx({ nextTeam: 1, inactive: ['d1'] });
  const snapshot = await allocateCoreTeam(tx, 'reg-1', actor);
  assert.equal(snapshot.core_team_number, 1);
  assert.deepEqual(members(snapshot), ['v1', 'd2', 'k1']);
  assert.equal(calls.rotationUpdate.next_team_number, 2, 'rotasi tetap maju ke tim 2, tidak melompat');
});

test('pengganti ikut nonaktif: lanjut ke tim berikutnya lagi, berputar ke tim 1 setelah tim terakhir', async () => {
  const { tx } = fakeTx({ nextTeam: 3, inactive: ['d3', 'd1'] });
  const snapshot = await allocateCoreTeam(tx, 'reg-1', actor);
  assert.equal(snapshot.core_team_number, 3);
  assert.deepEqual(members(snapshot), ['v3', 'd2', 'k3']);
});

test('satu posisi tidak punya petugas aktif di seluruh roster: pengajuan dibiarkan tanpa tim', async () => {
  const { tx, calls } = fakeTx({ inactive: ['d1', 'd2', 'd3'] });
  assert.equal(await allocateCoreTeam(tx, 'reg-1', actor), null);
  assert.equal(calls.registrationUpdate, null);
  assert.equal(calls.audits[0].action, 'ALLOCATE_CORE_TEAM_SKIPPED');
});

test('admin memilih verifikator = memilih timnya; posisi cuti di tim itu diisi tim berikutnya', async () => {
  const { tx } = fakeTx({ inactive: ['k3'] });
  const team = await teamSnapshotForVerifier(tx, 'v3');
  assert.equal(team.core_team_number, 3);
  assert.deepEqual(members(team), ['v3', 'd3', 'k1']);
  assert.equal(await teamSnapshotForVerifier(tx, 'bukan-roster'), null);

  // Verifikator yang dipilih sendiri nonaktif: ditolak, bukan diganti diam-diam.
  const { tx: txInactive } = fakeTx({ inactive: ['v3'] });
  await assert.rejects(() => teamSnapshotForVerifier(txInactive, 'v3'), (err) => err.statusCode === 409);
});

test('saran tim untuk dialog admin memakai aturan pengganti yang sama', async () => {
  const { tx } = fakeTx({ nextTeam: 1, inactive: ['d1'] });
  const suggestion = await suggestNextCoreTeam(tx);
  assert.deepEqual([suggestion.core_team_number, ...members(suggestion)], [1, 'v1', 'd2', 'k1']);
});

test('naskah tanpa tim ditugaskan: pointer maju satu langkah urut, berputar setelah tim terakhir', async () => {
  const { tx, calls } = fakeTx({ nextTeam: 2 });
  await consumeRotationTurn(tx);
  assert.equal(calls.rotationUpdate.next_team_number, 3);
  const { tx: txLast, calls: callsLast } = fakeTx({ nextTeam: 3 });
  await consumeRotationTurn(txLast);
  assert.equal(callsLast.rotationUpdate.next_team_number, 1);
});

test('tim inti dinonaktifkan: pengajuan tidak diberi tim dan rotasi tidak bergeser', async () => {
  const { tx, calls } = fakeTx({ enabled: false });
  assert.equal(await allocateCoreTeam(tx, 'reg-1', actor), null);
  assert.equal(calls.registrationUpdate, null);
  assert.equal(calls.rotationUpdate, null);
  assert.equal(calls.audits[0].action, 'ALLOCATE_CORE_TEAM_SKIPPED');
  await consumeRotationTurn(tx);
  assert.equal(calls.rotationUpdate, null);
});

test('riwayat giliran: alokasi menampilkan nomor registrasi & tim, set manual menampilkan dari-ke & alasan', async () => {
  const logs = [
    { id: 'a2', action: 'SET_NEXT_CORE_TEAM', subject_id: '1', created_at: new Date('2026-12-16T02:00:00Z'), before_json: { next_team_number: 1 }, after_json: { next_team_number: 5, reason: 'Koreksi urutan' }, actor: { name: 'Super Admin' } },
    { id: 'a1', action: 'ALLOCATE_CORE_TEAM', subject_id: 'reg-9', created_at: new Date('2026-12-16T01:00:00Z'), before_json: null, after_json: { core_team_number: 9 }, actor: { name: 'Admin' } },
  ];
  const db = {
    auditLog: { findMany: async ({ where, take }) => { assert.ok(where.action.in.includes('ALLOCATE_CORE_TEAM')); return logs.slice(0, take); } },
    registration: { findMany: async ({ where }) => where.id.in.map(id => ({ id, registration_no: `REG-${id}` })) },
  };
  const [manual, alloc] = await pointerHistory(10, db);
  assert.deepEqual([manual.from_team_number, manual.next_team_number, manual.reason], [1, 5, 'Koreksi urutan']);
  assert.deepEqual([alloc.registration_no, alloc.team_number], ['REG-reg-9', 9]);
});
