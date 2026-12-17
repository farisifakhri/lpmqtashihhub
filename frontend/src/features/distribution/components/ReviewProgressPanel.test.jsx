import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { ReviewProgressPanel } from './ReviewProgressPanel';


describe('ReviewProgressPanel Component', () => {
  const dummyInProgressReg = {
    id: 'reg-001',
    registration_no: 'REG-202611-0007',
    title: 'Mushaf Syuhada',
    publisher: { legal_name: 'PT Mushaf Berkah' },
    service_type: { name: 'Mushaf Al-Qur\'an Tajwid Warna/Kode Tajwid' },
    assigned_distributor: {
      id: 'dist-1',
      name: 'Ahmad Fauzi, S.Kom',
      role_label: 'Distributor',
    },
    sla: {
      elapsed_working_days: 2,
      target_working_days: 5,
      due_at: '2026-11-26T16:00:00.000Z',
      sla_status: 'ON_TIME',
      sla_status_label: 'Tepat Waktu',
    },
    assignments: [
      {
        id: 'assign-1',
        status: 'COMPLETED',
        iteration: 1,
        assignee: { name: 'H. Mustopa, M.Si' },
        reviews: [{ result: 'PASSED' }],
      },
      {
        id: 'assign-2',
        status: 'COMPLETED',
        iteration: 1,
        assignee: { name: 'Alvita Eka Rahmah, S.Ag' },
        reviews: [{ result: 'REVISION_REQUIRED' }],
      },
      {
        id: 'assign-3',
        status: 'REVOKED',
        iteration: 1,
        assignee: { name: 'Bagas Aji Handriyan, S.Ag' },
        reviews: [],
      },
    ],
  };

  it('merender kartu naskah lengkap dengan distributor, informasi SLA, dan status badge', () => {
    render(
      <ReviewProgressPanel
        distLoading={false}
        waitingDistRegistrations={[]}
        inProgressRegistrations={[dummyInProgressReg]}
        fetchDistributionData={vi.fn()}
        setReviewDialogRegId={vi.fn()}
        onRevokePentashih={vi.fn()}
        canAssign={() => false}
        onStartAssignment={vi.fn()}
      />
    );

    // Badges & title
    expect(screen.getByText('REG-202611-0007')).toBeInTheDocument();
    expect(screen.getByText('Mushaf Syuhada')).toBeInTheDocument();
    expect(screen.getByText(/PT Mushaf Berkah/)).toBeInTheDocument();

    // Distributor info
    expect(screen.getByText('Ahmad Fauzi, S.Kom')).toBeInTheDocument();
    expect(screen.getAllByText('Distributor').length).toBeGreaterThan(0);

    // SLA info & formatted date
    expect(screen.getByText(/2 dari 5 hari/i)).toBeInTheDocument();
    expect(screen.getByText(/26 Nov 2026/i)).toBeInTheDocument();
    expect(screen.getByText('Tepat Waktu')).toBeInTheDocument();

    // Action button
    expect(screen.getByRole('button', { name: /Reviu Hasil Sidang/i })).toBeInTheDocument();
  });

  it('menampilkan Anggota Sidang per pekan: kartu pekan terbuka berisi pentashih, cakupan juz, dan status', () => {
    render(
      <ReviewProgressPanel
        distLoading={false}
        waitingDistRegistrations={[]}
        inProgressRegistrations={[dummyInProgressReg]}
        fetchDistributionData={vi.fn()}
        setReviewDialogRegId={vi.fn()}
        onRevokePentashih={vi.fn()}
        canAssign={() => false}
        onStartAssignment={vi.fn()}
      />
    );

    // Iterasi berjalan: kartu pekan terbuka, pentashih langsung terlihat dengan statusnya.
    expect(screen.getByText('Anggota Sidang')).toBeInTheDocument();
    const week = document.querySelector('details');
    expect(week).toHaveAttribute('open');
    expect(screen.getByText('H. Mustopa, M.Si')).toBeInTheDocument();
    expect(screen.getByText('Alvita Eka Rahmah, S.Ag')).toBeInTheDocument();
    expect(screen.getByText('Bagas Aji Handriyan, S.Ag')).toBeInTheDocument();
    expect(screen.getAllByText(/Dicabut/).length).toBeGreaterThan(0);
  });

  it('SLA berjalan ditulis dalam menit kerja dengan batas SLA, bukan tenggat pilihan distributor', () => {
    const reg = {
      ...dummyInProgressReg,
      sla: { ...dummyInProgressReg.sla, used_minutes: 750, target_minutes: 2250, sla_due_at: '2026-11-27T09:00:00.000Z' },
    };
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={vi.fn()} setReviewDialogRegId={vi.fn()} />);
    expect(screen.getByText(/Target 5 HK · Berjalan 1 HK 5 jam/)).toBeInTheDocument();
    expect(screen.getByText(/Batas SLA: 27 Nov 2026/)).toBeInTheDocument();
  });

  it('iterasi sebelumnya tetap tampil, per iterasi seperti Riwayat Penugasan (terbaru di atas)', () => {
    const reg = {
      ...dummyInProgressReg,
      assignments: [
        { id: 'p1a', status: 'COMPLETED', iteration: 1, stage: 'INITIAL', period: '2026-12-1', created_at: '2026-12-01T03:00:00Z', assignee: { name: 'Pentashih Iterasi Satu A' }, reviews: [{ result: 'REVISION_REQUIRED', completed_at: '2026-12-04T03:00:00Z' }] },
        { id: 'p1b', status: 'COMPLETED', iteration: 1, stage: 'INITIAL', period: '2026-12-1', created_at: '2026-12-01T03:00:00Z', assignee: { name: 'Pentashih Iterasi Satu B' }, reviews: [{ result: 'PASSED', completed_at: '2026-12-05T03:00:00Z' }] },
        { id: 'p2', status: 'IN_PROGRESS', iteration: 2, stage: 'REVISION', period: '2026-12-2', created_at: '2026-12-09T03:00:00Z', assignee: { name: 'Pentashih Iterasi Dua' }, reviews: [] },
      ],
    };
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={vi.fn()} setReviewDialogRegId={vi.fn()} />);

    const iterasi2 = screen.getByRole('listitem', { name: 'Iterasi #2' });
    const iterasi1 = screen.getByRole('listitem', { name: 'Iterasi #1' });
    // Iterasi terbaru lebih dulu, iterasi #1 tidak hilang.
    expect(iterasi2.compareDocumentPosition(iterasi1) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    expect(within(iterasi2).getByText('Revisi Naskah')).toBeInTheDocument();
    expect(within(iterasi2).getByText('0/1 pentashih selesai')).toBeInTheDocument();
    expect(within(iterasi2).getByText('Pekan 2 · Desember 2026')).toBeInTheDocument();
    expect(within(iterasi2).getByText('Pentashih Iterasi Dua')).toBeInTheDocument();
    expect(within(iterasi2).queryByText(/Selesai:/)).toBeNull();

    expect(within(iterasi1).getByText('Pentashihan Awal')).toBeInTheDocument();
    expect(within(iterasi1).getByText('2/2 pentashih selesai')).toBeInTheDocument();
    expect(within(iterasi1).getByText('Pekan 1 · Desember 2026')).toBeInTheDocument();
    expect(within(iterasi1).getByText(/Ditugaskan: 1 Des 2026/)).toBeInTheDocument();
    expect(within(iterasi1).getByText(/Selesai: 5 Des 2026/)).toBeInTheDocument();
    expect(within(iterasi1).getByText('Pentashih Iterasi Satu A')).toBeInTheDocument();
    expect(within(iterasi1).getByText('Pentashih Iterasi Satu B')).toBeInTheDocument();
  });

  it('tombol Cabut hanya untuk pentashih pada iterasi sidang berjalan', () => {
    const reg = {
      ...dummyInProgressReg,
      assignments: [
        { id: 'lama', status: 'IN_PROGRESS', iteration: 1, period: '2026-12-1', assignee: { name: 'Pentashih Iterasi Lama' }, reviews: [] },
        { id: 'baru', status: 'IN_PROGRESS', iteration: 2, period: '2026-12-2', assignee: { name: 'Pentashih Iterasi Baru' }, reviews: [] },
      ],
    };
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={vi.fn()} setReviewDialogRegId={vi.fn()} onRevokePentashih={vi.fn()} canRevoke={() => true} />);
    expect(screen.getByText('Pentashih Iterasi Lama')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cabut penugasan Pentashih Iterasi Lama' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Cabut penugasan Pentashih Iterasi Baru' })).toBeInTheDocument();
  });

  it('memakai tanggal penugasan (WIB) bila pekan tidak tersimpan', () => {
    const reg = {
      ...dummyInProgressReg,
      // 14 Des 2026 19:00 UTC = 15 Des 2026 WIB -> Pekan 3.
      assignments: [{ id: 'old', status: 'IN_PROGRESS', iteration: 1, created_at: '2026-12-14T19:00:00.000Z', assignee: { name: 'Pentashih Lama' }, reviews: [] }],
    };
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={vi.fn()} setReviewDialogRegId={vi.fn()} />);
    const iterasi = screen.getByRole('listitem', { name: 'Iterasi #1' });
    expect(within(iterasi).getByText('Pekan 3 · Desember 2026')).toBeInTheDocument();
    expect(within(iterasi).getByText('Pentashih Lama')).toBeInTheDocument();
  });

  it('menambah anggota di tengah sidang: tombol langsung tampil bagi yang berwenang', () => {
    const onAddMember = vi.fn();
    render(
      <ReviewProgressPanel
        inProgressRegistrations={[dummyInProgressReg]}
        fetchDistributionData={vi.fn()}
        setReviewDialogRegId={vi.fn()}
        canAddMember={() => true}
        onAddMember={onAddMember}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /Tambah Anggota/i }));
    expect(onAddMember).toHaveBeenCalledWith(dummyInProgressReg);
  });

  it('menyembunyikan Tambah Anggota bagi pengguna yang tidak berwenang', () => {
    render(
      <ReviewProgressPanel
        inProgressRegistrations={[dummyInProgressReg]}
        fetchDistributionData={vi.fn()}
        setReviewDialogRegId={vi.fn()}
        canAddMember={() => false}
        onAddMember={vi.fn()}
      />
    );
    expect(screen.getByText('H. Mustopa, M.Si')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Tambah Anggota/i })).toBeNull();
  });

  it('merender fallback Belum ditentukan jika distributor belum ada', () => {
    const regWithoutDist = {
      ...dummyInProgressReg,
      id: 'reg-002',
      assigned_distributor: null,
      distributor: null,
      core_distributor: null,
      sla: {
        elapsed_working_days: 6,
        target_working_days: 5,
        due_at: '2026-11-20T16:00:00.000Z',
        sla_status: 'OVERDUE',
        sla_status_label: 'Terlambat',
      },
    };

    render(
      <ReviewProgressPanel
        distLoading={false}
        waitingDistRegistrations={[]}
        inProgressRegistrations={[regWithoutDist]}
        fetchDistributionData={vi.fn()}
        setReviewDialogRegId={vi.fn()}
        onRevokePentashih={vi.fn()}
        canAssign={() => false}
        onStartAssignment={vi.fn()}
      />
    );

    expect(screen.getByText('Belum ditentukan')).toBeInTheDocument();
    expect(screen.getByText('Terlambat')).toBeInTheDocument();
  });
});

describe('ReviewProgressPanel pencabutan pentashih', () => {
  const reg = {
    id: 'reg-1', registration_no: 'REG-1', title: 'Mushaf Uji', status: 'TASHIH_IN_PROGRESS', core_team_number: 1, core_distributor_id: 'dist-1',
    assignments: [
      { id: 'a-1', iteration: 1, status: 'IN_PROGRESS', assignee: { name: 'Ustadz Aktif' }, reviews: [] },
      { id: 'a-2', iteration: 1, status: 'COMPLETED', assignee: { name: 'Ustadz Selesai' }, reviews: [{ result: 'PASSED' }] },
    ],
  };
  const panel = (props) => {
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={() => {}} setReviewDialogRegId={() => {}} {...props} />);
  };

  it('distributor berwenang melihat tombol Cabut hanya pada pentashih yang belum selesai', () => {
    const onRevoke = vi.fn();
    panel({ onRevokePentashih: onRevoke, canRevoke: () => true });
    const buttons = screen.getAllByRole('button', { name: /Cabut penugasan/ });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    expect(onRevoke).toHaveBeenCalledWith(reg.assignments[0], reg);
  });

  it('menyembunyikan tombol Cabut bagi pengguna yang tidak berwenang', () => {
    panel({ onRevokePentashih: vi.fn(), canRevoke: () => false });
    expect(screen.queryByRole('button', { name: /Cabut penugasan/ })).not.toBeInTheDocument();
  });
});

describe('ReviewProgressPanel: label paraf keputusan sidang (U-08)', () => {
  const base = {
    id: 'reg-p', registration_no: 'REG-PARAF-1', title: 'Mushaf Paraf', publisher: { legal_name: 'PT Uji' },
    assignments: [{ id: 'a1', status: 'COMPLETED', iteration: 1, assignee: { name: 'Pentashih A' }, reviews: [{ result: 'PASSED' }] }],
  };
  const renderReg = (reg) => render(
    <ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={() => {}} setReviewDialogRegId={() => {}} />
  );

  it('paraf belum lengkap: "Paraf Sidang Tashih · Menunggu Pemaraf"', () => {
    renderReg({ ...base, distribution_paraf_pending: true, distribution_paraf_awaiting_head: false });
    expect(screen.getByText('Paraf Sidang Tashih · Menunggu Pemaraf')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Paraf Sidang Tashih · Lihat Keputusan/ })).toBeInTheDocument();
  });

  it('paraf lengkap: menunggu pengesahan Kepala, bukan lagi "Menunggu Paraf"', () => {
    renderReg({ ...base, distribution_paraf_pending: true, distribution_paraf_awaiting_head: true });
    expect(screen.queryByText('Paraf Sidang Tashih · Menunggu Pemaraf')).not.toBeInTheDocument();
    expect(screen.queryByText(/Paraf Sidang Tashih · Lihat Keputusan/)).not.toBeInTheDocument();
    expect(screen.getByText('Paraf Sidang Tashih Lengkap · Menunggu Pengesahan Kepala LPMQ')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Menunggu Pengesahan · Lihat Keputusan/ })).toBeInTheDocument();
  });

  it('dumi lolos & menunggu paraf: distributor langsung bisa membuat lalu mengajukan draf STT dari kartu', () => {
    const dumiReg = {
      id: 'reg-dumi', registration_no: 'REG-DUMI-UJI-0001', title: 'Mushaf Uji Dumi', publisher: { legal_name: 'PT Uji' },
      distribution_paraf_pending: true,
      distribution_paraf_result: 'PASSED',
      assignments: [{ id: 'a-d', stage: 'DUMMY', status: 'COMPLETED', iteration: 2, assignee: { name: 'Pentashih' }, reviews: [{ result: 'PASSED' }] }],
    };
    const props = { distLoading: false, waitingDistRegistrations: [], fetchDistributionData: vi.fn(), setReviewDialogRegId: vi.fn(), canDraftStt: () => true };
    const { rerender, unmount } = render(<ReviewProgressPanel {...props} inProgressRegistrations={[dumiReg]} />);
    fireEvent.click(screen.getByRole('button', { name: /Buat Draf STT/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const withDraft = { ...dumiReg, official_documents: [{ id: 'stt-1', document_type: 'SURAT_TANDA_TASHIH', status: 'DRAFT', content_snapshot: {} }] };
    rerender(<ReviewProgressPanel {...props} inProgressRegistrations={[withDraft]} />);
    expect(screen.getByRole('button', { name: /Ajukan Draf STT ke Pemaraf/ })).toBeInTheDocument();

    // Keputusan bukan dumi lolos (mis. dikembalikan untuk perbaikan): tidak ada tombol STT.
    unmount();
    render(<ReviewProgressPanel {...props} inProgressRegistrations={[{ ...dumiReg, distribution_paraf_result: 'REVISION_REQUIRED' }]} />);
    expect(screen.queryByRole('button', { name: /Draf STT/ })).toBeNull();
  });
});

describe('ReviewProgressPanel kartu pekan', () => {
  it('baris pentashih menampilkan cakupan juz dan status; pekan selesai ditandai', () => {
    const reg = {
      id: 'reg-juz', registration_no: 'REG-1', title: 'Mushaf', sla: {},
      assignments: [
        { id: 'j1', status: 'COMPLETED', iteration: 1, stage: 'INITIAL', period: '2026-12-2', created_at: '2026-12-08T03:00:00Z', assignee: { name: 'Umi Masruroh, S.Ag' }, juz_items: Array.from({ length: 15 }, (_, i) => ({ juz_number: i + 1 })), reviews: [{ result: 'PASSED', completed_at: '2026-12-09T03:00:00Z' }] },
        { id: 'j2', status: 'IN_PROGRESS', iteration: 1, stage: 'INITIAL', period: '2026-12-1', created_at: '2026-12-01T03:00:00Z', assignee: { name: 'Umi Masruroh, S.Ag' }, juz_items: Array.from({ length: 15 }, (_, i) => ({ juz_number: i + 16 })), reviews: [] },
      ],
    };
    render(<ReviewProgressPanel inProgressRegistrations={[reg]} fetchDistributionData={vi.fn()} setReviewDialogRegId={vi.fn()} />);
    expect(screen.getByText('Juz 1–15 · Selesai')).toBeInTheDocument();
    expect(screen.getByText('Juz 16–30 · Belum Selesai')).toBeInTheDocument();
    expect(screen.getByText('1 Penugasan • Selesai')).toBeInTheDocument();
    expect(screen.getByText('Pekan 1 · Desember 2026')).toBeInTheDocument();
  });
});
