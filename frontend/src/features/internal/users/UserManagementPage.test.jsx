import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { UserManagementPage } from './UserManagementPage';
import * as AuthContextModule from '@/features/auth/AuthContext';
import * as UserApiModule from '@/api/user.api';

describe('UserManagementPage Component', () => {
  beforeEach(() => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'admin-1',
        name: 'Super Admin LPMQ',
        role: 'SUPERADMIN',
        roles: ['SUPERADMIN'],
      },
    });

    vi.spyOn(UserApiModule.userApi, 'listUsers').mockResolvedValue({
      success: true,
      data: {
        items: [
          {
            id: 'user-1',
            name: 'Ahmad Verifikator, S.Ag',
            email: 'verifikator@lpmq.kemenag.go.id',
            nip: '198502022010011002',
            status: 'ACTIVE',
            roles: ['VERIFIKATOR'],
            created_at: new Date().toISOString(),
          },
          {
            id: 'user-2',
            name: 'H. Abdul Aziz Sidqi, M.Ag.',
            email: 'kepala@lpmq.kemenag.go.id',
            nip: '197106061998031006',
            status: 'ACTIVE',
            roles: ['KEPALA_LPMQ', 'SUPERADMIN'],
            created_at: new Date().toISOString(),
          },
        ],
        pagination: { total: 2, page: 1, limit: 20, totalPages: 1 },
      },
    });
  });

  it('merender judul halaman dan daftar pengguna dengan badge multi-role', async () => {
    render(
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Manajemen Pengguna & Penugasan Peran/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('Ahmad Verifikator, S.Ag')).toBeInTheDocument();
      expect(screen.getByText('verifikator@lpmq.kemenag.go.id')).toBeInTheDocument();
      expect(screen.getByText('H. Abdul Aziz Sidqi, M.Ag.')).toBeInTheDocument();
      expect(screen.getByText('kepala@lpmq.kemenag.go.id')).toBeInTheDocument();
    });
  });

  it('dapat membuka modal Tambah Pengguna Baru dan menampilkan opsi multi-role', async () => {
    render(
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Ahmad Verifikator, S.Ag')).toBeInTheDocument();
    });

    const addBtn = screen.getByText('Tambah Pengguna Baru');
    fireEvent.click(addBtn);

    expect(screen.getByPlaceholderText(/Contoh: Dr. H. Ahmad Fauzan, M.Ag/i)).toBeInTheDocument();
    expect(screen.getByText(/Pilih Semua Role \(Akses Penuh\)/i)).toBeInTheDocument();
    expect(screen.getAllByText('Helper Admin').length).toBeGreaterThanOrEqual(2);
  });

  it('dapat melakukan pencarian, menampilkan ringkasan footer, dan mereset filter', async () => {
    const listSpy = vi.spyOn(UserApiModule.userApi, 'listUsers');

    render(
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Ahmad Verifikator, S.Ag')).toBeInTheDocument();
    });

    // Cek ringkasan footer selalu muncul
    expect(screen.getByText(/Menampilkan/i)).toBeInTheDocument();

    // Input pencarian
    const searchInput = screen.getByPlaceholderText(/Cari nama, nama PT\/penerbit, email, NIP\/Non-PNS, atau peran.../i);
    fireEvent.change(searchInput, { target: { value: 'Ahmad' } });

    // Submit form pencarian
    const searchBtn = screen.getByRole('button', { name: 'Cari' });
    fireEvent.click(searchBtn);

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'Ahmad',
          page: 1,
        })
      );
    });

    // Indikator filter aktif dan info footer muncul
    await waitFor(() => {
      expect(screen.getByText(/Filter Aktif:/i)).toBeInTheDocument();
      expect(screen.getAllByText(/“Ahmad”/i).length).toBeGreaterThanOrEqual(1);
    });

    // Pencarian PT Penerbit, Non-PNS, dan Peran dengan normalisasi spasi
    fireEvent.change(searchInput, { target: { value: '  Pustaka   Almaida  ' } });
    fireEvent.click(searchBtn);
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'Pustaka Almaida',
          page: 1,
        })
      );
    });

    fireEvent.change(searchInput, { target: { value: 'Non-PNS' } });
    fireEvent.click(searchBtn);
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          search: 'Non-PNS',
          page: 1,
        })
      );
    });

    // Reset filter
    const resetBtn = screen.getByText('Reset Semua Filter');
    fireEvent.click(resetBtn);

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
        })
      );
    });
  });

  it('mereset pagination ke halaman 1 saat mencari dari halaman 2', async () => {
    const listSpy = vi.spyOn(UserApiModule.userApi, 'listUsers').mockResolvedValue({
      success: true,
      data: {
        items: [
          {
            id: 'user-1',
            name: 'Ahmad Verifikator, S.Ag',
            email: 'ahmad.verif@lpmq.kemenag.go.id',
            nip: '198001012005011001',
            status: 'ACTIVE',
            roles: ['VERIFIKATOR'],
            created_at: new Date().toISOString(),
          },
        ],
        pagination: { total: 25, page: 1, limit: 10, totalPages: 3 },
      },
    });

    render(
      <MemoryRouter>
        <UserManagementPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Ahmad Verifikator, S.Ag')).toBeInTheDocument();
    });

    // Pindah ke halaman 2
    listSpy.mockResolvedValueOnce({
      success: true,
      data: {
        items: [
          {
            id: 'user-2',
            name: 'Petugas Halaman Dua',
            email: 'dua@lpmq.kemenag.go.id',
            nip: null,
            status: 'ACTIVE',
            roles: ['PENTASHIH'],
            created_at: new Date().toISOString(),
          },
        ],
        pagination: { total: 25, page: 2, limit: 10, totalPages: 3 },
      },
    });
    const nextBtn = screen.getByRole('button', { name: 'Selanjutnya' });
    fireEvent.click(nextBtn);

    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ page: 2 }));
    });

    const searchInput = screen.getByPlaceholderText(/Cari nama, nama PT\/penerbit, email, NIP\/Non-PNS, atau peran.../i);
    fireEvent.change(searchInput, { target: { value: 'Super Admin' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cari' }));

    await waitFor(() => {
      expect(listSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          search: 'Super Admin',
          page: 1,
        })
      );
    });
  });
});

