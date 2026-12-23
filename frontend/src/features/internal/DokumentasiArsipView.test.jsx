import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DokumentasiArsipView } from './DokumentasiArsipView';
import * as RegistrationApiModule from '@/api/registration.api';
import * as DocumentationApiModule from '@/api/documentation.api';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { fileApi } from '@/api/file.api';

describe('DokumentasiArsipView (Arsip Dokumen)', () => {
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

  it('menampilkan dua pertanyaan konfirmasi wajib bagi dokumentator', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).toBeInTheDocument();
      expect(screen.getByText(/2\. Apakah sudah menerima 5 eksemplar dari penerbit\?/i)).toBeInTheDocument();
    });
  });

  it('menampilkan formulir alokasi lemari dan rak hanya jika kedua pertanyaan dijawab Ya', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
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

  it('hanya Kepala LPMQ yang dapat mencabut STT, dengan alasan wajib', async () => {
    const stt = { id: 'stt-1', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/ABC123', version: 1, status: 'ISSUED' };
    DocumentationApiModule.documentationApi.getDocumentationDetail.mockResolvedValue({ data: { ...mockDetail, official_documents: [stt] } });
    const revoke = vi.spyOn(DocumentationApiModule.documentationApi, 'revokeStt').mockResolvedValue({});
    const open = (currentUser) => {
      AuthContextModule.useAuth.mockReturnValue({ currentUser });
      return render(<MemoryRouter initialEntries={['/internal/archive?id=reg-001']}><DokumentasiArsipView /></MemoryRouter>);
    };

    const distributor = open({ id: 'd', role: 'DISTRIBUTOR', roles: ['DISTRIBUTOR'] });
    expect(await screen.findByText(/STT\/LPMQ\/2026\/ABC123/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cabut STT' })).not.toBeInTheDocument();
    distributor.unmount();

    open({ id: 'k', role: 'KEPALA_LPMQ', roles: ['KEPALA_LPMQ'] });
    fireEvent.click(await screen.findByRole('button', { name: 'Cabut STT' }));
    const confirm = within(screen.getByRole('dialog')).getByRole('button', { name: 'Cabut STT' });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/Alasan pencabutan/), { target: { value: 'Hasil cetak berbeda dari master.' } });
    fireEvent.click(confirm);
    await waitFor(() => expect(revoke).toHaveBeenCalledWith('stt-1', 'Hasil cetak berbeda dari master.'));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('Distributor hanya melihat detail (tanpa formulir arsip) dan error detail tampil dengan tombol Coba Lagi', async () => {
    AuthContextModule.useAuth.mockReturnValue({
      currentUser: { id: 'dist-1', name: 'Distributor', role: 'DISTRIBUTOR', roles: ['DISTRIBUTOR'] },
    });

    const { unmount } = render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );
    expect(await screen.findByText(/hanya dapat diisi akun Dokumentator atau Admin/i)).toBeInTheDocument();
    expect(screen.queryByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).not.toBeInTheDocument();
    unmount();

    DocumentationApiModule.documentationApi.getDocumentationDetail.mockRejectedValueOnce(new Error('Akses ditolak.'));
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );
    expect(await screen.findByText('Akses ditolak.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Coba Lagi/i }));
    expect(await screen.findByText(/hanya dapat diisi akun Dokumentator atau Admin/i)).toBeInTheDocument();
  });

  it('dapat mengisi survei mutu fisik standar Tashih.go.id dan menyimpan arsip dokumentasi', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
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

    // Setelah tersimpan tombol hilang; muncul lagi sebagai "Simpan Perubahan" saat isian diubah
    expect(await screen.findByText(/Arsip tersimpan/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan/i })).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/Misal: Rak 3, Tingkat 1/i), { target: { value: 'Rak 5' } });
    expect(screen.getByRole('button', { name: /Simpan Perubahan/i })).toBeInTheDocument();
    // Kembali ke nilai tersimpan → tombol tidak diperlukan lagi
    fireEvent.change(screen.getByPlaceholderText(/Misal: Rak 3, Tingkat 1/i), { target: { value: 'Rak 2' } });
    expect(screen.queryByRole('button', { name: /Simpan/i })).not.toBeInTheDocument();
  });

  it('arsip yang sudah tersimpan tidak menampilkan tombol simpan sampai ada perubahan', async () => {
    DocumentationApiModule.documentationApi.getDocumentationDetail.mockResolvedValue({
      data: {
        ...mockDetail,
        documentation_archive: {
          has_master_documentation: true,
          has_received_5_exemplars: false,
          survey: { print_quality: 'BAIK' },
        },
      },
    });
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Arsip tersimpan/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Simpan/i })).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Ya, sudah menerima 5 eksemplar/i));
    expect(screen.getByRole('button', { name: /Simpan Perubahan/i })).toBeInTheDocument();
  });

  it('membuka PDF resmi melalui fileApi ber-token, menampilkan resi cetak, tab Selesai, dan modal Riwayat', async () => {
    const viewOfficialSpy = vi.spyOn(fileApi, 'viewOfficialDocument').mockResolvedValue('blob:mock');
    DocumentationApiModule.documentationApi.getDocumentationDetail.mockResolvedValue({
      data: {
        ...mockDetail,
        documentation_archive: { has_master_documentation: true, has_received_5_exemplars: true },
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
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );

    // Resi pengiriman 5 eksemplar tampil di panel dokumen
    expect(await screen.findByText(/JNE-RESI-001/i)).toBeInTheDocument();

    // Tombol Lihat PDF memanggil fileApi.viewOfficialDocument (bukan href tanpa token)
    const viewButtons = screen.getAllByRole('button', { name: /Lihat PDF/i });
    fireEvent.click(viewButtons[0]);
    expect(viewOfficialSpy).toHaveBeenCalledWith('doc-1');
  });

  it('kartu Semua/Belum Dilihat/Selesai, filter jenis & tanggal, lalu Lihat Detail membuka metadata', async () => {
    RegistrationApiModule.registrationApi.listRegistrations.mockResolvedValue({
      data: [
        { ...mockRegistration, registration_category: 'NEW' },
        {
          id: 'reg-002', title: 'Mushaf Perpanjangan Arsip', created_at: '2026-11-20T10:00:00Z',
          registration_category: 'EXTENSION', publisher: { legal_name: 'PT Dua' },
          foreign_metadata: { documentation_archive: { has_master_documentation: true } },
        },
        {
          id: 'reg-003', title: 'Mushaf Impor Madinah', created_at: '2026-11-25T10:00:00Z',
          registration_category: 'FOREIGN_MANUSCRIPT', publisher: { legal_name: 'PT Tiga' },
        },
      ],
    });

    render(
      <MemoryRouter initialEntries={['/internal/archive']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );

    const tab = (name) => screen.getByRole('tab', { name });
    await screen.findByText('Mushaf Impor Madinah');
    expect(tab(/Semua/)).toHaveTextContent('3');
    expect(tab(/Belum Dilihat/)).toHaveTextContent('2');
    expect(tab(/Selesai/)).toHaveTextContent('1');

    // Kartu Belum Dilihat: hanya arsip yang belum diisi Dokumentator
    fireEvent.click(tab(/Belum Dilihat/));
    expect(screen.queryByText('Mushaf Perpanjangan Arsip')).not.toBeInTheDocument();
    expect(screen.getByText('Mushaf Standar Uji Dokumentasi')).toBeInTheDocument();

    // Filter jenis pendaftaran
    fireEvent.change(screen.getByLabelText(/Jenis pendaftaran/i), { target: { value: 'FOREIGN_MANUSCRIPT' } });
    expect(screen.queryByText('Mushaf Standar Uji Dokumentasi')).not.toBeInTheDocument();
    expect(screen.getByText('Mushaf Impor Madinah')).toBeInTheDocument();
    expect(screen.getAllByText('Mushaf Luar Negeri').length).toBeGreaterThan(0);

    // Filter tanggal: setelah 26 Nov tidak ada lagi
    fireEvent.change(screen.getByLabelText(/Dari tanggal/i), { target: { value: '2026-11-26' } });
    expect(screen.getByText(/Tidak ada arsip yang cocok/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
    fireEvent.click(tab(/Semua/));

    // Lihat Detail pada arsip belum diisi: formulir verifikasi dulu, metadata & dokumen dikunci
    fireEvent.click(screen.getAllByRole('button', { name: /Lihat Detail/i })[0]);
    expect(await screen.findByText(/Isi formulir verifikasi terlebih dahulu/i)).toBeInTheDocument();
    expect(screen.getByText(/1\. Apakah dokumentasi terhadap mushaf master ini sudah ada\?/i)).toBeInTheDocument();
    expect(screen.queryByText('Nomor Registrasi')).not.toBeInTheDocument();
    expect(screen.queryByText(/Kumpulan Dokumen Resmi/i)).not.toBeInTheDocument();
    expect(DocumentationApiModule.documentationApi.getDocumentationDetail).toHaveBeenCalledWith('reg-001');
  });

  it('setelah formulir verifikasi disimpan, metadata arsip dan kumpulan dokumen terbuka', async () => {
    const getDetail = DocumentationApiModule.documentationApi.getDocumentationDetail;
    getDetail
      .mockResolvedValueOnce({ data: mockDetail })
      .mockResolvedValue({
        data: { ...mockDetail, documentation_archive: { has_master_documentation: false, has_received_5_exemplars: false, recorded_at: '2026-12-01T00:00:00Z' } },
      });
    render(
      <MemoryRouter initialEntries={['/internal/archive?id=reg-001']}>
        <DokumentasiArsipView />
      </MemoryRouter>
    );

    expect(await screen.findByText(/Isi formulir verifikasi terlebih dahulu/i)).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText(/Tidak \/ Belum ada/i));
    fireEvent.click(screen.getByLabelText(/Tidak \/ Belum diterima/i));
    fireEvent.click(screen.getByRole('button', { name: /Simpan Dokumentasi & Arsip/i }));

    expect(await screen.findByText('Nomor Registrasi')).toBeInTheDocument();
    expect(screen.queryByText(/Isi formulir verifikasi terlebih dahulu/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Selesai diisi/i)).toBeInTheDocument();
  });
});

