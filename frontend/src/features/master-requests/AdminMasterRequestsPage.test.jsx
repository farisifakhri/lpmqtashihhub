import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { AdminMasterRequestsPage } from './AdminMasterRequestsPage';
import { masterRequestApi } from '@/api/master-request.api';

vi.mock('@/api/tashih.api', () => ({
  tashihApi: { listPemaraf: vi.fn().mockResolvedValue({ data: [{ id: 'p1', name: 'Pemaraf Satu' }, { id: 'p2', name: 'Pemaraf Dua' }, { id: 'p3', name: 'Pemaraf Tiga' }] }) },
}));

vi.mock('@/api/master-request.api', () => ({
  masterRequestApi: {
    listAdmin: vi.fn(),
    getAdminDetail: vi.fn(),
    reject: vi.fn(),
    submitLetter: vi.fn(),
    sendToPublisher: vi.fn(),
    openDocument: vi.fn(),
    openAdminLetter: vi.fn(),
    listCatalog: vi.fn(),
    createCatalogItem: vi.fn(),
    updateCatalogItem: vi.fn(),
    deleteCatalogItem: vi.fn(),
  },
}));

const row = {
  id: 'req-1',
  request_code: 'PMQ-20261110-ABC234',
  applicant_name: 'Ahmad Fauzi',
  institution: 'PT Mushaf Nusantara',
  publisher: { id: 'pub-1', legal_name: 'PT Mushaf Nusantara' },
  mushaf_type_label: 'Yasin dan Tahlil',
  status: 'DIAJUKAN',
  created_at: '2026-11-10T02:00:00.000Z',
};

const detail = (overrides = {}) => ({
  ...row,
  publisher_id: 'pub-1',
  address: 'Jl. Merdeka No. 1',
  district_name: 'Sukasari',
  regency_name: 'Kota Bandung',
  province_name: 'Jawa Barat',
  postal_code: '40151',
  phone: '081234567890',
  email: 'penerbit@example.com',
  intended_use: 'Dicetak untuk dibagikan gratis.',
  documents: [{ id: 'doc-1', document_type: 'SURAT_PERMOHONAN', original_filename: 'surat.pdf', file_size: 2048 }],
  submitted_by: { name: 'Ahmad Fauzi' },
  allowed_actions: ['AJUKAN_TTE', 'TOLAK'],
  ...overrides,
});

const LocationProbe = () => <output data-testid="location">{useLocation().search}</output>;

const renderPage = (initialEntry = '/internal/master-requests') => render(
  <MemoryRouter initialEntries={[initialEntry]}>
    <AdminMasterRequestsPage />
    <LocationProbe />
  </MemoryRouter>,
);

async function openDetail() {
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /Lihat detail permohonan PMQ-20261110-ABC234/ }));
  const dialog = await screen.findByRole('dialog');
  await within(dialog).findByText('penerbit@example.com');
  return dialog;
}

describe('AdminMasterRequestsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    masterRequestApi.listAdmin.mockResolvedValue({
      data: [row],
      counts: { DIAJUKAN: 1, MENUNGGU_TTE: 2, DITANDATANGANI: 0, DIKIRIM: 3, DITOLAK: 0 },
      pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    masterRequestApi.getAdminDetail.mockResolvedValue({ data: detail() });
    masterRequestApi.listCatalog.mockResolvedValue({
      data: [{ id: 'c1', code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', category: 'MUSHAF', download_url: null, display_order: 0, is_active: true }],
    });
  });

  it('memiliki dua tab utama: permohonan masuk dan kelola master (tersimpan di URL)', async () => {
    renderPage();
    const inbox = screen.getByRole('tab', { name: 'Permohonan Masuk' });
    expect(inbox).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByText('PMQ-20261110-ABC234')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Kelola Master' }));
    expect(await screen.findByText('Daftar Master Mushaf')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Kelola Master' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('location')).toHaveTextContent('?tab=kelola');
    expect(screen.queryByText('PMQ-20261110-ABC234')).not.toBeInTheDocument();
    expect(masterRequestApi.listCatalog).toHaveBeenCalledTimes(1);

    // Panah kiri kembali ke tab pertama dan parameter URL dibersihkan
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Kelola Master' }), { key: 'ArrowLeft' });
    expect(await screen.findByText('PMQ-20261110-ABC234')).toBeInTheDocument();
    expect(screen.getByTestId('location').textContent).toBe('');
  });

  it('tautan ?tab=kelola langsung membuka tab Kelola Master', async () => {
    renderPage('/internal/master-requests?tab=kelola');
    expect(await screen.findByText('Yasin dan Tahlil')).toBeInTheDocument();
    expect(masterRequestApi.listAdmin).not.toHaveBeenCalled();
  });

  it('detail menampilkan setiap master yang dimohon beserta tautan unduh dan mengingatkan tautan yang kosong', async () => {
    masterRequestApi.getAdminDetail.mockResolvedValue({
      data: detail({
        mushaf_type_label: 'Yasin dan Tahlil, Pedoman Braille',
        master_items_source: 'KATALOG',
        master_items: [
          { code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', download_url: 'https://drive.google.com/yasin' },
          { code: 'PEDOMAN_BRAILLE', name: 'Pedoman Braille', download_url: null },
        ],
      }),
    });
    const dialog = await openDetail();
    const list = within(dialog).getByRole('list', { name: 'Master yang dimohon' });
    expect(within(list).getByText('1. Yasin dan Tahlil')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /drive\.google\.com\/yasin/ })).toHaveAttribute('href', 'https://drive.google.com/yasin');
    expect(within(list).getByText('Tautan unduh belum diisi')).toBeInTheDocument();
    expect(within(dialog).getByText(/Lengkapi tautan unduh di tab Kelola Master/)).toBeInTheDocument();
  });

  it('setelah surat disusun, detail menandai daftar master sebagai isi surat', async () => {
    masterRequestApi.getAdminDetail.mockResolvedValue({
      data: detail({
        status: 'MENUNGGU_TTE',
        letter_number: 'B-0007/LPMQ.01/HM.01/XI/2026',
        allowed_actions: ['PERBARUI_SURAT'],
        master_items_source: 'SURAT',
        master_items: [{ code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', download_url: null }],
      }),
    });
    const dialog = await openDetail();
    expect(within(dialog).getByText(/tercantum pada surat/)).toBeInTheDocument();
    expect(within(dialog).getByText(/simpan perbaikan surat agar surat memakai tautan terbaru/)).toBeInTheDocument();
    expect(within(dialog).queryByText(/Lengkapi tautan unduh di tab Kelola Master/)).not.toBeInTheDocument();
  });

  it('menampilkan daftar dan filter status alur TTE', async () => {
    renderPage();
    expect(screen.getByRole('heading', { name: 'Permohonan Master' })).toBeInTheDocument();
    expect(await screen.findByText('PMQ-20261110-ABC234')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Semua\s*6/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Menunggu TTE Kepala/ }));
    await waitFor(() => expect(masterRequestApi.listAdmin).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'MENUNGGU_TTE' })));
  });

  it('admin menyusun surat persetujuan lalu mengajukannya ke Kepala untuk TTE', async () => {
    masterRequestApi.submitLetter.mockResolvedValue({
      data: detail({ status: 'MENUNGGU_TTE', letter_number: 'B-0007/LPMQ.01/HM.01/XI/2026', allowed_actions: ['PERBARUI_SURAT'] }),
    });
    const dialog = await openDetail();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Susun Surat Persetujuan' }));
    fireEvent.change(within(dialog).getByLabelText(/Isi tambahan surat/), { target: { value: 'Master dikirim melalui surel resmi LPMQ.' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ajukan ke Kepala untuk TTE' }));
    // Minimal 1 Pemaraf sebelum surat bisa diajukan; tidak ada batas atas
    const ajukan = await screen.findByRole('button', { name: 'Ajukan ke Pemaraf' });
    expect(ajukan).toBeDisabled();
    expect(screen.getByText('Pilih minimal 1 Pemaraf.')).toBeInTheDocument();
    fireEvent.click(await screen.findByLabelText(/Pemaraf Satu/));
    expect(ajukan).toBeEnabled();
    fireEvent.click(screen.getByLabelText(/Pemaraf Tiga/));
    expect(screen.getByLabelText(/Pemaraf Dua/)).not.toBeDisabled();
    fireEvent.click(ajukan);
    await waitFor(() => expect(masterRequestApi.submitLetter).toHaveBeenCalledWith('req-1', {
      perihal: "Persetujuan Permohonan Master Mushaf Al-Qur'an",
      isi: 'Master dikirim melalui surel resmi LPMQ.',
      pemaraf_ids: ['p1', 'p3'],
    }));
    expect(await within(dialog).findByText(/menunggu tanda tangan elektronik Kepala LPMQ/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Pratinjau Draf Surat' })).toBeInTheDocument();
  });

  it('penolakan wajib beralasan', async () => {
    masterRequestApi.reject.mockResolvedValue({ data: detail({ status: 'DITOLAK', admin_note: 'Berkas tidak lengkap', allowed_actions: [] }) });
    const dialog = await openDetail();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak…' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak Permohonan' }));
    expect(within(dialog).getByText(/minimal 5 karakter/)).toBeInTheDocument();
    expect(masterRequestApi.reject).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText(/Alasan penolakan/), { target: { value: 'Berkas tidak lengkap' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Tolak Permohonan' }));
    await waitFor(() => expect(masterRequestApi.reject).toHaveBeenCalledWith('req-1', 'Berkas tidak lengkap'));
  });

  it('setelah ditandatangani Kepala, admin mengirim surat ke penerbit', async () => {
    masterRequestApi.getAdminDetail.mockResolvedValue({
      data: detail({
        status: 'DITANDATANGANI',
        letter_number: 'B-0007/LPMQ.01/HM.01/XI/2026',
        signed_at: '2026-11-10T04:00:00.000Z',
        signed_by: { name: 'Kepala LPMQ' },
        allowed_actions: ['KIRIM_KE_PENERBIT'],
      }),
    });
    masterRequestApi.sendToPublisher.mockResolvedValue({ data: detail({ status: 'DIKIRIM', letter_number: 'B-0007', signed_at: '2026-11-10T04:00:00.000Z', allowed_actions: [] }) });
    const dialog = await openDetail();
    expect(within(dialog).getByText('Ditandatangani Kepala LPMQ')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Lihat Surat Bertanda Tangan' }));
    expect(masterRequestApi.openAdminLetter).toHaveBeenCalledWith('req-1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Kirim Surat ke Penerbit' }));
    await waitFor(() => expect(masterRequestApi.sendToPublisher).toHaveBeenCalledWith('req-1'));
    expect(await within(dialog).findByText(/dapat diunduh penerbit/)).toBeInTheDocument();
  });

  it('permohonan formulir lama tanpa akun penerbit tidak dapat dibuatkan surat', async () => {
    masterRequestApi.getAdminDetail.mockResolvedValue({ data: detail({ publisher_id: null, publisher: null }) });
    const dialog = await openDetail();
    expect(within(dialog).getByText(/formulir publik lama/i, { selector: 'div' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('button', { name: 'Susun Surat Persetujuan' })).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Tolak…' })).toBeInTheDocument();
  });
});
