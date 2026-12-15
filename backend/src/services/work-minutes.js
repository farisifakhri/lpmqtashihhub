// Hitung menit kerja efektif ASN (SLA LPMQ). 1 HK = 450 menit (Perpres 21/2023).
// Sen–Kam 07:30–12:00 + 13:00–16:00; Jumat 07:30–11:30 + 13:00–16:30. Semua waktu WIB.
// Salinan sisi frontend: frontend/src/lib/work-minutes.js. Ubah keduanya bersamaan.
export const MINUTES_PER_WORKDAY = 450;

const OFFSET = 7 * 3600000;
const DAY = 86400000;
const blocks = dow => (dow === 5 ? [[450, 690], [780, 990]] : [[450, 720], [780, 960]]);
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

export const weekdayRule = day => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

// f(t): menit kerja dari 07:30 sampai menit ke-m (sejak 00:00) pada hari itu.
export const workedUntil = (m, dow) => blocks(dow).reduce((sum, [a, b]) => sum + Math.max(0, Math.min(m, b) - a), 0);

// Durasi menit kerja antara dua waktu. Jam di hari libur/akhir pekan tidak dihitung sama sekali.
export function workMinutesBetween(start, end, isWorkingDay = weekdayRule) {
  const from = new Date(start).getTime() + OFFSET;
  const to = new Date(end).getTime() + OFFSET;
  if (!(to > from)) return 0;
  let total = 0;
  for (let dayStart = Math.floor(from / DAY) * DAY; dayStart < to; dayStart += DAY) {
    if (!isWorkingDay(isoDay(dayStart))) continue;
    const dow = new Date(dayStart).getUTCDay();
    total += workedUntil(Math.min(1440, (to - dayStart) / 60000), dow) - workedUntil(Math.max(0, (from - dayStart) / 60000), dow);
  }
  return total;
}

// Tenggat = waktu saat `minutes` menit kerja habis, dihitung maju dari `start`.
export function addWorkMinutes(start, minutes, isWorkingDay = weekdayRule) {
  const startMs = new Date(start).getTime();
  if (!(minutes > 0)) return new Date(startMs);
  let remaining = minutes;
  let dayStart = Math.floor((startMs + OFFSET) / DAY) * DAY;
  let cursor = (startMs + OFFSET - dayStart) / 60000;
  for (let i = 0; i < 3660; i++, dayStart += DAY, cursor = 0) {
    if (!isWorkingDay(isoDay(dayStart))) continue;
    for (const [a, b] of blocks(new Date(dayStart).getUTCDay())) {
      const from = Math.max(a, cursor);
      if (from >= b) continue;
      if (remaining <= b - from) return new Date(dayStart - OFFSET + (from + remaining) * 60000);
      remaining -= b - from;
    }
  }
  return null;
}

// Nilai SLA = MIN(1, target / MAX(1, durasi)).
export const slaRatio = (targetMinutes, usedMinutes) => Math.min(1, targetMinutes / Math.max(1, usedMinutes));
