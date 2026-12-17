import test from 'node:test';
import assert from 'node:assert/strict';
import { addWorkMinutes, slaRatio, weekdayRule, workMinutesBetween } from '../../src/services/work-minutes.js';

const HOLIDAYS = new Set(['2026-01-01', '2026-01-16', '2026-02-17', '2026-03-19', '2026-03-20', '2026-03-21', '2026-04-03',
  '2026-05-01', '2026-05-14', '2026-05-27', '2026-05-31', '2026-06-01', '2026-06-16', '2026-08-17', '2026-08-25', '2026-12-25']);
const isWorking = day => weekdayRule(day) && !HOLIDAYS.has(day);
const wib = s => new Date(`${s}+07:00`);
const dur = (a, b) => Math.round(workMinutesBetween(wib(a), wib(b), isWorking));

test('durasi menit kerja cocok dengan kasus uji Excel (§7.1)', () => {
  assert.equal(dur('2026-12-09T08:10', '2026-12-11T12:31'), 1100);
  assert.equal(dur('2026-12-11T08:10', '2026-12-11T12:31'), 200);
  assert.equal(dur('2026-12-07T09:00', '2026-12-09T08:45'), 885);
  assert.equal(dur('2026-12-08T14:20', '2026-12-09T14:20'), 450);
  assert.equal(dur('2026-12-11T10:00', '2026-12-15T08:00'), 780);
  assert.equal(dur('2026-12-09T08:10', '2026-12-11T09:00'), 950);
  assert.equal(dur('2026-09-01T08:00', '2026-10-15T15:30'), 14790);
  // Pentashihan 2 Tahap (TSH-2026-003): Awal 7.490, Dumi 5.250, total 12.740 vs target 28 HK.
  const awal = dur('2026-11-02T08:10', '2026-11-24T14:00');
  const dumi = dur('2026-11-26T09:00', '2026-12-11T15:30');
  assert.deepEqual([awal, dumi], [7490, 5250]);
  assert.equal(slaRatio(9 * 450, dumi).toFixed(4), '0.7714');
  assert.equal(slaRatio(28 * 450, awal + dumi).toFixed(4), '0.9890');
});

test('stempel waktu di akhir pekan/libur tidak mengurangi durasi', () => {
  assert.equal(dur('2026-12-12T10:00', '2026-12-14T08:30'), 60); // mulai Sabtu
  assert.equal(dur('2026-12-24T09:00', '2026-12-25T10:00'), 360); // selesai di hari Natal
  assert.equal(dur('2026-12-11T10:00', '2026-12-11T09:00'), 0); // selesai sebelum mulai
});

test('tenggat = tambah menit kerja maju, konsisten dengan status', () => {
  const due = (s, m) => addWorkMinutes(wib(s), m, isWorking).toISOString();
  assert.equal(due('2026-12-09T08:10', 900), wib('2026-12-11T08:10').toISOString());
  assert.equal(due('2026-12-11T10:00', 900), wib('2026-12-15T10:00').toISOString());
  assert.equal(due('2026-12-11T14:00', 900), wib('2026-12-15T13:30').toISOString()); // istirahat Jumat 90 mnt
  assert.equal(due('2026-12-07T17:00', 450), wib('2026-12-08T16:00').toISOString()); // lewat jam pulang
  assert.equal(due('2026-12-24T08:00', 450), wib('2026-12-28T08:00').toISOString()); // lompati Natal + akhir pekan
  const start = wib('2026-12-11T14:00');
  assert.equal(Math.round(workMinutesBetween(start, addWorkMinutes(start, 900, isWorking), isWorking)), 900);
});
