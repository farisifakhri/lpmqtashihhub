import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublicDocumentVerification } from './PublicDocumentVerification';
import { publicApi } from '@/api/public.api';

describe('PublicDocumentVerification', () => {
  const TOKEN = '12345678-1234-1234-1234-123456789abc';

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('menampilkan Kepala LPMQ sebagai penandatangan (bukan Pemaraf), gambar QR, dan tautan cek-dokumen dengan token', async () => {
    vi.spyOn(publicApi, 'verifyDocument').mockResolvedValue({
      data: {
        document_type: 'SURAT_TANDA_TASHIH',
        document_no: 'STT/LPMQ/2026/001',
        title: 'Mushaf Uji Publik',
        publisher_name: 'PT Penerbit Uji',
        service_name: 'Mushaf Standar Usmani',
        status: 'ISSUED',
        issued_at: '2026-11-01T00:00:00Z',
        valid_until: '2028-11-01T00:00:00Z',
        is_valid: true,
        original_file_available: true,
        signatories: [
          { name_position_snapshot: 'Pemaraf Uji (Pemaraf)', signing_status: 'SIGNED' },
          { name_position_snapshot: "H. Abdul Aziz Sidqi, M.Ag. (Kepala Lajnah Pentashihan Mushaf Al-Qur'an)", signing_status: 'SIGNED' },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={[`/verify-documents/${TOKEN}`]}>
        <Routes>
          <Route path="/verify-documents/:token" element={<PublicDocumentVerification />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/DOKUMEN RESMI TERCATAT & TERVERIFIKASI/i)).toBeInTheDocument();
    });

    expect(screen.getByText(/H\. Abdul Aziz Sidqi, M\.Ag\./i)).toBeInTheDocument();
    expect(screen.queryByText(/Pemaraf Uji/i)).not.toBeInTheDocument();
    expect(screen.getByAltText(/QR Verifikasi STT\/LPMQ\/2026\/001/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Unduh QR \(PNG\)/i })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Cocokkan PDF yang Anda miliki/i })).toHaveAttribute(
      'href',
      `/cek-dokumen?token=${TOKEN}`
    );
  });
});
