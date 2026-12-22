import { prisma } from '../config/database.js';
import { audit, requireRole } from './workflow-utils.js';

export const OFFICIAL_2026_HOLIDAYS = [
  { date: '2026-01-01', name: 'Tahun Baru 2026 Masehi', is_cuti_bersama: false },
  { date: '2026-01-16', name: 'Isra Mikraj Nabi Muhammad S.A.W.', is_cuti_bersama: false },
  { date: '2026-02-16', name: 'Tahun Baru Imlek 2577 Kongzili', is_cuti_bersama: true },
  { date: '2026-02-17', name: 'Tahun Baru Imlek 2577 Kongzili', is_cuti_bersama: false },
  { date: '2026-03-18', name: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', is_cuti_bersama: true },
  { date: '2026-03-19', name: 'Hari Suci Nyepi (Tahun Baru Saka 1948)', is_cuti_bersama: false },
  { date: '2026-03-20', name: 'Idul Fitri 1447 Hijriah', is_cuti_bersama: true },
  { date: '2026-03-21', name: 'Idul Fitri 1447 Hijriah', is_cuti_bersama: false },
  { date: '2026-03-22', name: 'Idul Fitri 1447 Hijriah', is_cuti_bersama: false },
  { date: '2026-03-23', name: 'Idul Fitri 1447 Hijriah', is_cuti_bersama: true },
  { date: '2026-03-24', name: 'Idul Fitri 1447 Hijriah', is_cuti_bersama: true },
  { date: '2026-04-03', name: 'Wafat Yesus Kristus', is_cuti_bersama: false },
  { date: '2026-04-05', name: 'Kebangkitan Yesus Kristus (Paskah)', is_cuti_bersama: false },
  { date: '2026-05-01', name: 'Hari Buruh Internasional', is_cuti_bersama: false },
  { date: '2026-05-14', name: 'Kenaikan Yesus Kristus', is_cuti_bersama: false },
  { date: '2026-05-15', name: 'Kenaikan Yesus Kristus', is_cuti_bersama: true },
  { date: '2026-05-27', name: 'Idul Adha 1447 Hijriah', is_cuti_bersama: false },
  { date: '2026-05-28', name: 'Idul Adha 1447 Hijriah', is_cuti_bersama: true },
  { date: '2026-05-31', name: 'Hari Raya Waisak 2570 BE', is_cuti_bersama: false },
  { date: '2026-06-01', name: 'Hari Lahir Pancasila', is_cuti_bersama: false },
  { date: '2026-06-16', name: '1 Muharam Tahun Baru Islam 1448 Hijriah', is_cuti_bersama: false },
  { date: '2026-08-17', name: 'Proklamasi Kemerdekaan', is_cuti_bersama: false },
  { date: '2026-08-25', name: 'Maulid Nabi Muhammad S.A.W.', is_cuti_bersama: false },
  { date: '2026-12-24', name: 'Kelahiran Yesus Kristus', is_cuti_bersama: true },
  { date: '2026-12-25', name: 'Kelahiran Yesus Kristus', is_cuti_bersama: false },
];

export const updateCalendar = (days, user) => prisma.$transaction(async tx => {
  requireRole(user, ['SUPERADMIN']);
  for (const day of days) {
    const data = { ...day, date: new Date(`${day.date}T00:00:00Z`), updated_by: user.id };
    await tx.workingDay.upsert({ where: { date: data.date }, create: data, update: data });
  }
  await audit(tx, user, 'UPDATE_WORKING_CALENDAR', 'WorkingDay', null, { days });
  return { count: days.length };
});

// Kalender publik Google "Hari libur di Indonesia" (tanpa API key). Memuat libur nasional dan cuti bersama.
export const GOOGLE_HOLIDAY_ICS_URL = 'https://calendar.google.com/calendar/ical/id.indonesian%23holiday%40group.v.calendar.google.com/public/basic.ics';
const AUTO_SOURCES = ['CALENDAR_BASELINE', 'SKB_3_MENTERI', 'GOOGLE_CALENDAR'];

// Ambil acara "Hari libur nasional" pada tahun tertentu; acara "Perayaan" (bukan hari libur) dilewati.
export function parseGoogleHolidayIcs(text, year) {
  const holidays = [];
  for (const block of String(text).replace(/\r?\n[ \t]/g, '').split('BEGIN:VEVENT').slice(1)) {
    const start = block.match(/DTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})/);
    if (!start || !/DESCRIPTION:Hari libur nasional/i.test(block)) continue;
    const end = block.match(/DTEND;VALUE=DATE:(\d{4})(\d{2})(\d{2})/);
    const name = (block.match(/SUMMARY:(.*)/)?.[1] || 'Hari libur').replace(/\\([,;\\])/g, '$1').trim();
    const first = Date.UTC(start[1], start[2] - 1, start[3]);
    const last = end ? Date.UTC(end[1], end[2] - 1, end[3]) : first + 86400000;
    for (let t = first; t < last; t += 86400000) {
      const date = new Date(t).toISOString().slice(0, 10);
      if (date.startsWith(`${year}-`)) holidays.push({ date, name, is_cuti_bersama: /cuti bersama|joint holiday/i.test(name) });
    }
  }
  return holidays;
}

export async function fetchGoogleHolidays(year) {
  const response = await fetch(GOOGLE_HOLIDAY_ICS_URL, { signal: AbortSignal.timeout(10000) });
  if (!response.ok) throw new Error(`Google Calendar HTTP ${response.status}`);
  return parseGoogleHolidayIcs(await response.text(), year);
}

// Lengkapi kalender satu tahun lalu tandai libur. Baris yang diubah manual (sumber lain) tidak ditimpa.
export async function applyHolidays(db, year, holidays, source, userId = null) {
  const firstDate = new Date(`${year}-01-01T00:00:00Z`);
  const endDate = new Date(`${year + 1}-01-01T00:00:00Z`);
  const weekend = date => date.getUTCDay() === 0 || date.getUTCDay() === 6;
  const calendarDays = [];
  for (let date = firstDate; date < endDate; date = new Date(date.getTime() + 86400000)) {
    calendarDays.push({ date, is_working_day: !weekend(date), description: weekend(date) ? 'Akhir pekan' : 'Hari kerja', source: 'CALENDAR_BASELINE', updated_by: userId });
  }
  await db.workingDay.createMany({ data: calendarDays, skipDuplicates: true });

  const byDate = new Map(holidays.filter(h => h.date).map(h => [h.date, h]));
  const existing = await db.workingDay.findMany({ where: { date: { gte: firstDate, lt: endDate } } });
  let syncedCount = 0;
  for (const row of existing) {
    if (!AUTO_SOURCES.includes(row.source)) continue;
    const day = row.date.toISOString().slice(0, 10);
    const h = byDate.get(day);
    if (h) {
      const description = /^cuti bersama/i.test(h.name) ? h.name : `${h.is_cuti_bersama ? 'Cuti Bersama' : 'Libur Nasional'}: ${h.name}`;
      syncedCount++;
      if (row.is_working_day || row.description !== description || row.source !== source) {
        await db.workingDay.update({ where: { date: row.date }, data: { is_working_day: false, description, source, updated_by: userId } });
      }
    } else if (row.source === source && source === 'GOOGLE_CALENDAR') {
      // Tanggal libur "belum pasti" yang digeser Google: kembalikan ke hari biasa.
      await db.workingDay.update({ where: { date: row.date }, data: { is_working_day: !weekend(row.date), description: weekend(row.date) ? 'Akhir pekan' : 'Hari kerja', source: 'CALENDAR_BASELINE', updated_by: userId } });
    }
  }
  return syncedCount;
}

export const syncNationalHolidays = async (user, year = new Date().getFullYear()) => {
  requireRole(user, ['SUPERADMIN', 'ADMIN_INTERNAL']);
  let holidays = [];
  let sourceOrigin = 'GOOGLE_CALENDAR';
  try {
    holidays = await fetchGoogleHolidays(year);
  } catch {
    // Offline / Google tidak terjangkau: pakai SKB 3 Menteri bawaan bila tersedia.
  }
  if (holidays.length === 0 && year === 2026) {
    holidays = OFFICIAL_2026_HOLIDAYS;
    sourceOrigin = 'SKB_3_MENTERI';
  }

  return prisma.$transaction(async tx => {
    const syncedCount = await applyHolidays(tx, year, holidays, sourceOrigin, user.id);
    await audit(tx, user, 'SYNC_NATIONAL_HOLIDAYS', 'WorkingDay', null, { year, count: syncedCount, sourceOrigin });
    return {
      success: true,
      count: syncedCount,
      source: sourceOrigin,
      year,
      message: `Berhasil menyinkronkan ${syncedCount} hari libur nasional dan cuti bersama (${sourceOrigin}).`,
    };
  });
};

// Sinkron otomatis (server): tahun berjalan dan tahun depan, agar tenggat lintas tahun tetap terhitung.
// Tiap tahun diproses terpisah: gagal ambil satu tahun tidak menghentikan tahun lain.
// Tahun tanpa data libur TIDAK dibuatkan kalender polos (libur akan terlewat); calculateDueAt
// lalu menolak dengan pesan jelas sampai admin melengkapi, dan kekosongan dicatat di log.
export async function autoSyncGoogleHolidays(now = new Date(), { fetchHolidays = fetchGoogleHolidays, db = prisma } = {}) {
  const year = now.getFullYear();
  const result = {};
  for (const y of [year, year + 1]) {
    let holidays = [];
    let source = 'GOOGLE_CALENDAR';
    try {
      holidays = await fetchHolidays(y);
    } catch (error) {
      result[`${y}_error`] = error.message;
    }
    if (!holidays.length && y === 2026) {
      holidays = OFFICIAL_2026_HOLIDAYS;
      source = 'SKB_3_MENTERI';
    }
    if (holidays.length) result[y] = await db.$transaction(tx => applyHolidays(tx, y, holidays, source));
    else result[`${y}_missing`] = `Data libur nasional/cuti bersama ${y} belum tersedia; lengkapi di Master Kalender Kerja.`;
  }
  return result;
}
