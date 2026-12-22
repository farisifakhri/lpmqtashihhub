import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AccountSlaSummary } from './AccountSlaSummary';

const wib = (s) => new Date(`${s}+07:00`).toISOString();

describe('AccountSlaSummary', () => {
  it('menampilkan putaran perbaikan dan total SLA seluruh putaran', () => {
    render(<AccountSlaSummary sla={{
      round: 3, paused: false, started_at: wib('2026-12-08T09:00'), due_at: wib('2026-12-10T09:00'),
      completed_at: wib('2026-12-09T09:00'), target_minutes: 900, outcome: 'EARLY',
      total: { rounds: 3, used_minutes: 1140, target_minutes: 2700, sla_ratio: 1, status_label: 'Memenuhi SLA' },
    }} />);
    expect(screen.getByText('Pemeriksaan putaran ke-3')).toBeInTheDocument();
    expect(screen.getByText(/^Lebih Cepat 1 HK kerja/)).toBeInTheDocument();
    expect(screen.getByText('Tepat Waktu 100%')).toBeInTheDocument();
    expect(screen.getByText(/Total 3 putaran: Target 6 HK · Berjalan 2 HK 4 jam · Tepat Waktu 100%/)).toBeInTheDocument();
  });

  it('jeda saat berkas di tangan penerbit', () => {
    render(<AccountSlaSummary sla={{ round: 1, paused: true, due_at: wib('2026-12-10T09:00'), total: { rounds: 1 } }} />);
    expect(screen.getByText('Jeda SLA · Menunggu Penerbit')).toBeInTheDocument();
    expect(screen.queryByText(/Tepat Waktu|Terlambat/)).not.toBeInTheDocument();
  });
});
