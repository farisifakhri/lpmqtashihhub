import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { GoogleSignInSection } from './GoogleSignInSection';
import { LoginPage } from '../LoginPage';
import * as AuthContextModule from '../AuthContext';

const mockGoogleContext = {
  clientId: 'test-client-id.apps.googleusercontent.com',
  scriptLoadedSuccessfully: true,
};

vi.mock('@react-oauth/google', () => ({
  GoogleOAuthProvider: ({ children }) => <div data-testid="google-provider">{children}</div>,
  useGoogleOAuth: () => mockGoogleContext,
  GoogleLogin: ({ onSuccess, onError }) => (
    <div>
      <button type="button" onClick={() => onSuccess({ credential: 'mock-google-id-token' })}>
        Masuk dengan Google
      </button>
      <button type="button" onClick={() => onError()}>
        Simulasi Error Google
      </button>
    </div>
  ),
}));

describe('GoogleSignInSection & alur Login Google', () => {
  afterEach(() => { vi.unstubAllEnvs(); });
  const mockLoginWithGoogle = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    mockGoogleContext.clientId = 'test-client-id.apps.googleusercontent.com';
    mockGoogleContext.scriptLoadedSuccessfully = true;

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      login: vi.fn(),
      loginWithGoogle: mockLoginWithGoogle,
      isLoading: false,
      authError: '',
    });
  });

  it('tetap merender tombol Masuk dengan Google tanpa crash saat clientId kosong (CI)', () => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', '');
    mockGoogleContext.clientId = '';
    mockGoogleContext.scriptLoadedSuccessfully = false;

    render(<GoogleSignInSection onCredential={vi.fn()} onError={vi.fn()} />);

    expect(screen.getByRole('separator', { name: 'atau' })).toBeInTheDocument();
    const btn = screen.getByRole('button', { name: /Masuk dengan Google/i });
    expect(btn).toBeInTheDocument();
    expect(btn).toBeDisabled();
  });

  it('memanggil loginWithGoogle lalu mengarahkan ke /publisher untuk PENERBIT', async () => {
    mockLoginWithGoogle.mockResolvedValue({
      success: true,
      user: { id: 'u1', role: 'PENERBIT', roles: ['PENERBIT'] },
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/publisher" element={<div>Portal Penerbit</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }));

    await waitFor(() => {
      expect(mockLoginWithGoogle).toHaveBeenCalledWith('mock-google-id-token');
      expect(screen.getByText('Portal Penerbit')).toBeInTheDocument();
    });
  });

  it('mengarahkan ke /internal untuk akun internal dan menampilkan error saat gagal', async () => {
    mockLoginWithGoogle.mockResolvedValueOnce({
      success: true,
      user: { id: 'u2', role: 'VERIFIKATOR', roles: ['VERIFIKATOR'] },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/internal" element={<div>Portal Internal</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }));
    await waitFor(() => {
      expect(screen.getByText('Portal Internal')).toBeInTheDocument();
    });
    unmount();

    mockLoginWithGoogle.mockResolvedValueOnce({
      success: false,
      error: 'Akun Anda sedang dinonaktifkan. Hubungi admin LPMQ.',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/Akun Anda sedang dinonaktifkan/i);
    });

    fireEvent.click(screen.getByRole('button', { name: /Simulasi Error Google/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(/Gagal terhubung ke layanan Google/i);
  });

  it('mengarahkan NEEDS_REGISTRATION ke /register dan REGISTRATION_STATUS ke /cek-status', async () => {
    mockLoginWithGoogle.mockResolvedValueOnce({
      success: false,
      status: 'NEEDS_REGISTRATION',
      onboardingToken: 'onboard-jwt-1',
      profile: { email: 'calon@penerbit.co.id', name: 'Calon Penerbit' },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<div>Halaman Registrasi Penerbit</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }));
    await waitFor(() => {
      expect(screen.getByText('Halaman Registrasi Penerbit')).toBeInTheDocument();
    });
    unmount();

    mockLoginWithGoogle.mockResolvedValueOnce({
      success: false,
      status: 'REGISTRATION_STATUS',
      registrationStatus: 'DIAJUKAN',
      registrationCode: 'REG-PUB-PENDING1',
      email: 'calon@penerbit.co.id',
    });

    render(
      <MemoryRouter initialEntries={['/login']}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/cek-status" element={<div>Halaman Cek Status</div>} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: /Masuk dengan Google/i }));
    await waitFor(() => {
      expect(screen.getByText('Halaman Cek Status')).toBeInTheDocument();
    });
  });
});
