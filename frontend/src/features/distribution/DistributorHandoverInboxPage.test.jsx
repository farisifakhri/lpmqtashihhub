import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DistributorHandoverInboxPage, TAB_HEADER_CONFIG } from './DistributorHandoverInboxPage';
import * as AuthContextModule from '@/features/auth/AuthContext';
import * as HandoverApiModule from '@/api/handover.api';
import * as RegistrationApiModule from '@/api/registration.api';
import * as MasterApiModule from '@/api/master.api';
import * as QueueApiModule from '@/api/queue.api';

describe('DistributorHandoverInboxPage Component', () => {
  beforeEach(() => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'dist-1',
        name: 'Ahmad Fauzi, S.Ag',
        role: 'DISTRIBUTOR',
        roles: ['DISTRIBUTOR'],
      },
    });

    vi.spyOn(HandoverApiModule.handoverApi, 'listHandovers').mockResolvedValue({
      success: true,
      data: {
        items: [
          {
            id: 'handover-1',
            receipt_no: 'BAST-VER-DIST-REG001-ABC123',
            registration_id: 'reg-1',
            stage: 'VERIFICATION_TO_DISTRIBUTION',
            giver_role: 'Super Admin',
            status: 'PENDING',
            condition: 'BAIK',
            volume_count: 30,
            handed_over_at: new Date().toISOString(),
            received_at: null,
            tashih_due_at: null,
            notes: 'Master fisik diserahkan per juz A4 lengkap.',
            from_user: {
              id: 'verif-1',
              name: 'Drs. H. M. Sholihin',
              nip: '197501012000031001',
            },
            to_user: {
              id: 'dist-1',
              name: 'Ahmad Fauzi, S.Ag',
              nip: '198205122008011002',
            },
            registration: {
              id: 'reg-1',
              registration_no: 'REG-2026-001',
              title: 'Mushaf Al-Qur\'an Standar Kemenag RI',
              status: 'WAITING_DISTRIBUTOR_RECEIPT',
              publisher: {
                id: 'pub-1',
                legal_name: 'PT Mushaf Nusantara',
              },
              service_type: {
                id: 'srv-1',
                name: 'Pentashihan Reguler',
              },
            },
          },
        ],
        pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
      },
    });

    vi.spyOn(HandoverApiModule.handoverApi, 'receiveHandover').mockResolvedValue({
      success: true,
      data: {
        handover: {
          id: 'handover-1',
          status: 'RECEIVED',
        },
        registration: {
          id: 'reg-1',
          status: 'WAITING_DISTRIBUTION',
        },
      },
    });

    vi.spyOn(HandoverApiModule.handoverApi, 'returnHandover').mockResolvedValue({
      success: true,
      data: {
        handover: {
          id: 'handover-1',
          status: 'RETURNED',
        },
        registration: {
          id: 'reg-1',
          status: 'REVISION_REQUIRED',
        },
      },
    });
  });

  it('merender judul antrean serah-terima fisik dan data naskah BAST', async () => {
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Antrean Serah-Terima Master Fisik/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText(/BAST-VER-DIST-REG001-ABC123/i)).toBeInTheDocument();
      expect(screen.getByText('Super Admin → Distributor')).toBeInTheDocument();
      expect(screen.getByText('REG-2026-001')).toBeInTheDocument();
      expect(screen.getByText('Mushaf Al-Qur\'an Standar Kemenag RI')).toBeInTheDocument();
      expect(screen.getByText('PT Mushaf Nusantara')).toBeInTheDocument();
      expect(screen.getByText(/30 Jilid/i)).toBeInTheDocument();
      expect(screen.getByText('Konfirmasi Diterima (Langkah 8)')).toBeInTheDocument();
      expect(screen.getByText('Tolak / Kembalikan Fisik')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'PDF BAST' })).toBeInTheDocument();
    });
  });

  it('menandai BAST naskah dumi beserta iterasi dan sidang yang menyusul, juga di dialog penerimaan', async () => {
    const base = (await HandoverApiModule.handoverApi.listHandovers()).data.items[0];
    HandoverApiModule.handoverApi.listHandovers.mockResolvedValue({
      success: true,
      data: {
        items: [{ ...base, receipt_no: 'BAST-ADM-DIST-REG001-DUMI01', manuscript_kind: 'NASKAH_DUMI', revision_round: 2, tashih_stage: 'DUMMY' }],
        pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
      },
    });
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    expect(await screen.findByTestId('handover-kind')).toHaveTextContent('Naskah Dumi · Iterasi #2');
    expect(screen.getByText('Sidang Dumi')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Konfirmasi Diterima (Langkah 8)'));
    expect(await screen.findByText('Naskah Dumi · Iterasi #2 — Sidang Dumi')).toBeInTheDocument();
  });

  it('menandai BAST master awal dan naskah perbaikan secara berbeda', async () => {
    const base = (await HandoverApiModule.handoverApi.listHandovers()).data.items[0];
    HandoverApiModule.handoverApi.listHandovers.mockResolvedValue({
      success: true,
      data: {
        items: [
          { ...base, manuscript_kind: 'MASTER_AWAL', revision_round: null, tashih_stage: 'INITIAL' },
          { ...base, id: 'handover-2', receipt_no: 'BAST-ADM-DIST-REG001-PERB01', manuscript_kind: 'NASKAH_PERBAIKAN', revision_round: 1, tashih_stage: 'REVISION' },
        ],
        pagination: { total: 2, page: 1, limit: 20, totalPages: 1 },
      },
    });
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    await waitFor(() => expect(screen.getAllByTestId('handover-kind')).toHaveLength(2));
    expect(screen.getAllByTestId('handover-kind').map(el => el.textContent)).toEqual(['Master Awal', 'Naskah Perbaikan · Iterasi #1']);
    expect(screen.getByText('Sidang Perdana')).toBeInTheDocument();
    expect(screen.getByText('Sidang Perbaikan')).toBeInTheDocument();
  });

  it('membuka tab distribusi saat route menetapkan initialStage ASSIGNMENT', async () => {
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage initialStage="ASSIGNMENT" />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Penugasan dan Review Hasil Pentashihan/i })).toHaveClass('bg-white');
    });
  });

  it('dapat menerima fisik dengan tenggat pentashihan otomatis', async () => {
    const invalidateSpy = vi.spyOn(QueueApiModule, 'invalidateQueueCounts');
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Konfirmasi Diterima (Langkah 8)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Konfirmasi Diterima (Langkah 8)'));

    await waitFor(() => {
      expect(screen.getByText(/Konfirmasi Penerimaan Master Fisik \(Langkah 8 SOP\)/i)).toBeInTheDocument();
      expect(screen.getByText('Sahkan Penerimaan & Lanjut Distribusi')).toBeInTheDocument();
    });

    expect(screen.getByText(/Tenggat pentashihan dihitung otomatis/i)).toBeInTheDocument();
    // Submit form modal penerimaan
    fireEvent.click(screen.getByText('Sahkan Penerimaan & Lanjut Distribusi'));

    await waitFor(() => {
      expect(HandoverApiModule.handoverApi.receiveHandover).toHaveBeenCalledWith(
        'handover-1',
        expect.objectContaining({
          condition: 'BAIK',
          volume_count: 30,
        })
      );
      expect(HandoverApiModule.handoverApi.receiveHandover.mock.calls[0][1]).not.toHaveProperty('tashih_due_at');
    });
    expect(invalidateSpy).toHaveBeenCalledOnce();
    invalidateSpy.mockRestore();
  }, 15000);

  it('dapat membuka modal pengembalian fisik cacat dan mengirimkan alasan penolakan', async () => {
    const invalidateSpy = vi.spyOn(QueueApiModule, 'invalidateQueueCounts');
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Tolak / Kembalikan Fisik')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Tolak / Kembalikan Fisik'));

    await waitFor(() => {
      expect(screen.getByText(/Kembalikan Master Fisik \(Cacat Fisik\)/i)).toBeInTheDocument();
    });

    const textarea = screen.getByPlaceholderText(/Jilid 14 halaman 12 robek/i);
    fireEvent.change(textarea, { target: { value: 'Jilid 5 halaman 10 buram tidak terbaca.' } });

    fireEvent.click(screen.getByText('Kembalikan Master Fisik'));

    await waitFor(() => {
      expect(HandoverApiModule.handoverApi.returnHandover).toHaveBeenCalledWith(
        'handover-1',
        expect.objectContaining({
          reason: 'Jilid 5 halaman 10 buram tidak terbaca.',
        })
      );
    });
    expect(invalidateSpy).toHaveBeenCalledOnce();
    invalidateSpy.mockRestore();
  });

  // Dialog bertingkat dengan 4 mock API berantai; di bawah beban suite penuh batas 10 dtk kurang.
  it('membuka dialog penugasan dari antrean distributor untuk admin', { timeout: 30000 }, async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ currentUser: { id: 'admin-1', role: 'ADMIN_INTERNAL', roles: ['ADMIN_INTERNAL'] } });
    vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockResolvedValue({ data: { items: [{ id: 'reg-1', registration_no: 'REG-2026-001', title: 'Mushaf Uji', status: 'WAITING_DISTRIBUTION' }], pagination: { total: 1 } } });
    vi.spyOn(RegistrationApiModule.registrationApi, 'getDetail').mockResolvedValue({ data: { id: 'reg-1', status: 'WAITING_DISTRIBUTION', payment_records: [{ status: 'VERIFIED' }] } });
    vi.spyOn(MasterApiModule.masterApi, 'getDistributionTeams').mockResolvedValue({ data: [] });
    // Server: iterasi dumi, naskah dumi sudah diterima -> hanya Dumi terbuka
    vi.spyOn(RegistrationApiModule.registrationApi, 'getAssignmentStages').mockResolvedValue({ data: [
      { key: 'INITIAL', allowed: false, reason: 'Hanya untuk sidang pertama; naskah ini sudah pernah disidangkan.' },
      { key: 'REVISION', allowed: false, reason: 'Keputusan terakhir mengalihkan naskah ke tahap dumi, bukan perbaikan.' },
      { key: 'DUMMY', allowed: true, reason: null },
    ] });
    render(<MemoryRouter><DistributorHandoverInboxPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Penugasan dan Review Hasil Pentashihan/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Mulai Penugasan/i }));
    // pop-up jenis penugasan: pilihan yang belum sesuai tahap terkunci, tanpa teks petunjuk
    expect(await screen.findByRole('button', { name: /Penugasan Awal/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: /Penugasan Perbaikan/i })).toBeDisabled();
    expect(screen.queryByText(/mengalihkan naskah ke tahap dumi/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Penugasan Dumi/i }));
    expect(await screen.findByText(/Penetapan Penugasan Pentashihan/i)).toBeInTheDocument();
    expect(await screen.findByText('Tashih Tahap Dumi (Pra-Cetak)')).toBeInTheDocument();
  });

  it('membuka dialog reviu dari panel monitoring', async () => {
    vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockResolvedValue({ data: { items: [{ id: 'reg-1', registration_no: 'REG-2026-001', title: 'Mushaf Uji', status: 'TASHIH_IN_PROGRESS', assignments: [] }], pagination: { total: 1 } } });
    vi.spyOn(RegistrationApiModule.registrationApi, 'getDetail').mockResolvedValue({ data: { id: 'reg-1', registration_no: 'REG-2026-001', title: 'Mushaf Uji', status: 'TASHIH_IN_PROGRESS', assignments: [] } });
    render(<MemoryRouter><DistributorHandoverInboxPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Penugasan dan Review Hasil Pentashihan/i }));
    fireEvent.click(await screen.findByRole('button', { name: /Lihat Hasil Anggota/i }));
    // Judul dialog, bukan heading panel yang kini memakai kata yang sama.
    expect(await screen.findByText(/Reviu Hasil Sidang Pentashihan/i)).toBeInTheDocument();
  });

  it('menampilkan tab riwayat penugasan untuk distributor maupun Kepala LPMQ', async () => {
    vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockResolvedValue({ data: { items: [], pagination: { total: 0 } } });
    const { unmount } = render(<MemoryRouter><DistributorHandoverInboxPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /4\. Riwayat Penugasan/i }));
    expect(await screen.findByText('Riwayat Penugasan Sidang')).toBeInTheDocument();
    unmount();

    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ currentUser: { id: 'kepala-1', role: 'KEPALA_LPMQ', roles: ['KEPALA_LPMQ'] } });
    render(<MemoryRouter><DistributorHandoverInboxPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /4\. Riwayat Penugasan/i }));
    expect(await screen.findByText('Riwayat Penugasan Sidang')).toBeInTheDocument();
  });

  it('membuka tab riwayat langsung saat route sidebar menetapkan initialStage ASSIGNMENT_HISTORY', async () => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({ currentUser: { id: 'kepala-1', role: 'KEPALA_LPMQ', roles: ['KEPALA_LPMQ'] } });
    vi.spyOn(RegistrationApiModule.registrationApi, 'listRegistrations').mockResolvedValue({ data: { items: [], pagination: { total: 0 } } });
    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage initialStage="ASSIGNMENT_HISTORY" />
      </MemoryRouter>
    );
    expect(await screen.findByText('Riwayat Penugasan Sidang')).toBeInTheDocument();
  });

  it('membuka tab riwayat dari URL untuk distributor dan meminta segmen TASHIH_HISTORY', async () => {
    // Cakupan naskah disaring backend per peran, bukan disembunyikan di UI.
    const listSpy = vi
      .spyOn(RegistrationApiModule.registrationApi, 'listRegistrations')
      .mockResolvedValue({ data: { items: [], pagination: { total: 0 } } });
    render(
      <MemoryRouter initialEntries={['/?stage=ASSIGNMENT_HISTORY']}>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );
    expect(await screen.findByText('Riwayat Penugasan Sidang')).toBeInTheDocument();
    await waitFor(() =>
      expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ segment: 'TASHIH_HISTORY' }))
    );
  });

  it('memperbarui judul h1, breadcrumb, deskripsi, dan badge SOP di header saat berpindah antar ke-4 tab serta menyegarkan tab aktif', async () => {
    const listSpy = vi
      .spyOn(RegistrationApiModule.registrationApi, 'listRegistrations')
      .mockResolvedValue({ data: { items: [], pagination: { total: 0 } } });

    render(
      <MemoryRouter>
        <DistributorHandoverInboxPage />
      </MemoryRouter>
    );

    const assertHeaderMatches = (key) => {
      const cfg = TAB_HEADER_CONFIG[key];
      const header = screen.getByRole('banner');
      const breadcrumb = within(header).getByRole('navigation', { name: 'Breadcrumb' });
      expect(within(header).getByRole('heading', { level: 1 })).toHaveTextContent(cfg.title);
      expect(breadcrumb).toHaveTextContent(cfg.breadcrumbLabel);
      expect(within(header).getByText(cfg.description)).toBeInTheDocument();
      expect(within(header).getByText(cfg.sopBadge)).toBeInTheDocument();
    };

    // Tab 1 (default)
    assertHeaderMatches('HANDOVER');

    // Tab 2
    fireEvent.click(screen.getByRole('button', { name: /2\. Penugasan dan Review Hasil Pentashihan/i }));
    await waitFor(() => {
      assertHeaderMatches('MONITORING');
      const headerEl = screen.getByRole('banner');
      expect(within(headerEl).getByRole('heading', { level: 1 })).toHaveTextContent('Penugasan dan Review Hasil Pentashihan');
      expect(within(headerEl).getByRole('navigation', { name: 'Breadcrumb' })).toHaveTextContent('Penugasan dan Review Hasil Pentashihan');
      expect(screen.getByRole('heading', { level: 3, name: /Penugasan dan Review Hasil Pentashihan/i })).toBeInTheDocument();
    });

    // Tombol Segarkan di header menyegarkan antrean tab 2 aktif
    const callsBeforeRefresh = listSpy.mock.calls.length;
    const header = screen.getByRole('banner');
    fireEvent.click(within(header).getByRole('button', { name: /Segarkan/i }));
    await waitFor(() => {
      expect(listSpy.mock.calls.length).toBeGreaterThan(callsBeforeRefresh);
    });

    // Tab 3
    fireEvent.click(screen.getByRole('button', { name: /3\. Pengajuan STT/i }));
    await waitFor(() => assertHeaderMatches('STT_LIFECYCLE'));

    // Tab 4
    fireEvent.click(screen.getByRole('button', { name: /4\. Riwayat Penugasan/i }));
    await waitFor(() => assertHeaderMatches('ASSIGNMENT_HISTORY'));

    // Kembali ke Tab 1
    fireEvent.click(screen.getByRole('button', { name: /1\. Serah-Terima Fisik/i }));
    await waitFor(() => assertHeaderMatches('HANDOVER'));
  });
});
