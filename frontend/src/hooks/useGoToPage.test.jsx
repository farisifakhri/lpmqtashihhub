import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { faqApi } from '@/api/faq.api';
import { informationGuideApi } from '@/api/information-guide.api';
import { regulationApi } from '@/api/regulation.api';
import { serviceDocumentApi } from '@/api/service-document.api';
import { DownloadDocumentsPage } from '@/features/information/DownloadDocumentsPage';
import { FaqPage } from '@/features/information/FaqPage';
import { InformationGuidePage } from '@/features/information/InformationGuidePage';
import { RegulationInfoPage } from '@/features/information/RegulationInfoPage';

vi.mock('@/api/faq.api', () => ({ faqApi: { listPublic: vi.fn(), listCategories: vi.fn() } }));
vi.mock('@/api/information-guide.api', () => ({ informationGuideApi: { listPublic: vi.fn() } }));
vi.mock('@/api/regulation.api', () => ({ regulationApi: { getPublicRegulations: vi.fn() } }));
vi.mock('@/api/service-document.api', () => ({ serviceDocumentApi: { listPublic: vi.fn() } }));

const item = { id: 'x1', title: 'Judul contoh', question: 'Judul contoh', answer: 'Isi', category: 'Umum' };
const respond = ({ page }) => Promise.resolve({
  success: true,
  data: [item],
  pagination: { page, limit: 10, total: 25, totalPages: 3 },
});

describe('pindah halaman menggulir ke awal daftar', () => {
  let targets;

  beforeEach(() => {
    targets = [];
    window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
      targets.push(this.querySelector('table'));
    };
    faqApi.listCategories.mockResolvedValue({ success: true, data: [] });
  });

  afterEach(() => {
    delete window.HTMLElement.prototype.scrollIntoView;
  });

  it.each([
    ['FAQ', <FaqPage />, faqApi.listPublic],
    ['Unduh Dokumen', <DownloadDocumentsPage />, serviceDocumentApi.listPublic],
    ['Panduan', <InformationGuidePage tableLayout />, informationGuideApi.listPublic],
    ['Regulasi', <RegulationInfoPage />, regulationApi.getPublicRegulations],
  ])('%s', async (_name, page, list) => {
    list.mockImplementation(respond);
    render(<MemoryRouter>{page}</MemoryRouter>);
    await screen.findByText(item.title);
    expect(targets).toHaveLength(0);

    fireEvent.click(screen.getByRole('button', { name: /berikutnya/i }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })));
    fireEvent.click(await screen.findByRole('button', { name: /sebelumnya/i }));
    await waitFor(() => expect(list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));

    expect(targets).toEqual([expect.any(HTMLTableElement), expect.any(HTMLTableElement)]);
  });

  it('nomor halaman di Regulasi', async () => {
    regulationApi.getPublicRegulations.mockImplementation(respond);
    render(<MemoryRouter><RegulationInfoPage /></MemoryRouter>);

    fireEvent.click(await screen.findByRole('button', { name: '3' }));
    await waitFor(() => expect(regulationApi.getPublicRegulations).toHaveBeenLastCalledWith(expect.objectContaining({ page: 3 })));
    expect(targets).toEqual([expect.any(HTMLTableElement)]);
    await screen.findByText(item.title);
  });
});
