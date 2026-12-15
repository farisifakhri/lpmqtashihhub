import { describe, it, expect } from 'vitest';
import { dateTimeLabel, durationLabel } from './publisher-status';

describe('label waktu SLA', () => {
  it('menampilkan tanggal + jam:menit WIB', () => {
    expect(dateTimeLabel('2026-12-15T05:37:00Z')).toBe('15 Des 2026, 12:37 WIB');
    expect(dateTimeLabel(null)).toBe('Belum tersedia');
  });
  it('durasi hari/jam/menit', () => {
    expect(durationLabel((26 * 60 + 5) * 60000)).toBe('1 hari 2 jam 5 menit');
    expect(durationLabel(45 * 60000)).toBe('45 menit');
    expect(durationLabel(-5)).toBe('0 menit');
  });
});
