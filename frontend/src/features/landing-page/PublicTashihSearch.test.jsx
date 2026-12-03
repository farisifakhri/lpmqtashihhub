import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/api/public.api', () => ({
  publicApi: { tashihSearch: vi.fn() },
}));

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
};

const searchFor = async (keyword = 'warna') => {
  render(<PublicTashihSearch />);
  fireEvent.change(screen.getByLabelText('Kata kunci'), { target: { value: keyword } });
  fireEvent.click(screen.getByRole('button', { name: /Cari/ }));
  await waitFor(() => expect(publicApi.tashihSearch).toHaveBeenCalled());
};

describe('PublicTashihSearch', () => {
  beforeEach(() => {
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
    const frame = dialog.querySelector('iframe');
    expect(frame).toHaveAttribute('src', '/api/v1/public/verify-document/token-abc/sample-page');
    expect(frame.getAttribute('src')).not.toMatch(/\/file$/);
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
});
