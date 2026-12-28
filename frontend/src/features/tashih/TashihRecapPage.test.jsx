import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { tashihRecapApi } from '@/api/supervision.api';
import { TashihRecapPage } from './TashihRecapPage';

vi.mock('@/api/supervision.api', () => ({ tashihRecapApi: { list: vi.fn(), activities: vi.fn(), download: vi.fn() } }));

it('menampilkan jumlah juz per baris dan total dari seluruh halaman', async () => {
  const item = { id: 'a', title: 'Mushaf A', registration_no: 'REG-1', publisher_name: 'Penerbit', stage: 'INITIAL', iteration: 1, juz: '1, 2, 3', juz_count: 3, status: 'COMPLETED' };
  tashihRecapApi.list.mockResolvedValue({ summary: { total: 11, juz: 25 }, items: [item], pagination: { page: 1, limit: 10, total: 11, totalPages: 2 } });
  tashihRecapApi.activities.mockResolvedValue({ items: [], pagination: { page: 1, limit: 10, total: 0, totalPages: 0 } });
  render(<MemoryRouter><TashihRecapPage /></MemoryRouter>);

  const table = await screen.findByRole('table', { name: 'Rekap penugasan sidang' });
  const column = within(table).getAllByRole('columnheader').findIndex(cell => cell.textContent === 'Jumlah Juz');
  expect(within(table).getByText('Mushaf A').closest('tr').cells[column]).toHaveTextContent(/^3$/);
  const total = within(table).getByRole('rowheader', { name: /Jumlah Total Juz Yang Ditashih/ });
  expect(total.closest('tr').cells[1]).toHaveTextContent(/^25$/);
});
