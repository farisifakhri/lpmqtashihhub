import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import * as confirmModule from '@/components/ui/confirm';

vi.mock('@/api/master.api', () => ({
  masterApi: {
    getJenisNaskahItems: vi.fn(),
    updateJenisNaskahItem: vi.fn(),
    createJenisNaskahItem: vi.fn(),
    deleteJenisNaskahItem: vi.fn(),
    removeJenisNaskahItem: vi.fn(),
  },
}));

import { masterApi } from '@/api/master.api';
import { JenisNaskahItemSettings } from './JenisNaskahItemSettings';

const JUZ30 = { id: 'i-1', code: 'JUZ30', name: "Al-Qur'an 30 Juz", role: 'DASAR', unit_fee_rate: 1, fee_per_unit: '1000000', duration_initial: 15, duration_revision: 7, duration_dummy: 3 };

describe('JenisNaskahItemSettings', () => {
  beforeEach(() => {
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [JUZ30] });
    masterApi.updateJenisNaskahItem.mockImplementation(async (id, body) => ({ data: { ...JUZ30, ...body } }));
  });

  it('menyimpan SLA item yang diubah admin sebagai angka', async () => {
    render(<JenisNaskahItemSettings />);
    const input = await screen.findByLabelText("SLA awal Al-Qur'an 30 Juz (hari kerja)");
    const save = screen.getByRole('button', { name: /Simpan/ });
    expect(save).toBeDisabled();

    fireEvent.change(input, { target: { value: '20' } });
    expect(save).not.toBeDisabled();
    fireEvent.click(save);

    await waitFor(() => expect(masterApi.updateJenisNaskahItem).toHaveBeenCalledWith('i-1', {
      fee_per_unit: 1000000, duration_initial: 20, duration_revision: 7, duration_dummy: 3,
    }));
    expect(await screen.findByRole('status')).toHaveTextContent('tersimpan');
  });

  it('item kelompok 2 (media) tidak punya input tarif/SLA dan bisa dihapus', async () => {
    const DIGITAL = { id: 'i-2', code: 'DIGITAL', name: 'Digital', group_number: 2, role: 'DASAR', status: 'ACTIVE', fee_per_unit: '1000000', duration_initial: 15, duration_revision: 7, duration_dummy: 3 };
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [{ ...JUZ30, group_number: 1, status: 'ACTIVE' }, DIGITAL] });
    masterApi.removeJenisNaskahItem.mockResolvedValue({ data: DIGITAL });
    vi.spyOn(confirmModule, 'confirmAction').mockReturnValue(true);
    render(<JenisNaskahItemSettings />);

    await screen.findByLabelText("Tarif per unit Al-Qur'an 30 Juz");
    expect(screen.queryByLabelText('Tarif per unit Digital')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('SLA awal Digital (hari kerja)')).not.toBeInTheDocument();
    expect(screen.getByText(/Media penerbitan, tanpa tarif/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Hapus Digital' }));
    await waitFor(() => expect(masterApi.removeJenisNaskahItem).toHaveBeenCalledWith('i-2'));
  });

  it('kategori tampil berurutan Mushaf, Fitur, Media Penerbitan dan peran mengikuti kategori', async () => {
    masterApi.getJenisNaskahItems.mockResolvedValue({ data: [{ ...JUZ30, group_number: 1, status: 'ACTIVE' }] });
    masterApi.createJenisNaskahItem.mockResolvedValue({ data: {} });
    render(<JenisNaskahItemSettings />);
    expect(await screen.findByText(/JUZ30 · 1\. Mushaf Al-Qur'an dan Bacaan Lainnya/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Item Jenis Naskah' }));
    const kategori = screen.getByRole('combobox', { name: 'Kategori' });
    expect([...kategori.options].map((o) => o.textContent)).toEqual([
      "1. Mushaf Al-Qur'an dan Bacaan Lainnya",
      '2. Fitur / Konten Tambahan Naskah',
      '3. Media Penerbitan',
    ]);
    expect(screen.queryByRole('combobox', { name: 'Peran' })).not.toBeInTheDocument();

    fireEvent.change(kategori, { target: { value: '3' } });
    expect(screen.getByText('Tambahan (+tarif, +HK)')).toBeInTheDocument();
    fireEvent.change(kategori, { target: { value: '2' } });
    expect(screen.getByText('Media (tanpa tarif & SLA)')).toBeInTheDocument();
    expect(screen.queryByRole('spinbutton', { name: 'Tarif per unit' })).not.toBeInTheDocument();

    const nameInput = screen.getByRole('textbox', { name: 'Nama item' });
    fireEvent.change(nameInput, { target: { value: 'E-Book' } });
    fireEvent.submit(nameInput.closest('form'));
    await waitFor(() => expect(masterApi.createJenisNaskahItem).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'E-Book', group_number: 2, role: 'DASAR', fee_per_unit: 0 })
    ));
  });
});
