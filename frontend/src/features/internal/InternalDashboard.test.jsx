import React from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import * as AuthContext from '@/features/auth/AuthContext';
import * as Unified from '@/features/dashboard/UnifiedDashboard';
import { InternalDashboard } from './InternalDashboard';

afterEach(() => vi.restoreAllMocks());

const renderAt = () => render(
  <MemoryRouter initialEntries={['/internal']}>
    <Routes>
      <Route path="/internal" element={<InternalDashboard />} />
      <Route path="/internal/paraf" element={<p>Halaman Antrean Paraf</p>} />
    </Routes>
  </MemoryRouter>
);

describe('InternalDashboard', () => {
  it('mengarahkan Pemaraf ke Antrean Paraf, bukan Kendali Operasional', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ currentUser: { role: 'PEMARAF' } });
    vi.spyOn(Unified, 'UnifiedDashboard').mockReturnValue(<p>Kendali Operasional</p>);
    renderAt();
    expect(screen.getByText('Halaman Antrean Paraf')).toBeInTheDocument();
    expect(screen.queryByText('Kendali Operasional')).toBeNull();
  });

  it('tetap menampilkan Kendali Operasional untuk Kepala LPMQ', () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({ currentUser: { role: 'KEPALA_LPMQ' } });
    vi.spyOn(Unified, 'UnifiedDashboard').mockReturnValue(<p>Kendali Operasional</p>);
    renderAt();
    expect(screen.getByText('Kendali Operasional')).toBeInTheDocument();
  });
});
