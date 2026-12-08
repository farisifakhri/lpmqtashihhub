import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import SurveyHighlights, { getCurrentMonthRange } from './SurveyHighlights';
import { publicApi } from '@/api/public.api';

vi.mock('@/api/public.api', () => ({ publicApi: { surveys: vi.fn(), surveyReport: vi.fn() } }));

// Judul kartu memakai nama survei; tidak ada lagi jenis survei.
const report = (id, name, respondents = 10) => ({
  survey: { id, name },
  respondents,
  unsur: [{ id: `${id}-a`, code: 'A', name: 'Persyaratan', sum: 37, respondents, average: 3.7, converted: 92.5, mutu: { grade: 'A', label: 'Sangat Baik' } }],
  average: 3.7,
  index: 92.5,
  mutu: { grade: 'A', label: 'Sangat Baik' },
  demographics: { gender: [{ label: 'Laki-laki', count: 9, percent: 90 }], education: [{ label: 'S1', count: 10, percent: 100 }], occupation: [], age: [] },
});

describe('SurveyHighlights', () => {
  beforeEach(() => {
    // Hanya survei bertanda show_landing yang tampil; 'lain' sengaja tidak ditandai.
    publicApi.surveys.mockReset().mockResolvedValue({ data: [
      { id: 'uji', name: 'Survei uji', show_landing: true },
      { id: 'ipak', name: 'Indeks Persepsi Anti Korupsi', show_landing: true },
      { id: 'lain', name: 'Survei tanpa tanda', show_landing: false },
    ] });
    publicApi.surveyReport.mockReset().mockImplementation(async (id) => ({
      data: id === 'uji' ? report('uji', 'Indeks Persepsi Kualitas Pelayanan') : report('ipak', 'Indeks Persepsi Anti Korupsi'),
    }));
  });

  it('menampilkan survei bertanda landing page beserta diagram dan tautan rincian', async () => {
    const { from, to, label } = getCurrentMonthRange();
    render(<MemoryRouter><SurveyHighlights /></MemoryRouter>);
    const ikm = await screen.findByRole('article', { name: 'Indeks Persepsi Kualitas Pelayanan' });
    const ipak = screen.getByRole('article', { name: 'Indeks Persepsi Anti Korupsi' });
    expect(publicApi.surveyReport).toHaveBeenCalledTimes(2);
    expect(publicApi.surveyReport).toHaveBeenCalledWith('uji', { from, to });
    expect(publicApi.surveyReport).toHaveBeenCalledWith('ipak', { from, to });
    expect(publicApi.surveyReport).not.toHaveBeenCalledWith('lain', { from, to });
    expect(screen.getByRole('heading', { level: 2, name: `Hasil Survei Layanan — ${label}` })).toBeInTheDocument();
    expect(screen.getByText(/Penilaian pengguna layanan Surat Tanda Tashih/)).toBeInTheDocument();
    expect(within(ikm).getByText('Indeks Persepsi Kualitas Pelayanan', { selector: 'p' })).toBeInTheDocument();
    expect(within(ipak).getByText('Indeks Persepsi Anti Korupsi', { selector: 'p' })).toBeInTheDocument();
    expect(within(ikm).getByText('Nilai Konversi per Unsur')).toBeInTheDocument();
    expect(within(ikm).getByText('Persyaratan')).toBeInTheDocument();
    expect(within(ikm).getByRole('img', { name: /Jenis Kelamin: Laki-laki 90%/ })).toBeInTheDocument();
    expect(within(ikm).getByRole('link', { name: /Rincian/ })).toHaveAttribute(
      'href',
      `/informasi/survei-ikm-ipak-pelayanan-surat-tanda-tashih?survey=uji&from=${from}&to=${to}`
    );
  });

  it('getCurrentMonthRange menghitung awal dan akhir bulan secara akurat termasuk tahun kabisat', () => {
    expect(getCurrentMonthRange(new Date('2026-12-03T06:00:00Z'))).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
      label: 'Desember 2026',
    });
    expect(getCurrentMonthRange(new Date('2024-02-15T06:00:00Z'))).toEqual({
      from: '2024-02-01',
      to: '2024-02-29',
      label: 'Februari 2024',
    });
    expect(getCurrentMonthRange(new Date('2026-02-15T06:00:00Z'))).toEqual({
      from: '2026-02-01',
      to: '2026-02-28',
      label: 'Februari 2026',
    });
  });

  it('tidak menampilkan bagian apa pun bila belum ada responden', async () => {
    publicApi.surveyReport.mockImplementation(async (id) => ({ data: report(id, 'x', 0) }));
    const { container } = render(<MemoryRouter><SurveyHighlights /></MemoryRouter>);
    await vi.waitFor(() => expect(publicApi.surveyReport).toHaveBeenCalledTimes(2));
    expect(container).toBeEmptyDOMElement();
  });
});
