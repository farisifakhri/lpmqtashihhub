import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PublisherVerificationSla } from './PublisherVerificationSla';

const assignment = (extra = {}) => ({
  id: 'asg-1',
  assigned_at: '2026-11-20T02:00:00.000Z',
  due_at: '2026-11-24T09:59:59.999Z',
  completed_at: null,
  sla_outcome: null,
  sla_working_days_used: null,
  ...extra,
});
const renderSla = (assignments) => render(<PublisherVerificationSla assignments={assignments} />);

describe('PublisherVerificationSla (SLA telaah verifikasi untuk penerbit)', () => {
  it('menampilkan "Sedang Berjalan" selama hasil SLA belum ditetapkan', () => {
    renderSla([assignment()]);
    expect(screen.getByText('Sedang Berjalan')).toBeInTheDocument();
    expect(screen.getByText('Masih dalam proses')).toBeInTheDocument();
    expect(screen.getByText(/disahkan Kepala LPMQ/i)).toBeInTheDocument();
  });

  it.each([
    ['ON_TIME', 'Tepat Waktu'],
    ['EARLY', 'Lebih Cepat dari Target'],
    ['LATE', 'Terlambat'],
  ])('memetakan %s menjadi label "%s"', (sla_outcome, label) => {
    renderSla([assignment({ sla_outcome, completed_at: '2026-11-24T03:00:00.000Z', sla_working_days_used: 2 })]);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText('2 hari kerja')).toBeInTheDocument();
    // Keterangan "menunggu pengesahan" hanya saat proses belum selesai.
    expect(screen.queryByText(/disahkan Kepala LPMQ/i)).not.toBeInTheDocument();
  });

  it('memakai penugasan terbaru bila verifikator pernah diganti', () => {
    renderSla([
      assignment({ id: 'lama', assigned_at: '2026-11-10T02:00:00.000Z', sla_outcome: 'LATE', sla_working_days_used: 9 }),
      assignment({ id: 'baru', assigned_at: '2026-11-20T02:00:00.000Z', sla_outcome: 'ON_TIME', sla_working_days_used: 2 }),
    ]);
    expect(screen.getByText('Tepat Waktu')).toBeInTheDocument();
    expect(screen.queryByText('Terlambat')).not.toBeInTheDocument();
  });

  it('lama telaah memakai menit kerja efektif dari verification_sla', () => {
    render(<PublisherVerificationSla
      assignments={[assignment({ sla_outcome: 'ON_TIME', completed_at: '2026-11-24T03:00:00.000Z', sla_working_days_used: 2 })]}
      sla={{ used_minutes: 750, target_minutes: 900 }}
    />);
    expect(screen.getByText('12 jam 30 menit kerja')).toBeInTheDocument();
    expect(screen.queryByText('2 hari kerja')).not.toBeInTheDocument();
  });

  it('tidak menampilkan apa pun bila belum ada penugasan verifikator', () => {
    const { container } = renderSla([]);
    expect(container).toBeEmptyDOMElement();
  });
});
