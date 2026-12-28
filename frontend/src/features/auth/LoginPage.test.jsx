import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { LoginPage } from './LoginPage';
import * as AuthContextModule from './AuthContext';

describe('LoginPage Protected Area Verification', () => {
  const mockLogin = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();

    localStorage.removeItem('lpmq-theme');
    document.documentElement.classList.remove('dark');

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      login: mockLogin,
      isLoading: false,
      authError: '',
    });
  });

  it('toggles the global theme using the Switcher without changing the global document theme', () => {
    const { container } = render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const page = container.firstElementChild;

    expect(page).toBeInTheDocument();

    // Initial state: light
    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('lpmq-theme')).toBe('light');

    // Click Switcher -> Dark
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Aktifkan mode gelap',
      })
    );

    expect(document.documentElement).toHaveClass('dark');
    expect(localStorage.getItem('lpmq-theme')).toBe('dark');

    // Click Switcher -> Light
    fireEvent.click(
      screen.getByRole('button', {
        name: 'Aktifkan mode terang',
      })
    );

    expect(document.documentElement).not.toHaveClass('dark');
    expect(localStorage.getItem('lpmq-theme')).toBe('light');
  });

  it('meminta kode autentikator setelah kata sandi benar, lalu mengirimnya bersama kredensial', async () => {
    mockLogin
      .mockResolvedValueOnce({ success: false, twoFactorRequired: true })
      .mockResolvedValueOnce({ success: false, code: 'TWO_FACTOR_INVALID', error: 'Kode verifikasi salah atau sudah dipakai.' });
    render(<MemoryRouter><LoginPage /></MemoryRouter>);
    fireEvent.change(screen.getByLabelText('Alamat email'), { target: { value: 'petugas@lpmq.test' } });
    fireEvent.change(screen.getByLabelText('Kata sandi'), { target: { value: 'Rahasia123' } });
    expect(screen.queryByLabelText('Kode verifikasi')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Sistem/i }));

    const code = await screen.findByLabelText('Kode verifikasi');
    expect(mockLogin).toHaveBeenLastCalledWith('petugas@lpmq.test', 'Rahasia123');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    fireEvent.change(code, { target: { value: '12a3456' } });
    expect(code).toHaveValue('123456');
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Sistem/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Kode verifikasi salah');
    expect(mockLogin).toHaveBeenLastCalledWith('petugas@lpmq.test', 'Rahasia123', '123456');
    expect(code).toHaveValue('');
  });

  it('renders all key elements of the protected login screen intact', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    // Header and Branding
    expect(screen.getByAltText('Kementerian Agama RI')).toBeInTheDocument();
    expect(screen.getByAltText('LPMQ')).toBeInTheDocument();
    expect(screen.getByText('Akses Sistem Pentashihan')).toBeInTheDocument();
    expect(screen.getByText(/Gunakan akun resmi untuk mengakses layanan/i)).toBeInTheDocument();
    expect(screen.getByText(/Lajnah Pentashihan Mushaf Al-Quran/i)).toBeInTheDocument();
    expect(screen.getByText(/Sistem Informasi Layanan Surat Tanda Tashih/i)).toBeInTheDocument();

    // Form inputs and controls
    expect(screen.getByLabelText(/Alamat email/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^kata sandi$/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Masuk ke Sistem/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Registrasi penerbit/i })).toBeInTheDocument();
    expect(screen.getByText(/Lajnah Pentashihan Mushaf Al-Qur'an © 2026 Kementerian Agama RI/i)).toBeInTheDocument();
  });

  it('toggles password visibility with accessible label', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const passwordInput = screen.getByLabelText(/^kata sandi$/i);
    expect(passwordInput).toHaveAttribute('type', 'password');

    const toggleBtn = screen.getByLabelText('Tampilkan kata sandi');
    fireEvent.click(toggleBtn);

    expect(passwordInput).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('Sembunyikan kata sandi')).toBeInTheDocument();
  });

  it('submits credentials through auth context', async () => {
    mockLogin.mockResolvedValue({ success: true, user: { role: 'PENERBIT' } });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Alamat email/i), { target: { value: 'user@example.com' } });
    fireEvent.change(screen.getByLabelText(/^kata sandi$/i), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Sistem/i }));

    await waitFor(() => {
      expect(mockLogin).toHaveBeenCalledWith('user@example.com', 'secret123');
    });
  });

  it('setelah login kembali ke halaman asal beserta query tugasnya', async () => {
    mockLogin.mockResolvedValue({ success: true, user: { roles: ['VERIFIKATOR'] } });
    const Here = () => { const l = useLocation(); return <p>di {l.pathname}{l.search}</p>; };
    render(
      <MemoryRouter initialEntries={[{ pathname: '/login', state: { from: { pathname: '/internal/tashih', search: '?assignment_id=123' } } }]}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="*" element={<Here />} />
        </Routes>
      </MemoryRouter>
    );
    fireEvent.change(screen.getByLabelText(/Alamat email/i), { target: { value: 'v@lpmq.id' } });
    fireEvent.change(screen.getByLabelText(/^kata sandi$/i), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Sistem/i }));
    expect(await screen.findByText('di /internal/tashih?assignment_id=123')).toBeInTheDocument();
  });

  it('renders Lupa kata sandi button and opens ForgotPasswordModal', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    const forgotBtn = screen.getByRole('button', { name: /Lupa kata sandi\?/i });
    expect(forgotBtn).toBeInTheDocument();

    fireEvent.click(forgotBtn);
    expect(screen.getByText('Pemulihan Kata Sandi Akun')).toBeInTheDocument();
  });

  it('renders publisher not approved banner when login fails with PUBLISHER_NOT_APPROVED', async () => {
    mockLogin.mockResolvedValue({
      success: false,
      error: 'Akun penerbit Anda belum disetujui atau masih dalam proses verifikasi petugas.',
      code: 'PUBLISHER_NOT_APPROVED',
    });

    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/Alamat email/i), { target: { value: 'pending@publisher.com' } });
    fireEvent.change(screen.getByLabelText(/^kata sandi$/i), { target: { value: 'Secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /Masuk ke Sistem/i }));

    await waitFor(() => {
      expect(screen.getByTestId('publisher-not-approved-banner')).toBeInTheDocument();
      expect(screen.getByText(/Pendaftaran Sedang Menunggu Verifikasi/i)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /Cek Status Pendaftaran/i })).toHaveAttribute('href', '/cek-status');
    });
  });

  it('tidak lagi menampilkan opsi masuk dengan Google', () => {
    render(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>
    );

    expect(screen.queryByRole('button', { name: /Masuk dengan Google/i })).not.toBeInTheDocument();
    expect(screen.queryByRole('separator', { name: 'atau' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute('href', '/kebijakan-privasi');
  });
});
