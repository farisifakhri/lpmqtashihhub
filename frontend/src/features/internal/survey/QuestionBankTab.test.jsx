import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QuestionBankTab } from './QuestionBankTab';
import { surveyApi } from '@/api/survey.api';

const unsur = { id: 'u1', code: '12', name: 'Integritas Petugas Pelayanan', definition: null };
const terkunci = {
  id: 'q1',
  text: 'Tidak ada pungutan liar (pungli) oleh petugas pada Unit Penyelenggara Pelayanan ini.',
  type: 'PILIHAN',
  unsur_id: 'u1',
  unsur,
  options: [{ id: 'o1', label: 'Sangat Setuju', value: 5 }, { id: 'o2', label: 'Tidak Setuju', value: 2 }],
  items: [],
  _count: { answers: 3 },
};

describe('QuestionBankTab — filter survei', () => {
  // Unsur umum dipakai semua survei; unsur khusus hanya pada survei pemiliknya.
  const unsurUmum = { id: 'u-ikm', code: '3', name: 'Persyaratan', definition: null, survey_id: null };
  const unsurKhusus = { id: 'u-ipak', code: '12', name: 'Integritas Petugas Pelayanan', definition: null, survey_id: 's-ipak' };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(surveyApi, 'listQuestions').mockResolvedValue({ data: [] });
    vi.spyOn(surveyApi, 'listUnsur').mockResolvedValue({ data: [unsurUmum, unsurKhusus] });
    vi.spyOn(surveyApi, 'listSurveys').mockResolvedValue({
      data: [{ id: 's-ikm', name: 'Indeks Kepuasan Masyarakat' }, { id: 's-ipak', name: 'Indeks Persepsi Anti Korupsi' }],
    });
  });

  it('memilih survei menyaring pertanyaan dan hanya menawarkan unsur survei itu', async () => {
    render(<QuestionBankTab />);
    await screen.findByRole('option', { name: 'Indeks Kepuasan Masyarakat' });
    expect(screen.getByRole('option', { name: '12 · Integritas Petugas Pelayanan' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Filter survei'), { target: { value: 's-ikm' } });

    await waitFor(() => expect(surveyApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({ survey_id: 's-ikm' })));
    expect(screen.getByRole('option', { name: '3 · Persyaratan' })).toBeInTheDocument();
    // unsur khusus milik survei lain tidak ditawarkan
    expect(screen.queryByRole('option', { name: '12 · Integritas Petugas Pelayanan' })).toBeNull();
  });

  it('unsur terpilih yang tidak berlaku di survei baru ikut dikosongkan', async () => {
    render(<QuestionBankTab />);
    await screen.findByRole('option', { name: '12 · Integritas Petugas Pelayanan' });

    fireEvent.change(screen.getByLabelText('Filter unsur'), { target: { value: 'u-ipak' } });
    await waitFor(() => expect(surveyApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({ unsur_id: 'u-ipak' })));

    fireEvent.change(screen.getByLabelText('Filter survei'), { target: { value: 's-ikm' } });

    await waitFor(() => expect(surveyApi.listQuestions).toHaveBeenLastCalledWith(expect.objectContaining({ survey_id: 's-ikm', unsur_id: undefined })));
    expect(screen.getByLabelText('Filter unsur')).toHaveValue('');
  });
});

describe('QuestionBankTab — pertanyaan yang sudah dijawab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(surveyApi, 'listQuestions').mockResolvedValue({ data: [terkunci] });
    vi.spyOn(surveyApi, 'listUnsur').mockResolvedValue({ data: [unsur] });
    vi.spyOn(surveyApi, 'listSurveys').mockResolvedValue({ data: [] });
  });

  const bukaForm = async () => {
    render(<QuestionBankTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ubah pertanyaan' }));
    return screen.findByLabelText(/Teks pertanyaan/);
  };

  it('mengubah teks menyimpannya sebagai versi baru, tanpa menimpa jawaban lama', async () => {
    const create = vi.spyOn(surveyApi, 'createQuestion').mockResolvedValue({ data: { id: 'q2' } });
    const update = vi.spyOn(surveyApi, 'updateQuestion').mockResolvedValue({ data: {} });

    const teks = await bukaForm();
    expect(teks).not.toHaveAttribute('readonly');
    fireEvent.change(teks, { target: { value: 'Petugas tidak pernah meminta imbalan di luar ketentuan.' } });

    fireEvent.click(screen.getByRole('button', { name: 'Simpan sebagai Versi Baru' }));

    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    expect(create.mock.calls[0][0].text).toBe('Petugas tidak pernah meminta imbalan di luar ketentuan.');
    expect(update).not.toHaveBeenCalled();
  });

  it('mengubah unsur saja tetap memperbarui pertanyaan yang sama', async () => {
    const create = vi.spyOn(surveyApi, 'createQuestion').mockResolvedValue({ data: {} });
    const update = vi.spyOn(surveyApi, 'updateQuestion').mockResolvedValue({ data: {} });

    await bukaForm();
    expect(screen.getByRole('button', { name: 'Simpan' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(update).toHaveBeenCalledWith('q1', expect.objectContaining({ text: terkunci.text })));
    expect(create).not.toHaveBeenCalled();
  });
});
