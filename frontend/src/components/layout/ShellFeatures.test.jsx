import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { CommandSearchDialog } from './CommandSearchDialog';
import { NotificationCenter } from './NotificationCenter';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { notificationApi } from '@/api/notification.api';
import { registrationApi } from '@/api/registration.api';

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="current-location">{`${location.pathname}${location.search}`}</div>;
}

describe('App Shell Components: CommandSearch & NotificationCenter', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'u-1',
        name: 'Ahmad Verifikator',
        role: 'VERIFIKATOR',
        roles: ['VERIFIKATOR'],
      },
    });
    vi.spyOn(notificationApi, 'getUnreadCount').mockResolvedValue({
      success: true,
      data: 0,
    });
    vi.spyOn(registrationApi, 'quickSearchRegistrations').mockResolvedValue({
      success: true,
      data: [],
    });
  });

  it('CommandSearchDialog merender daftar perintah dan memfilter berdasarkan pencarian', () => {
    const handleClose = vi.fn();
    render(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={handleClose} />
      </MemoryRouter>
    );

    expect(screen.getByRole('dialog', { name: /Pencarian Global dan Perintah Cepat/i })).toBeInTheDocument();
    expect(screen.getByText('Tugas Verifikasi Naskah')).toBeInTheDocument();
    expect(screen.getByText('Pusat Kendali Operasional')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(searchInput, { target: { value: 'Pembayaran' } });

    expect(screen.getByText('Verifikasi Pembayaran PNBP')).toBeInTheDocument();
    expect(screen.queryByText('Tugas Verifikasi Naskah')).not.toBeInTheDocument();

    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(handleClose).toHaveBeenCalled();
  });

  it('CommandSearchDialog menampilkan menu akurat untuk role PEMARAF, PENTASHIH, dan alias keyword PENERBIT', () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pem-1',
        name: 'Petugas Pemaraf',
        role: 'PEMARAF',
        activeRole: 'PEMARAF',
        roles: ['PEMARAF'],
        isPemaraf: true,
      },
    });

    const { unmount } = render(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText('Antrean Paraf & Pengesahan')).toBeInTheDocument();
    expect(screen.queryByText('Kendali Operasional')).not.toBeInTheDocument();
    expect(screen.queryByText('Manajemen Pengguna & Peran')).not.toBeInTheDocument();
    unmount();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pen-1',
        name: 'Ustadz Pentashih',
        role: 'PENTASHIH',
        roles: ['PENTASHIH'],
      },
    });

    const { unmount: unmountPentashih } = render(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    const pentashihInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(pentashihInput, { target: { value: '  juz  ' } });
    expect(screen.getByText('Ruang Kerja Sidang Pentashihan')).toBeInTheDocument();
    unmountPentashih();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pub-1',
        name: 'Penerbit Al-Huda',
        role: 'PENERBIT',
        roles: ['PENERBIT'],
      },
    });

    render(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    const pubInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(pubInput, { target: { value: 'simponi' } });
    expect(screen.getByText('Tagihan PNBP & Kode Billing')).toBeInTheDocument();
    expect(screen.queryByText('Pusat Kendali Operasional')).not.toBeInTheDocument();
  });

  it('CommandSearchDialog mengisolasi menu berdasarkan activeRole akun multi-role dan mereset query saat ganti peran', () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'u-multi',
        name: 'Petugas Multi Peran',
        role: 'PENTASHIH',
        activeRole: 'PENTASHIH',
        roles: ['VERIFIKATOR', 'PENTASHIH'],
      },
    });

    const { rerender } = render(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText('Ruang Kerja Sidang Pentashihan')).toBeInTheDocument();
    expect(screen.queryByText('Tugas Verifikasi Naskah')).not.toBeInTheDocument();
    expect(screen.queryByText('Verifikasi Pembayaran PNBP')).not.toBeInTheDocument();

    const searchInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(searchInput, { target: { value: 'Revisi' } });
    expect(screen.getByText('Sidang Pentashihan · Tashih Revisi & Dumi')).toBeInTheDocument();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'u-multi',
        name: 'Petugas Multi Peran',
        role: 'VERIFIKATOR',
        activeRole: 'VERIFIKATOR',
        roles: ['VERIFIKATOR', 'PENTASHIH'],
      },
    });

    rerender(
      <MemoryRouter>
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByLabelText('Cari perintah atau halaman')).toHaveValue('');
    expect(screen.getByText('Tugas Verifikasi Naskah')).toBeInTheDocument();
    expect(screen.queryByText('Ruang Kerja Sidang Pentashihan')).not.toBeInTheDocument();
  });

  it('CommandSearchDialog menemukan item Tab dan mengarahkan langsung ke query URL tab target', () => {
    const handleClose = vi.fn();
    render(
      <MemoryRouter initialEntries={['/internal']}>
        <LocationProbe />
        <CommandSearchDialog isOpen={true} onClose={handleClose} />
      </MemoryRouter>
    );

    const searchInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(searchInput, { target: { value: 'Perlu Verifikasi' } });

    const tabItem = screen.getByText('Pembayaran PNBP · Perlu Verifikasi');
    fireEvent.click(tabItem);

    expect(handleClose).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('current-location')).toHaveTextContent('/internal/payments?tab=PAID');
  });

  it('CommandSearchDialog melakukan live search nomor registrasi (REG-...) dan mendukung navigasi keyboard gabungan', async () => {
    const quickSearchSpy = vi
      .spyOn(registrationApi, 'quickSearchRegistrations')
      .mockResolvedValue({
        success: true,
        data: [
          {
            id: 'reg-1',
            registration_no: 'REG-202612-0001',
            title: 'Mushaf Standar Indonesia 30 Juz',
            status: 'IN_VERIFICATION',
            publisher_name: 'PT Pustaka Mulia',
            target_path: '/internal/verifications/va-1',
          },
        ],
      });

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'sup-1',
        name: 'Super Admin',
        role: 'SUPERADMIN',
        roles: ['SUPERADMIN'],
      },
    });

    const handleClose = vi.fn();
    const { unmount } = render(
      <MemoryRouter initialEntries={['/internal']}>
        <LocationProbe />
        <CommandSearchDialog isOpen={true} onClose={handleClose} />
      </MemoryRouter>
    );

    const searchInput = screen.getByLabelText('Cari perintah atau halaman');
    // "Mushaf" cocok ke menu ("Permohonan Master") sekaligus hasil registrasi API
    fireEvent.change(searchInput, { target: { value: 'Mushaf' } });

    expect(await screen.findByText('REG-202612-0001')).toBeInTheDocument();
    expect(screen.getByText('Mushaf Standar Indonesia 30 Juz')).toBeInTheDocument();
    expect(screen.getByText('PT Pustaka Mulia')).toBeInTheDocument();
    expect(quickSearchSpy).toHaveBeenCalledWith('Mushaf', 'SUPERADMIN', expect.objectContaining({ limit: 8 }));

    const options = screen.getAllByRole('option');
    const regOptionIndex = options.findIndex((opt) => within(opt).queryByText('REG-202612-0001'));
    expect(regOptionIndex).toBeGreaterThan(0);

    // Pindah panah bawah hingga mencapai item registrasi, uji ArrowUp lalu ArrowDown kembali
    for (let i = 0; i < regOptionIndex; i += 1) {
      fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    }
    expect(options[regOptionIndex]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(searchInput, { key: 'ArrowUp' });
    expect(options[regOptionIndex - 1]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    expect(options[regOptionIndex]).toHaveAttribute('aria-selected', 'true');

    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(handleClose).toHaveBeenCalled();
    expect(screen.getByTestId('current-location')).toHaveTextContent('/internal/verifications/va-1');
    unmount();

    // Verifikasi alur PENERBIT menuju /publisher/registrations/:id
    quickSearchSpy.mockResolvedValueOnce({
      success: true,
      data: [
        {
          id: 'reg-pub-9',
          registration_no: 'REG-202612-0009',
          title: 'Mushaf Penerbit Mandiri',
          status: 'SUBMITTED',
          publisher_name: null,
          target_path: '/publisher/registrations/reg-pub-9',
        },
      ],
    });
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pub-u-1',
        name: 'Akun Penerbit',
        role: 'PENERBIT',
        roles: ['PENERBIT'],
      },
    });

    render(
      <MemoryRouter initialEntries={['/publisher']}>
        <LocationProbe />
        <CommandSearchDialog isOpen={true} onClose={vi.fn()} />
      </MemoryRouter>
    );

    const pubInput = screen.getByLabelText('Cari perintah atau halaman');
    fireEvent.change(pubInput, { target: { value: 'REG-202612-0009' } });

    const pubRegTitle = await screen.findByText('Mushaf Penerbit Mandiri');
    fireEvent.click(pubRegTitle);
    expect(screen.getByTestId('current-location')).toHaveTextContent('/publisher/registrations/reg-pub-9');
  });

  it('NotificationCenter membuka panel notifikasi dan berpindah tab dengan data API riil', async () => {
    const mockNotifications = [
      {
        id: 'notif-1',
        title: 'Penugasan Verifikator Baru: REG-2026-001',
        type: 'ASSIGNMENT',
        payload: { nota_no: 'ND-001', notes: 'Segera lakukan pemeriksaan' },
        read_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: 'notif-2',
        title: 'Pembaruan Panduan SOP v2.2',
        type: 'SYSTEM_INFO',
        payload: { notes: 'Ketentuan SLA 2 hari kerja diberlakukan' },
        read_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
    ];

    vi.spyOn(notificationApi, 'getNotifications').mockResolvedValue({
      success: true,
      data: mockNotifications,
    });
    vi.spyOn(notificationApi, 'getUnreadCount').mockResolvedValue({
      success: true,
      data: 1,
    });
    vi.spyOn(notificationApi, 'markAsRead').mockResolvedValue({
      success: true,
      data: { ...mockNotifications[0], read_at: new Date().toISOString() },
    });

    render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );

    const bellBtn = screen.getByRole('button', { name: /Pemberitahuan/i });
    expect(bellBtn).toBeInTheDocument();
    // Lonceng menampilkan jumlah notifikasi belum dibaca sebagai angka, bukan titik.
    await waitFor(() => expect(within(bellBtn).getByText('1')).toBeInTheDocument());

    fireEvent.click(bellBtn);

    await waitFor(() => {
      expect(screen.getAllByText(/Perlu Tindakan/i).length).toBeGreaterThan(0);
      expect(screen.getByText(/Penugasan Verifikator Baru: REG-2026-001/i)).toBeInTheDocument();
    });

    const infoTab = screen.getByRole('tab', { name: /Informasi/i });
    fireEvent.click(infoTab);

    await waitFor(() => {
      expect(screen.getByText(/Pembaruan Panduan SOP v2.2/i)).toBeInTheDocument();
    });
  });

  it('NotificationCenter mendukung penandaan dibaca (markAsRead)', async () => {
    const mockNotifications = [
      {
        id: 'notif-unread-1',
        title: 'Permohonan Persetujuan Draf Verifikasi',
        type: 'APPROVAL_REQUEST',
        payload: { notes: 'Mohon persetujuan draf' },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ];

    vi.spyOn(notificationApi, 'getNotifications').mockResolvedValue({
      success: true,
      data: mockNotifications,
    });
    vi.spyOn(notificationApi, 'getUnreadCount').mockResolvedValue({
      success: true,
      data: 1,
    });
    const markAsReadSpy = vi.spyOn(notificationApi, 'markAsRead').mockResolvedValue({
      success: true,
      data: { ...mockNotifications[0], read_at: new Date().toISOString() },
    });

    render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );

    const bellBtn = screen.getByRole('button', { name: /Pemberitahuan/i });
    fireEvent.click(bellBtn);

    await waitFor(() => {
      expect(screen.getByText(/Permohonan Persetujuan Draf Verifikasi/i)).toBeInTheDocument();
    });

    const markBtn = screen.getByTitle('Tandai dibaca');
    fireEvent.click(markBtn);

    await waitFor(() => {
      expect(markAsReadSpy).toHaveBeenCalledWith('notif-unread-1');
    });
  });

  it('menampilkan jumlah belum dibaca pada lonceng, menguranginya saat dibaca, lalu kembali ke titik', async () => {
    let serverUnreadCount = 2;
    const mockNotifications = [
      {
        id: 'notif-unread-1',
        title: 'Pemberitahuan satu',
        type: 'ASSIGNMENT',
        payload: {},
        read_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: 'notif-unread-2',
        title: 'Pemberitahuan dua',
        type: 'ASSIGNMENT',
        payload: {},
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ];

    vi.spyOn(notificationApi, 'getNotifications').mockResolvedValue({
      success: true,
      data: mockNotifications,
    });
    vi.spyOn(notificationApi, 'getUnreadCount').mockImplementation(async () => ({
      success: true,
      data: serverUnreadCount,
    }));
    vi.spyOn(notificationApi, 'markAsRead').mockImplementation(async (id) => {
      serverUnreadCount -= 1;
      return {
        success: true,
        data: { id, read_at: new Date().toISOString() },
      };
    });

    render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );

    let bellButton = await screen.findByRole('button', {
      name: 'Pemberitahuan, 2 belum dibaca',
    });
    expect(within(bellButton).getByText('2')).toBeInTheDocument();
    expect(bellButton.querySelector('.animate-ping')).toBeInTheDocument();

    fireEvent.click(bellButton);
    fireEvent.click((await screen.findAllByTitle('Tandai dibaca'))[0]);

    bellButton = await screen.findByRole('button', {
      name: 'Pemberitahuan, 1 belum dibaca',
    });
    expect(within(bellButton).getByText('1')).toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Tandai dibaca'));
    bellButton = await screen.findByRole('button', {
      name: 'Pemberitahuan, 0 belum dibaca',
    });
    expect(within(bellButton).queryByText('0')).not.toBeInTheDocument();
    expect(bellButton.querySelector('.animate-ping')).toBeInTheDocument();
  });

  it('menampilkan jumlah total meski notifikasi yang dimuat dibatasi', async () => {
    vi.spyOn(notificationApi, 'getNotifications').mockResolvedValue({
      success: true,
      data: [
        {
          id: 'notif-latest',
          title: 'Pemberitahuan terbaru',
          type: 'ASSIGNMENT',
          payload: {},
          read_at: null,
          created_at: new Date().toISOString(),
        },
      ],
    });
    vi.spyOn(notificationApi, 'getUnreadCount').mockResolvedValue({
      success: true,
      data: 52,
    });

    render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );

    const bellButton = await screen.findByRole('button', {
      name: 'Pemberitahuan, 52 belum dibaca',
    });
    expect(within(bellButton).getByText('52')).toBeInTheDocument();
  });

  it('NotificationCenter mengarahkan link action ke canonical assignment URL atau payload.link', async () => {
    const mockNotifications = [
      {
        id: 'notif-assign-1',
        title: 'Penugasan verifikasi naskah',
        desc: 'Pemeriksaan kelengkapan naskah mushaf',
        type: 'ASSIGNMENT',
        registration_id: 'reg-abc-123',
        payload: {
          assignment_id: 'assign-xyz-789',
          link: '/internal/verifications/assign-xyz-789',
        },
        read_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: 'notif-tashih-1',
        title: 'Penugasan pentashihan baru',
        desc: 'Penugasan pentashihan naskah tahap 1',
        type: 'ASSIGNMENT',
        registration_id: 'reg-def-456',
        payload: {
          assignment_id: 'assign-tashih-111',
          link: '/internal/tashih',
        },
        read_at: null,
        created_at: new Date().toISOString(),
      },
    ];

    vi.spyOn(notificationApi, 'getNotifications').mockResolvedValue({
      success: true,
      data: mockNotifications,
    });

    render(
      <MemoryRouter>
        <NotificationCenter />
      </MemoryRouter>
    );

    const bellBtn = screen.getByRole('button', { name: /Pemberitahuan/i });
    fireEvent.click(bellBtn);

    await waitFor(() => {
      expect(screen.getByText('Penugasan verifikasi naskah')).toBeInTheDocument();
      expect(screen.getByText('Penugasan pentashihan baru')).toBeInTheDocument();
    });

    // Seluruh baris adalah tautan ke pekerjaannya.
    expect(screen.getByRole('link', { name: /Penugasan verifikasi naskah/ })).toHaveAttribute('href', '/internal/verifications/assign-xyz-789?fallback_registration_id=reg-abc-123');
    expect(screen.getByRole('link', { name: /Penugasan pentashihan baru/ })).toHaveAttribute('href', '/internal/tashih');
  });
});
