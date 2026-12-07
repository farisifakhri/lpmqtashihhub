import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { KindTab } from './KindTab';
import { surveyApi } from '@/api/survey.api';

const kind = (over = {}) => ({
  id: 'k1', code: 'IKM', name: 'Indeks Kepuasan Masyarakat', description: null,
  mutu_labels: null, show_landing: true, is_standard: true, is_archived: false, sort_order: 1, ...over,
});
const ipkp = kind({ id: 'k3', code: 'IPKP', name: 'Indeks Persepsi Kualitas Pelayanan', is_standard: false, show_landing: false, sort_order: 3 });

describe('KindTab', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(surveyApi, 'listKinds').mockResolvedValue({ data: [kind(), ipkp] });
  });

  it('menambah jenis baru dengan label mutu sendiri dan tampil di landing page', async () => {
    const create = vi.spyOn(surveyApi, 'createKind').mockResolvedValue({ data: {} });
    render(<KindTab />);
    fireEvent.click(await screen.findByRole('button', { name: /Tambah Jenis/ }));

    // Kode dipaksa huruf besar agar "ipkp" dan "IPKP" tidak jadi dua jenis.
    fireEvent.change(screen.getByLabelText(/Kode jenis/), { target: { value: 'ipkp' } });
    expect(screen.getByLabelText(/Kode jenis/)).toHaveValue('IPKP');
    fireEvent.change(screen.getByLabelText(/Nama jenis/), { target: { value: 'Indeks Persepsi Kualitas Pelayanan' } });
    fireEvent.change(screen.getByLabelText('Label mutu A'), { target: { value: 'Sangat Berkualitas' } });
    fireEvent.click(screen.getByLabelText(/Tampilkan di landing page/));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));

    await waitFor(() => expect(create).toHaveBeenCalledWith({
      code: 'IPKP',
      name: 'Indeks Persepsi Kualitas Pelayanan',
      description: null,
      mutu_labels: { A: 'Sangat Berkualitas' },
      show_landing: true,
    }));
  });

  it('jenis baku tidak bisa dihapus dan kodenya terkunci', async () => {
    render(<KindTab />);
    expect(await screen.findByRole('button', { name: 'Hapus Indeks Kepuasan Masyarakat' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Hapus Indeks Persepsi Kualitas Pelayanan' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: 'Ubah Indeks Kepuasan Masyarakat' }));
    expect(screen.getByLabelText(/Kode jenis/)).toHaveAttribute('readonly');
  });

  it('mengarsipkan jenis tanpa menghapusnya', async () => {
    const update = vi.spyOn(surveyApi, 'updateKind').mockResolvedValue({ data: {} });
    render(<KindTab />);
    fireEvent.click(await screen.findByRole('button', { name: 'Arsipkan Indeks Persepsi Kualitas Pelayanan' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('k3', { is_archived: true }));
  });
});
