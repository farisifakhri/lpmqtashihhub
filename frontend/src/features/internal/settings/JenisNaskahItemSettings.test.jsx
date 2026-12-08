import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/api/master.api', () => ({
  masterApi: {
    getJenisNaskahItems: vi.fn(),
    updateJenisNaskahItem: vi.fn(),
    createJenisNaskahItem: vi.fn(),
    deleteJenisNaskahItem: vi.fn(),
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
});
