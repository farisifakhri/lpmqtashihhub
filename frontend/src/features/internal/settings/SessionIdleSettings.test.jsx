import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/api/system.api', () => ({
  systemApi: {
    getSessionIdlePolicies: vi.fn(),
    setSessionIdlePolicy: vi.fn(),
    deleteSessionIdlePolicy: vi.fn(),
  },
}));

import { systemApi } from '@/api/system.api';
import { SessionIdleSettings } from './SessionIdleSettings';

const policy = {
  default_minutes: 60,
  roles: [{ id: 'p', role: 'PENERBIT', idle_minutes: 30 }],
  allowed_minutes: [15, 30, 45, 60, 90, 120, 240, 480],
};

describe('SessionIdleSettings', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    systemApi.getSessionIdlePolicies.mockResolvedValue({ data: policy });
    systemApi.setSessionIdlePolicy.mockResolvedValue({ data: {} });
    systemApi.deleteSessionIdlePolicy.mockResolvedValue({});
  });

  it('menyimpan batas umum yang baru dipilih', async () => {
    render(<SessionIdleSettings />);

    const select = await screen.findByLabelText('Batas umum (semua peran)');
    expect(select).toHaveValue('60');
    fireEvent.change(select, { target: { value: '45' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Simpan/ })[0]);

    await waitFor(() => expect(systemApi.setSessionIdlePolicy)
      .toHaveBeenCalledWith({ role: null, idle_minutes: 45 }));
  });

  it('menyimpan pengecualian per peran', async () => {
    render(<SessionIdleSettings />);

    const select = await screen.findByLabelText('Penerbit');
    fireEvent.change(select, { target: { value: '15' } });
    fireEvent.click(screen.getAllByRole('button', { name: /Simpan/ })[1]);

    await waitFor(() => expect(systemApi.setSessionIdlePolicy)
      .toHaveBeenCalledWith({ role: 'PENERBIT', idle_minutes: 15 }));
  });

  it('menambahkan pengecualian untuk peran yang belum punya aturan', async () => {
    render(<SessionIdleSettings />);

    const roleSelect = await screen.findByLabelText('Tambah pengecualian');
    // Penerbit sudah punya aturan sendiri, jadi tidak ditawarkan lagi di daftar tambah.
    expect(screen.queryByRole('option', { name: 'Penerbit' })).toBeNull();
    fireEvent.change(roleSelect, { target: { value: 'SUPERADMIN' } });
    fireEvent.change(screen.getByLabelText('Batas'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: /Tambah/ }));

    await waitFor(() => expect(systemApi.setSessionIdlePolicy)
      .toHaveBeenCalledWith({ role: 'SUPERADMIN', idle_minutes: 120 }));
  });

  it('tombol Simpan mati selama nilai belum diubah', async () => {
    render(<SessionIdleSettings />);

    await screen.findByLabelText('Batas umum (semua peran)');
    expect(screen.getAllByRole('button', { name: /Simpan/ })[0]).toBeDisabled();
  });
});
