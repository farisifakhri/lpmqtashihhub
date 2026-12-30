import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublisherOfficialDocsTab, SttIssuedBanner, isReturnedForRevision } from './PublisherOfficialDocsTab';
import { fileApi } from '@/api/file.api';
import { publisherSurveyApi } from '@/api/publisher-survey.api';

vi.mock('@/components/common/DocumentArchive', () => ({
  DocumentArchive: ({ focusReturnLetter }) => <div data-testid="arsip-dokumen" data-fokus={String(focusReturnLetter)} />,
}));
vi.mock('./PrintingReportSection', () => ({ PrintingReportSection: () => null }));

const data = {
  id: 'reg-1', status: 'STT_ISSUED', registration_no: 'REG-1', foreign_metadata: {},
  official_documents: [{ id: 'doc-1', document_type: 'SURAT_TANDA_TASHIH', status: 'ISSUED', document_no: 'STT/1' }],
};
const survei = { id: 's1', name: 'Survei', answered: false, items: [] };
const renderTab = () => render(<SttIssuedBanner data={data} />);

describe('SttIssuedBanner: banner STT terkunci survei', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('menyembunyikan nomor STT dan membuka pop-up survei selama survei belum diisi', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [survei] });
    const unduh = vi.spyOn(fileApi, 'downloadDocument');
    renderTab();

    fireEvent.click(await screen.findByRole('button', { name: /Isi Survei untuk Membuka Surat Tanda Tashih/ }));
    expect(screen.queryByText('STT/1')).not.toBeInTheDocument();
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    expect(unduh).not.toHaveBeenCalled();
  });

  it('setelah survei terisi, nomor STT tampil dan tombol membuka jendela dokumen', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [{ ...survei, answered: true }] });
    vi.spyOn(fileApi, 'downloadDocument').mockResolvedValue();
    renderTab();

    fireEvent.click(await screen.findByRole('button', { name: /Buka Dokumen Tanda Tashih/ }));
    expect(screen.getByText('STT/1')).toBeInTheDocument();
    const jendela = await screen.findByRole('region', { name: 'Dokumen Tanda Tashih' });
    fireEvent.click(within(jendela).getAllByRole('button', { name: 'Unduh' })[1]);
    expect(fileApi.downloadDocument).toHaveBeenCalledWith('doc-1', 'STT/1.pdf');
  });

  it('label cover baru dapat diunduh setelah survei terisi, dalam dua bentuk', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [survei] });
    vi.spyOn(fileApi, 'downloadSttLabel').mockResolvedValue();
    const { unmount } = renderTab();
    await screen.findByRole('button', { name: /Isi Survei/ });
    expect(screen.queryByText('Label Tashih untuk Cover Mushaf')).not.toBeInTheDocument();
    unmount();

    publisherSurveyApi.listForRegistration.mockResolvedValue({ data: [{ ...survei, answered: true }] });
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: /Buka Dokumen Tanda Tashih/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Tegak, untuk punggung/ }));
    fireEvent.click(screen.getByRole('button', { name: /Mendatar, untuk pojok cover depan/ }));
    expect(fileApi.downloadSttLabel.mock.calls).toEqual([['doc-1', 'portrait'], ['doc-1', 'landscape']]);
  });

  it('STT dicabut: penerbit melihat alasannya dan tidak dapat mengunduh STT maupun label', () => {
    render(<SttIssuedBanner data={{ ...data, official_documents: [{ ...data.official_documents[0], status: 'REVOKED', content_snapshot: { revocation: { reason: 'Hasil cetak berbeda dari master.' } } }] }} />);
    expect(screen.getByRole('alert')).toHaveTextContent('STT/1 dicabut oleh LPMQ');
    expect(screen.getByRole('alert')).toHaveTextContent('Hasil cetak berbeda dari master.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('STT lewat masa berlaku: penerbit diarahkan mengajukan perpanjangan, bukan mengunduh STT atau label', async () => {
    const daftar = vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [] });
    render(<MemoryRouter><SttIssuedBanner data={{ ...data, official_documents: [{ ...data.official_documents[0], valid_until: '2025-11-26T03:00:00Z' }] }} /></MemoryRouter>);
    await vi.waitFor(() => expect(daftar).toHaveBeenCalled());
    expect(screen.getByText(/Cetakan sebelum tanggal 26 November 2025 tetap sah/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ajukan Perpanjangan' })).toHaveAttribute('href', '/publisher/new-registration?perpanjangan=REG-1');
    expect(screen.queryByText(/Selamat!|Unduh|Label Tashih/)).not.toBeInTheDocument();
  });

  it('banner STT tidak tampil hanya karena status pengajuan bila dokumen STT belum terbit', () => {
    const daftar = vi.spyOn(publisherSurveyApi, 'listForRegistration');
    render(<SttIssuedBanner data={{ ...data, official_documents: [{ ...data.official_documents[0], status: 'DRAFT' }] }} />);
    expect(screen.queryByText(/Selamat! Naskah Anda Telah Resmi/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Surat Tanda Tashih/ })).not.toBeInTheDocument();
    expect(daftar).not.toHaveBeenCalled();
  });

  it('bila daftar survei gagal dimuat di banner, jendela memuat ulang dan tetap meminta survei', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockRejectedValueOnce(new Error('Jaringan terputus')).mockResolvedValue({ data: [survei] });
    renderTab();

    fireEvent.click(await screen.findByRole('button', { name: /Buka Dokumen Tanda Tashih/ }));
    expect(await screen.findByText('Isi Survei Kepuasan Layanan')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Dokumen Tanda Tashih' })).not.toBeInTheDocument();
  });
});

describe('PublisherOfficialDocsTab: naskah dikembalikan untuk perbaikan', () => {
  beforeEach(() => vi.restoreAllMocks());
  const posisiArsip = (tabData) => {
    render(<PublisherOfficialDocsTab data={tabData} setPreviewFile={() => {}} setShowReceipt={() => {}} />);
    const arsip = screen.getByTestId('arsip-dokumen');
    const permohonan = screen.getByText('Dokumen Permohonan & Kelengkapan Penerbit');
    return { arsip, diAtas: Boolean(arsip.compareDocumentPosition(permohonan) & Node.DOCUMENT_POSITION_FOLLOWING) };
  };

  it('arsip berisi Surat Pengembalian dipindah ke paling atas dan difokuskan', () => {
    const { arsip, diAtas } = posisiArsip({
      id: 'reg-2', status: 'REVISION_REQUIRED', revision_source: 'TASHIH_REVISION', registration_no: 'REG-2', foreign_metadata: {},
      official_documents: [{ id: 'srv-1', document_type: 'REVISION_RETURN_LETTER', status: 'DRAFT' }],
    });
    expect(diAtas).toBe(true);
    expect(arsip).toHaveAttribute('data-fokus', 'true');
  });

  it('di luar masa perbaikan, arsip tetap di bawah dokumen permohonan', () => {
    const { arsip, diAtas } = posisiArsip({ id: 'reg-3', status: 'TASHIH_IN_PROGRESS', registration_no: 'REG-3', foreign_metadata: {}, official_documents: [] });
    expect(diAtas).toBe(false);
    expect(arsip).toHaveAttribute('data-fokus', 'false');
  });

  it('membedakan pengembalian dari sidang dengan revisi berkas verifikasi', () => {
    expect(isReturnedForRevision({ status: 'REVISION_REQUIRED', revision_source: 'TASHIH_REVISION' })).toBe(true);
    expect(isReturnedForRevision({ status: 'REVISION_REQUIRED', official_documents: [{ document_type: 'REVISION_RETURN_LETTER' }] })).toBe(true);
    expect(isReturnedForRevision({ status: 'REVISION_REQUIRED', revision_source: 'PHYSICAL_MASTER' })).toBe(false);
    expect(isReturnedForRevision({ status: 'REVISION_REQUIRED' })).toBe(false);
    expect(isReturnedForRevision({ status: 'WAITING_DISTRIBUTION', revision_source: 'TASHIH_REVISION' })).toBe(false);
  });
});
