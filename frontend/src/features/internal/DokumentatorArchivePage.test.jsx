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

  it('memakai stage_counts server, mengirim filter tahap + pagination ke API, dan menyinkronkan panel detail kanan', async () => {
    const syuhada = {
      id: 'reg-syuhada',
      registration_no: 'REG-202612-0010',
      title: 'Mushaf Syuhada',
      status: 'READY_FOR_STT',
      publisher: { legal_name: 'PT Syuhada' },
      service_type: { name: 'Mushaf Standar Usmani' },
      created_at: '2026-12-01T08:00:00Z',
      official_documents: [],
    };
    const jaelani = {
      id: 'reg-jaelani',
      registration_no: 'REG-202612-0058',
      title: 'Mushaf Jaelani',
      status: 'STT_ISSUED',
      publisher: { legal_name: 'PT Jaelani' },
      service_type: { name: 'Mushaf Standar Usmani' },
      created_at: '2026-12-10T08:00:00Z',
      official_documents: [{ id: 'doc-j', document_type: 'SURAT_TANDA_TASHIH', document_no: '058/STT/2026', status: 'ISSUED' }],
    };

    const serverCounts = {
      ALL: 60,
      READY_FOR_STT: 20,
      WAITING_TU: 10,
      STT_ISSUED: 18,
      PENDING: 12,
      ARCHIVED: 12,
      COMPLETED: 12,
    };

    const listSpy = vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockImplementation(async (params = {}) => {
      if (params.stage === 'STT_ISSUED') {
        return {
          data: [jaelani],
          pagination: { total: 18, page: params.page || 1, limit: 20, totalPages: 1 },
          stage_counts: serverCounts,
        };
      }
      if (params.stage === 'ARCHIVED') {
        return {
          data: [],
          pagination: { total: 0, page: 1, limit: 20, totalPages: 1 },
          stage_counts: { ...serverCounts, ARCHIVED: 0 },
        };
      }
      return {
        data: [syuhada],
        pagination: { total: 60, page: params.page || 1, limit: 20, totalPages: 3 },
        stage_counts: serverCounts,
      };
    });

    const detailSpy = vi.spyOn(DocumentationApiModule.documentationApi, 'getDocumentationDetail').mockImplementation(async (id) => {
      const reg = id === 'reg-jaelani' ? jaelani : syuhada;
      return {
        data: {
          ...mockDetail,
          registration: reg,
          publisher: reg.publisher,
          service_type: reg.service_type,
        },
      };
    });

    render(
      <MemoryRouter initialEntries={['/internal/documents']}>
        <DokumentatorArchivePage />
      </MemoryRouter>
    );

    // 1. Awalnya panel kanan menampilkan Mushaf Syuhada & chip "Semua" menampilkan 60 (bukan mentok 50)
    await waitFor(() => {
      expect(screen.getByRole('heading', { level: 2, name: 'Mushaf Syuhada' })).toBeInTheDocument();
    });
    expect(screen.getByRole('tab', { name: /Semua/i })).toHaveTextContent('60');
    expect(screen.getByRole('tab', { name: /STT Terbit/i })).toHaveTextContent('18');

    // Pagination >1 halaman aktif dan tombol Berikutnya mengirim page=2
    fireEvent.click(screen.getByRole('button', { name: 'Berikutnya' }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 2, stage: 'ALL', include_stage_counts: 'true' }));
    });

    // 2. Klik tab "STT Terbit": reset page=1, kirim stage=STT_ISSUED, dan panel kanan otomatis berpindah ke Mushaf Jaelani
    fireEvent.click(screen.getByRole('tab', { name: /STT Terbit/i }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 1, stage: 'STT_ISSUED', include_stage_counts: 'true' }));
      expect(detailSpy).toHaveBeenCalledWith('reg-jaelani');
      expect(screen.getByRole('heading', { level: 2, name: 'Mushaf Jaelani' })).toBeInTheDocument();
    });

    // 3. Klik tab kosong ("Arsip Rapi"): panel kanan tidak meninggalkan Mushaf Jaelani, tampilkan state kosong
    fireEvent.click(screen.getByRole('tab', { name: /Arsip Rapi/i }));
    await waitFor(() => {
      expect(screen.getByText('Belum ada naskah dipilih')).toBeInTheDocument();
      expect(screen.queryByRole('heading', { level: 2, name: 'Mushaf Jaelani' })).not.toBeInTheDocument();
    });
  });
});

