import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { ResponsesView } from './SurveyViews';
import { surveyApi } from '@/api/survey.api';

const respons = (extra = {}) => ({
  id: 'r1',
  submitted_at: '2026-12-02T08:50:00.000Z',
  respondent_name: 'Yayasan Permata Hati',
  registration: { registration_no: 'REG-202612-0001', publisher: { legal_name: 'Yayasan Permata Hati' } },
  gender: 'L', age: 34, education: 'S2', occupation: 'PENGEMBANG METODE BELAJAR',
  overall_satisfaction: null, nps_score: null, feedback: null,
  answers: [
    { id: 'a1', question_id: 'q1', question: { text: 'Bagaimana penilaian atas kemudahan prosedur?' }, option: { label: 'Sangat baik' }, value: 4 },
    { id: 'a2', question_id: 'q2', question: { text: 'Bagaimana penilaian atas waktu penyelesaian?' }, option: { label: 'Kurang baik' }, value: 2 },
  ],
  ...extra,
});

const mockList = (items) => vi.spyOn(surveyApi, 'listResponses')
  .mockResolvedValue({ data: { items, pagination: { page: 1, limit: 20, total: items.length, totalPages: 1 } } });

const bukaRincian = async () => {
  fireEvent.click(await screen.findByRole('button', { name: /Lihat jawaban/i }));
};

describe('ResponsesView — rincian responden', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('menampilkan jawaban bernomor beserta skornya', async () => {
    mockList([respons()]);
    render(<ResponsesView surveyId="sv1" />);
    await bukaRincian();
    const persepsi = (await screen.findByText('Data persepsi')).closest('section');
    expect(within(persepsi).getByText(/kemudahan prosedur/i)).toBeInTheDocument();
    expect(within(persepsi).getByText('Sangat baik')).toBeInTheDocument();
    expect(within(persepsi).getByText('Kurang baik')).toBeInTheDocument();
    expect(within(persepsi).getByText('2 pertanyaan')).toBeInTheDocument();
  });

  it('menyembunyikan bagian yang tidak diisi responden', async () => {
    mockList([respons()]);
    render(<ResponsesView surveyId="sv1" />);
    await bukaRincian();
    await screen.findByText('Data persepsi');
    // Tanpa nilai, bagian ini tidak ditampilkan sebagai baris kosong berisi "-".
    expect(screen.queryByText('Penilaian umum')).not.toBeInTheDocument();
    expect(screen.queryByText('Persepsi anti korupsi')).not.toBeInTheDocument();
    expect(screen.queryByText('Kritik dan saran')).not.toBeInTheDocument();
  });

  it('menampilkan penilaian umum, anti korupsi, dan catatan bila diisi', async () => {
    mockList([respons({
      overall_satisfaction: 4, nps_score: 9, feedback: 'Pelayanan sudah baik.', ak_no_extortion: 4,
    })]);
    render(<ResponsesView surveyId="sv1" />);
    await bukaRincian();
    expect(await screen.findByText('Penilaian umum')).toBeInTheDocument();
    expect(screen.getByText(/4 — Puas/)).toBeInTheDocument();
    expect(screen.getByText('Persepsi anti korupsi')).toBeInTheDocument();
    expect(screen.getByText(/pungutan liar/i)).toBeInTheDocument();
    expect(screen.getByText('Pelayanan sudah baik.')).toBeInTheDocument();
  });

  it('memberi pesan jelas saat responden tidak punya jawaban pada survei ini', async () => {
    mockList([respons({ answers: [] })]);
    render(<ResponsesView surveyId="sv1" />);
    await bukaRincian();
    expect(await screen.findByText(/Tidak ada jawaban pada survei ini/i)).toBeInTheDocument();
  });
});
