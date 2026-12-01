import React from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { landingPageSlideApi } from '@/api/landing-page-slide.api';
import { HeroSlideManagement } from './HeroSlideManagement';

describe('HeroSlideManagement', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(landingPageSlideApi, 'listAdmin').mockResolvedValue({ success: true, data: [] });
    vi.spyOn(landingPageSlideApi, 'create').mockResolvedValue({ success: true });
    vi.spyOn(landingPageSlideApi, 'update').mockResolvedValue({ success: true });
    vi.spyOn(landingPageSlideApi, 'delete').mockResolvedValue({ success: true });
    vi.spyOn(landingPageSlideApi, 'fetchImageBlobUrl').mockResolvedValue('blob:slide');
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:upload');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  });

  it('creates a WebP slide from the Beranda widget and marks it published', async () => {
    render(<HeroSlideManagement />);
    expect(await screen.findByText('Gambar bawaan')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Ganti gambar bawaan' }));
    fireEvent.change(screen.getByLabelText(/Teks alternatif gambar/), { target: { value: 'Banner layanan' } });
    fireEvent.change(screen.getByLabelText('Gambar WebP'), {
      target: { files: [new File(['image'], 'banner.webp', { type: 'image/webp' })] },
    });
    expect(screen.getByLabelText('Tampilkan di beranda publik')).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Slide' }));

    await waitFor(() => expect(landingPageSlideApi.create).toHaveBeenCalledTimes(1));
    const formData = landingPageSlideApi.create.mock.calls[0][0];
    expect(formData.get('file').name).toBe('banner.webp');
    expect(formData.get('alt_text')).toBe('Banner layanan');
    expect(formData.get('is_published')).toBe('true');
  });

  it('rejects a non-WebP image before sending it to the API', async () => {
    render(<HeroSlideManagement />);
    await screen.findByText('Gambar bawaan');
    fireEvent.click(screen.getByRole('button', { name: 'Tambah Slide' }));
    fireEvent.change(screen.getByLabelText(/Teks alternatif gambar/), { target: { value: 'Banner layanan' } });
    fireEvent.change(screen.getByLabelText('Gambar WebP'), {
      target: { files: [new File(['image'], 'banner.png', { type: 'image/png' })] },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Simpan Slide' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Gambar harus berformat WebP.');
    expect(landingPageSlideApi.create).not.toHaveBeenCalled();
  });
});
