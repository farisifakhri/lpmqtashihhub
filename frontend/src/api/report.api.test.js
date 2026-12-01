import { afterEach, describe, expect, it, vi } from 'vitest';

const apiClient = vi.hoisted(() => vi.fn());
vi.mock('./client', () => ({ default: apiClient }));

import { reportApi } from './report.api';

afterEach(() => vi.resetAllMocks());

describe('dashboard report exports', () => {
  it('sends only report filters and requests a binary file', async () => {
    const blob = new Blob(['pdf'], { type: 'application/pdf' });
    apiClient.mockResolvedValue(blob);

    await expect(reportApi.downloadDashboardReport('pentashih-performance', 'pdf', {
      from: '2026-03-01',
      to: '2026-03-31',
      search: 'Tim A',
      status: 'COMPLETED',
      page: 4,
      limit: 10,
    })).resolves.toBe(blob);

    expect(apiClient).toHaveBeenCalledWith(
      '/reports/pentashih-performance/export?format=pdf&from=2026-03-01&to=2026-03-31&search=Tim+A&status=COMPLETED',
      {
        responseType: 'blob',
        silent: true,
        headers: { Accept: 'application/pdf' },
      }
    );
  });

  it('rejects non-export report IDs, unsupported formats, and unexpected response types', async () => {
    await expect(reportApi.downloadDashboardReport('pentashih-assignments', 'pdf')).rejects.toThrow('Jenis laporan');
    await expect(reportApi.downloadDashboardReport('payments', 'csv')).rejects.toThrow('Format ekspor');
    apiClient.mockResolvedValue(new Blob(['not a PDF'], { type: 'application/json' }));
    await expect(reportApi.downloadDashboardReport('payments', 'pdf')).rejects.toThrow('berkas ekspor');
  });
});
