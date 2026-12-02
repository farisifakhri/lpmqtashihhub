import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AssignmentStageDialog } from './AssignmentStageDialog';
import { registrationApi } from '@/api/registration.api';

vi.mock('@/api/registration.api', () => ({ registrationApi: { getAssignmentStages: vi.fn() } }));

// Jawaban server untuk pengajuan Perpanjangan: hanya tahap Dumi yang terbuka.
const EXTENSION_STAGES = [
  { key: 'INITIAL', allowed: false, reason: 'Pengajuan perpanjangan langsung masuk tahap dumi.' },
  { key: 'REVISION', allowed: false, reason: 'Keputusan terakhir mengalihkan naskah ke tahap dumi, bukan perbaikan.' },
  { key: 'DUMMY', allowed: true, reason: null },
];

const renderDialog = (onChoose = vi.fn(), registration_type = 'EXTENSION') => {
  render(<AssignmentStageDialog registration={{ id: 'reg-1', registration_type }} onClose={vi.fn()} onChoose={onChoose} />);
  return onChoose;
};

describe('AssignmentStageDialog: alasan tahap terkunci', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    registrationApi.getAssignmentStages.mockResolvedValue({ data: EXTENSION_STAGES });
  });

  it('menampilkan alasan mengapa Penugasan Awal terkunci untuk pengajuan perpanjangan', async () => {
    renderDialog();
    expect(await screen.findByText('Pengajuan perpanjangan langsung masuk tahap dumi.')).toBeInTheDocument();
  });

  it('hanya tahap yang diizinkan yang dapat dipilih', async () => {
    const onChoose = renderDialog();
    const dumi = await screen.findByRole('button', { name: /Penugasan Dumi/ });
    expect(dumi).not.toBeDisabled();
    expect(screen.getByRole('button', { name: /Penugasan Awal/ })).toBeDisabled();
    fireEvent.click(dumi);
    expect(onChoose).toHaveBeenCalledWith('DUMMY');
  });

  // Keputusan desain lama: tahap terkunci pada pendaftaran biasa tetap tanpa teks petunjuk.
  it.each(['NEW', 'FOREIGN_MANUSCRIPT'])('tidak menampilkan alasan untuk pendaftaran %s', async (type) => {
    renderDialog(vi.fn(), type);
    expect(await screen.findByRole('button', { name: /Penugasan Dumi/ })).not.toBeDisabled();
    expect(screen.queryByText('Pengajuan perpanjangan langsung masuk tahap dumi.')).not.toBeInTheDocument();
    expect(screen.queryByText(/mengalihkan naskah ke tahap dumi/i)).not.toBeInTheDocument();
  });
});
