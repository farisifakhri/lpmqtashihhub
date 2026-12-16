import test from 'node:test';
import assert from 'node:assert/strict';
import { PENTASHIH_GROUPS_2025, matchMember } from '../../prisma/pentashih-groups-2025.js';

const users = [
  { id: 1, name: 'Aisyah, S.Pd' },
  { id: 2, name: 'Siti Aisyah Fatihaturrizqiyah, S.Pd' },
  { id: 3, name: 'Dr. Ali Fitriana Rahmat, M.Ag' },
  { id: 4, name: 'Rayal Aidin Al Fadhli, S.Ag' },
  { id: 5, name: 'Bayu Muhammad, S.Ag' },
  { id: 6, name: 'Bayu Muhammad Fauzi' },
];

test('matchMember: nama persis menang atas awalan, gelar diabaikan', () => {
  assert.equal(matchMember('Aisyah', users).user.id, 1);
  assert.equal(matchMember('Ali Fitriana Rahmat', users).user.id, 3);
  assert.equal(matchMember("Ra'yal Aidin Al Fadhli", users).user.id, 4);
  assert.equal(matchMember('Bayu Muhammad', users).user.id, 5);
});

test('matchMember: tidak ditemukan atau ambigu tidak memilih akun', () => {
  assert.equal(matchMember('Numan Sabit', users).user, undefined);
  assert.deepEqual(matchMember('Bayu', [{ id: 1, name: 'Bayu A' }, { id: 2, name: 'Bayu B' }]).ambiguous, ['Bayu A', 'Bayu B']);
  // Akun ganda bernama sama: kandidat dikembalikan agar skrip sinkron bisa memilih akun yang dipakai.
  assert.deepEqual(matchMember('Abdul Wahid', [{ id: 1, name: 'Abdul Wahid, Lc' }, { id: 2, name: 'Abdul Wahid, Lc' }]).candidates.map(u => u.id), [1, 2]);
});

test('daftar kelompok CPNS 2025: 6 kelompok, 62 anggota unik', () => {
  const names = PENTASHIH_GROUPS_2025.flatMap(group => group.members);
  assert.equal(PENTASHIH_GROUPS_2025.length, 6);
  assert.equal(names.length, 62);
  assert.equal(new Set(names).size, 62);
});
