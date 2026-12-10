import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { DistributorReviewDialog } from './DistributorReviewDialog';
import * as AuthContextModule from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';

// Label pengiriman naskah kembali ke penerbit, diunduh distributor saat menutup sidang.

const SEND = /Simpan Keputusan Distributor|Kirim ke Pemaraf/i;

const openSendPath = () => {
  fireEvent.click(screen.getByRole('button', { name: 'Selesai' }));
  fireEvent.click(screen.getAllByRole('button', { name: SEND }).find((b) => b.hasAttribute('aria-pressed')));
};

const detailWith = (id, result, publisher = { legal_name: 'PT Menara Kudus', address: 'Jl. Menara No. 25, Kudus' }, stage = 'INITIAL') => ({
  success: true,
  data: {
    id,
    title: 'Mushaf Al-Qur`an Standar',
    status: 'TASHIH_IN_PROGRESS',
    publisher,
    assignments: [
      {
        id: 'asg-1',
        iteration: 1,
        stage,
        status: 'COMPLETED',
        assignee: { name: 'Pentashih 1' },
        reviews: [{ id: 'rev-1', result, recap_file_id: 'recap-1', notes: 'Catatan sidang' }],
        juz_items: [{ id: 'j-1', juz_number: 1, result, notes: 'Catatan juz' }],
      },
    ],
  },
});

describe('DistributorReviewDialog — label pengiriman', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(AuthContextModule, 'useAuth').mockReturnValue({
      currentUser: { id: 'dist-1', name: 'Ahmad Fauzi, S.Ag', role: 'DISTRIBUTOR', roles: ['DISTRIBUTOR'] },
    });
  });

  it('menyediakan unduh label saat naskah dikembalikan untuk perbaikan', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(detailWith('reg-label', 'REVISION_REQUIRED'));
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-label" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    fireEvent.click(await screen.findByRole('button', { name: /Unduh Label Pengiriman/i }));
    // Varian dikirim eksplisit supaya label tidak jatuh ke arah penerbit -> LPMQ.
    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith('reg-label', 'Label-Pengiriman-Perbaikan.pdf', 'perbaikan', undefined));
  });

  it('meminta alamat tujuan diisi dulu bila profil penerbit belum memuatnya', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(
      detailWith('reg-tanpa-alamat', 'REVISION_REQUIRED', { legal_name: 'PT Menara Kudus' }),
    );
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-tanpa-alamat" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    const tombol = await screen.findByRole('button', { name: /Buat & Unduh Label Pengiriman/i });
    expect(tombol).toBeDisabled();
    expect(labelSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Alamat Tujuan Penerbit/i), {
      target: { value: 'Jl. Menara No. 25, Kauman, Kudus' },
    });
    expect(tombol).toBeEnabled();
    fireEvent.click(tombol);

    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith(
      'reg-tanpa-alamat',
      'Label-Pengiriman-Perbaikan.pdf',
      'perbaikan',
      'Jl. Menara No. 25, Kauman, Kudus',
    ));
  });

  it('mengisi alamat tujuan otomatis dari profil penerbit, tinggal buat & unduh', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(detailWith('reg-alamat-ada', 'REVISION_REQUIRED'));
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-alamat-ada" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    expect(screen.getByLabelText(/Alamat Tujuan Penerbit/i)).toHaveValue('Jl. Menara No. 25, Kudus');
    expect(screen.getByText(/otomatis dari profil penerbit/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Buat & Unduh Label Pengiriman/i }));
    // Alamat otomatis tidak dikirim ulang; server mengambil dari data penerbit yang sama.
    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith('reg-alamat-ada', 'Label-Pengiriman-Perbaikan.pdf', 'perbaikan', undefined));
  });

  it('memakai alamat dari formulir pendaftaran penerbit bila profil kosong, dan bisa disesuaikan', async () => {
    const detail = detailWith('reg-pendaftaran', 'REVISION_REQUIRED', { legal_name: 'PT Menara Kudus', address: null });
    detail.data.publisher_shipping_address = {
      address: 'Jl. Medan Merdeka Barat No. 7, Jakarta',
      source: 'PENDAFTARAN_PENERBIT',
      source_label: 'Formulir pendaftaran penerbit',
    };
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(detail);
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-pendaftaran" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    const alamat = screen.getByLabelText(/Alamat Tujuan Penerbit/i);
    expect(alamat).toHaveValue('Jl. Medan Merdeka Barat No. 7, Jakarta');
    expect(screen.getByText(/otomatis dari formulir pendaftaran penerbit/i)).toBeInTheDocument();

    fireEvent.change(alamat, { target: { value: 'Jl. Medan Merdeka Barat No. 7, Gambir, Jakarta Pusat 10110' } });
    fireEvent.click(screen.getByRole('button', { name: /Buat & Unduh Label Pengiriman/i }));
    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith(
      'reg-pendaftaran',
      'Label-Pengiriman-Perbaikan.pdf',
      'perbaikan',
      'Jl. Medan Merdeka Barat No. 7, Gambir, Jakarta Pusat 10110',
    ));
  });

  it('menyediakan label dumi saat naskah lolos telaah dan dialihkan ke tahap dumi', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(detailWith('reg-dumi', 'PASSED'));
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-dumi" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    fireEvent.click(await screen.findByRole('button', { name: /Unduh Label Pengiriman/i }));
    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith('reg-dumi', 'Label-Pengiriman-Dumi.pdf', 'dumi', undefined));
  });

  it('menyediakan label dumi juga saat dumi dinyatakan lolos (lanjut STT), seperti naskah perbaikan', async () => {
    vi.spyOn(registrationApi, 'getDetail').mockResolvedValue(detailWith('reg-lolos', 'PASSED', undefined, 'DUMMY'));
    const labelSpy = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue(undefined);

    render(<DistributorReviewDialog registrationId="reg-lolos" onClose={vi.fn()} onSuccess={vi.fn()} />);

    await screen.findByText(/Reviu Hasil Sidang Pentashihan/i);
    openSendPath();

    // Naskah fisik dumi tetap dikirim kembali ke penerbit walau lanjut STT.
    expect(screen.getByText('Naskah Dumi (Lulus)')).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Unduh Label Pengiriman/i }));
    await waitFor(() => expect(labelSpy).toHaveBeenCalledWith('reg-lolos', 'Label-Pengiriman-Dumi.pdf', 'dumi', undefined));
  });
});
