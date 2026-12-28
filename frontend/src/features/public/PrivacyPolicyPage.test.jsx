import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PrivacyPolicyPage } from './PrivacyPolicyPage';

describe('PrivacyPolicyPage', () => {
  it('merender seluruh bagian kebijakan privasi LPMQ, hak pengguna, dan footer publik', () => {
    render(
      <MemoryRouter initialEntries={['/kebijakan-privasi']}>
        <PrivacyPolicyPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole('heading', {
        level: 1,
        name: /Kebijakan Privasi Layanan Pentashihan Mushaf Al-Qur'an/i,
      })
    ).toBeInTheDocument();
    expect(screen.getByText(/Terakhir diperbarui: \d{1,2} \S+ \d{4}/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Kembali ke Beranda/i })).toHaveAttribute('href', '/');

    expect(screen.getByRole('heading', { level: 2, name: /1\. Pendahuluan & Pengelola Layanan/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /2\. Jenis Data yang Dikumpulkan/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /3\. Tujuan Penggunaan Data/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /4\. Perlindungan, Penyimpanan & Kerahasiaan Data/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /5\. Masa Penyimpanan Data/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /7\. Layanan Pihak Ketiga/i })).toBeInTheDocument();
    // Tanpa VITE_GA_MEASUREMENT_ID tidak ada pelacak, jadi tidak boleh disebut.
    expect(screen.queryByText(/Google Analytics/i)).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /8\. Hak Pengguna atas Data Pribadi/i })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: /10\. Kontak Resmi Layanan/i })).toBeInTheDocument();

    expect(screen.getByText(/https:\/\/tashihv2\.lpmqkemenag\.id/i)).toBeInTheDocument();
    expect(screen.getByText(/tidak menjual, menyewakan, memperdagangkan, atau membagikan/i)).toBeInTheDocument();
    // Login via Google sudah dihapus: tidak boleh ada lagi rujukan OAuth Google.
    expect(screen.queryByText(/Masuk dengan Google/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /myaccount\.google\.com/i })).not.toBeInTheDocument();

    const footer = screen.getByRole('contentinfo');
    expect(within(footer).getByRole('link', { name: 'Kebijakan Privasi' })).toHaveAttribute(
      'href',
      '/kebijakan-privasi'
    );
  });
});
