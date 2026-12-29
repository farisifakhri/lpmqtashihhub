import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supervisionApi } from '@/api/supervision.api';
import { SURAHS, formatVerse } from '@/lib/surah';
import { ActivityDetailPage } from './ActivityDetailPage';
import { ActivityForm } from './ActivityForm';
import { ComplianceDetailPage } from './CompliancePages';
import { FindingForm } from './FindingForm';
import { FindingsPage } from './FindingsPage';
import { emptyMushaf } from './MushafFields';
import { PublisherFindingsPage } from './PublisherPages';
import { sendQueuedInspection } from './inspection-queue';

vi.mock('@/api/supervision.api', () => ({ supervisionApi: { getActivity: vi.fn(), createActivity: vi.fn(), updateActivity: vi.fn(), runActivity: vi.fn(), options: vi.fn(), provinces: vi.fn(), addParticipants: vi.fn(), listPublisherFindings: vi.fn(), respondFinding: vi.fn(), listFindings: vi.fn(), getCompliance: vi.fn(), coachingHistory: vi.fn() } }));

const activity = {
  id: 'k1', activity_no: 'PW-1', title: 'Pengawasan Pasar', kind: 'PENGAWASAN', status: 'DIAJUKAN', scale: 'WILAYAH', province: 'DKI Jakarta', location: 'Pasar', object_type: 'PEREDARAN',
  starts_on: '2026-12-01T00:00:00.000Z', ends_on: '2026-12-02T00:00:00.000Z', created_by: { name: 'Tashih A' }, members: [{ user_id: 'u1', role: 'KETUA', user: { name: 'Tashih A' } }],
  participants: [], materials: [], files: [], findings: [], inspections: [], timeline: [], report_complete: false, allowed_actions: [], permissions: {},
};
const renderDetail = (kind = 'PENGAWASAN') => render(<MemoryRouter initialEntries={['/k/k1']}><Routes><Route path="/k/:id" element={<ActivityDetailPage kind={kind} />} /></Routes></MemoryRouter>);

beforeEach(() => vi.resetAllMocks());

describe('daftar surah', () => {
  it('memuat 114 surah dan 6236 ayat', () => {
    expect(SURAHS).toHaveLength(114);
    expect(SURAHS.reduce((sum, [, count]) => sum + count, 0)).toBe(6236);
    expect(formatVerse(114, 6)).toBe('QS. An-Nās: 6');
    expect(formatVerse(null, null)).toBeNull();
  });
});

describe('antrean pemeriksaan luring', () => {
  const item = { client_key: 'kunci', activity_id: 'k1', photos: ['foto-1', 'foto-2'], file_ids: [], data: { place: 'Pasar' } };
  it('melanjutkan dari foto yang belum terunggah dan memakai kunci yang sama', async () => {
    let stored = item;
    const save = async next => { stored = next; };
    const remove = vi.fn();
    const api = { sendInspection: vi.fn() };
    const files = { upload: vi.fn().mockResolvedValueOnce({ id: 'f1' }).mockRejectedValueOnce(new Error('sinyal hilang')) };
    await expect(sendQueuedInspection(item, { files, api, save, remove })).rejects.toThrow('sinyal hilang');
    expect(stored).toMatchObject({ photos: ['foto-2'], file_ids: ['f1'] });
    expect(remove).not.toHaveBeenCalled();

    files.upload.mockResolvedValueOnce({ id: 'f2' });
    await sendQueuedInspection(stored, { files, api, save, remove });
    expect(files.upload).toHaveBeenCalledTimes(3);
    expect(api.sendInspection).toHaveBeenCalledExactlyOnceWith('k1', { place: 'Pasar', client_key: 'kunci', file_ids: ['f1', 'f2'] });
    expect(remove).toHaveBeenCalledWith('kunci');
  });
  it('tetap di antrean bila server menolak', async () => {
    const remove = vi.fn();
    await expect(sendQueuedInspection({ ...item, photos: [] }, { api: { sendInspection: vi.fn().mockRejectedValue(new Error('409')) }, remove })).rejects.toThrow('409');
    expect(remove).not.toHaveBeenCalled();
  });
});

describe('rincian kegiatan', () => {
  it('hanya menampilkan aksi yang diizinkan server dan mewajibkan catatan saat dikembalikan', async () => {
    supervisionApi.getActivity.mockResolvedValue({ ...activity, allowed_actions: ['setujui', 'kembalikan'] });
    supervisionApi.runActivity.mockResolvedValue({ ...activity, status: 'DIKEMBALIKAN', decision_note: 'Lengkapi lokasi' });
    renderDetail();
    fireEvent.click(await screen.findByRole('button', { name: 'Kembalikan' }));
    expect(screen.queryByRole('button', { name: 'Mulai Kegiatan' })).toBeNull();
    const note = screen.getByLabelText(/Catatan perbaikan/);
    expect(note).toBeRequired();
    fireEvent.change(note, { target: { value: 'Lengkapi lokasi' } });
    fireEvent.submit(note.closest('form'));
    await waitFor(() => expect(supervisionApi.runActivity).toHaveBeenCalledWith('k1', 'kembalikan', { note: 'Lengkapi lokasi' }));
    expect(await screen.findByText('Lengkapi lokasi')).toBeInTheDocument();
  });
  it('menyembunyikan pengesahan saat laporan belum lengkap', async () => {
    supervisionApi.getActivity.mockResolvedValue({ ...activity, status: 'MENUNGGU_LAPORAN', allowed_actions: ['sahkan'] });
    renderDetail();
    expect(await screen.findByText(/Laporan belum lengkap/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sahkan Laporan' })).toBeNull();
  });
  it('mengarahkan pengisi pembinaan ke tab Peserta sebelum mengajukan dan mengizinkan pengajuan setelah peserta ditambahkan', async () => {
    const draftCoaching = {
      ...activity,
      id: 'k1',
      activity_no: 'PB-1',
      title: 'Pembinaan Penerbit',
      kind: 'PEMBINAAN',
      status: 'DRAF',
      coaching_type: 'PELAKU_USAHA',
      method: 'LURING',
      allowed_actions: ['ajukan'],
      permissions: { edit_plan: true, edit_participants: true },
    };
    const withParticipant = {
      ...draftCoaching,
      participants: [{ id: 'part-1', name: 'PT Mushaf Jaya', publisher_id: 'pub-1', publisher: { id: 'pub-1', legal_name: 'PT Mushaf Jaya', user_id: 'u-pub' }, attendance: 'DIUNDANG' }],
    };
    supervisionApi.getActivity.mockResolvedValue(draftCoaching);
    supervisionApi.options.mockResolvedValue({ publishers: [{ id: 'pub-1', legal_name: 'PT Mushaf Jaya' }], pentashih: [], instruments: [], materials: [] });
    supervisionApi.addParticipants.mockResolvedValue(withParticipant);
    supervisionApi.runActivity.mockResolvedValue({ ...withParticipant, status: 'DIAJUKAN', allowed_actions: ['setujui'] });

    renderDetail('PEMBINAAN');
    expect(await screen.findByText(/Syarat pengajuan belum lengkap/)).toBeInTheDocument();
    expect(screen.getByText(/Pilih minimal satu sasaran \(peserta pembinaan\) di form Ubah Rencana atau tab Peserta sebelum mengajukan rencana/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ajukan' }));
    expect(screen.getByText('Ajukan rencana ke Kepala LPMQ?')).toBeInTheDocument();
    const ajukanButtons = screen.getAllByRole('button', { name: 'Ajukan' });
    expect(ajukanButtons[ajukanButtons.length - 1]).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Buka Tab Peserta' }).at(-1));
    expect(screen.queryByText('Ajukan rencana ke Kepala LPMQ?')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Tambah Peserta' }));
    fireEvent.click(await screen.findByLabelText(/PT Mushaf Jaya/));
    fireEvent.click(screen.getByRole('button', { name: 'Tambahkan (1)' }));

    await waitFor(() => expect(supervisionApi.addParticipants).toHaveBeenCalledWith('k1', { publisher_ids: ['pub-1'], user_ids: [] }));
    await waitFor(() => expect(screen.queryByText(/Syarat pengajuan belum lengkap/)).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: 'Ajukan' }));
    const confirmButton = screen.getAllByRole('button', { name: 'Ajukan' }).at(-1);
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);
    await waitFor(() => expect(supervisionApi.runActivity).toHaveBeenCalledWith('k1', 'ajukan', {}));
  });
  it('menyediakan pilihan Sasaran (Peserta Pembinaan) terfilter di form Buat Rencana dan mengirim ID penerbit terverifikasi', async () => {
    supervisionApi.options.mockResolvedValue({
      pentashih: [{ id: 'u1', name: 'Tashih A' }],
      publishers: [
        { id: 'pub-1', legal_name: 'PT Mushaf Nusantara' },
        { id: 'pub-2', legal_name: 'CV Cahaya Quran' },
      ],
      instruments: [],
      materials: [],
    });
    supervisionApi.provinces.mockResolvedValue([{ kode: '31', nama: 'DKI Jakarta' }]);
    const onSaved = vi.fn();
    supervisionApi.createActivity.mockResolvedValue({ id: 'pb-new', kind: 'PEMBINAAN', participants: [{ id: 'part-1', publisher_id: 'pub-2', name: 'CV Cahaya Quran' }] });

    const { container } = render(<ActivityForm kind="PEMBINAAN" onClose={vi.fn()} onSaved={onSaved} />);
    expect(await screen.findByText('Sasaran (Peserta Pembinaan)')).toBeInTheDocument();
    expect(screen.getByText(/Wajib dipilih minimal satu sebelum rencana diajukan/)).toBeInTheDocument();
    expect(screen.getByText('0 penerbit dipilih')).toBeInTheDocument();

    const searchInput = screen.getByLabelText('Cari penerbit sasaran');
    fireEvent.change(searchInput, { target: { value: 'Cahaya' } });
    expect(screen.queryByLabelText('PT Mushaf Nusantara')).toBeNull();
    fireEvent.click(screen.getByLabelText('CV Cahaya Quran'));
    expect(screen.getByText('1 penerbit dipilih')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Judul kegiatan/), { target: { value: 'Pembinaan Wilayah Barat' } });
    fireEvent.change(screen.getByLabelText(/Jenis pembinaan/), { target: { value: 'PELAKU_USAHA' } });
    fireEvent.change(screen.getByLabelText(/Provinsi/), { target: { value: 'DKI Jakarta' } });
    fireEvent.change(screen.getByLabelText(/Tanggal mulai/), { target: { value: '2026-12-28' } });
    fireEvent.change(screen.getByLabelText(/Tanggal selesai/), { target: { value: '2026-12-29' } });
    fireEvent.click(screen.getByLabelText(/Ketua tim/));
    fireEvent.click(screen.getByRole('option', { name: 'Tashih A' }));

    fireEvent.submit(container.ownerDocument.querySelector('form'));
    await waitFor(() => expect(supervisionApi.createActivity).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'PEMBINAAN',
      title: 'Pembinaan Wilayah Barat',
      members: [{ user_id: 'u1', role: 'KETUA' }],
      target_publisher_ids: ['pub-2'],
    })));
    expect(onSaved).toHaveBeenCalled();
  });
  it('menyediakan dropdown Ketua tim dengan pencarian di atas, keyboard, reset pilihan, dan Escape tanpa menutup modal', async () => {
    supervisionApi.options.mockResolvedValue({
      pentashih: [
        { id: 'u1', name: 'H. Ahmad Fauzi' },
        { id: 'u2', name: 'Ust. Muhammad Ridwan' },
        { id: 'u3', name: 'Dr. Siti Aminah' },
      ],
      publishers: [],
      instruments: [{ id: 'ins-1', name: 'Instrumen Peredaran', version: 1 }],
      materials: [],
    });
    supervisionApi.provinces.mockResolvedValue([{ kode: '31', nama: 'DKI Jakarta' }]);
    const onClose = vi.fn();
    const onSaved = vi.fn();
    supervisionApi.createActivity.mockResolvedValue({ id: 'pw-new', kind: 'PENGAWASAN' });

    const { container } = render(<ActivityForm kind="PENGAWASAN" onClose={onClose} onSaved={onSaved} />);

    // 1. Klik field Ketua tim membuka panel dropdown dengan kolom pencarian fokus di bagian atas
    const leaderTrigger = await screen.findByRole('combobox', { name: /Ketua tim/ });
    expect(leaderTrigger).toHaveTextContent('Pilih ketua');
    expect(leaderTrigger).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(leaderTrigger);
    expect(leaderTrigger).toHaveAttribute('aria-expanded', 'true');
    const searchBox = screen.getByRole('searchbox', { name: 'Cari nama ketua tim...' });
    expect(searchBox).toHaveFocus();

    // 2. Ketik kata kunci menyaring daftar pentashih (case-insensitive) & tampilkan state kosong jika tidak cocok
    fireEvent.change(searchBox, { target: { value: 'tidak-ada' } });
    const listbox = screen.getByRole('listbox');
    expect(within(listbox).getByText('Pentashih tidak ditemukan.')).toBeInTheDocument();
    expect(within(listbox).queryByRole('option')).toBeNull();

    // 3. Menekan Escape menutup dropdown tanpa menutup modal form
    fireEvent.keyDown(searchBox, { key: 'Escape' });
    expect(screen.queryByRole('searchbox', { name: 'Cari nama ketua tim...' })).toBeNull();
    expect(leaderTrigger).toHaveAttribute('aria-expanded', 'false');
    expect(onClose).not.toHaveBeenCalled();

    // 4. Klik di luar area dropdown menutup panel dan mereset kata kunci pencarian
    fireEvent.click(leaderTrigger);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Cari nama ketua tim...' }), { target: { value: 'fauzi' } });
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('searchbox', { name: 'Cari nama ketua tim...' })).toBeNull();

    // 5. Buka kembali: kata kunci tereset; cari "ridwan", pilih via Enter, dan verifikasi tersinkron dengan Anggota tim
    fireEvent.click(leaderTrigger);
    const searchBoxAgain = screen.getByRole('searchbox', { name: 'Cari nama ketua tim...' });
    expect(searchBoxAgain).toHaveValue('');
    fireEvent.change(searchBoxAgain, { target: { value: 'ridwan' } });
    const filteredListbox = screen.getByRole('listbox');
    expect(within(filteredListbox).getByRole('option', { name: 'Ust. Muhammad Ridwan' })).toBeInTheDocument();
    expect(within(filteredListbox).queryByRole('option', { name: 'H. Ahmad Fauzi' })).toBeNull();

    fireEvent.keyDown(searchBoxAgain, { key: 'Enter' });
    expect(leaderTrigger).toHaveTextContent('Ust. Muhammad Ridwan');
    expect(screen.queryByLabelText('Ust. Muhammad Ridwan')).toBeNull();

    // 6. Uji opsi kosongkan pilihan, lalu pilih ulang dengan klik untuk submit
    fireEvent.click(leaderTrigger);
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Pilih ketua (kosongkan)' }));
    expect(leaderTrigger).toHaveTextContent('Pilih ketua');

    fireEvent.click(leaderTrigger);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Cari nama ketua tim...' }), { target: { value: 'aminah' } });
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: 'Dr. Siti Aminah' }));
    expect(leaderTrigger).toHaveTextContent('Dr. Siti Aminah');

    // Submit form dan pastikan Ketua tim terkirim benar dalam payload members
    fireEvent.change(screen.getByLabelText(/Judul kegiatan/), { target: { value: 'Pengawasan Jawa Barat' } });
    fireEvent.change(screen.getByLabelText(/Objek pengawasan/), { target: { value: 'PEREDARAN' } });
    fireEvent.change(screen.getByLabelText(/Provinsi/), { target: { value: 'DKI Jakarta' } });
    fireEvent.change(screen.getByLabelText(/Tanggal mulai/), { target: { value: '2026-12-28' } });
    fireEvent.change(screen.getByLabelText(/Tanggal selesai/), { target: { value: '2026-12-29' } });

    fireEvent.submit(container.ownerDocument.querySelector('form'));
    await waitFor(() => expect(supervisionApi.createActivity).toHaveBeenCalledWith(expect.objectContaining({
      kind: 'PENGAWASAN',
      title: 'Pengawasan Jawa Barat',
      members: [{ user_id: 'u3', role: 'KETUA' }],
    })));
    expect(onSaved).toHaveBeenCalled();
  });
  it('menyinkronkan dua arah pilihan Sasaran di Ubah Rencana dengan tab Peserta dan langsung menghilangkan blocker pengajuan', async () => {
    const baseCoaching = {
      ...activity,
      id: 'k1',
      activity_no: 'PB-1',
      title: 'Pembinaan Penerbit',
      kind: 'PEMBINAAN',
      status: 'DRAF',
      coaching_type: 'PELAKU_USAHA',
      method: 'LURING',
      allowed_actions: ['ajukan'],
      permissions: { edit_plan: true, edit_participants: true },
    };
    const withOldPublisher = {
      ...baseCoaching,
      participants: [{ id: 'part-1', publisher_id: 'pub-1', name: 'PT Mushaf Nusantara', publisher: { id: 'pub-1', legal_name: 'PT Mushaf Nusantara', user_id: 'u-pub-1' }, attendance: 'DIUNDANG' }],
    };
    const updatedCoaching = {
      ...baseCoaching,
      participants: [{ id: 'part-2', publisher_id: 'pub-2', name: 'CV Cahaya Quran', publisher: { id: 'pub-2', legal_name: 'CV Cahaya Quran', user_id: 'u-pub-2' }, attendance: 'DIUNDANG' }],
    };
    supervisionApi.getActivity.mockResolvedValue(baseCoaching);
    supervisionApi.options.mockResolvedValue({
      pentashih: [{ id: 'u1', name: 'Tashih A' }],
      publishers: [
        { id: 'pub-1', legal_name: 'PT Mushaf Nusantara' },
        { id: 'pub-2', legal_name: 'CV Cahaya Quran' },
      ],
      instruments: [],
      materials: [],
    });
    supervisionApi.provinces.mockResolvedValue([{ kode: '31', nama: 'DKI Jakarta' }]);
    supervisionApi.updateActivity
      .mockResolvedValueOnce(withOldPublisher)
      .mockResolvedValueOnce(updatedCoaching);

    renderDetail('PEMBINAAN');
    expect(await screen.findByText(/Syarat pengajuan belum lengkap/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Peserta (0)' })).toBeInTheDocument();

    fireEvent.click(screen.getAllByRole('button', { name: 'Ubah Rencana' })[0]);
    fireEvent.click(await screen.findByLabelText('PT Mushaf Nusantara'));
    expect(screen.getByText('1 penerbit dipilih')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(supervisionApi.updateActivity).toHaveBeenCalledWith('k1', expect.objectContaining({
      target_publisher_ids: ['pub-1'],
    })));
    await waitFor(() => expect(screen.queryByText(/Syarat pengajuan belum lengkap/)).toBeNull());
    expect(screen.getByRole('button', { name: 'Peserta (1)' })).toBeInTheDocument();

    // Buka Ubah Rencana lagi: PT Mushaf Nusantara otomatis tercentang; ganti ke CV Cahaya Quran
    fireEvent.click(screen.getAllByRole('button', { name: 'Ubah Rencana' })[0]);
    const oldCheckbox = await screen.findByLabelText('PT Mushaf Nusantara');
    expect(oldCheckbox).toBeChecked();
    fireEvent.click(oldCheckbox);
    fireEvent.click(screen.getByLabelText('CV Cahaya Quran'));
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Perubahan' }));

    await waitFor(() => expect(supervisionApi.updateActivity).toHaveBeenLastCalledWith('k1', expect.objectContaining({
      target_publisher_ids: ['pub-2'],
    })));
    fireEvent.click(screen.getByRole('button', { name: 'Peserta (1)' }));
    expect(await screen.findByText('CV Cahaya Quran')).toBeInTheDocument();
  });
});

describe('formulir temuan', () => {
  it('membatasi ayat sesuai surah', () => {
    render(<FindingForm onSubmit={vi.fn()} onCancel={vi.fn()} />);
    expect(screen.getByLabelText(/^Ayat/)).toBeDisabled();
    fireEvent.change(screen.getByLabelText(/^Surah/), { target: { value: '2' } });
    expect(screen.getByLabelText(/^Ayat/)).toHaveAttribute('max', '286');
  });
  it('menarik nama penerbit dari data terdaftar dan menandai nama yang tidak terdaftar', async () => {
    supervisionApi.options.mockResolvedValue({ publishers: [{ id: 'p1', legal_name: 'PT Mushaf Satu' }] });
    const { container } = render(<FindingForm initialMushaf={emptyMushaf} onSubmit={vi.fn()} onCancel={vi.fn()} />);
    const input = screen.getByLabelText(/^Penerbit/);
    await waitFor(() => expect(container.querySelector('datalist option')).toHaveValue('PT Mushaf Satu'));
    expect(input).toHaveAttribute('list', container.querySelector('datalist').id);
    fireEvent.change(input, { target: { value: 'pt mushaf satu' } });
    expect(screen.getByText('Penerbit terdaftar.')).toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'asdasd' } });
    expect(screen.getByText(/tidak ada di daftar penerbit terverifikasi/)).toBeInTheDocument();
  });
});

describe('analisis pengawasan', () => {
  const empty = { items: [], pagination: { page: 1, totalPages: 0, total: 0 } };
  it('menyaring temuan menurut provinsi', async () => {
    supervisionApi.provinces.mockResolvedValue([{ kode: '31', nama: 'DKI Jakarta' }]);
    supervisionApi.listFindings.mockResolvedValue(empty);
    render(<MemoryRouter><FindingsPage /></MemoryRouter>);
    await screen.findByRole('option', { name: 'DKI Jakarta' });
    fireEvent.change(screen.getByLabelText('Provinsi'), { target: { value: 'DKI Jakarta' } });
    await waitFor(() => expect(supervisionApi.listFindings).toHaveBeenLastCalledWith(expect.objectContaining({ province: 'DKI Jakarta', page: 1 })));
    expect(screen.getByText(/temuan dari aduan, provinsi mengikuti domisili pelapor/)).toBeInTheDocument();
  });
  it('menampilkan nama penerbit terkini dan provinsi dari pemeriksaan atau aduan pada daftar temuan', async () => {
    const finding = { error_type: 'Tanpa STT', severity: 'MAYOR', status: 'BARU' };
    supervisionApi.provinces.mockResolvedValue([]);
    supervisionApi.listFindings.mockResolvedValue({ items: [
      { ...finding, id: 't1', finding_no: 'TM-1', mushaf: { title: 'Mushaf A', publisher_name: 'Nama Lama' }, publisher: { legal_name: 'PT Nama Baru' }, inspection: { province: 'Jawa Barat' } },
      { ...finding, id: 't2', finding_no: 'TM-2', mushaf: { title: 'Mushaf B', publisher_name: 'Penerbit Tak Terdaftar' }, publisher: null, inspection: null, complaints: ['Banten', 'Banten', 'Bali'].map(province_name => ({ complaint: { province_name } })) },
    ], pagination: { page: 1, totalPages: 1, total: 2 } });
    render(<MemoryRouter><FindingsPage /></MemoryRouter>);
    expect(await screen.findByRole('row', { name: /TM-1.*PT Nama Baru.*Mushaf A.*Jawa Barat/ })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /TM-2.*Penerbit Tak Terdaftar.*Mushaf B.*Banten, Bali.*Domisili pelapor/ })).toBeInTheDocument();
    expect(screen.queryByText('Nama Lama')).not.toBeInTheDocument();
  });
  it('menampilkan kolom Nama Penerbit di antara Temuan dan Mushaf', async () => {
    supervisionApi.provinces.mockResolvedValue([]);
    supervisionApi.listFindings.mockResolvedValue({
      items: [
        {
          id: 't1',
          finding_no: 'TM-0002/LPMQ/XII/2026',
          error_type: 'Desain berubah tanpa tashih baru',
          severity: 'KRITIS',
          status: 'BARU',
          mushaf: { title: 'Mushaf Standar', publisher_name: 'Nama Cadangan' },
          publisher: { id: 'pub-1', legal_name: 'PT Pustaka Quran' },
        },
        {
          id: 't2',
          finding_no: 'TM-0001/LPMQ/XII/2026',
          error_type: 'Ayat hilang atau salah',
          severity: 'KRITIS',
          status: 'BARU',
          mushaf: { title: 'Mushaf Tanpa Akun', publisher_name: 'CV Cahaya Ilahi' },
        },
      ],
      pagination: { page: 1, totalPages: 1, total: 2 },
    });
    render(<MemoryRouter><FindingsPage /></MemoryRouter>);

    const headers = (await screen.findAllByRole('columnheader')).map(th => th.textContent);
    expect(headers).toEqual(['Temuan', 'Nama Penerbit', 'Mushaf', 'Provinsi', 'Tingkat', 'Tenggat', 'Status']);
    expect(screen.getByRole('link', { name: 'PT Pustaka Quran' })).toHaveAttribute('href', '/internal/kepatuhan-penerbit/pub-1');
    expect(screen.getByText('CV Cahaya Ilahi')).toBeInTheDocument();
    expect(screen.getByText('Mushaf Standar')).toBeInTheDocument();
    expect(screen.queryByText('Nama Cadangan')).toBeNull();
  });
  it('menampilkan profil kepatuhan beserta sanksi dan riwayat binaan penerbit itu', async () => {
    supervisionApi.coachingHistory.mockResolvedValue(empty);
    supervisionApi.getCompliance.mockResolvedValue({
      publisher: { id: 'p1', legal_name: 'PT Mushaf', entity_type: 'PT', verification_status: 'VERIFIED' }, summary: { stt_active: 1, findings: 1 }, stt: [],
      findings: [{ id: 't1', finding_no: 'TM-1', error_type: 'Tanpa STT', severity: 'MAYOR', status: 'DITUTUP', mushaf: { title: 'Mushaf A' }, sanctions: [{ form: 'TEGURAN' }] }],
    });
    render(<MemoryRouter initialEntries={['/p/p1']}><Routes><Route path="/p/:id" element={<ComplianceDetailPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByText('Teguran')).toBeInTheDocument();
    expect(await screen.findByText('Belum pernah mengikuti pembinaan.')).toBeInTheDocument();
    expect(supervisionApi.coachingHistory).toHaveBeenCalledWith(expect.objectContaining({ publisher_id: 'p1' }));
  });
});

describe('temuan penerbit', () => {
  it('hanya meminta tanggapan saat menunggu penerbit dan memakai label Terlambat', async () => {
    const finding = { error_type: 'Tanpa STT', severity: 'MAYOR', description: 'Uraian', mushaf: { title: 'Mushaf A' }, files: [], responses: [], due_on: '2020-01-01T00:00:00.000Z' };
    supervisionApi.listPublisherFindings.mockResolvedValue({ items: [{ ...finding, id: 't1', finding_no: 'TM-1', status: 'MENUNGGU_PENERBIT' }, { ...finding, id: 't2', finding_no: 'TM-2', status: 'DITUTUP' }], pagination: { page: 1, totalPages: 1, total: 2 } });
    render(<PublisherFindingsPage />);
    expect(await screen.findAllByRole('button', { name: 'Kirim Tanggapan' })).toHaveLength(1);
    expect(screen.getByText(/Terlambat, tenggat/)).toBeInTheDocument();
  });
});
