import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGoogleHolidayIcs } from '../../src/services/calendar.service.js';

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
