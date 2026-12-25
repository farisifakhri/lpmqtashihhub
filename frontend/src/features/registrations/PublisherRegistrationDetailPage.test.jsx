import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublisherRegistrationDetailPage } from './PublisherRegistrationDetailPage';
import { registrationApi } from '@/api/registration.api';
import { reportApi } from '@/api/report.api';
import { fileApi } from '@/api/file.api';
import * as Auth from '@/features/auth/AuthContext';
const data = { id: 'r1', title: 'Naskah perbaikan', registration_no: 'REG-1', status: 'REVISION_REQUIRED', status_histories: [{ id: 'hidden', notes: 'RAHASIA INTERNAL' }], manuscript_files: [{ id: 'c1', type: 'COVER', version: 1 }, { id: 's1', type: 'SAMPLE_PAGE_1_5', version: 1 }], official_documents: [] };
const show = () => render(<MemoryRouter initialEntries={['/publisher/registrations/r1']}><Routes><Route path="/publisher/registrations/:id" element={<PublisherRegistrationDetailPage />} /></Routes></MemoryRouter>);
describe('Publisher detail and revision', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(Auth, 'useAuth').mockReturnValue({ currentUser: { id: 'publisher', roles: ['PENERBIT'] } });
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue({ data });
    vi.spyOn(registrationApi, 'getDocumentArchive').mockResolvedValue({ data: [] });
    vi.spyOn(reportApi, 'getRegistrationTimeline').mockResolvedValue({ data: { timeline: [{ id: 'h1', to_status: 'REVISION_REQUIRED', notes: 'Perbaiki halaman 3', changed_at: '2026-09-16T00:00:00Z' }] } });
    vi.spyOn(fileApi, 'upload').mockResolvedValue({ id: 'file-new' });
    vi.spyOn(registrationApi, 'addManuscript').mockResolvedValue({ data: {} });
    vi.spyOn(registrationApi, 'submitRegistration').mockResolvedValue({ data: {} });
    vi.spyOn(registrationApi, 'declarePhysicalMaster').mockResolvedValue({ data: {} });
  });
  it('uses the sanitized timeline and uploads a new version before an explicit resubmit', async () => {
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.queryByText('RAHASIA INTERNAL')).not.toBeInTheDocument();
    expect(screen.getAllByText('Perbaiki halaman 3')).toHaveLength(2);
    fireEvent.change(screen.getByLabelText('Jenis berkas'), { target: { value: 'DUMMY' } });
    fireEvent.change(screen.getByLabelText('Pilih berkas naskah'), { target: { files: [new File(['%PDF- sample'], 'perbaikan.pdf', { type: 'application/pdf' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Unggah versi baru' }));
    await waitFor(() => expect(registrationApi.addManuscript).toHaveBeenCalledWith('r1', { type: 'DUMMY', file_id: 'file-new' }));
    expect(registrationApi.submitRegistration).not.toHaveBeenCalled();
    const submit = await screen.findByRole('button', { name: 'Ajukan ulang perbaikan' });
    fireEvent.click(submit);
    await waitFor(() => expect(registrationApi.submitRegistration).toHaveBeenCalledWith('r1'));
  }, 15000);
  it('mengganti tombol ajukan ulang dengan konfirmasi berhasil di tempat yang sama', async () => {
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    fireEvent.click(screen.getByRole('button', { name: 'Ajukan ulang perbaikan' }));

    await waitFor(() => expect(registrationApi.submitRegistration).toHaveBeenCalledWith('r1'));
    // Dua konfirmasi: spanduk atas halaman dan panel di tempat tombol tadi berada.
    const konfirmasi = await screen.findAllByText(
      (_, element) => element?.tagName === 'SPAN' &&
        /Perbaikan berhasil diajukan ulang\./.test(element.textContent || ''),
    );
    expect(konfirmasi.length).toBeGreaterThanOrEqual(2);
    // Status dapat tetap REVISION_REQUIRED, jadi tombol harus hilang agar tidak terkirim dua kali.
    expect(screen.queryByRole('button', { name: 'Ajukan ulang perbaikan' })).not.toBeInTheDocument();
  }, 15000);
  it('perbaikan sudah diajukan ulang: kartu ajukan ulang dan form unggah disembunyikan', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, revision_resubmitted: true } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(await screen.findByText('Perbaikan Sudah Diajukan')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajukan ulang perbaikan' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Pilih berkas naskah')).not.toBeInTheDocument();
  }, 15000);
  it('berkas perbaikan sudah dikirim: form unggah hilang, ajukan ulang tetap tersedia', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, revision_file_uploaded: true } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(await screen.findByText(/Berkas perbaikan hanya dapat diunggah satu kali/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Pilih berkas naskah')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ajukan ulang perbaikan' })).toBeInTheDocument();
  }, 15000);
  it('naskah sudah disidang: kartu ajukan ulang dihapus', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, official_documents: [{ id: 'srv', document_type: 'REVISION_RETURN_LETTER', version: 1, status: 'DRAFT', content_snapshot: { revision_kind: 'NASKAH_DUMI', revision_round: 1, sidang_stage: 'INITIAL' } }] } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    await screen.findByText('Unggah Berkas Perbaikan');
    expect(screen.queryByText('Ajukan Ulang Perbaikan')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ajukan ulang perbaikan' })).not.toBeInTheDocument();
  }, 15000);
  it('shows resubmission errors directly above the resubmit button', async () => {
    registrationApi.submitRegistration.mockRejectedValueOnce(new Error('Berkas wajib belum lengkap'));
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    const submit = screen.getByRole('button', { name: 'Ajukan ulang perbaikan' });

    fireEvent.click(submit);

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Berkas wajib belum lengkap');
    expect(error.nextElementSibling).toBe(submit);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });
  it('renders manuscript and variant details', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: {
      ...data,
      manuscripts: [{
        id: 'm1',
        seq_number: 1,
        title: 'Mushaf Contoh',
        items: [{ id: 'i1', name: 'Juz pilihan' }],
        variants: [{ ukuran: 'A4', oplah: 100 }],
      }],
    } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByText('Daftar Naskah & Varian Terdaftar (1 Naskah)')).toBeInTheDocument();
    expect(screen.getByText('1. Mushaf Contoh')).toBeInTheDocument();
  });
  it('blocks unsupported files without sending an upload', async () => {
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    fireEvent.change(screen.getByLabelText('Pilih berkas naskah'), { target: { files: [new File(['bad'], 'script.exe', { type: 'application/octet-stream' })] } });
    fireEvent.click(screen.getByRole('button', { name: 'Unggah versi baru' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('maksimal 10 MB');
    expect(fileApi.upload).not.toHaveBeenCalled();
  });
  it('does not offer uploads or submission during verification', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, status: 'IN_VERIFICATION' } });
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.queryByLabelText('Pilih berkas naskah')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Kirim (permohonan|pengajuan)|Ajukan ulang/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Konfirmasi pengiriman resi tidak tersedia pada tahap ini/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Konfirmasi Pengiriman ke LPMQ' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Unduh Label Pengiriman' })).not.toBeInTheDocument();
  });
  it('shows intake as the next step after the publisher dispatches physical files', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: {
      ...data,
      status: 'READY_FOR_VERIFICATION',
      physical_dispatch_status: 'DISPATCHED',
      physical_master_intake: { status: 'PENDING' },
    } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByText('Berkas Dikirim · Menunggu Penerimaan LPMQ')).toBeInTheDocument();
    expect(screen.getByText(/petugas LPMQ menerima dan memeriksa master fisik/)).toBeInTheDocument();
    expect(screen.queryByText('Berkas Telah Dikirim · Sedang Verifikasi')).not.toBeInTheDocument();
  });
  it('shows assignment as the next step once the intake is received', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: {
      ...data,
      status: 'READY_FOR_VERIFICATION',
      physical_dispatch_status: 'DISPATCHED',
      physical_master_intake: { status: 'RECEIVED', receipt_no: 'TT-1' },
    } });
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByText('Master Fisik Diterima LPMQ · Menunggu Penugasan')).toBeInTheDocument();
    expect(screen.getByText(/Langkah berikutnya: petugas menugaskan verifikator/)).toBeInTheDocument();
  });
  it('refuses to expose a detail page after an ownership error', async () => {
    registrationApi.getDetail.mockRejectedValue(new Error('Akses ditolak'));
    show(); expect(await screen.findByRole('alert')).toHaveTextContent('Akses ditolak');
    expect(screen.queryByRole('heading', { name: 'Naskah perbaikan' })).not.toBeInTheDocument();
  });
  it('preserves shipping information when updating the physical volume declaration', async () => {
    const intake = { status: 'PENDING', volume_count: 30, sent_at: '2026-09-16T00:00:00Z', delivery_method: 'Kurir', notes: 'Master sudah dikirim' };
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, physical_master_intake: intake } });
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    fireEvent.change(screen.getByLabelText('Jumlah jilid master fisik'), { target: { value: '32' } });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan pernyataan fisik' }));
    await waitFor(() => expect(registrationApi.declarePhysicalMaster).toHaveBeenCalledWith('r1', { format: 'A4', binding_method: 'PER_JUZ', volume_count: 32, sent_at: intake.sent_at, delivery_method: intake.delivery_method, notes: intake.notes }));
  });
  it('keeps the volume form after submission and sends the typed volume with the dispatch confirmation', async () => {
    vi.spyOn(registrationApi, 'dispatchPhysical').mockResolvedValue({ data: { physical_dispatch_status: 'DISPATCHED' } });
    registrationApi.getDetail.mockResolvedValue({ data: {
      ...data,
      status: 'READY_FOR_VERIFICATION',
      physical_master_intake: null,
      foreign_metadata: { shipping_label_downloaded_at: '2026-11-26T00:00:00Z' },
    } });
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.queryByText(/Belum dideklarasikan/)).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Jumlah jilid master fisik'), { target: { value: '26' } });
    fireEvent.click(screen.getByRole('button', { name: 'Konfirmasi Pengiriman ke LPMQ' }));
    await waitFor(() => expect(registrationApi.dispatchPhysical).toHaveBeenCalledWith('r1', expect.objectContaining({ courier: 'LOKET_LPMQ', volume_count: 26 })));
  });
  it('unduhan label dari tombol atas langsung membuka tombol konfirmasi pengiriman', async () => {
    vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue();
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, status: 'READY_FOR_VERIFICATION', physical_master_intake: null } });
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByRole('button', { name: 'Konfirmasi Pengiriman ke LPMQ' })).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: 'Unduh Label Pengiriman' })[0]);
    fireEvent.click(screen.getAllByRole('button', { name: /Unduh Label PDF/i })[0]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Konfirmasi Pengiriman ke LPMQ' })).toBeEnabled());
  });
  it('langkah "serahkan master fisik" hanya tampil selama master ditunggu', async () => {
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, status: 'READY_FOR_VERIFICATION', physical_master_intake: null } });
    const { unmount } = show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByText('Permohonan Terdaftar Resmi')).toBeInTheDocument();
    unmount();
    registrationApi.getDetail.mockResolvedValue({ data: { ...data, status: 'STT_ISSUED', physical_master_intake: { status: 'RECEIVED', receipt_no: 'TT-0001', volume_count: 30 } } });
    show(); await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.queryByText('Permohonan Terdaftar Resmi')).not.toBeInTheDocument();
  });
  it('renders only 2 consolidated tabs and removes legacy individual tab buttons', async () => {
    show();
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByRole('button', { name: /Dokumen & Berkas/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Riwayat & Lacak Proses/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Berkas Digital/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Penyerahan Berkas Fisik/ })).not.toBeInTheDocument();
  });
  it('normalizes legacy ?tab=berkas-fisik parameter to dokumen tab', async () => {
    render(
      <MemoryRouter initialEntries={['/publisher/registrations/r1?tab=berkas-fisik']}>
        <Routes>
          <Route path="/publisher/registrations/:id" element={<PublisherRegistrationDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    await screen.findByRole('heading', { name: 'Naskah perbaikan' });
    expect(screen.getByLabelText('Jumlah jilid master fisik')).toBeInTheDocument();
  });
});
