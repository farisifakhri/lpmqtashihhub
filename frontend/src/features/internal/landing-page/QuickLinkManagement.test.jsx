import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('@/api/landing-page-quick-link.api', () => ({
  landingPageQuickLinkApi: {
    listAdmin: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    reorder: vi.fn(),
    delete: vi.fn(),
  },
}));

import { landingPageQuickLinkApi } from '@/api/landing-page-quick-link.api';
import { QuickLinkManagement } from './QuickLinkManagement';

const items = [
  { id: 'a', title: 'Login Penerbit', description: 'Masuk portal', href: '/login', icon: 'LogIn', open_new_tab: false, is_published: true, display_order: 0 },
  { id: 'b', title: 'Cek Keaslian STT', description: 'Cocokkan arsip', href: '/cek-tanda-tashih', icon: 'FileSearch', open_new_tab: true, is_published: true, display_order: 1 },
];

describe('QuickLinkManagement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    landingPageQuickLinkApi.listAdmin.mockResolvedValue({ data: items });
  });

  it('menyimpan perubahan redaksi judul, deskripsi dan tautan', async () => {
    landingPageQuickLinkApi.update.mockResolvedValue({ data: { ...items[0], title: 'Masuk Penerbit' } });
    render(<QuickLinkManagement />);

    const title = await screen.findByDisplayValue('Login Penerbit');
    fireEvent.change(title, { target: { value: 'Masuk Penerbit' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Simpan' })[0]);

    await waitFor(() => expect(landingPageQuickLinkApi.update).toHaveBeenCalledWith('a', expect.objectContaining({
      title: 'Masuk Penerbit',
      description: 'Masuk portal',
      href: '/login',
      icon: 'LogIn',
    })));
  });

  it('menolak tautan berbahaya sebelum dikirim ke server', async () => {
    render(<QuickLinkManagement />);

    const href = await screen.findByDisplayValue('/login');
    fireEvent.change(href, { target: { value: 'javascript:alert(1)' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Simpan' })[0]);

    expect(await screen.findByRole('status')).toHaveTextContent(/Tautan harus diawali/);
    expect(landingPageQuickLinkApi.update).not.toHaveBeenCalled();
  });

  it('menambah pintasan baru lebih dari enam kotak', async () => {
    landingPageQuickLinkApi.create.mockResolvedValue({
      data: { id: 'c', title: 'Unduh Formulir', description: 'Berkas pendaftaran', href: '/unduh', icon: 'Download', open_new_tab: false, is_published: true, display_order: 2 },
    });
    render(<QuickLinkManagement />);

    await screen.findByDisplayValue('Login Penerbit');
    const form = screen.getByText('Tambah Pintasan', { selector: 'h4' }).closest('div');
    fireEvent.change(form.querySelector('input[value=""]'), { target: { value: 'Unduh Formulir' } });
    const inputs = form.querySelectorAll('input[type="text"], input:not([type])');
    fireEvent.change(inputs[1], { target: { value: '/unduh' } });
    fireEvent.change(inputs[2], { target: { value: 'Berkas pendaftaran' } });
    fireEvent.click(screen.getByRole('button', { name: /Tambah Pintasan/ }));

    await waitFor(() => expect(landingPageQuickLinkApi.create).toHaveBeenCalledWith(expect.objectContaining({
      title: 'Unduh Formulir',
      href: '/unduh',
      description: 'Berkas pendaftaran',
    })));
    expect(await screen.findByDisplayValue('Unduh Formulir')).toBeInTheDocument();
  });

  it('menyimpan urutan baru saat kartu dinaikkan', async () => {
    landingPageQuickLinkApi.reorder.mockResolvedValue({ data: [items[1], items[0]] });
    render(<QuickLinkManagement />);

    fireEvent.click(await screen.findByRole('button', { name: 'Naikkan Cek Keaslian STT' }));

    await waitFor(() => expect(landingPageQuickLinkApi.reorder).toHaveBeenCalledWith(['b', 'a']));
  });
});
