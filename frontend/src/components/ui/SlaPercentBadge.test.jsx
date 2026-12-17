import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { SlaPercentBadge } from './SlaPercentBadge';
import { formatWorkMinutes, slaPercent } from '@/lib/work-minutes';

const wib = s => new Date(`${s}+07:00`);

describe('slaPercent (nilai SLA: 100% sampai batas, lalu turun)', () => {
  it.each([
    [180, 900, false, 'Tepat Waktu 100%'],
    [900, 900, false, 'Tepat Waktu 100%'],
    [1080, 900, true, 'Terlambat 83,3%'],
    [1800, 900, true, 'Terlambat 50%'],
  ])('%i dari %i menit -> %s', (used, target, late, label) => {
    expect(slaPercent(used, target)).toMatchObject({ late, label });
  });
});

describe('SlaPercentBadge', () => {
  afterEach(() => vi.useRealTimers());

  it('selesai dalam target: Tepat Waktu 100%', () => {
    // Senin 08.00–11.00 = 180 menit kerja dari target 900.
    render(<SlaPercentBadge startAt={wib('2026-12-07T08:00')} endAt={wib('2026-12-07T11:00')} targetMinutes={900} />);
    expect(screen.getByText('Tepat Waktu 100%')).toBeInTheDocument();
  });

  it('lewat target: Terlambat, nilai turun dari 100%', () => {
    // Senin 07.30 s.d. Rabu 07.30 = 900 menit; +180 menit (Rabu 07.30–10.30) -> 900/1080 = 83,3%.
    render(<SlaPercentBadge startAt={wib('2026-12-07T07:30')} endAt={wib('2026-12-09T10:30')} targetMinutes={900} />);
    expect(screen.getByText('Terlambat 83,3%')).toBeInTheDocument();
  });

  it('berjalan: tetap 100% selama 2 hari kerja, lalu turun mengikuti jam kerja', () => {
    vi.useFakeTimers();
    vi.setSystemTime(wib('2026-12-08T15:00'));
    render(<SlaPercentBadge startAt={wib('2026-12-07T07:30')} targetMinutes={900} />);
    expect(screen.getByText('Tepat Waktu 100%')).toBeInTheDocument();
    // Rabu 10.30: 1080 menit kerja terpakai -> 83,3%.
    act(() => { vi.setSystemTime(wib('2026-12-09T10:29:30')); vi.advanceTimersByTime(30000); });
    expect(screen.getByText('Terlambat 83,3%')).toBeInTheDocument();
  });
});

describe('formatWorkMinutes (hari kerja, 1 HK = 450 menit)', () => {
  it.each([
    [9654, '21 HK 3 jam 24 menit'],
    [900, '2 HK'],
    [750, '1 HK 5 jam'],
    [449, '7 jam 29 menit'],
    [45, '45 menit'],
  ])('%i menit -> %s', (minutes, label) => expect(formatWorkMinutes(minutes)).toBe(label));
});
