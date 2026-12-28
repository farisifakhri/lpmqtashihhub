import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TwoFactorModal } from './TwoFactorModal';
import { authApi } from '@/api/auth.api';

vi.mock('@/api/auth.api', () => ({
  authApi: { getTwoFactor: vi.fn(), setupTwoFactor: vi.fn(), enableTwoFactor: vi.fn(), disableTwoFactor: vi.fn() },
}));

describe('TwoFactorModal', () => {
  beforeEach(() => vi.clearAllMocks());

  it('mengaktifkan lewat kode QR dan kode pertama', async () => {
    authApi.getTwoFactor.mockResolvedValue({ data: { enabled: false } });
    authApi.setupTwoFactor.mockResolvedValue({ data: { key: 'ABCD2345', qr: 'data:image/png;base64,AA==' } });
    authApi.enableTwoFactor.mockRejectedValueOnce(new Error('Kode belum cocok.')).mockResolvedValueOnce({ data: { enabled: true } });
    render(<TwoFactorModal isOpen onClose={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Mulai Aktifkan' }));
    expect(await screen.findByAltText('Kode QR untuk aplikasi autentikator')).toBeInTheDocument();
    expect(screen.getByText('ABCD2345')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Kode 6 angka'), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aktifkan' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Kode belum cocok.');
    fireEvent.click(screen.getByRole('button', { name: 'Aktifkan' }));
    expect(await screen.findByRole('status')).toHaveTextContent('Verifikasi dua langkah aktif');
  });

  it('mematikan hanya dengan kata sandi dan kode', async () => {
    authApi.getTwoFactor.mockResolvedValue({ data: { enabled: true } });
    authApi.disableTwoFactor.mockResolvedValue({ data: { enabled: false } });
    render(<TwoFactorModal isOpen onClose={() => {}} />);

    fireEvent.change(await screen.findByLabelText('Kata sandi'), { target: { value: 'Rahasia123' } });
    fireEvent.change(screen.getByLabelText('Kode 6 angka'), { target: { value: '222222' } });
    fireEvent.click(screen.getByRole('button', { name: 'Matikan' }));
    expect(await screen.findByRole('button', { name: 'Mulai Aktifkan' })).toBeInTheDocument();
    expect(authApi.disableTwoFactor).toHaveBeenCalledWith({ password: 'Rahasia123', code: '222222' });
  });
});
