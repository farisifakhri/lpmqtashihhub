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

  it('menampilkan dua pertanyaan konfirmasi wajib bagi dokumentator', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).toBeInTheDocument();
      expect(screen.getByText(/2\. Apakah sudah menerima 5 eksemplar dari penerbit\?/i)).toBeInTheDocument();
    });
  });

  it('menampilkan formulir alokasi lemari dan rak hanya jika kedua pertanyaan dijawab Ya', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).toBeInTheDocument();
    });

    // Awalnya form lokasi lemari belum muncul
    expect(screen.queryByPlaceholderText(/Misal: Lemari A, Lemari 02/i)).not.toBeInTheDocument();

    // Jawab Ya pada pertanyaan 1 saja
    const radioYesMaster = screen.getByLabelText(/Ya, sudah ada/i);
    fireEvent.click(radioYesMaster);
    expect(screen.queryByPlaceholderText(/Misal: Lemari A, Lemari 02/i)).not.toBeInTheDocument();

    // Jawab Ya pada pertanyaan 2
    const radioYes5Exemplars = screen.getByLabelText(/Ya, sudah menerima 5 eksemplar/i);
    fireEvent.click(radioYes5Exemplars);

    // Sekarang form lemari, rak, dan kode berkas harus muncul
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/Misal: Lemari A, Lemari 02/i)).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Misal: Rak 3, Tingkat 1/i)).toBeInTheDocument();
      expect(screen.getByPlaceholderText(/Misal: ARSIP-2026-M042/i)).toBeInTheDocument();
    });
  });

  it('Distributor hanya melihat detail (tanpa formulir arsip) dan error detail tampil dengan tombol Coba Lagi', async () => {
    AuthContextModule.useAuth.mockReturnValue({
      currentUser: { id: 'dist-1', name: 'Distributor', role: 'DISTRIBUTOR', roles: ['DISTRIBUTOR'] },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );
    expect(await screen.findByText(/Pencatatan arsip dilakukan oleh Dokumentator/i)).toBeInTheDocument();
    expect(screen.queryByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).not.toBeInTheDocument();
    unmount();

    DocumentationApiModule.documentationApi.getDocumentationDetail.mockRejectedValueOnce(new Error('Akses ditolak.'));
    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Akses ditolak.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(await screen.findByText(/Pencatatan arsip dilakukan oleh Dokumentator/i)).toBeInTheDocument();
  });

  it('dapat mengisi survei mutu fisik standar Tashih.go.id dan menyimpan arsip dokumentasi', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/documents?id=reg-001']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Survei Mutu Mushaf Fisik \(Format Resmi Tashih\.go\.id\)/i)).toBeInTheDocument();
    });

    // Centang Ya pada kedua pertanyaan
    fireEvent.click(screen.getByLabelText(/Ya, sudah ada/i));
    fireEvent.click(screen.getByLabelText(/Ya, sudah menerima 5 eksemplar/i));

    // Isi lokasi lemari & rak
    const cabinetInput = await screen.findByPlaceholderText(/Misal: Lemari A, Lemari 02/i);
    const shelfInput = screen.getByPlaceholderText(/Misal: Rak 3, Tingkat 1/i);
    const codeInput = screen.getByPlaceholderText(/Misal: ARSIP-2026-M042/i);

    fireEvent.change(cabinetInput, { target: { value: 'Lemari Master A' } });
    fireEvent.change(shelfInput, { target: { value: 'Rak 2' } });
    fireEvent.change(codeInput, { target: { value: 'ARSIP-2026-TEST' } });

    // Submit form
    const submitBtn = screen.getByRole('button', { name: /Simpan Dokumentasi & Arsip/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(DocumentationApiModule.documentationApi.saveDocumentationArchive).toHaveBeenCalledWith(
        'reg-001',
        expect.objectContaining({
          has_master_documentation: true,
          has_received_5_exemplars: true,
          storage_location: {
            cabinet: 'Lemari Master A',
            shelf: 'Rak 2',
            archive_code: 'ARSIP-2026-TEST',
          },
          survey: expect.objectContaining({
            print_quality: 'BAIK',
            paper_quality: 'BAIK',
            binding_quality: 'BAIK',
            font_clarity: 'BAIK',
            cover_finishing: 'BAIK',
          }),
        })
      );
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

    // Resi pengiriman 5 eksemplar tampil di panel dokumen
    expect(await screen.findByText(/JNE-RESI-001/i)).toBeInTheDocument();

    // Tombol Lihat PDF memanggil fileApi.viewOfficialDocument (bukan href tanpa token)
    const viewButtons = screen.getAllByRole('button', { name: /Lihat PDF/i });
    fireEvent.click(viewButtons[0]);
    expect(viewOfficialSpy).toHaveBeenCalledWith('doc-1');

    // Modal Riwayat menampilkan dokumen & linimasa tahapan yang rapi
    fireEvent.click(screen.getByRole('button', { name: /Riwayat Dokumen/i }));
    expect(await screen.findByText(/Linimasa Tahapan & Pengesahan/i)).toBeInTheDocument();
    expect(screen.getByText(/Draf dokumen resmi disusun/i)).toBeInTheDocument();
    expect(screen.getByText(/Naskah dumi bersih disetujui/i)).toBeInTheDocument();
  });

  it('menampilkan tombol Verifikasi QR dan QR PNG pada STT yang sudah terbit', async () => {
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

    const verifyLink = await screen.findByRole('link', { name: /Verifikasi QR/i });
    expect(verifyLink).toHaveAttribute('href', '/verify-documents/12345678-1234-1234-1234-123456789abc');
    expect(screen.getByRole('button', { name: /Unduh QR Code STT\/LPMQ\/2026\/009/i })).toBeInTheDocument();
  });
});

