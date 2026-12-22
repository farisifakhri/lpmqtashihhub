import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import * as confirmModule from '@/components/ui/confirm';
import { CoreTeamPage } from './CoreTeamPage';
import apiClient from '@/api/client';
import { userApi } from '@/api/user.api';

vi.mock('@/api/client', () => ({ default: vi.fn() }));
vi.mock('@/api/user.api', () => ({ userApi: { listUsers: vi.fn() } }));

// Dua tim, dua akun aktif per posisi: cukup untuk menguji bahwa akun yang sudah
// dipakai satu tim tidak lagi ditawarkan ke tim lain.
const roster = [
  { team_number: 1, verifier_id: 'v1', distributor_id: 'd1', documenter_id: 'k1' },
  { team_number: 2, verifier_id: '', distributor_id: '', documenter_id: '' },
];
const accounts = {
  VERIFIKATOR: [
    { id: 'v2', name: 'Zulfa Verifikator', email: 'zulfa@lpmq.test' },
    { id: 'v1', name: 'Andi Verifikator', email: 'andi@lpmq.test' },
  ],
  DISTRIBUTOR: [
    { id: 'd1', name: 'Dewi Distributor', email: 'dewi@lpmq.test' },
    { id: 'd2', name: 'Budi Distributor', email: 'budi@lpmq.test' },
  ],
  DOKUMENTATOR: [
    { id: 'k1', name: 'Kiki Dokumentator', email: 'kiki@lpmq.test' },
    { id: 'k2', name: 'Agus Dokumentator', email: 'agus@lpmq.test' },
  ],
};

const optionsOf = (label) => within(screen.getByLabelText(label))
  .getAllByRole('option').map((o) => o.textContent);

describe('CoreTeamPage (rotasi tim inti)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiClient.mockResolvedValue({ data: { active_version: 3, next_team_number: 1, rosters: roster } });
    userApi.listUsers.mockImplementation(({ role }) => Promise.resolve({ data: { items: accounts[role] } }));
  });

  it('menampilkan kartu tim inti per tahun, membuat tahun baru, dan mengaktifkan tahun lain', async () => {
    vi.spyOn(confirmModule, 'confirmAction').mockReturnValue(true);
    apiClient.mockResolvedValue({ data: {
      active_version: 3, next_team_number: 1, rosters: roster, selected_year: 2026, active_year: 2026,
      periods: [{ year: 2026, version: 3, team_count: 2, is_active: true }, { year: 2027, version: 4, team_count: 2, is_active: false }],
    } });
    render(<CoreTeamPage />);
    expect(await screen.findByText('Tim Inti 2026')).toBeInTheDocument();
    expect(screen.getByText('Tim Inti 2027')).toBeInTheDocument();
    const newYear = Math.max(new Date().getFullYear(), 2027) + 1;
    // Tahun baru dimulai dari tabel kosong, bukan salinan tim aktif.
    expect(screen.getByLabelText('Verifikator tim 1')).toHaveValue('v1');
    fireEvent.click(screen.getByRole('button', { name: `Buat Tim Inti ${newYear}` }));
    expect(screen.getByLabelText('Verifikator tim 1')).toHaveValue('');
    expect(screen.getAllByRole('row')).toHaveLength(10);
    fireEvent.click(screen.getAllByRole('button', { name: 'Kelola' }).at(-1));
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/core-teams?year=2027'));
    // Mengaktifkan tahun lain memindahkan tabel ke tahun tersebut.
    fireEvent.click(screen.getByRole('button', { name: 'Aktifkan' }));
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/core-teams/periods/2027/activate', { method: 'POST', body: undefined }));
    expect(apiClient).toHaveBeenLastCalledWith('/core-teams?year=2027');
  });

  it('tombol cuti menonaktifkan anggota tim inti aktif lewat endpoint cuti', async () => {
    vi.spyOn(confirmModule, 'confirmAction').mockReturnValue(true);
    apiClient.mockResolvedValue({ data: {
      active_version: 3, next_team_number: 1, selected_year: 2026, active_year: 2026,
      periods: [{ year: 2026, version: 3, team_count: 2, is_active: true }],
      rosters: [{ ...roster[0], verifier: { id: 'v1', name: 'Andi Verifikator', status: 'ACTIVE' } }, roster[1]],
    } });
    render(<CoreTeamPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Cuti' }));
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/core-teams/members/v1/leave', { method: 'PUT', body: { on_leave: true } }));
  });

  it('memindahkan giliran manual dengan alasan dan menampilkan riwayat giliran', async () => {
    apiClient.mockResolvedValue({ data: {
      active_version: 3, next_team_number: 2, selected_year: 2026, active_year: 2026,
      periods: [{ year: 2026, version: 3, team_count: 2, is_active: true }],
      rosters: roster,
      pointer_history: [
        { id: 'h2', action: 'ALLOCATE_CORE_TEAM', at: '2026-12-16T02:00:00Z', registration_no: 'REG-202612-0050', team_number: 1, actor_name: 'Admin' },
        { id: 'h1', action: 'ALLOCATE_CORE_TEAM', at: '2026-12-16T01:00:00Z', registration_no: 'REG-202612-0049', team_number: 9, actor_name: 'Admin' },
      ],
    } });
    render(<CoreTeamPage />);
    expect(await screen.findByText('REG-202612-0050 mendapat Tim 1')).toBeInTheDocument();
    expect(screen.getByText('REG-202612-0049 mendapat Tim 9')).toBeInTheDocument();
    const move = screen.getByRole('button', { name: 'Pindahkan giliran' });
    fireEvent.change(screen.getByLabelText('Pindahkan giliran ke tim'), { target: { value: '1' } });
    expect(move).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Alasan pindah giliran'), { target: { value: 'Koreksi urutan' } });
    fireEvent.click(move);
    await waitFor(() => expect(apiClient).toHaveBeenCalledWith('/core-teams/next', { method: 'PUT', body: { next_team_number: 1, reason: 'Koreksi urutan' } }));
  });

  it('menampilkan antrean berikutnya ditugaskan dan menyorot timnya di tabel', async () => {
    apiClient.mockResolvedValue({ data: {
      active_version: 3, next_team_number: 1,
      rosters: [{ ...roster[0], version: 3, verifier: { id: 'v1', name: 'Andi Verifikator', status: 'ACTIVE' } }, { ...roster[1], version: 3 }],
      pending_assignment: [{ registration_no: 'REG-4', team_number: 2, team_version: 3, team_year: 2026, verifier_name: 'Jauhari' }],
    } });
    render(<CoreTeamPage />);
    expect(await screen.findByText('Giliran penugasan berikutnya')).toBeInTheDocument();
    expect(screen.getByText('Berikutnya ditugaskan (REG-4)')).toBeInTheDocument();
    expect(screen.getAllByText('Tim Inti 2026 · Tim 2').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Jauhari').length).toBeGreaterThan(0);
  });

  it('tidak menyorot tim bila naskah antrean memakai roster tahun lain', async () => {
    apiClient.mockResolvedValue({ data: {
      active_version: 4, next_team_number: 1,
      rosters: roster.map(row => ({ ...row, version: 4 })),
      pending_assignment: [{ registration_no: 'REG-4', team_number: 2, team_version: 3, team_year: 2026, verifier_name: 'Jauhari' }],
    } });
    render(<CoreTeamPage />);
    expect(await screen.findByText('Giliran penugasan berikutnya')).toBeInTheDocument();
    expect(screen.getAllByText('Tim Inti 2026 · Tim 2').length).toBeGreaterThan(0);
    expect(screen.queryByText('Berikutnya ditugaskan (REG-4)')).not.toBeInTheDocument();
  });

  it('tidak menawarkan akun yang sudah dipakai tim lain, tetapi tetap menampilkan pilihan tim itu sendiri', async () => {
    render(<CoreTeamPage />);
    await screen.findByLabelText('Verifikator tim 1');

    // Tim 1 memakai Andi: pilihannya sendiri tetap ada.
    expect(optionsOf('Verifikator tim 1')).toContain('Andi Verifikator');
    // Tim 2 tidak boleh menawarkan Andi lagi, hanya akun yang belum terpakai.
    expect(optionsOf('Verifikator tim 2')).not.toContain('Andi Verifikator');
    expect(optionsOf('Verifikator tim 2')).toContain('Zulfa Verifikator');
    expect(optionsOf('Distributor tim 2')).not.toContain('Dewi Distributor');
    expect(optionsOf('Dokumentator tim 2')).not.toContain('Kiki Dokumentator');
  });

  it('mengurutkan nama akun menurut abjad, bukan urutan pembuatan akun dari API', async () => {
    render(<CoreTeamPage />);
    await screen.findByLabelText('Verifikator tim 1');
    // API mengembalikan Zulfa lebih dulu; dropdown harus menampilkan Andi lebih dulu.
    expect(optionsOf('Verifikator tim 1')).toEqual(['Pilih akun aktif', 'Andi Verifikator', 'Zulfa Verifikator']);
    expect(optionsOf('Dokumentator tim 2')).toEqual(['Pilih akun aktif', 'Agus Dokumentator']);
  });

  it('menampilkan email akun yang dipilih, dan mengikuti pilihan saat diganti', async () => {
    render(<CoreTeamPage />);
    await screen.findByLabelText('Verifikator tim 1');

    // Tim 1 sudah memakai Andi, jadi emailnya langsung tampil.
    expect(screen.getByText('andi@lpmq.test')).toBeInTheDocument();
    expect(screen.getByText('dewi@lpmq.test')).toBeInTheDocument();
    // Tim 2 belum dipilih, jadi belum ada email verifikator kedua.
    expect(screen.queryByText('zulfa@lpmq.test')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Verifikator tim 2'), { target: { value: 'v2' } });
    await waitFor(() => expect(screen.getByText('zulfa@lpmq.test')).toBeInTheDocument());
  });

  it('akun roster yang nonaktif (cuti) tetap tampil di posisinya dengan tanda nonaktif', async () => {
    apiClient.mockResolvedValue({ data: { active_version: 3, next_team_number: 1, rosters: [
      { ...roster[0], distributor: { id: 'd1', name: 'Dewi Distributor', email: 'dewi@lpmq.test', status: 'INACTIVE' } },
      roster[1],
    ] } });
    // Daftar akun aktif tidak memuat Dewi karena akunnya nonaktif.
    userApi.listUsers.mockImplementation(({ role }) => Promise.resolve({ data: {
      items: role === 'DISTRIBUTOR' ? accounts.DISTRIBUTOR.filter(a => a.id !== 'd1') : accounts[role],
    } }));
    render(<CoreTeamPage />);
    await screen.findByLabelText('Distributor tim 1');

    expect(screen.getByLabelText('Distributor tim 1')).toHaveValue('d1');
    expect(optionsOf('Distributor tim 1')).toContain('Dewi Distributor (nonaktif)');
    expect(screen.getByText(/Akun nonaktif: tugas baru posisi ini dilanjutkan distributor tim berikutnya/)).toBeInTheDocument();
  });

  it('melepas kembali akun ke tim lain setelah pilihan dikosongkan', async () => {
    render(<CoreTeamPage />);
    await screen.findByLabelText('Verifikator tim 2');

    fireEvent.change(screen.getByLabelText('Verifikator tim 1'), { target: { value: '' } });
    await waitFor(() => expect(optionsOf('Verifikator tim 2')).toContain('Andi Verifikator'));
  });
});
