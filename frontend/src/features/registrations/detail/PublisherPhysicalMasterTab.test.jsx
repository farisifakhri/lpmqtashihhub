import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { PublisherPhysicalMasterTab, labelVariant } from './PublisherPhysicalMasterTab';
import { registrationApi } from '@/api/registration.api';

// Formulir pengiriman naskah perbaikan dari penerbit ke LPMQ.
const data = {
  id: 'reg-1', registration_no: 'REG-202612-0007', status: 'REVISION_REQUIRED', revision_source: 'TASHIH_REVISION',
  foreign_metadata: {}, publisher_revision_recaps: [],
};
const renderTab = (overrides = {}) => render(
  <MemoryRouter>
    <PublisherPhysicalMasterTab
      data={{ ...data, ...overrides }}
      volumeCount={30}
      setVolumeCount={() => {}}
      busy={false}
      savePhysical={() => {}}
      dispatchData={{ courier: 'LOKET_LPMQ', tracking_no: '', recap_file_id: null }}
      setDispatchData={() => {}}
      handleDispatch={(e) => e.preventDefault()}
      setShowShippingLabel={vi.fn()}
    />
  </MemoryRouter>,
);

describe('PublisherPhysicalMasterTab: formulir pengiriman naskah perbaikan', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('pilihan ekspedisi berada di bawah unggahan rekapitulasi, sebelum keterangan tanda kirim', () => {
    renderTab();
    const rekap = screen.getByText('Berkas Rekapitulasi Perbaikan Penerbit');
    const ekspedisi = screen.getByLabelText('Metode Pengantaran / Ekspedisi');
    const keterangan = screen.getByLabelText('Keterangan Tanda Kirim (wajib)');
    expect(rekap.compareDocumentPosition(ekspedisi) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(ekspedisi.compareDocumentPosition(keterangan) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keterangan tanda kirim wajib; antar langsung berisi "-", pindah ke kurir dikosongkan untuk resi', () => {
    const setDispatchData = vi.fn();
    render(
      <MemoryRouter>
        <PublisherPhysicalMasterTab data={data} volumeCount={30} setVolumeCount={() => {}} busy={false}
          savePhysical={() => {}} dispatchData={{ courier: 'LOKET_LPMQ', tracking_no: '-', recap_file_id: null }}
          setDispatchData={setDispatchData} handleDispatch={(e) => e.preventDefault()} setShowShippingLabel={vi.fn()} />
      </MemoryRouter>,
    );
    expect(screen.getByLabelText('Keterangan Tanda Kirim (wajib)')).toBeRequired();
    fireEvent.change(screen.getByLabelText('Metode Pengantaran / Ekspedisi'), { target: { value: 'LAINNYA' } });
    expect(setDispatchData).toHaveBeenLastCalledWith(expect.objectContaining({ courier: 'LAINNYA', tracking_no: '' }));
  });

  it('tombol label langsung mengunduh PDF tanpa membuka pratinjau', async () => {
    const unduh = vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockResolvedValue();
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: /^Unduh Label Pengiriman$/ }));
    await waitFor(() => expect(unduh).toHaveBeenCalledWith('reg-1', 'Label-Pengiriman-Perbaikan-REG-202612-0007.pdf', 'perbaikan'));
    expect(await screen.findByRole('button', { name: /Unduh Ulang Label Pengiriman/ })).toBeInTheDocument();
  });

  it('menampilkan galat bila label gagal diunduh', async () => {
    vi.spyOn(registrationApi, 'downloadShippingLabelPdf').mockRejectedValue(new Error('Alamat penerbit belum terdata.'));
    renderTab();
    fireEvent.click(screen.getByRole('button', { name: /^Unduh Label Pengiriman$/ }));
    expect(await screen.findByText('Alamat penerbit belum terdata.')).toBeInTheDocument();
  });

  it('varian label mengikuti tahap pengajuan', () => {
    expect(labelVariant({ status: 'READY_FOR_VERIFICATION' })).toBe('perdana');
    expect(labelVariant({ status: 'REVISION_REQUIRED' })).toBe('perbaikan');
    expect(labelVariant({ status: 'REVISION_REQUIRED', revision_kind: 'NASKAH_DUMI' })).toBe('dumi');
  });
});
