import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import { SlaPercentBadge } from './SlaPercentBadge';
import { slaPercent } from '@/lib/work-minutes';

const wib = s => new Date(`${s}+07:00`);

describe('slaPercent (persen dari waktu terpakai)', () => {
  it.each([
    [180, 900, false, 'Memenuhi 20%'],
    [900, 900, false, 'Memenuhi 100%'],
    [1080, 900, true, 'Terlambat 20%'],
    [0, 900, false, 'Memenuhi 0%'],
  ])('%i dari %i menit -> %s', (used, target, late, label) => {
    expect(slaPercent(used, target)).toMatchObject({ late, label });
  });
});

describe('SlaPercentBadge', () => {
  afterEach(() => vi.useRealTimers());

  it('selesai: persen dihitung dari mulai sampai selesai (menit kerja)', () => {
    // Senin 08.00–11.00 = 180 menit kerja dari target 900.
    render(<SlaPercentBadge startAt={wib('2026-12-07T08:00')} endAt={wib('2026-12-07T11:00')} targetMinutes={900} />);
    expect(screen.getByText('Memenuhi 20%')).toBeInTheDocument();
  });

  it('lewat target: Terlambat dengan persen kelebihan', () => {
    // Senin 07.30 s.d. Rabu 07.30 = 900 menit; +180 menit (Rabu 07.30–10.30) = Terlambat 20%.
    render(<SlaPercentBadge startAt={wib('2026-12-07T07:30')} endAt={wib('2026-12-09T10:30')} targetMinutes={900} />);
    expect(screen.getByText('Terlambat 20%')).toBeInTheDocument();
  });

  it('berjalan: persen naik mengikuti jam kerja', () => {
    vi.useFakeTimers();
    vi.setSystemTime(wib('2026-12-07T09:00'));
    render(<SlaPercentBadge startAt={wib('2026-12-07T08:00')} targetMinutes={900} />);
    expect(screen.getByText('Memenuhi 6,7%')).toBeInTheDocument();
    act(() => { vi.setSystemTime(wib('2026-12-07T11:00')); vi.advanceTimersByTime(30000); });
    expect(screen.getByText('Memenuhi 20,1%')).toBeInTheDocument();
  });
});
