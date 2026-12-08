import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ContentConfiguration } from './ContentConfiguration';
import * as AuthContext from '@/features/auth/AuthContext';
import { masterApi } from '@/api/master.api';

describe('ContentConfiguration', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ currentUser: { role: 'SUPERADMIN', roles: ['SUPERADMIN'] } });
    vi.spyOn(masterApi, 'getJenisNaskahItems').mockResolvedValue({ data: [] });
  });

  it('menampilkan satu tabel master tanpa tabel konten lama', async () => {
    render(<MemoryRouter><ContentConfiguration /></MemoryRouter>);
    expect(await screen.findByText('Tarif & SLA per Item Jenis Naskah')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Tambah Item Jenis Naskah/i })).toBeInTheDocument();
    expect(screen.queryByText('Nama Konten')).not.toBeInTheDocument();
  });
});
