import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Step3Berkas } from './Step3Berkas';
import { fileApi } from '@/api/file.api';

describe('Step3Berkas saved attachments', () => {
  it('shows saved file metadata and actions without populating native file inputs', async () => {
    vi.spyOn(fileApi, 'viewPrivateFile').mockResolvedValue('blob:preview');
    vi.spyOn(fileApi, 'downloadPrivateFile').mockResolvedValue();
    render(<Step3Berkas
      kategoriPendaftaran="Mushaf Baru"
      isDigital={false}
      suratPermohonanFileId="file-surat"
      coverFileId="file-cover"
      contohHalamanFileId="file-sample"
      setSuratPermohonanFile={vi.fn()} setSuratPermohonanFileId={vi.fn()}
      setCoverFile={vi.fn()} setCoverFileId={vi.fn()}
      setContohHalamanFile={vi.fn()} setContohHalamanFileId={vi.fn()}
      storedFiles={{
        SURAT_PERMOHONAN: { file_name: 'surat.pdf', mime_type: 'application/pdf', file_size: 2048 },
        COVER: { file_name: 'cover.png', mime_type: 'image/png', file_size: 1024 },
        SAMPLE_PAGE_1_5: { file_name: 'sampel.pdf', mime_type: 'application/pdf', file_size: 3072 },
      }}
    />);

    expect(screen.getByText(/surat\.pdf/)).toBeInTheDocument();
    expect(screen.getByText(/cover\.png/)).toBeInTheDocument();
    expect(screen.getByText(/sampel\.pdf/)).toBeInTheDocument();
    expect(screen.getAllByText(/^Dokumen sudah tersimpan/)).toHaveLength(3);
    fireEvent.click(screen.getAllByRole('button', { name: 'Lihat' })[0]);
    expect(fileApi.viewPrivateFile).toHaveBeenCalledWith('file-surat');
  });
});

describe('Step3Berkas menyalin isi berkas saat dipilih', () => {
  const renderWith = (setCoverFile, setFieldError = vi.fn()) => {
    render(<Step3Berkas
      kategoriPendaftaran="Mushaf Baru" isDigital={false} storedFiles={{}}
      setSuratPermohonanFile={vi.fn()} setSuratPermohonanFileId={vi.fn()}
      setCoverFile={setCoverFile} setCoverFileId={vi.fn()}
      setContohHalamanFile={vi.fn()} setContohHalamanFileId={vi.fn()}
      setFieldError={setFieldError} clearFieldError={vi.fn()}
    />);
    return setFieldError;
  };

  it('menyimpan salinan di memori agar unggahan nanti tidak bergantung pada berkas di disk', async () => {
    const setCoverFile = vi.fn();
    renderWith(setCoverFile);
    const picked = new File(['jpg-bytes'], 'IMG_2568.JPG', { type: 'image/jpeg' });
    picked.arrayBuffer = async () => new TextEncoder().encode('jpg-bytes').buffer; // jsdom belum menyediakannya
    fireEvent.change(document.getElementById('file-cover'), { target: { files: [picked] } });
    await waitFor(() => expect(setCoverFile).toHaveBeenCalled());
    const saved = setCoverFile.mock.calls.at(-1)[0];
    expect(saved).not.toBe(picked);
    expect(saved).toMatchObject({ name: 'IMG_2568.JPG', type: 'image/jpeg', size: picked.size });
  });

  it('menolak berkas yang tidak dapat dibaca dan meminta memilih ulang', async () => {
    const setCoverFile = vi.fn();
    const setFieldError = renderWith(setCoverFile);
    const picked = new File(['x'], 'IMG_2568.JPG', { type: 'image/jpeg' });
    picked.arrayBuffer = async () => { throw new DOMException('NotReadableError'); };
    fireEvent.change(document.getElementById('file-cover'), { target: { files: [picked] } });
    await waitFor(() => expect(setFieldError).toHaveBeenCalledWith('cover', expect.stringMatching(/tidak dapat dibaca/)));
    expect(setCoverFile).toHaveBeenLastCalledWith(null);
  });
});
