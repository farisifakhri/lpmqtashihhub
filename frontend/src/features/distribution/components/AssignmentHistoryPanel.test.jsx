import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AssignmentHistoryPanel } from './AssignmentHistoryPanel';
import { registrationApi } from '@/api/registration.api';

vi.mock('@/api/registration.api', () => ({
  registrationApi: { listRegistrations: vi.fn() },
}));

const regWithHistory = {
  id: 'reg-1',
  registration_no: 'REG-202610-0007',
  title: 'Mushaf Syuhada',
  status: 'STT_ISSUED',
  publisher: { legal_name: 'PT Mushaf Berkah' },
  service_type: { name: 'Mushaf Tajwid Warna' },
  assignments: [
    {
      id: 'a1',
      iteration: 1,
      stage: 'INITIAL',
      status: 'COMPLETED',
      created_at: '2026-10-01T00:00:00Z',
      assignee: { name: 'H. Mustopa, M.Si' },
      reviews: [{ result: 'REVISION_REQUIRED', completed_at: '2026-10-08T00:00:00Z' }],
    },
    {
      id: 'a2',
      iteration: 2,
      stage: 'REVISION',
      status: 'COMPLETED',
      created_at: '2026-11-01T00:00:00Z',
      assignee: { name: 'Alvita Eka Rahmah, S.Ag' },
      reviews: [{ result: 'PASSED', completed_at: '2026-11-09T00:00:00Z' }],
    },
  ],
};

describe('AssignmentHistoryPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('memuat riwayat lewat segment TASHIH_HISTORY dan menampilkan jumlah iterasi', async () => {
    registrationApi.listRegistrations.mockResolvedValue({
      data: [regWithHistory],
      pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });

    render(<AssignmentHistoryPanel />);

    expect(await screen.findByText('Mushaf Syuhada')).toBeInTheDocument();
    expect(registrationApi.listRegistrations).toHaveBeenCalledWith(
      expect.objectContaining({ segment: 'TASHIH_HISTORY', page: 1 })
    );
    expect(screen.getByText('2 iterasi sidang')).toBeInTheDocument();
  });

  it('memakai segment dan judul dari prop untuk halaman naskah selesai', async () => {
    registrationApi.listRegistrations.mockResolvedValue({ data: [], pagination: { total: 0, page: 1, limit: 10, totalPages: 1 } });

    render(<AssignmentHistoryPanel segment="DISTRIBUTION_ARCHIVE" title="Naskah Selesai" emptyText="Belum ada arsip." />);

    expect(await screen.findByText('Belum ada arsip.')).toBeInTheDocument();
    expect(screen.getByText('Naskah Selesai')).toBeInTheDocument();
    expect(registrationApi.listRegistrations).toHaveBeenCalledWith(
      expect.objectContaining({ segment: 'DISTRIBUTION_ARCHIVE', page: 1 })
    );
  });

  it('membuka akordion dan menampilkan iterasi terbaru lebih dulu', async () => {
    registrationApi.listRegistrations.mockResolvedValue({
      data: [regWithHistory],
      pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });

    render(<AssignmentHistoryPanel />);
    fireEvent.click(await screen.findByRole('button', { name: /Riwayat Penugasan/i }));

    const iterationBadges = screen.getAllByText(/Iterasi #/);
    expect(iterationBadges.map((node) => node.textContent.trim())).toEqual(['Iterasi #2', 'Iterasi #1']);
    expect(screen.getByText('Naskah Perbaikan')).toBeInTheDocument();
    expect(screen.getByText('Alvita Eka Rahmah, S.Ag')).toBeInTheDocument();
  });

  it('menampilkan pesan kosong saat belum ada penugasan tercatat', async () => {
    registrationApi.listRegistrations.mockResolvedValue({
      data: [],
      pagination: { total: 0, page: 1, limit: 10, totalPages: 1 },
    });

    render(<AssignmentHistoryPanel />);

    expect(await screen.findByText('Belum ada penugasan sidang yang tercatat')).toBeInTheDocument();
  });

  it('mengirim kata kunci pencarian dan kembali ke halaman pertama', async () => {
    registrationApi.listRegistrations.mockResolvedValue({
      data: [regWithHistory],
      pagination: { total: 1, page: 1, limit: 10, totalPages: 1 },
    });

    render(<AssignmentHistoryPanel />);
    await screen.findByText('Mushaf Syuhada');

    fireEvent.change(screen.getByLabelText('Cari riwayat penugasan sidang'), {
      target: { value: 'Syuhada' },
    });
    fireEvent.submit(screen.getByLabelText('Cari riwayat penugasan sidang').closest('form'));

    await waitFor(() =>
      expect(registrationApi.listRegistrations).toHaveBeenLastCalledWith(
        expect.objectContaining({ segment: 'TASHIH_HISTORY', page: 1, search: 'Syuhada' })
      )
    );
  });
});
