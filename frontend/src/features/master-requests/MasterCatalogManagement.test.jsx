import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MasterCatalogManagement, validateCatalogForm } from './MasterCatalogManagement';
import { masterRequestApi } from '@/api/master-request.api';

vi.mock('@/api/master-request.api', () => ({
  masterRequestApi: {
    listCatalog: vi.fn(),
    createCatalogItem: vi.fn(),
    updateCatalogItem: vi.fn(),
    deleteCatalogItem: vi.fn(),
  },
}));

const yasin = {
  id: 'c1', code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', category: 'MUSHAF',
  download_url: 'https://drive.google.com/yasin', display_order: 0, is_active: true,
};
const braille = {
  id: 'c2', code: 'PEDOMAN_BRAILLE', name: 'Pedoman Braille', category: 'BRAILLE',
  download_url: null, display_order: 1, is_active: false,
};

const row = (name) => screen.getByText(name).closest('tr');

describe('MasterCatalogManagement (tab Kelola Master)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    masterRequestApi.listCatalog.mockResolvedValue({ data: [yasin, braille] });
  });

  it('menampilkan nama, kategori, tautan unduh, dan status tampil setiap master', async () => {
    render(<MasterCatalogManagement />);
    expect(await screen.findByText('Yasin dan Tahlil')).toBeInTheDocument();
    expect(within(row('Yasin dan Tahlil')).getByRole('link', { name: /drive\.google\.com\/yasin/ }))
      .toHaveAttribute('href', 'https://drive.google.com/yasin');
    expect(within(row('Yasin dan Tahlil')).getByText('Tampil')).toBeInTheDocument();
    expect(within(row('Pedoman Braille')).getByText('Belum diisi')).toBeInTheDocument();
    expect(within(row('Pedoman Braille')).getByText('Disembunyikan')).toBeInTheDocument();
    expect(within(row('Pedoman Braille')).getByText('Braille (Tunanetra)')).toBeInTheDocument();
    expect(screen.getByTestId('catalog-summary')).toHaveTextContent('2 master · 1 tampil di formulir · 1 belum punya tautan unduh');
  });

  it('menambah master baru lewat formulir dan menampilkannya di daftar', async () => {
    masterRequestApi.createCatalogItem.mockResolvedValue({
      data: { id: 'c3', code: 'MUSHAF_BARU', name: 'Mushaf Baru', category: 'ISYARAT', download_url: 'https://contoh.id/baru', display_order: 2, is_active: true },
    });
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Master' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Nama Master/), { target: { value: '  Mushaf Baru ' } });
    fireEvent.change(within(dialog).getByLabelText('Kategori di Formulir'), { target: { value: 'ISYARAT' } });
    fireEvent.change(within(dialog).getByLabelText('Tautan Unduh'), { target: { value: 'https://contoh.id/baru' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Master' }));

    await waitFor(() => expect(masterRequestApi.createCatalogItem).toHaveBeenCalledWith({
      name: 'Mushaf Baru', category: 'ISYARAT', download_url: 'https://contoh.id/baru', is_active: true,
    }));
    expect(await screen.findByText('Mushaf Baru')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('menolak tautan yang bukan alamat web sebelum dikirim ke server', async () => {
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Ubah Yasin dan Tahlil' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('Tautan Unduh'), { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Perubahan' }));
    expect(await within(dialog).findByText(/Tautan unduh harus berupa alamat web lengkap/)).toBeInTheDocument();
    expect(masterRequestApi.updateCatalogItem).not.toHaveBeenCalled();
  });

  it('mengubah tautan unduh; mengosongkan tautan dikirim sebagai null', async () => {
    masterRequestApi.updateCatalogItem.mockImplementation(async (id, data) => ({ data: { ...yasin, ...data } }));
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Ubah Yasin dan Tahlil' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByLabelText(/Nama Master/)).toHaveValue('Yasin dan Tahlil');
    fireEvent.change(within(dialog).getByLabelText('Tautan Unduh'), { target: { value: '' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Perubahan' }));
    await waitFor(() => expect(masterRequestApi.updateCatalogItem).toHaveBeenCalledWith('c1', {
      name: 'Yasin dan Tahlil', category: 'MUSHAF', download_url: null, display_order: 0, is_active: true,
    }));
    expect(await within(row('Yasin dan Tahlil')).findByText('Belum diisi')).toBeInTheDocument();
  });

  it('galat per kolom dari server ditampilkan di formulir', async () => {
    masterRequestApi.createCatalogItem.mockRejectedValue(Object.assign(new Error('Master dengan nama ini sudah ada.'), {
      data: { errors: [{ field: 'name', message: 'Nama master sudah dipakai.' }] },
    }));
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Master' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText(/Nama Master/), { target: { value: 'Yasin dan Tahlil' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Master' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Master dengan nama ini sudah ada.');
    expect(within(dialog).getByText('Nama master sudah dipakai.')).toBeInTheDocument();
  });

  it('menyembunyikan dan menampilkan kembali master di formulir', async () => {
    masterRequestApi.updateCatalogItem.mockImplementation(async (id, data) => ({ data: { ...(id === 'c1' ? yasin : braille), ...data } }));
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Sembunyikan Yasin dan Tahlil' }));
    await waitFor(() => expect(masterRequestApi.updateCatalogItem).toHaveBeenCalledWith('c1', { is_active: false }));
    expect(await within(row('Yasin dan Tahlil')).findByText('Disembunyikan')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Tampilkan Pedoman Braille' }));
    await waitFor(() => expect(masterRequestApi.updateCatalogItem).toHaveBeenCalledWith('c2', { is_active: true }));
  });

  it('menghapus master setelah konfirmasi', async () => {
    masterRequestApi.deleteCatalogItem.mockResolvedValue({ success: true });
    render(<MasterCatalogManagement />);
    await screen.findByText('Pedoman Braille');
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Pedoman Braille' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hapus Master' }));
    await waitFor(() => expect(masterRequestApi.deleteCatalogItem).toHaveBeenCalledWith('c2'));
    await waitFor(() => expect(screen.queryByText('Pedoman Braille')).not.toBeInTheDocument());
  });

  it('bila master masih dipakai permohonan, admin dapat menyembunyikannya saja', async () => {
    masterRequestApi.deleteCatalogItem.mockRejectedValue(new Error('Master "Yasin dan Tahlil" masih dipilih pada 1 permohonan yang sedang diproses (PMQ-1).'));
    masterRequestApi.updateCatalogItem.mockResolvedValue({ data: { ...yasin, is_active: false } });
    render(<MasterCatalogManagement />);
    await screen.findByText('Yasin dan Tahlil');
    fireEvent.click(screen.getByRole('button', { name: 'Hapus Yasin dan Tahlil' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Hapus Master' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/masih dipilih pada 1 permohonan/);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Sembunyikan dari Formulir' }));
    await waitFor(() => expect(masterRequestApi.updateCatalogItem).toHaveBeenCalledWith('c1', { is_active: false }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(row('Yasin dan Tahlil')).getByText('Disembunyikan')).toBeInTheDocument();
  });

  it('menampilkan galat bila daftar gagal dimuat', async () => {
    masterRequestApi.listCatalog.mockRejectedValue(new Error('Server sedang sibuk.'));
    render(<MasterCatalogManagement />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server sedang sibuk.');
  });
});

describe('validateCatalogForm', () => {
  it('memeriksa nama, tautan http(s), dan urutan', () => {
    expect(validateCatalogForm({ name: 'ab', download_url: 'ftp://x', display_order: 'x', category: 'MUSHAF', is_active: true }))
      .toEqual({
        name: 'Nama master minimal 3 karakter.',
        download_url: 'Tautan unduh harus berupa alamat web lengkap yang diawali "https://" atau "http://".',
        display_order: 'Urutan berupa angka 0 sampai 9999.',
      });
    expect(validateCatalogForm({ name: 'Mushaf Baru', download_url: '', display_order: '', category: 'MUSHAF', is_active: true })).toEqual({});
  });
});
