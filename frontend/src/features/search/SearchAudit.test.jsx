import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { matchesSearchQuery, normalizeSearchTerm } from '@/lib/search';
import { DocumentArchivePage } from '@/features/internal/DocumentArchivePage';
import { PentashihWorkspacePage } from '@/features/tashih/PentashihWorkspacePage';
import { SttWorkflowPanel } from '@/features/distribution/components/SttWorkflowPanel';
import { PublisherMasterRequestsPage } from '@/features/master-requests/PublisherMasterRequestsPage';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { tashihApi } from '@/api/tashih.api';
import { masterRequestApi } from '@/api/master-request.api';

describe('Search Audit: Debounce, Race Condition, Pagination Reset & Null-Safe Filtering', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('matchesSearchQuery aman terhadap null/undefined dan mengabaikan spasi serta huruf besar/kecil', () => {
    expect(normalizeSearchTerm('  Mushaf   Standar  ')).toBe('mushaf standar');
    expect(normalizeSearchTerm(null)).toBe('');
    expect(matchesSearchQuery('   ', [null, undefined])).toBe(true);
    expect(matchesSearchQuery('  al-huda ', [null, undefined, 'PT Penerbit Al-Huda'])).toBe(true);
    expect(matchesSearchQuery('tidak-ada', [null, 12345, 'PT Penerbit Al-Huda'])).toBe(false);
  });

  it('DocumentArchivePage men-debounce ketikan cepat, memotong spasi, dan mengabaikan respons lama', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'ver-1',
        name: 'Verifikator',
        role: 'VERIFIKATOR',
        roles: ['VERIFIKATOR'],
      },
    });

    let resolveSlow;
    const slowResponse = new Promise((resolve) => {
      resolveSlow = resolve;
    });

    const listSpy = vi.spyOn(registrationApi, 'listRegistrations')
      .mockResolvedValueOnce({
        data: [{ id: 'r-init', registration_no: 'REG-INIT', title: 'Naskah Awal', status: 'IN_VERIFICATION' }],
        pagination: { page: 1, totalPages: 2, total: 25 },
      })
      .mockImplementationOnce(() => slowResponse)
      .mockResolvedValueOnce({
        data: [{ id: 'r-final', registration_no: 'REG-FINAL', title: 'Mushaf Al-Kamil', status: 'COMPLETED' }],
        pagination: { page: 1, totalPages: 1, total: 1 },
      });

    render(
      <MemoryRouter>
        <DocumentArchivePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Naskah Awal')).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText('Cari no. registrasi, BAST, STT, judul naskah, atau penerbit...');

    // Ketik cepat beberapa karakter beruntun dalam <300ms -> hanya boleh mengirim 1 request
    fireEvent.change(input, { target: { value: 'm' } });
    fireEvent.change(input, { target: { value: 'mu' } });
    fireEvent.change(input, { target: { value: '  mushaf lama  ' } });

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(listSpy).toHaveBeenLastCalledWith({
        page: 1,
        limit: 20,
        search: 'mushaf lama',
      });
    });

    // Ketik kata kunci baru sebelum request sebelumnya selesai
    fireEvent.change(input, { target: { value: '  Al-Kamil  ' } });

    await waitFor(() => {
      expect(screen.getByText('Mushaf Al-Kamil')).toBeInTheDocument();
    });

    // Respons lama selesai belakangan -> tidak boleh menimpa Mushaf Al-Kamil
    resolveSlow({
      data: [{ id: 'r-stale', registration_no: 'REG-STALE', title: 'Naskah Usang', status: 'COMPLETED' }],
      pagination: { page: 1, totalPages: 1, total: 1 },
    });

    await waitFor(() => {
      expect(screen.getByText('Mushaf Al-Kamil')).toBeInTheDocument();
      expect(screen.queryByText('Naskah Usang')).not.toBeInTheDocument();
    });
  });

  it('PentashihWorkspacePage meneruskan parameter search ke server dan me-reset ke halaman 1', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pent-1',
        name: 'Pentashih Uji',
        role: 'PENTASHIH',
        roles: ['PENTASHIH'],
      },
    });

    const spy = vi.spyOn(tashihApi, 'getMyAssignments').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'asg-1',
          status: 'IN_PROGRESS',
          stage: 'INITIAL',
          registration: {
            id: 'reg-99',
            registration_no: 'REG-2026-099',
            title: 'Mushaf Bahriyah Pojok',
            status: 'TASHIH_IN_PROGRESS',
            publisher: { legal_name: 'PT Karya Utama' },
          },
          team: { name: 'Tim Pentashih I' },
          juz_items: [{ juz_number: 1 }],
          reviews: [],
        },
      ],
    });

    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Mushaf Bahriyah Pojok')).toBeInTheDocument();
    });

    const searchBox = screen.getByLabelText('Cari penugasan sidang pentashihan');
    fireEvent.change(searchBox, { target: { value: '  Bahriyah  ' } });

    await waitFor(() => {
      expect(spy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          page: 1,
          limit: 100,
          search: 'Bahriyah',
        })
      );
    });
  });

  it('SttWorkflowPanel memfilter berdasarkan nomor registrasi, nomor STT, dan penerbit serta memiliki tombol hapus', () => {
    render(
      <MemoryRouter>
        <SttWorkflowPanel
          distLoading={false}
          fetchDistributionData={vi.fn()}
          canAct={false}
          readyRegistrations={[
            {
              id: 'r-1',
              registration_no: 'REG-2026-101',
              title: 'Mushaf Al-Huda',
              status: 'READY_FOR_STT',
              publisher: { legal_name: 'PT Pustaka Almaida' },
              service_type: { name: 'Mushaf Standar' },
              official_documents: [{ id: 'd-1', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT-99/2026', status: 'DRAFT' }],
            },
            {
              id: 'r-2',
              registration_no: 'REG-2026-102',
              title: 'Mushaf An-Nur',
              status: 'STT_ISSUED',
              publisher: { legal_name: 'CV Cahaya Ilahi' },
              service_type: { name: 'Mushaf Pojok' },
              official_documents: [{ id: 'd-2', document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT-88/2026', status: 'ISSUED' }],
            },
          ]}
        />
      </MemoryRouter>
    );

    const searchInput = screen.getByLabelText('Cari pengajuan STT dan TU');
    fireEvent.change(searchInput, { target: { value: 'Almaida' } });
    expect(screen.getByText('Mushaf Al-Huda')).toBeInTheDocument();
    expect(screen.queryByText('Mushaf An-Nur')).not.toBeInTheDocument();

    fireEvent.change(searchInput, { target: { value: 'STT-88' } });
    expect(screen.getByText('Mushaf An-Nur')).toBeInTheDocument();
    expect(screen.queryByText('Mushaf Al-Huda')).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Hapus pencarian STT'));
    expect(screen.getByText('Mushaf Al-Huda')).toBeInTheDocument();
    expect(screen.getByText('Mushaf An-Nur')).toBeInTheDocument();
  });

  it('PublisherMasterRequestsPage mengirim kata kunci pencarian ke API dan mendukung hapus pencarian', async () => {
    const listMineSpy = vi.spyOn(masterRequestApi, 'listMine').mockResolvedValue({
      data: [
        {
          id: 'mr-1',
          request_code: 'PMQ-2026-01',
          status: 'DIAJUKAN',
          mushaf_type_label: 'Al-Qur\'an Standar Usmani',
          created_at: new Date().toISOString(),
        },
      ],
    });

    render(
      <MemoryRouter>
        <PublisherMasterRequestsPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('PMQ-2026-01')).toBeInTheDocument();
    });

    const input = screen.getByLabelText('Cari permohonan master mushaf');
    fireEvent.change(input, { target: { value: '  PMQ-2026   Usmani  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cari' }));

    await waitFor(() => {
      expect(listMineSpy).toHaveBeenCalledWith({ search: 'PMQ-2026 Usmani' });
    });

    fireEvent.click(screen.getByLabelText('Hapus pencarian permohonan master'));
    await waitFor(() => {
      expect(listMineSpy).toHaveBeenLastCalledWith();
    });
  });
});
