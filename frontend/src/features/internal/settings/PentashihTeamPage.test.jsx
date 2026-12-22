import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as confirmModule from '@/components/ui/confirm';
import { PentashihTeamPage } from './PentashihTeamPage';
import apiClient from '@/api/client';

vi.mock('@/api/client', () => ({ default: vi.fn() }));
vi.mock('@/api/master.api', () => ({ masterApi: { getPentashihCandidates: vi.fn(() => Promise.resolve({ data: [] })) } }));

const teams = [
  { id: 'legacy', name: 'Tim Reguler (Legacy)', status: 'INACTIVE', decree_no: 'SK-1', year: 2026, active_from: '2026-01-01', members: [] },
  { id: 'kelompok-1', name: 'Kelompok 1', status: 'ACTIVE', decree_no: 'SK-2', year: 2025, active_from: '2025-01-01', members: [] },
];

describe('PentashihTeamPage (hapus kelompok)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.mockImplementation((url, opts) => Promise.resolve(opts?.method === 'DELETE' ? { data: { id: 'legacy' } } : { data: teams }));
  });

  it('tombol Hapus hanya untuk kelompok Nonaktif dan memanggil DELETE setelah konfirmasi', async () => {
    vi.spyOn(confirmModule, 'confirmAction').mockReturnValue(true);
    render(<PentashihTeamPage />);
    const buttons = await screen.findAllByRole('button', { name: 'Hapus' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/master/distribution-teams/legacy', { method: 'DELETE' }));
    expect(await screen.findByText('Kelompok tim pentashih dihapus.')).toBeInTheDocument();
  });
});
