import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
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
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('ReportDashboardPage', () => {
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
