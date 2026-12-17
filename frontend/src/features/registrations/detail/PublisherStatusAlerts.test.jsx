import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublisherStatusAlerts } from './PublisherStatusAlerts';
import { fileApi } from '@/api/file.api';
import * as toast from '@/components/ui/toast';

const letter = (id, version, created_at) => ({ id, version, created_at, document_type: 'REVISION_RETURN_LETTER', document_no: `SPK/${id}`, status: 'DRAFT' });
const renderAlerts = (official_documents, handleTabChange = vi.fn()) => {
  render(
    <MemoryRouter>
      <PublisherStatusAlerts data={{ id: 'reg-1', status: 'REVISION_REQUIRED', official_documents }} handleTabChange={handleTabChange} />
    </MemoryRouter>,
  );
  return handleTabChange;
};
const tombol = () => screen.getByRole('button', { name: /Unduh Surat Hasil Sidang/ });
const kotakSurat = () => screen.getByRole('region', { name: 'Surat Hasil Sidang Perbaikan' });

describe('PublisherStatusAlerts: kotak Surat Hasil Sidang', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('mengunduh surat pengembalian versi terbaru', () => {
    const unduh = vi.spyOn(fileApi, 'downloadDocument').mockResolvedValue();
    const tab = renderAlerts([letter('lama', 1, '2026-01-01'), letter('baru', 2, '2026-01-02'), { id: 'stt', document_type: 'SURAT_TANDA_TASHIH', version: 9 }]);
    fireEvent.click(tombol());
    expect(unduh).toHaveBeenCalledWith('baru', 'SPK/baru.pdf');
    expect(tab).not.toHaveBeenCalled();
  });

  describe('PublisherStatusAlerts: penolakan verifikasi awal', () => {
    it('menjelaskan penolakan terminal dan membuka arsip surat resmi', () => {
      const handleTabChange = vi.fn();
      render(
        <MemoryRouter>
          <PublisherStatusAlerts
            data={{ id: 'reg-rejected', status: 'REJECTED', official_documents: [] }}
            action={{ label: 'Ajukan Permohonan Baru', path: '/publisher/new-registration' }}
            editable={false}
            handleTabChange={handleTabChange}
          />
        </MemoryRouter>,
      );

      expect(screen.getByRole('status', { name: 'Permohonan ditolak' })).toHaveTextContent('tidak dapat diajukan ulang');
      fireEvent.click(screen.getByRole('button', { name: 'Lihat surat penolakan dan Berita Acara' }));
      expect(handleTabChange).toHaveBeenCalledWith('dokumen', 'official');
      expect(screen.getByRole('link', { name: 'Ajukan Permohonan Baru' })).toHaveAttribute('href', '/publisher/new-registration');
    });
  });

  it('tidak menampilkan kotak surat bila surat belum ada', () => {
    renderAlerts([]);
    expect(screen.queryByRole('region', { name: 'Surat Hasil Sidang Perbaikan' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Unduh Surat Hasil Sidang/ })).toBeNull();
  });

  it('kotak tersendiri berisi nomor, perbaikan, dan tanda tangan Kepala LPMQ', () => {
    const tab = renderAlerts([{
      ...letter('srv', 1, '2026-12-09T07:00:00Z'),
      status: 'SIGNED',
      content_snapshot: { revision_round: 1, revision_kind: 'NASKAH_PERBAIKAN' },
      signatories: [{ signing_status: 'SIGNED', name_position_snapshot: 'Kepala LPMQ', signed_at: '2026-12-09T08:00:00Z' }],
    }]);
    const kotak = kotakSurat();
    expect(within(kotak).getByText('Surat Hasil Sidang Perbaikan')).toBeInTheDocument();
    expect(within(kotak).getByText('SPK/srv')).toBeInTheDocument();
    expect(within(kotak).getByText(/Ke-1 · Naskah Perbaikan/)).toBeInTheDocument();
    expect(within(kotak).getByText('Ditandatangani Kepala LPMQ · 9 Desember 2026')).toBeInTheDocument();
    // Kotak Pengembalian Naskah tidak lagi memuat tombol unduh sendiri.
    expect(screen.getAllByRole('button', { name: /Unduh Surat/ })).toHaveLength(1);
    fireEvent.click(within(kotak).getByRole('button', { name: /Lihat di tab Dokumen/ }));
    expect(tab).toHaveBeenCalledWith('dokumen', 'official');
  });

  it('surat hasil sidang selalu bertanda tangan: Kepala bila lewat paraf, a.n. Kepala oleh distributor bila tidak', () => {
    renderAlerts([{ ...letter('paraf', 2, '2026-12-16T07:00:00Z'), content_snapshot: { revision_round: 2, revision_kind: 'NASKAH_PERBAIKAN', pemaraf_name: 'Pemaraf A' } }]);
    expect(screen.getByText('Ditandatangani Kepala LPMQ · 16 Desember 2026')).toBeInTheDocument();
    expect(screen.queryByText(/Menunggu tanda tangan/)).toBeNull();
  });

  it('tanpa paraf: a.n. Kepala oleh distributor; nomor perbaikan sama di kedua kotak', () => {
    renderAlerts([{ ...letter('dist', 2, '2026-12-16T07:00:00Z'), content_snapshot: { revision_round: 2, revision_kind: 'NASKAH_DUMI', distributor_name: 'Budi' } }]);
    expect(screen.getByText(/Ditandatangani a\.n\. Kepala LPMQ oleh Budi/)).toBeInTheDocument();
    expect(screen.getByText(/Ke-2 · Naskah Dumi/)).toBeInTheDocument();
    expect(screen.getByText(/Pengembalian Naskah: Perbaikan Ke-2 \(Naskah Dumi\)/)).toBeInTheDocument();
  });

  it('Lihat di tab Dokumen menggulir ke dokumen resmi; tombol CTA Perlu Revisi Penerbit ke formulir kirim naskah atau berkas digital', () => {
    vi.useFakeTimers();
    const official = Object.assign(document.createElement('div'), { id: 'section-official-docs', scrollIntoView: vi.fn() });
    const form = Object.assign(document.createElement('section'), { id: 'form-kirim-naskah', scrollIntoView: vi.fn() });
    const digital = Object.assign(document.createElement('section'), { id: 'section-digital-files', scrollIntoView: vi.fn() });
    document.body.append(official, form, digital);
    try {
      const tab = vi.fn();
      const { rerender } = render(
        <MemoryRouter>
          <PublisherStatusAlerts data={{ id: 'reg-1', status: 'REVISION_REQUIRED', official_documents: [letter('srv', 1, '2026-12-09')] }} revision tashihRevision handleTabChange={tab} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Lihat di tab Dokumen/ }));
      vi.runAllTimers();
      expect(official.scrollIntoView).toHaveBeenCalled();

      const ctaButton = screen.getByRole('button', { name: /Perlu Revisi Penerbit/ });
      expect(ctaButton).toHaveAttribute('type', 'button');
      expect(ctaButton).toHaveClass('bg-civic-warning', 'text-white', 'rounded-lg', 'shadow-sm');
      expect(ctaButton.querySelector('svg')).toHaveClass('group-hover:translate-y-0.5');

      fireEvent.click(ctaButton);
      expect(tab).toHaveBeenLastCalledWith('dokumen', 'physical');
      vi.runAllTimers();
      expect(form.scrollIntoView).toHaveBeenCalled();

      // Mode non-tashih (revisi verifikasi): menggulir ke berkas digital
      rerender(
        <MemoryRouter>
          <PublisherStatusAlerts data={{ id: 'reg-1', status: 'REVISION_REQUIRED', official_documents: [] }} revision tashihRevision={false} handleTabChange={tab} />
        </MemoryRouter>,
      );
      fireEvent.click(screen.getByRole('button', { name: /Perlu Revisi Penerbit/ }));
      expect(tab).toHaveBeenLastCalledWith('dokumen', 'digital');
      vi.runAllTimers();
      expect(digital.scrollIntoView).toHaveBeenCalled();
    } finally {
      official.remove();
      form.remove();
      digital.remove();
      vi.useRealTimers();
    }
  });

  it('menampilkan galat server lewat toast', async () => {
    vi.spyOn(fileApi, 'downloadDocument').mockRejectedValue(new Error('PDF belum dapat dibuat'));
    const toastSpy = vi.spyOn(toast, 'showToast').mockImplementation(() => 1);
    renderAlerts([letter('a', 1, '2026-01-01')]);
    fireEvent.click(tombol());
    await waitFor(() => expect(toastSpy).toHaveBeenCalledWith('PDF belum dapat dibuat', 'danger'));
  });

  it('tombol Unduh Label & Kirim Naskah langsung menggulir ke formulir pengiriman di bawah', () => {
    vi.useFakeTimers();
    const form = document.createElement('section');
    form.id = 'form-kirim-naskah';
    form.scrollIntoView = vi.fn();
    document.body.appendChild(form);
    try {
      const tab = renderAlerts([letter('srv', 1, '2026-12-09T07:00:00Z')]);
      fireEvent.click(screen.getByRole('button', { name: /Unduh Label & Kirim Naskah/ }));
      expect(tab).toHaveBeenCalledWith('dokumen', 'physical');
      vi.runAllTimers();
      expect(form.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    } finally {
      form.remove();
      vi.useRealTimers();
    }
  });

  it('naskah awal lanjut ke dumi: surat bernama Surat Hasil Sidang Naskah Awal', () => {
    renderAlerts([{ ...letter('awal', 1, '2026-12-09T07:00:00Z'), content_snapshot: { revision_kind: 'NASKAH_DUMI', revision_round: 1, sidang_stage: 'INITIAL' } }]);
    expect(screen.getByRole('region', { name: 'Surat Hasil Sidang Naskah Awal' })).toBeInTheDocument();
    expect(screen.getByText(/Perbaikan Ke-1 \(Naskah Dumi\)/)).toBeInTheDocument();
  });

  it('sidang dumi: surat bernama Surat Hasil Sidang Dumi', () => {
    renderAlerts([{ ...letter('dumi', 2, '2026-12-09T07:00:00Z'), content_snapshot: { revision_kind: 'NASKAH_DUMI', revision_round: 2, sidang_stage: 'DUMMY' } }]);
    expect(screen.getByRole('region', { name: 'Surat Hasil Sidang Dumi' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Unduh Surat Hasil Sidang Dumi/ })).toBeInTheDocument();
  });
});

describe('PublisherStatusAlerts: panel Pengembalian Naskah hanya untuk revisi sidang', () => {
  const renderWith = (data) => render(
    <MemoryRouter><PublisherStatusAlerts data={{ id: 'reg-1', status: 'REVISION_REQUIRED', official_documents: [], ...data }} handleTabChange={vi.fn()} /></MemoryRouter>,
  );

  it('tidak tampil saat dikembalikan verifikator', () => {
    renderWith({ revision_source: 'VERIFICATION' });
    expect(screen.queryByText(/Pengembalian Naskah: Perbaikan Ke-/)).toBeNull();
  });

  it('tampil saat revisi hasil sidang tashih', () => {
    renderWith({ revision_source: 'TASHIH_REVISION' });
    expect(screen.getByText(/Pengembalian Naskah: Perbaikan Ke-1/)).toBeInTheDocument();
  });
});
