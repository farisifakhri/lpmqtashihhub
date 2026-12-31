import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

vi.mock('@/api/public.api', () => ({
  publicApi: { tashihSearch: vi.fn(), getSamplePage: vi.fn() },
}));
vi.mock('@/lib/pdf-qr', () => ({ renderPdfPreview: async () => ['data:image/png;base64,HAL1'] }));

import { publicApi } from '@/api/public.api';
import PublicTashihSearch from './PublicTashihSearch';

const row = {
  publisher_name: 'Yayasan Permata Hati',
  mushaf_name: "Al-Qur'an Kamil Tajwid Warna",
  description: 'Mushaf Standar Usmani',
  status: 'ISSUED',
  document_no: 'STT/LPMQ/2026/4A943E',
  tashih_code: null,
  ukuran: '29,7x20',
  preview_url: '/api/v1/public/verify-document/token-abc/sample-page',
  verify_path: '/verify-documents/token-abc',
};

const searchFor = async (keyword = 'warna', category) => {
  render(
    <MemoryRouter>
      <Routes>
        <Route path="/" element={<PublicTashihSearch />} />
        <Route path="/verify-documents/:token" element={<p>Halaman verifikasi QR</p>} />
      </Routes>
    </MemoryRouter>
  );
  if (category) fireEvent.change(screen.getByLabelText('Kategori Pencarian'), { target: { value: category } });
  fireEvent.change(screen.getByLabelText('Kata kunci'), { target: { value: keyword } });
  fireEvent.click(screen.getByRole('button', { name: /Cari/ }));
  await waitFor(() => expect(publicApi.tashihSearch).toHaveBeenCalled());
};

describe('PublicTashihSearch', () => {
  beforeEach(() => {
    publicApi.getSamplePage.mockReset().mockResolvedValue({ arrayBuffer: async () => new ArrayBuffer(5) });
    publicApi.tashihSearch.mockResolvedValue({
      data: [row],
      pagination: { page: 1, limit: 5, total: 1, total_pages: 1 },
    });
  });

  it('membuka contoh halaman naskah, bukan berkas STT', async () => {
    await searchFor();

    expect(await screen.findByText('Contoh Halaman Naskah')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Lihat contoh halaman' }));

    const dialog = await screen.findByRole('dialog');
    expect(await screen.findByAltText(/halaman 1$/)).toHaveAttribute('src', 'data:image/png;base64,HAL1');
    expect(publicApi.getSamplePage).toHaveBeenCalledWith('/api/v1/public/verify-document/token-abc/sample-page');
    // PDF di dalam iframe disambar aplikasi pengunduh seperti IDM.
    expect(dialog.querySelector('iframe, embed, object')).toBeNull();
  });

  it('tidak memuat contoh halaman sebelum diminta, dan menampilkan alasan bila gagal', async () => {
    publicApi.getSamplePage.mockReset().mockRejectedValue(Object.assign(new Error('Contoh halaman belum tersedia.'), { status: 409 }));
    await searchFor();
    const button = await screen.findByRole('button', { name: 'Lihat contoh halaman' });
    expect(publicApi.getSamplePage).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Contoh halaman belum tersedia.');
  });

  it('membuka kategori Nama Mushaf dari kartu beranda', () => {
    render(<MemoryRouter initialEntries={['/?category=mushaf']}><PublicTashihSearch /></MemoryRouter>);
    expect(screen.getByLabelText('Kategori Pencarian')).toHaveValue('mushaf');
  });

  it('menyembunyikan pratinjau bila contoh halaman tidak diunggah', async () => {
    publicApi.tashihSearch.mockResolvedValue({
      data: [{ ...row, preview_url: null }],
      pagination: { page: 1, limit: 5, total: 1, total_pages: 1 },
    });
    await searchFor();

    expect(await screen.findByText('Tidak tersedia')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Lihat contoh halaman' })).toBeNull();
  });

  it('menautkan tiap hasil ke halaman verifikasi yang sama dengan scan QR', async () => {
    await searchFor();
    expect(await screen.findByRole('link', { name: 'Cek Tanda Tashih' })).toHaveAttribute('href', '/verify-documents/token-abc');
  });

  it('langsung membuka halaman verifikasi bila nomor tashih persis cocok', async () => {
    await searchFor('stt/lpmq/2026/4a943e', 'number');
    expect(await screen.findByText('Halaman verifikasi QR')).toBeInTheDocument();
  });

  it('tetap menampilkan daftar bila nomor tashih hanya cocok sebagian', async () => {
    await searchFor('4A943E', 'number');
    expect(await screen.findByRole('link', { name: 'Cek Tanda Tashih' })).toBeInTheDocument();
  });
});
