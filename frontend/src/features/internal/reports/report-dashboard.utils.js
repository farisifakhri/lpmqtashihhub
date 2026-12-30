import { STATUS_LABELS } from './report-dashboard.config.js';

export const REPORT_TIME_ZONE = 'Asia/Jakarta';

const formatDateOnly = (year, month, day) =>
  `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

export const todayInJakarta = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: REPORT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const part = (type) => Number(parts.find((item) => item.type === type)?.value);
  return formatDateOnly(part('year'), part('month'), part('day'));
};

const shiftDate = (date, offset) => {
  const [year, month, day] = date.split('-').map(Number);
  const shifted = new Date(Date.UTC(year, month - 1, day + offset));
  return formatDateOnly(shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate());
};

export const periodForPreset = (preset, now = new Date()) => {
  const today = todayInJakarta(now);
  if (preset === 'all') return { preset, from: '', to: '' };
  if (preset === 'today') return { preset, from: today, to: today };
  if (preset === 'last7') return { preset, from: shiftDate(today, -6), to: today };
  if (preset === 'last30') return { preset, from: shiftDate(today, -29), to: today };
  if (preset === 'month') return { preset, from: `${today.slice(0, 7)}-01`, to: today };
  if (preset === 'year') return { preset, from: `${today.slice(0, 4)}-01-01`, to: today };
  if (preset === 'custom') return { preset, from: '', to: '' };
  throw new Error(`Periode laporan tidak dikenal: ${preset}`);
};

export const reportQueryForPeriod = (period) => {
  if (!period || period.preset === 'all') return {};
  if (!period.from || !period.to) return null;
  return { from: period.from, to: period.to };
};

export const formatReportDate = (value) => {
  if (!value) return 'Belum tercatat';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'Tidak tersedia';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: REPORT_TIME_ZONE,
  }).format(date);
};

export const formatReportValue = (value, type) => {
  if (value === null || value === undefined || value === '') return 'Belum tercatat';
  if (type === 'date') return formatReportDate(value);
  if (type === 'currency') {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(Number(value));
  }
  if (type === 'number') return new Intl.NumberFormat('id-ID').format(Number(value));
  if (type === 'decimal') return new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(Number(value));
  if (type === 'percent') return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(Number(value))}%`;
  if (type === 'status') return STATUS_LABELS[value] || value;
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'Belum tercatat';
  return String(value);
}
