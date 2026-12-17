import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { complaintApi } from '@/api/complaint.api';
import { ComplaintCategoryManagement } from './ComplaintCategoryManagement';

const rows = {
  KESALAHAN_CETAK: [{ id: 'k-1', type: 'KESALAHAN_CETAK', name: 'Kesalahan huruf', sort_order: 1 }],
  PELAYANAN: [{ id: 'p-1', type: 'PELAYANAN', name: 'Pengaduan Lainnya', sort_order: 3 }],
};

describe('ComplaintCategoryManagement', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(complaintApi, 'listCategories').mockImplementation(async (type) => ({ data: rows[type] }));
  });

  it('menampilkan kategori kedua jenis pengaduan, lalu menambah, mengubah, dan menghapus', async () => {
    const create = vi.spyOn(complaintApi, 'createCategory').mockResolvedValue({});
    const update = vi.spyOn(complaintApi, 'updateCategory').mockResolvedValue({});
    const remove = vi.spyOn(complaintApi, 'deleteCategory').mockResolvedValue({});
    render(<ComplaintCategoryManagement />);

    expect(await screen.findByText('Kesalahan huruf')).toBeInTheDocument();
    expect(await screen.findByText('Pengaduan Lainnya')).toBeInTheDocument();

    const service = screen.getByRole('region', { name: /Kategori Pengaduan — Pengaduan Pelayanan/ });
    fireEvent.click(within(service).getByRole('button', { name: /Tambah Kategori/ }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText('Urutan Tampil')).toHaveValue(4);
    fireEvent.change(within(dialog).getByLabelText('Nama Kategori'), { target: { value: '  Sikap petugas  ' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(create).toHaveBeenCalledWith({ type: 'PELAYANAN', name: 'Sikap petugas', sort_order: 4 }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit kategori Kesalahan huruf' }));
    fireEvent.change(screen.getByLabelText('Nama Kategori'), { target: { value: 'Kesalahan huruf hijaiyah' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(update).toHaveBeenCalledWith('k-1', { name: 'Kesalahan huruf hijaiyah', sort_order: 1 }));

    fireEvent.click(screen.getByRole('button', { name: 'Hapus kategori Pengaduan Lainnya' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(remove).toHaveBeenCalledWith('p-1'));
  });
});
