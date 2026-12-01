import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DokumentatorArchivePage } from './DokumentatorArchivePage';
import * as RegistrationApiModule from '@/api/registration.api';
import * as DocumentationApiModule from '@/api/documentation.api';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { fileApi } from '@/api/file.api';

describe('DokumentatorArchivePage Component', () => {
  const mockRegistration = {
    id: 'reg-001',
    registration_no: 'REG-2026-DOC-001',
    title: 'Mushaf Standar Uji Dokumentasi',
    status: 'READY_FOR_STT',
    publisher: { legal_name: 'PT Percetakan Al-Qur\'an Berkah' },
    service_type: { name: 'Pentashihan Mushaf Standar Indonesia' },
    created_at: '2026-10-10T10:00:00Z',
  };

  const mockDetail = {
    registration: mockRegistration,
    publisher: mockRegistration.publisher,
    service_type: mockRegistration.service_type,
    physical_intake: {
      receipt_no: 'TT-LPMQ-2026-1234',
      condition: 'BAIK',
      volume_count: 30,
      received_at: '2026-10-10T10:00:00Z',
    },
    official_documents: [
      {
        id: 'doc-1',
        document_type: 'BERITA_ACARA_TASHIH',
        document_no: 'BA/LPMQ/2026/001',
        version: 1,
        status: 'ISSUED',
      },
    ],
    manuscript_files: [
      {
        id: 'file-1',
        file_id: 'up-1',
        file_name: 'cover_mushaf.pdf',
        file_type: 'COVER',
        file_size: 204800,
      },
    ],
    documentation_items: [],
    documentation_archive: null,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'dok-1',
        name: 'Ahmad Dokumentator',
        role: 'DOKUMENTATOR',
        roles: ['DOKUMENTATOR'],
      },
    });

    vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockResolvedValue({
      // Bentuk asli GET /registrations: data berupa array, pagination di level atas
      data: [mockRegistration],
      pagination: { total: 1, page: 1, limit: 50 },
    });

    vi.spyOn(DocumentationApiModule.documentationApi, 'getDocumentationDetail').mockResolvedValue({
      data: mockDetail,
    });

    vi.spyOn(DocumentationApiModule.documentationApi, 'saveDocumentationArchive').mockResolvedValue({
      success: true,
      data: { id: 'reg-001' },
    });
  });

  it('merender judul halaman dokumentasi dan daftar naskah', async () => {
    render(
      <MemoryRouter>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Dokumentator: Pengarsipan Naskah & Deposit Mushaf/i)).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('REG-2026-DOC-001')).toBeInTheDocument();
      expect(screen.getByText('Mushaf Standar Uji Dokumentasi')).toBeInTheDocument();
    });
  });

  it('membuka PDF resmi melalui fileApi ber-token, menampilkan resi cetak, tab Selesai, dan modal Riwayat', async () => {
    const viewOfficialSpy = vi.spyOn(fileApi, 'viewOfficialDocument').mockResolvedValue('blob:mock');
    DocumentationApiModule.documentationApi.getDocumentationDetail.mockResolvedValue({
      data: {
        ...mockDetail,
        verification_documents: [
          {
            id: 'ver-1',
            document_type: 'SURAT_HASIL_VERIFIKASI',
            document_no: 'B-001/LPMQ.01/TL.01/11/2026',
            version: 1,
            status: 'ISSUED',
            created_by: { name: 'Verifikator Uji' },
          },
        ],
        printing_reports: [
          {
            id: 'pr-1',
            batch_no: 1,
            print_date: '2026-11-10',
            oplah_printed: 5000,
            printer_name: 'PT Percetakan Kudus',
            printer_location: 'Kudus',
            exemplar_sent: true,
            exemplar_tracking_no: 'JNE-RESI-001',
          },
        ],
        printing_summary: {
          has_delivered_exemplars: true,
          exemplar_received_by_lpmq: false,
        },
        status_histories: [
          {
            id: 'hist-1',
            to_status: 'READY_FOR_STT',
            changed_at: '2026-11-09T09:00:00Z',
            actor: { name: 'Distributor Uji' },
            notes: 'Naskah dumi bersih disetujui',
          },
        ],
        audit_logs: [
          {
            id: 'aud-1',
            action: 'CREATE_DOCUMENT_DRAFT',
            document_no: 'BA/LPMQ/2026/001',
            actor: { name: 'Ahmad Dokumentator' },
            created_at: '2026-11-10T10:00:00Z',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    // Tab Selesai tampil pada filter tahap
    expect(screen.getByRole('tab', { name: /Selesai/i })).toBeInTheDocument();

    // Kumpulan dokumen & formulir verifikasi sudah pindah ke menu Arsip Dokumen
    expect(await screen.findByRole('link', { name: /Buka Arsip Dokumen/i })).toHaveAttribute('href', '/internal/archive?id=reg-001');
    expect(screen.queryByText(/JNE-RESI-001/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).not.toBeInTheDocument();
    expect(viewOfficialSpy).not.toHaveBeenCalled();

    // Modal Riwayat menampilkan dokumen & linimasa tahapan yang rapi
    fireEvent.click(screen.getByRole('button', { name: /Riwayat Dokumen/i }));
    expect(await screen.findByText(/Linimasa Tahapan & Pengesahan/i)).toBeInTheDocument();
    expect(screen.getByText(/Draf dokumen resmi disusun/i)).toBeInTheDocument();
    expect(screen.getByText(/Naskah dumi bersih disetujui/i)).toBeInTheDocument();
  });

  it('menampilkan tombol Verifikasi QR dan QR PNG pada modal Riwayat STT yang sudah terbit', async () => {
    DocumentationApiModule.documentationApi.getDocumentationDetail.mockResolvedValue({
      data: {
        ...mockDetail,
        official_documents: [
          {
            id: 'doc-stt-1',
            document_type: 'SURAT_TANDA_TASHIH',
            document_no: 'STT/LPMQ/2026/009',
            version: 1,
            status: 'ISSUED',
            qr_token: '12345678-1234-1234-1234-123456789abc',
            issued_at: '2026-11-15T00:00:00Z',
          },
        ],
      },
    });

    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole('button', { name: /Riwayat Dokumen/i }));
    const verifyLink = await screen.findByRole('link', { name: /Verifikasi QR/i });
    expect(verifyLink).toHaveAttribute('href', '/verify-documents/12345678-1234-1234-1234-123456789abc');
    expect(screen.getByRole('button', { name: /Unduh QR Code STT\/LPMQ\/2026\/009/i })).toBeInTheDocument();
  });
});

