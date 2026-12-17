// Menit kerja efektif ASN untuk SLA LPMQ (1 HK = 450 menit), waktu WIB.
// Salinan dari backend/src/services/work-minutes.js. Ubah keduanya bersamaan.
export const MINUTES_PER_WORKDAY = 450;

const OFFSET = 7 * 3600000;
const DAY = 86400000;
const blocks = dow => (dow === 5 ? [[450, 690], [780, 990]] : [[450, 720], [780, 960]]);
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);
const workedUntil = (m, dow) => blocks(dow).reduce((sum, [a, b]) => sum + Math.max(0, Math.min(m, b) - a), 0);

export const jakartaDay = value => isoDay(new Date(value).getTime() + OFFSET);
export const weekdayRule = day => ![0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay());

// Kalender dari server: holidays = Senin–Jumat yang libur/cuti bersama; workdays = Sabtu/Minggu yang masuk kerja.
export const makeCalendar = (holidays = [], workdays = []) => {
  const off = new Set(holidays);
  const on = new Set(workdays);
  return day => on.has(day) || (weekdayRule(day) && !off.has(day));
};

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

// Apakah saat ini jam kerja (jam SLA sedang berjalan).
export const isWorkingNow = (now, isWorkingDay = weekdayRule) => workMinutesBetween(now - 1000, now, isWorkingDay) > 0;

// "12 jam 30 menit" / "30 jam" / "45 menit" dari menit kerja (tanpa detik).
// Dalam hari kerja (1 HK = 450 menit): "20 HK 3 jam 54 menit", "2 HK", "7 jam 29 menit".
export function formatWorkMinutes(minutes) {
  const total = Math.max(0, Math.round(minutes));
  if (total === 0) return minutes > 0 ? '< 1 menit' : '0 menit';
  const hk = Math.floor(total / MINUTES_PER_WORKDAY);
  const rest = total % MINUTES_PER_WORKDAY;
  const h = Math.floor(rest / 60);
  const m = rest % 60;
  return [hk && `${hk} HK`, h && `${h} jam`, m && `${m} menit`].filter(Boolean).join(' ');
}

// Nilai SLA (menit kerja efektif): Tepat Waktu 100% selama dalam target; lewat target turun = target ÷ terpakai
// (sama dengan slaRatio backend), mis. target 900, terpakai 1080 -> Terlambat 83,3%.
export function slaPercent(usedMinutes, targetMinutes) {
  const target = Math.max(1, targetMinutes || 0);
  const used = Math.max(0, usedMinutes || 0);
  const late = used > target;
  const value = late ? (target / used) * 100 : 100;
  const text = value.toLocaleString('id-ID', { maximumFractionDigits: 1 });
  return { late, value, label: `${late ? 'Terlambat' : 'Tepat Waktu'} ${text}%` };
}
