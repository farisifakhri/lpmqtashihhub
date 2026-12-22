import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { assignedComplaintApi, complaintApi } from '@/api/complaint.api';
import { ComplaintManagement } from './ComplaintManagement';

const printRow = {
  id: 'c-1',
  complaint_code: 'ADU-KC-20261111-ABCD2345',
  type: 'KESALAHAN_CETAK',
  status: 'MENUNGGU_VERIFIKASI',
  reporter_name: 'Ahmad Fauzi',
  publisher_name: 'PT Mushaf Nusantara',
  mushaf_name: 'Mushaf Nusantara 30 Juz',
  created_at: '2026-11-11T03:00:00.000Z',
  allowed_actions: ['TERIMA', 'TOLAK'],
};

const detail = (overrides = {}) => ({
  ...printRow,
  reporter_gender: 'LAKI_LAKI',
  reporter_age: 34,
  reporter_occupation: 'Guru',
  phone: '081234567890',
  email: 'ahmad@example.com',
  address: 'Jl. Merdeka No. 1',
  district_name: 'Sukasari',
  regency_name: 'Kota Bandung',
  province_name: 'Jawa Barat',
  postal_code: '40151',
  tashih_number: 'STT-123/2025',
  attachments: [
    { id: 'a-1', attachment_type: 'SURAT_TANDA_TASHIH', original_filename: 'stt.png', file_size: 2048, mime_type: 'image/png', error_item_id: null },
    { id: 'a-2', attachment_type: 'COVER_MUSHAF', original_filename: 'cover.pdf', file_size: 4096, mime_type: 'application/pdf', error_item_id: null },
  ],
  error_items: [{
    id: 'e-1', position: 1, surah_ayat: 'Al-Baqarah: 255', error_type: 'Kesalahan huruf', description: 'Huruf ba tertulis ta.',
    attachments: [{ id: 'a-3', attachment_type: 'HALAMAN_SALAH', original_filename: 'hal1.png', file_size: 1024, mime_type: 'image/png', error_item_id: 'e-1' }],
  }],
  histories: [{ id: 'h-1', status: 'MENUNGGU_VERIFIKASI', note: 'Pengaduan berhasil dikirim.', created_at: '2026-11-11T03:00:00.000Z', changed_by: null }],
  ...overrides,
});

beforeEach(() => {
  vi.spyOn(complaintApi, 'list').mockResolvedValue({
    data: [printRow, { ...printRow, id: 'c-2', complaint_code: 'ADU-KC-20261111-ZZZZ2345', status: 'SELESAI', allowed_actions: [] }],
    counts: { MENUNGGU_VERIFIKASI: 1, SELESAI: 1 },
    pagination: { page: 1, limit: 10, total: 2, totalPages: 1 },
  });
});

afterEach(() => vi.restoreAllMocks());

describe('ComplaintManagement', () => {
  it('menampilkan tabel pengaduan kesalahan cetak dengan kolom dan aksi yang diminta', async () => {
    render(<ComplaintManagement type="KESALAHAN_CETAK" />);
    expect(await screen.findByText('ADU-KC-20261111-ABCD2345')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'No', 'Kode Pengaduan', 'Nama Pengadu', 'Nama Penerbit', 'Nama Mushaf', 'Tanggal Pengaduan', 'Status', 'Aksi',
    ]);
    expect(screen.getByRole('button', { name: 'Terima pengaduan ADU-KC-20261111-ABCD2345' })).toBeEnabled();
    // Pengaduan yang sudah selesai tidak dapat diterima/ditolak lagi
    expect(screen.getByRole('button', { name: 'Terima pengaduan ADU-KC-20261111-ZZZZ2345' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Tolak pengaduan ADU-KC-20261111-ZZZZ2345' })).toBeDisabled();
    expect(screen.getByLabelText('Tampilkan')).toHaveValue('10');
    fireEvent.change(screen.getByLabelText('Tampilkan'), { target: { value: '25' } });
    await waitFor(() => expect(complaintApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'KESALAHAN_CETAK', limit: 25, page: 1 })));
  });

  it('menampilkan kolom khusus pengaduan pelayanan', async () => {
    complaintApi.list.mockResolvedValue({
      data: [{ ...printRow, type: 'PELAYANAN', registration_number: 'REG-1', registrant_publisher: 'PT A', service_category: 'BIAYA_PNBP' }],
      counts: {}, pagination: { page: 1, limit: 10, total: 1, totalPages: 1 },
    });
    render(<ComplaintManagement type="PELAYANAN" />);
    expect(await screen.findByText('Kesalahan penetapan biaya PNBP layanan tashih')).toBeInTheDocument();
    expect(screen.getAllByRole('columnheader').map((th) => th.textContent)).toEqual([
      'No', 'Kode Pengaduan', 'Nama Pengadu', 'Nomor Pendaftaran Mushaf', 'Penerbit', 'Kategori Pengaduan', 'Tanggal Pengaduan', 'Status', 'Aksi',
    ]);
  });

  it('menampilkan detail lengkap dan membuka lampiran', async () => {
    vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({ data: detail() });
    const open = vi.spyOn(complaintApi, 'openAttachment').mockResolvedValue();
    render(<ComplaintManagement type="KESALAHAN_CETAK" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lihat pengaduan ADU-KC-20261111-ABCD2345' }));
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('ahmad@example.com')).toBeInTheDocument();
    expect(within(dialog).getByText('STT-123/2025')).toBeInTheDocument();
    expect(within(dialog).getByText('Huruf ba tertulis ta.')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /Buka Gambar Halaman Salah hal1.png/ }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('c-1', 'a-3'));
    expect(within(dialog).getByRole('button', { name: /Buka Gambar Cover Mushaf cover.pdf/ })).toBeInTheDocument();
  });

  it('meminta konfirmasi sebelum menerima pengaduan', async () => {
    vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({ data: detail() });
    const accept = vi.spyOn(complaintApi, 'accept').mockResolvedValue({
      message: 'Pengaduan diterima.',
      data: detail({ status: 'MENUNGGU_TINDAK_LANJUT', decided_at: '2026-11-11T04:00:00.000Z', allowed_actions: ['PILIH_PENINDAKLANJUT', 'TINDAK_LANJUT', 'DALAM_PROSES'] }),
    });
    render(<ComplaintManagement type="KESALAHAN_CETAK" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Terima pengaduan ADU-KC-20261111-ABCD2345' }));
    const dialog = await screen.findByRole('dialog');
    const form = await within(dialog).findByRole('form', { name: 'Konfirmasi terima pengaduan' });
    expect(accept).not.toHaveBeenCalled();
    fireEvent.click(within(form).getByRole('button', { name: 'Ya, Terima Pengaduan' }));
    await waitFor(() => expect(accept).toHaveBeenCalledWith('c-1', ''));
    expect(await within(dialog).findByRole('status')).toHaveTextContent('Pengaduan diterima.');
    expect(within(dialog).getByRole('button', { name: 'Pilih Penindaklanjut' })).toBeInTheDocument();
  });

  it('menampilkan tindak lanjut beserta PDF-nya kepada admin', async () => {
    const attachment = { id: 'a-9', attachment_type: 'TINDAK_LANJUT', original_filename: 'hasil.pdf', file_size: 1024, mime_type: 'application/pdf', error_item_id: null, follow_up_id: 'f-1' };
    const base = detail();
    vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({
      data: {
        ...base,
        status: 'DALAM_PROSES',
        decided_at: '2026-11-11T04:00:00.000Z',
        allowed_actions: ['SELESAIKAN'],
        attachments: [...base.attachments, attachment],
        follow_ups: [{ id: 'f-1', note: 'Kesalahan terbukti.', created_at: '2026-11-11T05:00:00.000Z', user: { id: 'u-1', name: 'Ustaz Pentashih' }, attachments: [attachment] }],
      },
    });
    const open = vi.spyOn(complaintApi, 'openAttachment').mockResolvedValue();
    render(<ComplaintManagement type="KESALAHAN_CETAK" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Lihat pengaduan ADU-KC-20261111-ABCD2345' }));
    expect(await screen.findByRole('heading', { name: 'Tindak Lanjut (1)' })).toBeInTheDocument();
    expect(screen.getByText('Ustaz Pentashih')).toBeInTheDocument();
    // Tampil sekali saja: tidak ikut tercampur di lampiran milik pengadu
    fireEvent.click(screen.getByRole('button', { name: 'Buka Berkas Tindak Lanjut hasil.pdf' }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('c-1', 'a-9'));
  });

  it('mewajibkan alasan dan konfirmasi untuk menolak pengaduan', async () => {
    vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({ data: detail() });
    const reject = vi.spyOn(complaintApi, 'reject').mockResolvedValue({ data: detail({ status: 'DITOLAK', allowed_actions: [], rejection_reason: 'Data tidak lengkap sama sekali.' }) });
    render(<ComplaintManagement type="KESALAHAN_CETAK" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Tolak pengaduan ADU-KC-20261111-ABCD2345' }));
    const form = await screen.findByRole('form', { name: 'Form penolakan pengaduan' });
    const submit = within(form).getByRole('button', { name: 'Tolak Pengaduan' });
    expect(submit).toBeDisabled();
    fireEvent.change(within(form).getByLabelText(/Alasan Penolakan/), { target: { value: 'Data tidak lengkap sama sekali.' } });
    expect(submit).toBeDisabled();
    fireEvent.click(within(form).getByRole('checkbox'));
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() => expect(reject).toHaveBeenCalledWith('c-1', 'Data tidak lengkap sama sekali.'));
  });

  describe('tindak lanjut', () => {
    const open = (overrides = {}) => detail({ status: 'MENUNGGU_TINDAK_LANJUT', decided_at: '2026-11-11T04:00:00.000Z', assignees: [], follow_ups: [], allowed_actions: ['PILIH_PENINDAKLANJUT', 'TINDAK_LANJUT'], ...overrides });
    const showRow = (api, row) => api.list.mockResolvedValue({ data: [row], counts: { MENUNGGU_TINDAK_LANJUT: 1 }, pagination: { page: 1, limit: 10, total: 1, totalPages: 1 } });
    const pdf = new File(['%PDF-1.4'], 'hasil.pdf', { type: 'application/pdf' });

    it('admin memilih penindaklanjut dari tab Tindak Lanjut', async () => {
      showRow(complaintApi, open());
      vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({ data: open() });
      vi.spyOn(complaintApi, 'listCandidates').mockResolvedValue({ data: [{ id: 'u-1', name: 'Ustaz A', roles: ['PENTASHIH'] }, { id: 'u-2', name: 'Ustaz B', roles: ['PENTASHIH'] }] });
      const assign = vi.spyOn(complaintApi, 'assign').mockResolvedValue({ data: open({ assignees: [{ id: 'u-2', name: 'Ustaz B' }] }) });
      render(<ComplaintManagement type="KESALAHAN_CETAK" />);
      expect(await screen.findByRole('tab', { name: /^Tindak Lanjut/ })).toBeInTheDocument();
      expect(screen.queryByText('Menunggu Tindak Lanjut')).not.toBeInTheDocument();
      fireEvent.click(await screen.findByRole('button', { name: /^Pilih Penindaklanjut ADU/ }));
      const form = await screen.findByRole('form', { name: 'Form pilih penindaklanjut' });
      const submit = within(form).getByRole('button', { name: 'Simpan Penindaklanjut' });
      expect(submit).toBeDisabled();
      fireEvent.click(await within(form).findByRole('checkbox', { name: /Ustaz B/ }));
      fireEvent.click(submit);
      await waitFor(() => expect(assign).toHaveBeenCalledWith('c-1', ['u-2']));
      expect(await screen.findByText('Ustaz B')).toBeInTheDocument();
    });

    it('petugas meminta bukti dengan penjelasan yang cukup', async () => {
      const row = open({ allowed_actions: ['TINDAK_LANJUT', 'MINTA_BUKTI'] });
      vi.spyOn(assignedComplaintApi, 'list');
      showRow(assignedComplaintApi, row);
      vi.spyOn(assignedComplaintApi, 'getDetail').mockResolvedValue({ data: row });
      const request = vi.spyOn(assignedComplaintApi, 'requestEvidence').mockResolvedValue({ data: open({ status: 'BUTUH_BUKTI', allowed_actions: [] }) });
      render(<ComplaintManagement type="KESALAHAN_CETAK" assigned />);
      fireEvent.click(await screen.findByRole('button', { name: /^Lihat pengaduan ADU/ }));
      fireEvent.click(await screen.findByRole('button', { name: 'Minta Bukti' }));
      const form = screen.getByRole('form', { name: 'Form minta bukti' });
      const submit = within(form).getByRole('button', { name: 'Kirim Permintaan' });
      expect(submit).toBeDisabled();
      fireEvent.change(within(form).getByLabelText(/^Bukti yang dibutuhkan/), { target: { value: 'Foto halaman 12.' } });
      fireEvent.click(submit);
      await waitFor(() => expect(request).toHaveBeenCalledWith('c-1', 'Foto halaman 12.'));
      expect(await screen.findByText('Menunggu pengadu melengkapi bukti.')).toBeInTheDocument();
    });

    it('penindaklanjut kesalahan cetak mengirim teks dengan PDF opsional, lalu menyelesaikan aduan', async () => {
      const row = open({ allowed_actions: ['TINDAK_LANJUT'] });
      vi.spyOn(assignedComplaintApi, 'list');
      showRow(assignedComplaintApi, row);
      vi.spyOn(assignedComplaintApi, 'getDetail').mockResolvedValue({ data: row });
      const submitFollowUp = vi.spyOn(assignedComplaintApi, 'submitFollowUp').mockResolvedValue({ data: open({ allowed_actions: ['TINDAK_LANJUT', 'SELESAIKAN'] }) });
      const complete = vi.spyOn(assignedComplaintApi, 'complete').mockResolvedValue({ data: open({ status: 'SELESAI', allowed_actions: [] }) });
      render(<ComplaintManagement type="KESALAHAN_CETAK" assigned />);
      fireEvent.click(await screen.findByRole('button', { name: /^Input Tindak Lanjut ADU/ }));
      expect(screen.queryByRole('button', { name: /^Terima pengaduan/ })).not.toBeInTheDocument();
      const form = await screen.findByRole('form', { name: 'Form tindak lanjut' });
      fireEvent.change(within(form).getByLabelText(/^Tindak Lanjut/), { target: { value: 'Kesalahan terbukti.' } });
      const save = within(form).getByRole('button', { name: 'Simpan Tindak Lanjut' });
      expect(save).toBeEnabled();
      const input = within(form).getByLabelText('Unggah PDF (opsional)');
      fireEvent.change(input, { target: { files: [new File(['x'], 'foto.png', { type: 'image/png' })] } });
      expect(save).toBeDisabled();
      fireEvent.change(input, { target: { files: [pdf] } });
      fireEvent.click(save);
      await waitFor(() => expect(submitFollowUp).toHaveBeenCalledWith('c-1', 'Kesalahan terbukti.', pdf));
      fireEvent.click(await screen.findByRole('button', { name: 'Selesaikan Tindak Lanjut Aduan' }));
      fireEvent.click(screen.getByRole('button', { name: 'Ya, Selesaikan' }));
      await waitFor(() => expect(complete).toHaveBeenCalledWith('c-1', ''));
      expect(await screen.findByText('Pengaduan telah selesai ditangani.')).toBeInTheDocument();
    });

    it('tindak lanjut pengaduan pelayanan hanya berupa teks', async () => {
      const row = open({ type: 'PELAYANAN' });
      showRow(complaintApi, row);
      vi.spyOn(complaintApi, 'getDetail').mockResolvedValue({ data: row });
      render(<ComplaintManagement type="PELAYANAN" />);
      fireEvent.click(await screen.findByRole('button', { name: /^Input Tindak Lanjut ADU/ }));
      expect(await screen.findByRole('form', { name: 'Form tindak lanjut' })).toBeInTheDocument();
      expect(screen.queryByLabelText('Unggah PDF (opsional)')).not.toBeInTheDocument();
    });
  });
});
