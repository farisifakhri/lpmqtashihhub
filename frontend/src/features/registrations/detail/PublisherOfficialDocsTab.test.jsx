import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { PublisherOfficialDocsTab, isReturnedForRevision } from './PublisherOfficialDocsTab';
import { fileApi } from '@/api/file.api';
import { ApiError } from '@/api/client';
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
const renderTab = () => render(<PublisherOfficialDocsTab data={data} setPreviewFile={() => {}} setShowReceipt={() => {}} />);

describe('PublisherOfficialDocsTab: banner STT terkunci survei', () => {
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

  it('setelah survei terisi, nomor STT tampil dan tombol langsung mengunduh', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [{ ...survei, answered: true }] });
    vi.spyOn(fileApi, 'downloadDocument').mockResolvedValue();
    renderTab();

    fireEvent.click(await screen.findByRole('button', { name: /Unduh Surat Tanda Tashih Resmi/ }));
    expect(screen.getByText('STT/1')).toBeInTheDocument();
    expect(fileApi.downloadDocument).toHaveBeenCalledWith('doc-1', 'STT/1.pdf');
  });

  it('banner STT tidak tampil hanya karena status pengajuan bila dokumen STT belum terbit', () => {
    const daftar = vi.spyOn(publisherSurveyApi, 'listForRegistration');
    render(<PublisherOfficialDocsTab data={{ ...data, official_documents: [{ ...data.official_documents[0], status: 'DRAFT' }] }}
      setPreviewFile={() => {}} setShowReceipt={() => {}} />);
    expect(screen.queryByText(/Selamat! Naskah Anda Telah Resmi/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Surat Tanda Tashih/ })).not.toBeInTheDocument();
    expect(daftar).not.toHaveBeenCalled();
  });

  it('bila backend tetap menolak karena survei (409), pop-up survei dibuka', async () => {
    vi.spyOn(publisherSurveyApi, 'listForRegistration').mockResolvedValue({ data: [] });
    vi.spyOn(fileApi, 'downloadDocument').mockRejectedValue(new ApiError('Isi survei kepuasan layanan terlebih dahulu sebelum mengunduh STT: X.', 409));
    renderTab();

    fireEvent.click(await screen.findByRole('button', { name: /Unduh Surat Tanda Tashih Resmi/ }));
    expect(await screen.findByRole('dialog')).toBeInTheDocument();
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
