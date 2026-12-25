import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublicCertificateVerification } from './PublicCertificateVerification';
import apiClient from '@/api/client';

vi.mock('@/api/client', () => ({
  default: vi.fn(),
}));

describe('PublicCertificateVerification (Verifikasi QR Publik Sertifikat Penerbit)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('menampilkan status SAH jika nomor induk terdaftar resmi di pangkalan data LPMQ', async () => {
    apiClient.mockResolvedValueOnce({
      valid: true,
      status: 'SAH',
      data: {
        nomor_induk_penerbit: '31.74.26.10.19.001',
        legal_name: 'PT Percetakan Menara Kudus',
        address: 'Jl. Sunan Kudus No. 19, Kudus, Jawa Tengah',
        npwp: '01.345.678.9-501.000',
        nib: '9120008899112',
        decided_at: '2026-10-19T00:00:00.000Z',
        signed_by: 'Kepala dari Server, M.Ag.',
        verification_status: 'VERIFIED',
      },
    });

    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/31.74.26.10.19.001']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/SERTIFIKAT RESMI TERCATAT & TERVERIFIKASI/i)).toBeInTheDocument();
    });

    expect(screen.getByText('PT Percetakan Menara Kudus')).toBeInTheDocument();
    expect(screen.getByText('01.345.678.9-501.000')).toBeInTheDocument();
    expect(screen.getByText('9120008899112')).toBeInTheDocument();
    expect(screen.getByText(/Sertifikat Penerbit Resmi/i)).toBeInTheDocument();
    expect(screen.getByText('Kepala dari Server, M.Ag.')).toBeInTheDocument();
  });

  it('menampilkan status TIDAK TERDAFTAR jika nomor induk tidak ditemukan di database', async () => {
    apiClient.mockResolvedValueOnce({
      valid: false,
      status: 'TIDAK_TERDAFTAR',
    });

    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/99.99.99.99.99.999']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/SERTIFIKAT TIDAK TERDAFTAR/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/tidak ditemukan dalam pangkalan data resmi LPMQ/i)).toBeInTheDocument();
  });

  it('menampilkan status PALSU / TIDAK VALID jika format nomor terindikasi manipulasi', async () => {
    apiClient.mockResolvedValueOnce({
      valid: false,
      status: 'TIDAK_VALID',
    });

    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/KODE-PALSU-123']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/SERTIFIKAT TERINDIKASI TIDAK SAH \/ PALSU/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/Peringatan Keamanan/i)).toBeInTheDocument();
    expect(screen.getByText(/Laporkan ke LPMQ/i)).toBeInTheDocument();
  });
  it('status SAH hanya berasal dari server, termasuk untuk token demo lama', async () => {
    apiClient.mockResolvedValueOnce({ valid: false, status: 'TIDAK_VALID' });
    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/DEMO-SERTIFIKAT-2026']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText(/SERTIFIKAT TERINDIKASI TIDAK SAH/i)).toBeInTheDocument();
    expect(apiClient).toHaveBeenCalledWith('/public/verify-certificate/DEMO-SERTIFIKAT-2026');
  });

  it('menampilkan status TIDAK AKTIF tanpa data identitas bila penerbit dinonaktifkan', async () => {
    apiClient.mockResolvedValueOnce({
      valid: false, status: 'TIDAK_AKTIF',
      data: { nomor_induk_penerbit: '31.74.26.11.06.009', legal_name: 'PT Dummy Nonaktif' },
    });
    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/31.74.26.11.06.009']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText('SERTIFIKAT TIDAK AKTIF / DICABUT')).toBeInTheDocument();
    expect(screen.getByText('PT Dummy Nonaktif')).toBeInTheDocument();
    expect(screen.queryByText(/TERINDIKASI TIDAK SAH/)).not.toBeInTheDocument();
    expect(screen.getByText(`${window.location.origin}/verifikasi/sertifikat/31.74.26.11.06.009`)).toBeInTheDocument();
  });

  it('kolom Cek nomor induk lain memverifikasi nomor yang diketik', async () => {
    apiClient.mockResolvedValue({ valid: false, status: 'TIDAK_TERDAFTAR' });
    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat/99.99.99.99.99.999']}>
        <Routes>
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByText('SERTIFIKAT TIDAK TERDAFTAR');
    fireEvent.change(screen.getByLabelText('Nomor induk penerbit'), { target: { value: '31.74.26.11.06.014' } });
    fireEvent.click(screen.getByRole('button', { name: /Cek/ }));
    await waitFor(() => expect(apiClient).toHaveBeenLastCalledWith('/public/verify-certificate/31.74.26.11.06.014'));
  });
  it('tanpa nomor induk menampilkan halaman pencarian, bukan status palsu', async () => {
    render(
      <MemoryRouter initialEntries={['/verifikasi/sertifikat']}>
        <Routes>
          <Route path="/verifikasi/sertifikat" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByText('Verifikasi Sertifikat Penerbit')).toBeInTheDocument();
    expect(screen.queryByText(/TERINDIKASI TIDAK SAH/)).not.toBeInTheDocument();
    expect(apiClient).not.toHaveBeenCalled();
  });

  it('tombol Kembali kembali ke halaman sebelumnya, bukan ke beranda', async () => {
    apiClient.mockResolvedValue({ valid: false, status: 'TIDAK_TERDAFTAR' });
    render(
      <MemoryRouter initialEntries={['/internal/surveys', '/verifikasi/sertifikat/99.99.99.99.99.999']} initialIndex={1}>
        <Routes>
          <Route path="/internal/surveys" element={<p>Halaman sebelumnya</p>} />
          <Route path="/verifikasi/sertifikat/:nomorInduk" element={<PublicCertificateVerification />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByText('SERTIFIKAT TIDAK TERDAFTAR');
    fireEvent.click(screen.getAllByRole('button', { name: /Kembali/ })[0]);
    expect(await screen.findByText('Halaman sebelumnya')).toBeInTheDocument();
  });
});
