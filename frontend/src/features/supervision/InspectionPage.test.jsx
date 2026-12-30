import React from 'react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { supervisionApi } from '@/api/supervision.api';
import { showToast } from '@/components/ui/toast';
import { InspectionPage } from './InspectionPage';
import { toReportPhoto } from './parts';

vi.mock('@/api/supervision.api', () => ({ supervisionApi: { getActivity: vi.fn(), provinces: vi.fn() } }));
vi.mock('@/components/ui/toast', () => ({ showToast: vi.fn() }));
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ currentUser: { id: 'u1' } }) }));
vi.mock('./inspection-queue', () => ({ listInspections: vi.fn().mockResolvedValue([]), saveInspection: vi.fn(), removeInspection: vi.fn(), sendQueuedInspection: vi.fn() }));
vi.mock('./parts', async (original) => ({ ...(await original()), toReportPhoto: vi.fn() }));

const photo = (name, type = 'image/jpeg', size) => {
  const file = new File(['isi'], name, { type });
  if (size) Object.defineProperty(file, 'size', { value: size });
  return file;
};

describe('foto pemeriksaan lapangan', () => {
  beforeEach(async () => {
    supervisionApi.getActivity.mockResolvedValue({ id: 'k1', location: 'Pasar', instrument: { items: [] }, permissions: { record: true } });
    supervisionApi.provinces.mockResolvedValue([]);
    render(<MemoryRouter initialEntries={['/k1']}><Routes><Route path="/:id" element={<InspectionPage />} /></Routes></MemoryRouter>);
    await screen.findByLabelText('Ambil Foto');
  });

  it('Ambil Foto membuka kamera belakang, Pilih dari Galeri menerima banyak foto', () => {
    const camera = screen.getByLabelText('Ambil Foto');
    expect(camera).toHaveAttribute('capture', 'environment');
    expect(camera).toHaveAttribute('accept', 'image/*');
    const gallery = screen.getByLabelText('Pilih dari Galeri');
    expect(gallery).not.toHaveAttribute('capture');
    expect(gallery).toHaveAttribute('multiple');
  });

  it('hanya mengolah foto yang akan ditolak server, dan melewati yang tidak terbaca', async () => {
    const limit = 10 * 1024 * 1024;
    toReportPhoto.mockImplementation(async (file) => {
      if (file.name === 'rusak.heic') throw new Error('Foto rusak.heic tidak dapat dibaca. Pilih foto lain.');
      return file.type ? photo(`kecil-${file.name}`) : file;
    });
    fireEvent.change(screen.getByLabelText('Pilih dari Galeri'), { target: { files: [photo('pas.jpg', 'image/jpeg', limit), photo('besar.jpg', 'image/jpeg', limit + 1), photo('rusak.heic', 'image/heic'), photo('tanpa-jenis', '')] } });

    expect(await screen.findByText('kecil-besar.jpg')).toBeInTheDocument();
    expect(screen.getByText('pas.jpg')).toBeInTheDocument();
    expect(screen.queryByText(/rusak|tanpa-jenis/)).not.toBeInTheDocument();
    expect(toReportPhoto).toHaveBeenCalledTimes(3);
    expect(showToast).toHaveBeenCalledWith('Foto rusak.heic tidak dapat dibaca. Pilih foto lain.');
    expect(showToast).toHaveBeenCalledWith('Foto tanpa-jenis tidak dapat dipakai. Pilih foto lain.');

    fireEvent.change(screen.getByLabelText('Ambil Foto'), { target: { files: [photo('kamera.jpg')] } });
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Hapus' })).toHaveLength(3));
  });
});
