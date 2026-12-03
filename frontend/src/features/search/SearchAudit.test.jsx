import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { matchesSearchQuery, normalizeSearchTerm } from '@/lib/search';
import { DocumentArchivePage } from '@/features/internal/DocumentArchivePage';
import { PentashihWorkspacePage } from '@/features/tashih/PentashihWorkspacePage';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { tashihApi } from '@/api/tashih.api';

describe('Search Audit: Debounce, Race Condition, Pagination Reset & Null-Safe Filtering', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('matchesSearchQuery aman terhadap null/undefined dan mengabaikan spasi serta huruf besar/kecil', () => {
    expect(normalizeSearchTerm('  Mushaf Standar  ')).toBe('mushaf standar');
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

    const input = screen.getByPlaceholderText('Cari naskah atau nomor permohonan...');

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
});
