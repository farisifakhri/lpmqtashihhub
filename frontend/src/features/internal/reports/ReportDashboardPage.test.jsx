import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import { reportApi } from '@/api/report.api';
import { subscribeToasts } from '@/components/ui/toast';
import { ReportDashboardPage } from './ReportDashboardPage';

const summaryResponse = {
  data: {
    generated_at: '2026-03-02T09:30:00.000Z',
    summary: {
      publisher_profiles: 2,
      registrations: 4,
      registrations_in_progress: 3,
      verification_results: 2,
      verified_payments: 1,
      pentashih_assignments: 7,
      issued_stt: 1,
      exemplar_receipts: 1,
      issued_stt_volumes: 3,
      pnbp_received: 1250000,
    },
  },
};

const reportResponse = {
  data: {
    items: [{
      id: 'publisher-registration-1',
      registration_code: 'PUB-001',
      publisher_name: 'Penerbit Uji',
      created_at: '2026-03-01T04:00:00.000Z',
      status: 'DISETUJUI',
      decided_at: null,
      decided_by_name: null,
    }],
    pagination: { total: 21, page: 1, limit: 20, totalPages: 2 },
  },
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(reportApi, 'getDashboardSummary').mockResolvedValue(summaryResponse);
  vi.spyOn(reportApi, 'getDashboardReport').mockResolvedValue(reportResponse);
  vi.spyOn(reportApi, 'downloadDashboardReport').mockResolvedValue(
    new Blob(['report-file'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
  vi.spyOn(reportApi, 'getUserActivityRoles').mockResolvedValue({
    data: [
      { code: 'SUPERADMIN', name: 'Super Admin' },
      { code: 'PENTASHIH', name: 'Pentashih' },
    ],
  });
  vi.spyOn(reportApi, 'getUserActivityUsers').mockResolvedValue({
    data: {
      items: [{ id: 'u-pentashih-1', name: 'Pentashih Uji', status: 'ACTIVE', roles: ['PENTASHIH'] }],
      pagination: { total: 1, page: 1, limit: 100, totalPages: 1 },
    },
  });
  vi.spyOn(reportApi, 'getUserActivitySummary').mockResolvedValue({
    data: { total: 1, completed: 0, in_progress: 1, not_completed: 0, cancelled: 0, by_type: [] },
  });
  vi.spyOn(reportApi, 'getUserActivityDetails').mockResolvedValue({
    data: {
      items: [{
        activity_id: 'assignment:a-1',
        user_id: 'u-pentashih-1',
        user_name: 'Pentashih Uji',
        role: 'PENTASHIH',
        activity_type: 'PENTASHIH_ASSIGNMENT',
        activity_title: 'Penugasan pentashihan INITIAL',
        reference_number: 'REG-001',
        assigned_at: '2026-03-01T01:00:00.000Z',
        action_at: '2026-03-01T01:00:00.000Z',
        normalized_status: 'IN_PROGRESS',
        status: 'ASSIGNED',
        result: null,
        source_table: 'assignments',
      }],
      pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
    },
  });
  vi.spyOn(reportApi, 'downloadUserActivityReport').mockResolvedValue(
    new Blob(['activity-report'], { type: 'application/pdf' })
  );
});

afterEach(() => { vi.unstubAllGlobals(); });

function BrowserBackButton() {
  const navigate = useNavigate();
  return <button type="button" onClick={() => navigate(-1)}>Browser Back</button>;
}

describe('ReportDashboardPage', () => {
  it('kembali ke dashboard dan mendukung akses langsung serta Browser Back', async () => {
    const { unmount } = render(
      <MemoryRouter initialEntries={['/internal/reports']}>
        <BrowserBackButton />
        <ReportDashboardPage />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Periode laporan'), { target: { value: 'last7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard Laporan Aktivitas Pengguna' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Kembali ke Dashboard Laporan' }));
    expect(await screen.findByRole('heading', { name: 'Ringkasan Statistik' })).toBeInTheDocument();
    expect(screen.getByLabelText('Periode laporan')).toHaveValue('last7');
    expect(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Pendaftaran Penerbit' })).toBeInTheDocument();

    unmount();
    render(
      <MemoryRouter initialEntries={['/internal/reports?view=user-activity']}>
        <BrowserBackButton />
        <ReportDashboardPage />
      </MemoryRouter>
    );
    expect(await screen.findByRole('button', { name: 'Kembali ke Dashboard Laporan' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Kembali ke Dashboard Laporan' }));
    expect(await screen.findByRole('heading', { name: 'Ringkasan Statistik' })).toBeInTheDocument();
  });

  it('mengembalikan tampilan dashboard dengan Browser Back setelah tab aktivitas dipilih', async () => {
    render(
      <MemoryRouter initialEntries={['/internal/reports']}>
        <BrowserBackButton />
        <ReportDashboardPage />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' }));
    expect(await screen.findByRole('heading', { name: 'Dashboard Laporan Aktivitas Pengguna' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Browser Back' }));

    expect(await screen.findByRole('heading', { name: 'Ringkasan Statistik' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' })).toBeInTheDocument();
  });

  it('menampilkan laporan aktivitas pengguna dari dropdown role dan pengguna', async () => {
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);

    fireEvent.click(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' }));
    expect(await screen.findByLabelText('Role')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'PENTASHIH' } });
    await waitFor(() => expect(reportApi.getUserActivityUsers).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'PENTASHIH', limit: 100 })
    ));

    fireEvent.change(screen.getByLabelText('Pengguna'), { target: { value: 'u-pentashih-1' } });
    await waitFor(() => expect(reportApi.getUserActivitySummary).toHaveBeenCalledWith(
      expect.objectContaining({ role: 'PENTASHIH', user_id: 'u-pentashih-1' })
    ));
    expect(await screen.findByText('Penugasan pentashihan INITIAL')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Lihat detail' }));
    expect(await screen.findByRole('dialog', { name: 'Detail Aktivitas' })).toBeInTheDocument();
    expect(screen.getByText('assignments')).toBeInTheDocument();
  });

  it('mengekspor laporan aktivitas dengan filter role dan pengguna yang aktif', async () => {
    const NativeURL = globalThis.URL;
    class URLWithBlobMethods extends NativeURL {}
    URLWithBlobMethods.createObjectURL = vi.fn(() => 'blob:activity-report');
    URLWithBlobMethods.revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', URLWithBlobMethods);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      expect(this.download).toMatch(/^laporan-aktivitas-pengguna-\d{4}-\d{2}-\d{2}\.pdf$/);
    });
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: 'Laporan Aktivitas Pengguna' }));
    fireEvent.change(await screen.findByLabelText('Role'), { target: { value: 'PENTASHIH' } });
    fireEvent.change(await screen.findByLabelText('Pengguna'), { target: { value: 'u-pentashih-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekspor PDF' }));
    await waitFor(() => {
      expect(reportApi.downloadUserActivityReport).toHaveBeenCalledWith(
        'pdf',
        expect.objectContaining({ role: 'PENTASHIH', user_id: 'u-pentashih-1' })
      );
    });
  });

  it('renders actual report rows and applies status and backend pagination filters', async () => {
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);

    expect(await screen.findByText('Penerbit Uji')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Pendaftaran Penerbit' })).toBeInTheDocument();
    expect(screen.getByTestId('summary-registrations')).toHaveTextContent('4');
    expect(screen.getAllByText('Belum tercatat').length).toBeGreaterThan(0);

    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DISETUJUI' } });
    await waitFor(() => {
      expect(reportApi.getDashboardReport).toHaveBeenLastCalledWith(
        'publisher-registrations',
        expect.objectContaining({ status: 'DISETUJUI', page: 1, limit: 20 })
      );
    });

    await waitFor(() => expect(screen.getByRole('button', { name: 'Selanjutnya' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Selanjutnya' }));
    await waitFor(() => {
      expect(reportApi.getDashboardReport).toHaveBeenLastCalledWith(
        'publisher-registrations',
        expect.objectContaining({ status: 'DISETUJUI', page: 2, limit: 20 })
      );
    });
  });

  it('menampilkan kartu STT per volume & total PNBP, serta tab Rekap STT dengan kolom Pegon', async () => {
    reportApi.getDashboardReport.mockImplementation(async (reportId) => (reportId === 'stt-recap'
      ? { data: { items: [{ id: 'd-1:1', publisher_name: 'PT Satu', registration_no: 'REG-1', volume: 1, kode: 'A1', penerbit_pegon: 'ڤنربيت' }], pagination: { total: 1, page: 1, limit: 20, totalPages: 1 } } }
      : reportResponse));
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);

    await screen.findByText('Penerbit Uji');
    expect(screen.getByTestId('summary-issued_stt')).toHaveTextContent('Total Pendaftaran Mushaf yang Diterbitkan STT');
    expect(screen.getByTestId('summary-issued_stt_volumes')).toHaveTextContent('3');
    expect(screen.getByTestId('summary-pnbp_received')).toHaveTextContent(/Rp\s?1\.250\.000/);

    fireEvent.click(screen.getByRole('button', { name: 'Rekap STT' }));
    expect(await screen.findByText('ڤنربيت')).toHaveAttribute('dir', 'rtl');
    expect(screen.getByText('PT Satu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ekspor PDF' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Ekspor Excel' })).toBeEnabled();
  });

  it('retries a failed table request without requiring a filter change', async () => {
    reportApi.getDashboardReport
      .mockRejectedValueOnce(new Error('Koneksi terputus'))
      .mockResolvedValueOnce(reportResponse);
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Koneksi terputus');
    fireEvent.click(within(error).getByRole('button', { name: 'Coba Muat Ulang' }));

    expect(await screen.findByText('Penerbit Uji')).toBeInTheDocument();
    expect(reportApi.getDashboardReport).toHaveBeenCalledTimes(2);
  });

  it('exports all report data with the active search and status filters', async () => {
    const downloads = [];
    const messages = [];
    const unsubscribe = subscribeToasts((toast) => messages.push(toast));
    vi.stubGlobal('URL', {
      createObjectURL: vi.fn(() => 'blob:report'),
      revokeObjectURL: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() {
      downloads.push(this.download);
    });
    render(<MemoryRouter><ReportDashboardPage /></MemoryRouter>);

    fireEvent.change(screen.getByLabelText('Pencarian'), { target: { value: 'penerbit cari' } });
    fireEvent.change(screen.getByLabelText('Status'), { target: { value: 'DISETUJUI' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ekspor Excel' }));

    await waitFor(() => {
      expect(reportApi.downloadDashboardReport).toHaveBeenCalledWith(
        'publisher-registrations',
        'xlsx',
        expect.objectContaining({ search: 'penerbit cari', status: 'DISETUJUI' })
      );
    });
    expect(reportApi.downloadDashboardReport.mock.calls[0][2]).not.toHaveProperty('page');
    expect(downloads).toEqual(['laporan-pendaftaran-penerbit.xlsx']);
    expect(messages).toContainEqual(expect.objectContaining({
      message: 'Laporan Pendaftaran Penerbit berhasil diunduh.',
      variant: 'success',
    }));
    await new Promise((resolve) => window.setTimeout(resolve, 1050));
    unsubscribe();
  });
});
