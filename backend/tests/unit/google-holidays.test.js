import test from 'node:test';
import assert from 'node:assert/strict';
import { autoSyncGoogleHolidays, parseGoogleHolidayIcs } from '../../src/services/calendar.service.js';

// DB tiruan minimal untuk applyHolidays.
const fakeDb = () => {
  const rows = new Map();
  const tx = {
    workingDay: {
      createMany: async ({ data }) => data.forEach(r => rows.has(r.date.toISOString()) || rows.set(r.date.toISOString(), { ...r })),
      findMany: async ({ where }) => [...rows.values()].filter(r => r.date >= where.date.gte && r.date < where.date.lt),
      update: async ({ where, data }) => Object.assign(rows.get(where.date.toISOString()), data),
    },
  };
  return { rows, db: { $transaction: fn => fn(tx) } };
};
const day = (rows, d) => rows.get(`${d}T00:00:00.000Z`);

test('autoSync: tahun berjalan gagal diambil tidak menghentikan tahun depan; tahun tanpa data tidak dibuat polos', async () => {
  const { rows, db } = fakeDb();
  const result = await autoSyncGoogleHolidays(new Date('2027-06-01T00:00:00Z'), {
    db,
    fetchHolidays: async y => {
      if (y === 2027) throw new Error('offline');
      return [];
    },
  });
  assert.equal(result['2027_error'], 'offline');
  assert.match(result['2027_missing'], /2027 belum tersedia/);
  assert.match(result['2028_missing'], /2028 belum tersedia/);
  assert.equal(rows.size, 0, 'Tanpa data libur, kalender tidak dibuat agar libur tidak terlewat diam-diam');

  const ok = await autoSyncGoogleHolidays(new Date('2027-06-01T00:00:00Z'), {
    db,
    fetchHolidays: async y => (y === 2027 ? [{ date: '2027-12-24', name: 'Cuti Bersama Natal', is_cuti_bersama: true }] : []),
  });
  assert.equal(ok[2027], 1);
  assert.equal(day(rows, '2027-12-24').is_working_day, false);
  assert.equal(day(rows, '2027-12-23').is_working_day, true);
});

test('autoSync: Google tidak terjangkau di 2026 memakai SKB 3 Menteri bawaan', async () => {
  const { rows, db } = fakeDb();
  const result = await autoSyncGoogleHolidays(new Date('2026-12-22T00:00:00Z'), { db, fetchHolidays: async () => { throw new Error('offline'); } });
  assert.ok(result[2026] > 20);
  assert.equal(day(rows, '2026-12-24').is_working_day, false);
  assert.equal(day(rows, '2026-12-25').is_working_day, false);
});

const ics = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20271224', 'DTEND;VALUE=DATE:20271225',
  'DESCRIPTION:Hari libur nasional\\nUntuk menyembunyikan perayaan\\, buka Setelan', 'SUMMARY:Cuti Bersama Natal (Malam Natal)', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20270310', 'DTEND;VALUE=DATE:20270312',
  'DESCRIPTION:Hari libur nasional', 'SUMMARY:Hari Idul Fitri (belum pasti)', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20270328', 'DTEND;VALUE=DATE:20270329',
  'DESCRIPTION:Perayaan\\nUntuk menyembunyikan kalender perayaan\\, buka', ' Setelan', 'SUMMARY:Hari Paskah', 'END:VEVENT',
  'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261225', 'DTEND;VALUE=DATE:20261226',
  'DESCRIPTION:Hari libur nasional', 'SUMMARY:Hari Raya Natal', 'END:VEVENT',
  'END:VCALENDAR',
].join('\r\n');

test('Google ICS: ambil libur nasional & cuti bersama tahun diminta, lewati "Perayaan"', () => {
  assert.deepEqual(parseGoogleHolidayIcs(ics, 2027), [
    { date: '2027-12-24', name: 'Cuti Bersama Natal (Malam Natal)', is_cuti_bersama: true },
    { date: '2027-03-10', name: 'Hari Idul Fitri (belum pasti)', is_cuti_bersama: false },
    { date: '2027-03-11', name: 'Hari Idul Fitri (belum pasti)', is_cuti_bersama: false },
  ]);
  assert.deepEqual(parseGoogleHolidayIcs(ics, 2026).map(h => h.date), ['2026-12-25']);
});
