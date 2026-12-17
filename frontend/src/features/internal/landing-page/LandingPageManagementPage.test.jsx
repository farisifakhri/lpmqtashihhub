import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { LandingPageManagementPage } from './LandingPageManagementPage';
import * as AuthContext from '@/features/auth/AuthContext';
import { regulationApi } from '@/api/regulation.api';
import { informationGuideApi } from '@/api/information-guide.api';
import { serviceDocumentApi } from '@/api/service-document.api';
import { complaintApi } from '@/api/complaint.api';
import { landingPageSlideApi } from '@/api/landing-page-slide.api';
import { landingPageServiceContentApi } from '@/api/landing-page-service-content.api';

const informationSubmenus = [
  "Regulasi Penerbit Mushaf Al-Qur'an",
  'Panduan Permohonan Surat Tanda Tashih/Izin Edar',
  'SOP Pelayanan Surat Tanda Tashih',
  "Direktori Penerbit Mushaf Al-Qur'an",
  'Hasil Survei Pelayanan Surat Tanda Tashih',
  'Siaran Pers',
  'Unduh Dokumen Seputar Pelayanan Surat Tanda Tashih/Izin Edar',
];

const serviceContent = {
  title: 'Maklumat Pelayanan',
  statement: 'Pernyataan layanan.',
  vision_title: 'Visi',
  vision_content: 'Isi visi.',
  mission_title: 'Misi',
  mission_content: 'Isi misi.',
  motto_title: 'Motto',
  motto_content: 'Isi motto.',
  is_published: true,
};

describe('LandingPageManagementPage navigation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      currentUser: { role: 'SUPERADMIN', roles: ['SUPERADMIN'] },
    });
    vi.spyOn(regulationApi, 'listAdmin').mockResolvedValue({
      success: true,
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    vi.spyOn(regulationApi, 'getAdminSummary').mockResolvedValue({
      success: true,
      data: { totalAll: 0, totalPublished: 0, totalUnpublished: 0, categories: [] },
    });
    vi.spyOn(informationGuideApi, 'listAdmin').mockResolvedValue({
      success: true,
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    vi.spyOn(complaintApi, 'list').mockResolvedValue({
      success: true,
      data: [],
      counts: {},
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    vi.spyOn(serviceDocumentApi, 'listAdmin').mockResolvedValue({
      success: true,
      data: [],
      pagination: { page: 1, limit: 10, total: 0, totalPages: 1 },
    });
    vi.spyOn(landingPageSlideApi, 'listAdmin').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(landingPageServiceContentApi, 'getAdmin').mockResolvedValue({ success: true, data: serviceContent });
  });

  it('shows the requested main and information navigation in order', async () => {
    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();

    const mainNavigation = within(screen.getByRole('navigation', { name: 'Navigasi menu landing page' }));
    expect(mainNavigation.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Informasi',
      'Pengaduan',
      'FAQ',
      'Slideshow',
      'Akses Menu Cepat',
      'Maklumat Pelayanan',
    ]);
    expect(mainNavigation.queryByRole('button', { name: 'Permohonan Master' })).not.toBeInTheDocument();

    const informationNavigation = within(screen.getByRole('navigation', { name: 'Submenu Informasi' }));
    expect(informationNavigation.getAllByRole('button').map((button) => button.textContent)).toEqual(
      informationSubmenus,
    );
    expect(informationNavigation.getByRole('button', { name: informationSubmenus[0] })).toHaveAttribute(
      'aria-current',
      'page',
    );

    informationSubmenus.slice(1).forEach((label) => {
      fireEvent.click(informationNavigation.getByRole('button', { name: label }));
      expect(informationNavigation.getByRole('button', { name: label })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    });

    fireEvent.click(mainNavigation.getByRole('button', { name: 'Slideshow' }));
    expect(await screen.findByRole('heading', { name: 'Slideshow Beranda' })).toBeInTheDocument();
    expect(await screen.findByText('Gambar bawaan')).toBeInTheDocument();
  });

  it('keeps the same landing-page navigation for helper admins', async () => {
    vi.spyOn(AuthContext, 'useAuth').mockReturnValue({
      currentUser: { role: 'ADMIN_INTERNAL', roles: ['ADMIN_INTERNAL'] },
    });
    render(<LandingPageManagementPage />);

    const mainNavigation = within(await screen.findByRole('navigation', { name: 'Navigasi menu landing page' }));
    expect(mainNavigation.getAllByRole('button').map((button) => button.textContent)).toEqual([
      'Informasi',
      'Pengaduan',
      'FAQ',
      'Slideshow',
      'Akses Menu Cepat',
      'Maklumat Pelayanan',
    ]);
    expect(mainNavigation.queryByRole('button', { name: 'Permohonan Master' })).not.toBeInTheDocument();
  });

  it('edits, saves, and reloads all Maklumat Pelayanan fields', async () => {
    let storedContent = { ...serviceContent };
    const update = vi.spyOn(landingPageServiceContentApi, 'update').mockImplementation(async (changes) => {
      storedContent = { ...storedContent, ...changes };
      return { success: true, data: storedContent };
    });
    const getAdmin = vi.spyOn(landingPageServiceContentApi, 'getAdmin').mockImplementation(async () => ({
      success: true,
      data: storedContent,
    }));

    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Maklumat Pelayanan' }));

    fireEvent.change(await screen.findByLabelText('Judul bagian'), { target: { value: 'Maklumat Layanan' } });
    fireEvent.change(screen.getByLabelText('Isi pernyataan pelayanan'), { target: { value: 'Pernyataan diperbarui.' } });
    fireEvent.change(screen.getByLabelText('Judul visi'), { target: { value: 'Visi baru' } });
    fireEvent.change(screen.getByLabelText('Isi visi'), { target: { value: 'Isi visi baru.' } });
    fireEvent.change(screen.getByLabelText('Judul misi'), { target: { value: 'Misi baru' } });
    fireEvent.change(screen.getByLabelText('Isi misi'), { target: { value: 'Isi misi baru.' } });
    fireEvent.change(screen.getByLabelText('Judul motto'), { target: { value: 'Motto baru' } });
    fireEvent.change(screen.getByLabelText('Isi motto'), { target: { value: 'Isi motto baru.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    expect(await screen.findByText('Maklumat Pelayanan berhasil disimpan.')).toBeInTheDocument();
    expect(update).toHaveBeenCalledWith({
      title: 'Maklumat Layanan',
      statement: 'Pernyataan diperbarui.',
      vision_title: 'Visi baru',
      vision_content: 'Isi visi baru.',
      mission_title: 'Misi baru',
      mission_content: 'Isi misi baru.',
      motto_title: 'Motto baru',
      motto_content: 'Isi motto baru.',
      is_published: true,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Muat Ulang' }));
    await waitFor(() => expect(getAdmin).toHaveBeenCalledTimes(2));
    expect(screen.getByLabelText('Isi pernyataan pelayanan')).toHaveValue('Pernyataan diperbarui.');
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));
    expect(await screen.findByText('Belum ada perubahan untuk disimpan.')).toBeInTheDocument();
  });

  it('notifies the admin when saving Maklumat Pelayanan fails', async () => {
    vi.spyOn(landingPageServiceContentApi, 'update').mockRejectedValue(new Error('Penyimpanan gagal.'));
    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Maklumat Pelayanan' }));

    fireEvent.change(await screen.findByLabelText('Isi pernyataan pelayanan'), {
      target: { value: 'Perubahan yang belum tersimpan.' },
    });
    fireEvent.click(screen.getAllByRole('button', { name: 'Simpan' })[0]);
    expect(await screen.findByText('Penyimpanan gagal.')).toBeInTheDocument();
  });

  it('shows guide management, keeps unfinished menus as placeholders, and restores regulation management', async () => {
    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: informationSubmenus[1] }));
    expect(screen.getByRole('heading', { name: informationSubmenus[1] })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Tambah Panduan' })).toBeInTheDocument();
    expect(screen.queryByText('Segera Hadir')).not.toBeInTheDocument();
    expect(screen.queryByText('Total Regulasi')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Tambah Dokumen' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'FAQ' }));
    expect(await screen.findByRole('heading', { name: 'Kelola FAQ' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tambah FAQ' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Pengaduan' }));
    const complaintNavigation = within(screen.getByRole('navigation', { name: 'Submenu Pengaduan' }));
    // Lacak Pengaduan adalah halaman publik, bukan menu pengelolaan
    expect(complaintNavigation.getAllByRole('button').map((button) => button.textContent)).toEqual([
      "Pengaduan Kesalahan Cetak Mushaf Al-Qur'an",
      'Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar',
      'Kategori Pengaduan',
    ]);
    expect(screen.getByRole('heading', { name: "Pengaduan Kesalahan Cetak Mushaf Al-Qur'an" })).toBeInTheDocument();
    expect(screen.queryByText('Segera Hadir')).not.toBeInTheDocument();
    await waitFor(() => expect(complaintApi.list).toHaveBeenCalledWith(expect.objectContaining({ type: 'KESALAHAN_CETAK' })));
    fireEvent.click(complaintNavigation.getByRole('button', { name: 'Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar' }));
    expect(screen.getByRole('heading', { name: 'Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar' })).toBeInTheDocument();
    expect(await screen.findByRole('columnheader', { name: 'Nomor Pendaftaran Mushaf' })).toBeInTheDocument();
    await waitFor(() => expect(complaintApi.list).toHaveBeenCalledWith(expect.objectContaining({ type: 'PELAYANAN' })));

    fireEvent.click(screen.getByRole('button', { name: 'Informasi' }));
    fireEvent.click(screen.getByRole('button', { name: informationSubmenus[0] }));
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Tambah Dokumen' })).toBeInTheDocument();
  });

  it('uses the existing guide-management form for the isolated SOP section', async () => {
    vi.spyOn(informationGuideApi, 'create').mockResolvedValue({
      success: true,
      data: { is_published: false, content_type: 'EDITOR' },
    });
    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'SOP Pelayanan Surat Tanda Tashih' }));
    expect(await screen.findByRole('button', { name: 'Tambah SOP' })).toBeInTheDocument();
    await waitFor(() => {
      expect(informationGuideApi.listAdmin).toHaveBeenCalledWith(expect.objectContaining({ section: 'SOP' }));
    });
    expect(screen.getByRole('columnheader', { name: 'Judul SOP' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Bentuk Konten' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Status' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Tanggal Diperbarui' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Aksi' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah SOP' }));
    const dialog = screen.getByRole('dialog', { name: 'Tambah SOP' });
    expect(within(dialog).getByLabelText('Judul SOP *')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Bentuk Konten')).toBeInTheDocument();
    expect(within(dialog).getByText('Publikasikan SOP')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Judul SOP *'), { target: { value: 'SOP Uji Administrasi' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Draf' }));
    await waitFor(() => expect(informationGuideApi.create).toHaveBeenCalledTimes(1));
    expect(informationGuideApi.create.mock.calls[0][0]).toMatchObject({
      title: 'SOP Uji Administrasi',
      section: 'SOP',
    });
  });

  it('uses the SOP guide form and backend section for Siaran Pers', async () => {
    vi.spyOn(informationGuideApi, 'create').mockResolvedValue({
      success: true,
      data: { is_published: false, content_type: 'EDITOR' },
    });
    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Total Regulasi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Siaran Pers' }));
    expect(await screen.findByRole('heading', { name: 'Siaran Pers' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Tambah Siaran Pers' })).toBeInTheDocument();
    await waitFor(() => {
      expect(informationGuideApi.listAdmin).toHaveBeenCalledWith(
        expect.objectContaining({ section: 'SIARAN_PERS' }),
      );
    });
    expect(screen.getByRole('columnheader', { name: 'Judul Pers' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Aksi' })).toBeInTheDocument();
    expect(screen.queryByRole('columnheader', { name: 'No' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Siaran Pers' }));
    const dialog = screen.getByRole('dialog', { name: 'Tambah Siaran Pers' });
    expect(within(dialog).getByLabelText('Judul Siaran Pers *')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Bentuk Konten')).toBeInTheDocument();
    expect(within(dialog).getByText('Publikasikan siaran pers')).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText('Judul Siaran Pers *'), {
      target: { value: 'Rilis Layanan Pentashihan' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Simpan Draf' }));
    await waitFor(() => expect(informationGuideApi.create).toHaveBeenCalledTimes(1));
    expect(informationGuideApi.create.mock.calls[0][0]).toMatchObject({
      title: 'Rilis Layanan Pentashihan',
      section: 'SIARAN_PERS',
    });
  });

  it('keeps document creation in the filters and shows only title and one complete document-number badge', async () => {
    const originalFileName = 'sk_bal itbang_89_2023.pdf';
    const longDocumentNumber = 'SK Kepala Badan Litbang dan Diklat Kementerian Agama RI Nomor 89 Tahun 2023';
    vi.spyOn(regulationApi, 'listAdmin').mockResolvedValue({
      success: true,
      data: [{
        id: 'reg-1',
        title: 'Keputusan Pengesahan Mushaf',
        category: 'Ketentuan Pentashihan',
        document_number: longDocumentNumber,
        file_name: originalFileName,
        file_size: 204800,
        is_published: true,
        created_at: '2026-10-20T10:00:00.000Z',
      }],
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });

    render(<LandingPageManagementPage />);
    expect(await screen.findByText('Keputusan Pengesahan Mushaf')).toBeInTheDocument();
    expect(screen.queryByText(originalFileName)).not.toBeInTheDocument();
    expect(screen.queryByText('(200 KB)')).not.toBeInTheDocument();

    const documentNumberBadge = screen.getByText(longDocumentNumber);
    expect(documentNumberBadge).toHaveClass('inline-flex', 'rounded-lg', 'border-brand-200', 'bg-brand-50');
    expect(documentNumberBadge.parentElement).toHaveTextContent(longDocumentNumber);

    const filterContainer = screen.getByRole('button', { name: 'Tambah Dokumen' }).parentElement;
    expect(within(filterContainer).getByLabelText('Cari Dokumen')).toBeInTheDocument();
    expect(within(filterContainer).getByLabelText('Filter Kategori')).toBeInTheDocument();
    expect(within(filterContainer).getByLabelText('Status Publikasi')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Tambah Dokumen' }));
    expect(screen.getByRole('heading', { name: 'Tambah Dokumen Regulasi' })).toBeInTheDocument();
  });
});
