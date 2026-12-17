import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { faqApi } from '@/api/faq.api';
import { FaqManagement } from './FaqManagement';

vi.mock('@/api/faq.api', () => ({
  faqApi: {
    listAdmin: vi.fn(),
    listAdminCategories: vi.fn(),
    createCategory: vi.fn(),
    updateCategory: vi.fn(),
    deleteCategory: vi.fn(),
    getAdmin: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

const draftFaq = {
  id: 'faq-1',
  category: 'REGULASI',
  question: 'Apa dasar regulasi layanan?',
  answer: 'Jawaban draft FAQ.',
  is_published: false,
  created_at: '2026-11-10T09:00:00.000Z',
};

const adminResult = (data = []) => ({
  success: true,
  data,
  pagination: { page: 1, limit: 10, total: data.length, totalPages: 1 },
});

const categories = [
  { code: 'LAYANAN_TASHIH_ONLINE', name: 'Layanan Tashih Online', faq_count: 0 },
  { code: 'MUSHAF_STANDAR_INDONESIA', name: 'Mushaf Standar Indonesia', faq_count: 0 },
  { code: 'REGULASI', name: 'Regulasi', faq_count: 1 },
];

describe('FaqManagement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    faqApi.listAdmin.mockResolvedValue(adminResult([draftFaq]));
    faqApi.listAdminCategories.mockResolvedValue(adminResult(categories));
    faqApi.getAdmin.mockResolvedValue({ success: true, data: draftFaq });
    faqApi.create.mockResolvedValue({ success: true, data: draftFaq });
    faqApi.update.mockResolvedValue({ success: true, data: draftFaq });
    faqApi.delete.mockResolvedValue({ success: true });
    faqApi.createCategory.mockResolvedValue({ success: true });
    faqApi.updateCategory.mockResolvedValue({ success: true });
    faqApi.deleteCategory.mockResolvedValue({ success: true });
  });

  it('adds a draft or published FAQ through the protected admin API', async () => {
    render(<FaqManagement />);
    expect(await screen.findByText(draftFaq.question)).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Layanan Tashih Online' });

    fireEvent.click(screen.getByRole('button', { name: 'Tambah FAQ' }));
    const dialog = screen.getByRole('dialog', { name: 'Tambah FAQ' });
    fireEvent.change(within(dialog).getByLabelText('Kategori'), { target: { value: 'MUSHAF_STANDAR_INDONESIA' } });
    fireEvent.change(within(dialog).getByLabelText('Judul Pertanyaan'), { target: { value: 'Bagaimana memperoleh MSI?' } });
    fireEvent.change(within(dialog).getByPlaceholderText('Tulis jawaban dengan paragraf yang jelas...'), { target: { value: 'Ajukan permohonan kepada LPMQ.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Publikasikan' }));

    await waitFor(() => expect(faqApi.create).toHaveBeenCalledWith({
      category: 'MUSHAF_STANDAR_INDONESIA',
      question: 'Bagaimana memperoleh MSI?',
      answer: 'Ajukan permohonan kepada LPMQ.',
      is_published: true,
    }));
  });

  it('edits, filters, and confirms deletion of an FAQ', async () => {
    render(<FaqManagement />);
    await screen.findByText(draftFaq.question);
    await screen.findByRole('option', { name: 'Layanan Tashih Online' });

    fireEvent.change(screen.getByLabelText('Status Publikasi'), { target: { value: 'false' } });
    await waitFor(() => expect(faqApi.listAdmin).toHaveBeenLastCalledWith(expect.objectContaining({ is_published: 'false' })));

    fireEvent.click(screen.getByRole('button', { name: `Edit ${draftFaq.question}` }));
    const editDialog = await screen.findByRole('dialog', { name: 'Edit FAQ' });
    fireEvent.change(within(editDialog).getByLabelText('Judul Pertanyaan'), { target: { value: 'Regulasi layanan tashih' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Simpan Draft' }));
    await waitFor(() => expect(faqApi.update).toHaveBeenCalledWith('faq-1', expect.objectContaining({
      question: 'Regulasi layanan tashih',
      is_published: false,
    })));

    fireEvent.click(screen.getByRole('button', { name: `Hapus ${draftFaq.question}` }));
    const deleteDialog = screen.getByRole('dialog', { name: 'Hapus FAQ?' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(faqApi.delete).toHaveBeenCalledWith('faq-1'));
  });

  it('creates, renames, and deletes dynamic FAQ categories from the category tab', async () => {
    render(<FaqManagement />);
    fireEvent.click(await screen.findByRole('tab', { name: 'Kategori' }));
    expect(await within(document.getElementById('faq-category-tab-panel')).findByText('Layanan Tashih Online')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Kategori' }));
    const createDialog = screen.getByRole('dialog', { name: 'Tambah Kategori' });
    fireEvent.change(within(createDialog).getByLabelText('Nama Kategori'), { target: { value: 'Biaya Layanan' } });
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(faqApi.createCategory).toHaveBeenCalledWith({ name: 'Biaya Layanan' }));

    fireEvent.click(screen.getByRole('button', { name: 'Edit kategori Regulasi' }));
    const editDialog = screen.getByRole('dialog', { name: 'Edit Kategori' });
    fireEvent.change(within(editDialog).getByLabelText('Nama Kategori'), { target: { value: 'Aturan Penerbitan' } });
    fireEvent.click(within(editDialog).getByRole('button', { name: 'Simpan' }));
    await waitFor(() => expect(faqApi.updateCategory).toHaveBeenCalledWith('REGULASI', { name: 'Aturan Penerbitan' }));

    fireEvent.click(screen.getByRole('button', { name: 'Hapus kategori Layanan Tashih Online' }));
    const deleteDialog = screen.getByRole('dialog', { name: 'Hapus Kategori?' });
    fireEvent.click(within(deleteDialog).getByRole('button', { name: 'Hapus' }));
    await waitFor(() => expect(faqApi.deleteCategory).toHaveBeenCalledWith('LAYANAN_TASHIH_ONLINE'));
  });
});
