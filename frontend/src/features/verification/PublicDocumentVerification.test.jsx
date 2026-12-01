import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublicDocumentVerification } from './PublicDocumentVerification';
import { publicApi } from '@/api/public.api';

const renderPdfPreview = vi.fn();
vi.mock('@/lib/pdf-qr', () => ({ renderPdfPreview: (...args) => renderPdfPreview(...args) }));

// jsdom belum menyediakan Blob#arrayBuffer (peramban sudah).
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function arrayBuffer() {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsArrayBuffer(this);
    });
  };
}

const TOKEN = 'fb52d39f-c2c6-4606-b8c3-e99ac785a214';
const show = () => render(
  <MemoryRouter initialEntries={[`/verify-documents/${TOKEN}`]}>
    <Routes><Route path="/verify-documents/:token" element={<PublicDocumentVerification />} /></Routes>
  </MemoryRouter>,
);
const sttPdf = () => new Response('%PDF-stt', {
  headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="STT_LPMQ_2026_6C3E0E.pdf"',
  },
});

describe('PublicDocumentVerification (tujuan QR STT)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:stt');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(publicApi, 'verifyDocument').mockResolvedValue({
      data: {
        document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/6C3E0E', title: "Mushaf Al-qur'an",
        publisher_name: 'Afdhal final test', service_name: "Mushaf Al-Qur'an 30 Juz", status: 'ISSUED', is_valid: true,
        issued_at: '2026-11-27T12:13:46Z', valid_until: '2028-11-26T12:13:46Z', signatories: [], original_file_available: true,
      },
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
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
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    renderPdfPreview.mockResolvedValue(['data:image/png;base64,STT']);

    show();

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

  it('menampilkan STT asli langsung di halaman sebagai gambar (tidak putih di ponsel)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sttPdf());
    vi.stubGlobal('fetch', fetchMock);
    renderPdfPreview.mockResolvedValue(['data:image/png;base64,STT']);
    const open = vi.spyOn(window, 'open');
    show();
    expect(await screen.findByAltText('STT asli dari arsip LPMQ, halaman 1')).toHaveAttribute('src', 'data:image/png;base64,STT');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/public/verify-document/${TOKEN}/file$`)));
    expect(screen.getByRole('link', { name: /Unduh/ })).toHaveAttribute('download', 'STT_LPMQ_2026_6C3E0E.pdf');
    expect(screen.getByLabelText('Unggah PDF surat untuk dibandingkan')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it('jatuh ke iframe bila halaman PDF gagal dirender menjadi gambar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    renderPdfPreview.mockRejectedValue(new Error('canvas tidak tersedia'));
    show();
    expect(await screen.findByTitle('STT asli dari arsip LPMQ')).toHaveAttribute('src', 'blob:stt');
  });

  it('menampilkan alasan bila berkas asli belum dibuka untuk publik', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Berkas asli STT ini belum dibuka untuk publik.' }), { status: 409 })));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('belum dibuka untuk publik');
    expect(screen.getByText('DOKUMEN RESMI TERCATAT & TERVERIFIKASI')).toBeInTheDocument();
  });
});
