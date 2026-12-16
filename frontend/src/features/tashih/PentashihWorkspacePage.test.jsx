import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PentashihWorkspacePage } from './PentashihWorkspacePage';
import * as AuthContextModule from '@/features/auth/AuthContext';
import * as TashihApiModule from '@/api/tashih.api';
import { queueCountsInvalidatedEvent } from '@/api/queue.api';

describe('PentashihWorkspacePage Component', () => {
  const mockAssignments = [
    {
      id: 'assign-1',
      status: 'ASSIGNED',
      stage: 'INITIAL',
      iteration: 1,
      due_at: new Date(Date.now() + 86400000 * 5).toISOString(),
      created_at: new Date().toISOString(),
      registration: {
        id: 'reg-1',
        registration_no: 'REG-2026-001',
        title: 'Mushaf Al-Qur\'an Standar Usmani',
        status: 'TASHIH_IN_PROGRESS',
        publisher: {
          id: 'pub-1',
          legal_name: 'PT Pustaka Mushaf Utama',
          brand_name: 'Pustaka Utama',
        },
        service_type: {
          id: 'srv-1',
          name: 'Pentashihan Reguler',
        },
        manuscript_files: [
          {
            id: 'file-1',
            file_id: 'file-uuid-1',
            file_name: 'surat-al-baqarah.pdf',
            file_type: 'Master Mushaf A4',
            file_path: '/files/surat-al-baqarah.pdf',
            file_size: 1048576,
          },
        ],
      },
      team: {
        id: 'team-1',
        name: 'Tim Pentashih Al-Fatihah',
        decree_no: 'SK-2026-01',
      },
      recap_file_id: 'recap-uuid-1',
      reviews: [],
    },
    {
      id: 'assign-juz',
      status: 'ASSIGNED', stage: 'INITIAL', iteration: 1,
      created_at: new Date().toISOString(),
      registration: { registration_no: 'REG-JUZ-01', title: 'Naskah per juz', publisher: { legal_name: 'Penerbit Juz' }, service_type: { name: 'Mushaf' }, manuscript_files: [] },
      team: { name: 'Tim Pentashih' }, reviews: [],
      juz_items: [{ id: 'juz-1', juz_number: 1, result: null, notes: null }],
    },
    {
      id: 'assign-2',
      status: 'COMPLETED',
      stage: 'INITIAL',
      iteration: 1,
      due_at: new Date(Date.now() - 86400000).toISOString(),
      created_at: new Date().toISOString(),
      registration: {
        id: 'reg-2',
        registration_no: 'REG-2026-002',
        title: 'Mushaf Al-Qur\'an Tajwid Berwarna',
        status: 'TASHIH_IN_PROGRESS',
        publisher: {
          id: 'pub-2',
          legal_name: 'CV Media Quran',
        },
        service_type: {
          id: 'srv-2',
          name: 'Pentashihan Reguler',
        },
        manuscript_files: [],
      },
      team: {
        id: 'team-1',
        name: 'Tim Pentashih Al-Fatihah',
        decree_no: 'SK-2026-01',
      },
      reviews: [
        {
          id: 'rev-2',
          result: 'PASSED',
          notes: 'Tanda waqaf dan harakat telah sesuai.',
          completed_at: new Date().toISOString(),
        },
      ],
    },
  ];

  beforeEach(() => {
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: {
        id: 'pentashih-1',
        name: 'Dr. Ahmad Pentashih, M.Ag',
        role: 'PENTASHIH',
        roles: ['PENTASHIH'],
      },
    });

    vi.spyOn(TashihApiModule.tashihApi, 'getMyAssignments').mockResolvedValue({
      success: true,
      data: mockAssignments,
    });

    vi.spyOn(TashihApiModule.tashihApi, 'recordReview').mockResolvedValue({
      success: true,
      data: {
        id: 'rev-new',
        result: 'PASSED',
        notes: 'Hasil tashih memenuhi kaidah.',
      },
    });
    vi.spyOn(TashihApiModule.tashihApi, 'recordJuzChecklist').mockResolvedValue({ data: { id: 'juz-1', juz_number: 1, result: 'PASSED', notes: null, completed_at: new Date().toISOString() } });
  });

  it('membuka lembar telaah sidang dan menampilkan opsi cakupan rekap kelompok', async () => {
    render(<MemoryRouter><PentashihWorkspacePage /></MemoryRouter>);
    await screen.findByText('REG-JUZ-01');
    const buttons = screen.getAllByRole('button', { name: 'Buka Lembar Telaah' });
    fireEvent.click(buttons[0]);
    expect(screen.getByText('Lembar Telaah Sidang Pentashihan')).toBeInTheDocument();
    expect(screen.getByText('Cakupan Rekapitulasi Sidang')).toBeInTheDocument();
    expect(screen.getByText('Rekapan Keseluruhan (Kelompok)')).toBeInTheDocument();
    expect(screen.getByText('Hanya Rekapan Saya')).toBeInTheDocument();
  });

  it('merender ruang sidang pentashih dan menampilkan tugas aktif', async () => {
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    expect(screen.getByText(/Ruang Sidang Pentashihan Mushaf/i)).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('REG-2026-001')).toBeInTheDocument();
      expect(screen.getByText('Mushaf Al-Qur\'an Standar Usmani')).toBeInTheDocument();
      expect(screen.getByText('PT Pustaka Mushaf Utama')).toBeInTheDocument();
      expect(screen.getAllByText('Buka Lembar Telaah')[0]).toBeInTheDocument();
    });
  });

  it('dapat membuka dialog input hasil sidang dan mencatat hasil evaluasi', async () => {
    const invalidationSpy = vi.fn();
    window.addEventListener(queueCountsInvalidatedEvent, invalidationSpy);
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Buka Lembar Telaah')[0]).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('Buka Lembar Telaah')[0]);

    await waitFor(() => {
      expect(screen.getByText(/Lembar Telaah Sidang Pentashihan/i)).toBeInTheDocument();
      expect(screen.getByText(/Lolos Tanpa Catatan \(Bersih\)/i)).toBeInTheDocument();
      expect(screen.getByText(/Catatan Umum Pentashih/i)).toBeInTheDocument();
    });

    // Masukkan catatan sidang (opsional)
    const textarea = screen.getByPlaceholderText(/Ringkasan umum hasil telaah naskah/i);
    fireEvent.change(textarea, { target: { value: 'Seluruh rasm dan harakat telah ditashih dengan cermat.' } });

    // Submit dialog
    const submitBtn = screen.getByText('Kirim Hasil Telaah');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(TashihApiModule.tashihApi.recordReview).toHaveBeenCalledWith(
        'assign-1',
        expect.objectContaining({
          result: 'PASSED',
          notes: 'Seluruh rasm dan harakat telah ditashih dengan cermat.',
        })
      );
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(invalidationSpy).toHaveBeenCalledTimes(1);
    });
    window.removeEventListener(queueCountsInvalidatedEvent, invalidationSpy);
  });

  it('berkas rekapan opsional: hasil telaah bisa langsung dikirim tanpa unggah berkas', async () => {
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Buka Lembar Telaah')[1]).toBeInTheDocument();
    });
    // Penugasan kedua belum memiliki berkas rekap sama sekali.
    fireEvent.click(screen.getAllByText('Buka Lembar Telaah')[1]);

    await waitFor(() => {
      expect(screen.getByText(/Belum ada berkas rekapan \(opsional, hasil telaah tetap bisa dikirim\)/)).toBeInTheDocument();
    });
    expect(screen.queryByText('Wajib Diunggah')).not.toBeInTheDocument();
    expect(screen.getByText(/Gambar \(JPG\/PNG\)/)).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Kirim Hasil Telaah/ });
    expect(submitBtn).not.toBeDisabled();
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(TashihApiModule.tashihApi.recordReview).toHaveBeenCalledWith(
        'assign-juz',
        expect.objectContaining({ result: 'PASSED', recap_file_id: undefined })
      );
    });
  });

  it('rekapan bisa berupa tautan https dan berkas >2 MB ditolak sebelum unggah', async () => {
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getAllByText('Buka Lembar Telaah')[1]).toBeInTheDocument();
    });
    fireEvent.click(screen.getAllByText('Buka Lembar Telaah')[1]);
    const linkInput = await screen.findByLabelText(/tempel tautan rekapan/i);

    const big = new File(['x'], 'rekap.pdf', { type: 'application/pdf' });
    Object.defineProperty(big, 'size', { value: 3 * 1024 * 1024 });
    fireEvent.change(document.querySelector('input[type="file"]'), { target: { files: [big] } });
    expect(await screen.findByText(/maksimal 2 MB/)).toBeInTheDocument();

    fireEvent.change(linkInput, { target: { value: ' https://drive.google.com/file/d/abc ' } });
    fireEvent.click(screen.getByRole('button', { name: /Kirim Hasil Telaah/ }));
    await waitFor(() => {
      expect(TashihApiModule.tashihApi.recordReview).toHaveBeenCalledWith(
        'assign-juz',
        expect.objectContaining({ recap_link: 'https://drive.google.com/file/d/abc' })
      );
    });
  });

  it('juz ditandai Perlu Perbaikan otomatis memilih Perlu Perbaikan Naskah dan mengunci opsi Lolos', async () => {
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );
    await waitFor(() => {
      expect(screen.getAllByText('Buka Lembar Telaah')[1]).toBeInTheDocument();
    });
    fireEvent.click(screen.getAllByText('Buka Lembar Telaah')[1]);
    const passedRadio = await screen.findByDisplayValue('PASSED');
    expect(passedRadio).toBeChecked();

    fireEvent.click(screen.getByRole('button', { name: 'Perlu Perbaikan' }));
    expect(screen.getByDisplayValue('REVISION_REQUIRED')).toBeChecked();
    expect(passedRadio).toBeDisabled();
    expect(screen.getByText(/ada juz yang ditandai Perlu Perbaikan/)).toBeInTheDocument();
  });

  it('dapat beralih ke tab riwayat selesai', async () => {
    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    const historyTab = await screen.findByRole('button', { name: /Riwayat Selesai/i });
    fireEvent.click(historyTab);

    await waitFor(() => {
      expect(screen.getByText('REG-2026-002')).toBeInTheDocument();
      expect(screen.getByText('Mushaf Al-Qur\'an Tajwid Berwarna')).toBeInTheDocument();
      expect(screen.getByText(/Tanda waqaf dan harakat telah sesuai/i)).toBeInTheDocument();
    });
  });

  it('menampilkan penugasan yang status COMPLETED namun belum ada review di tab aktif (Tugas Sidang Awal)', async () => {
    const assignmentsWithTeamAutoCompleted = [
      {
        id: 'assign-team-auto',
        status: 'COMPLETED',
        stage: 'INITIAL',
        iteration: 1,
        created_at: new Date().toISOString(),
        registration: {
          id: 'reg-team',
          registration_no: 'REG-TEAM-001',
          title: 'Mushaf Al-Qur\'an Standar Team',
          status: 'TASHIH_IN_PROGRESS',
          publisher: { legal_name: 'Penerbit Team' },
          service_type: { name: 'Mushaf' },
          manuscript_files: [],
        },
        team: { id: 'team-1', name: 'Tim Pentashih' },
        reviews: [], // Belum ada review
        recap_file_id: 'recap-uuid-1',
      },
    ];

    vi.spyOn(TashihApiModule.tashihApi, 'getMyAssignments').mockResolvedValueOnce({
      success: true,
      data: assignmentsWithTeamAutoCompleted,
    });

    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      // Wajib muncul di tab aktif awal
      expect(screen.getByText('REG-TEAM-001')).toBeInTheDocument();
      expect(screen.getByText('Mushaf Al-Qur\'an Standar Team')).toBeInTheDocument();
    });
  });

  it('menampilkan pesan error di modal saat simpan telaah gagal dan tidak memalsukan status berhasil', async () => {
    vi.spyOn(TashihApiModule.tashihApi, 'recordReview').mockRejectedValueOnce(
      new Error('Hasil sidang untuk penugasan ini sudah disimpan dan tidak dapat ditimpa.')
    );

    render(
      <MemoryRouter>
        <PentashihWorkspacePage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getAllByText('Buka Lembar Telaah')[0]).toBeInTheDocument();
    });

    fireEvent.click(screen.getAllByText('Buka Lembar Telaah')[0]);

    await waitFor(() => {
      expect(screen.getByText(/Lembar Telaah Sidang Pentashihan/i)).toBeInTheDocument();
    });

    const submitBtn = screen.getByText('Kirim Hasil Telaah');
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Hasil sidang untuk penugasan ini sudah disimpan/i)).toBeInTheDocument();
      expect(screen.queryByText(/Hasil telaah untuk naskah .* sudah tercatat/i)).not.toBeInTheDocument();
    });
  });
});
