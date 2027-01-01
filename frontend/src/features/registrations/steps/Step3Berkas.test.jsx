import React, { useState } from 'react';
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Step3Berkas } from './Step3Berkas';
import { fileApi } from '@/api/file.api';

const makePdfFile = (name, prefix = '') =>
  new File([`${prefix}%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF`], name, {
    type: 'application/pdf',
  });

const makePngFile = (name) =>
  new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13])], name, {
    type: 'image/png',
  });

const makeJpegFile = (name, declaredMime = 'image/jpeg') =>
  new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0xff, 0xd9])], name, {
    type: declaredMime,
  });

function Step3StatefulHarness() {
  const [suratPermohonanFile, setSuratPermohonanFile] = useState(null);
  const [suratPermohonanFileId, setSuratPermohonanFileId] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [coverFileId, setCoverFileId] = useState(null);
  const [contohHalamanFile, setContohHalamanFile] = useState(null);
  const [contohHalamanFileId, setContohHalamanFileId] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  return (
    <Step3Berkas
      kategoriPendaftaran="Mushaf Baru"
      isDigital={false}
      suratPermohonanFile={suratPermohonanFile}
      setSuratPermohonanFile={setSuratPermohonanFile}
      suratPermohonanFileId={suratPermohonanFileId}
      setSuratPermohonanFileId={setSuratPermohonanFileId}
      coverFile={coverFile}
      setCoverFile={setCoverFile}
      coverFileId={coverFileId}
      setCoverFileId={setCoverFileId}
      contohHalamanFile={contohHalamanFile}
      setContohHalamanFile={setContohHalamanFile}
      contohHalamanFileId={contohHalamanFileId}
      setContohHalamanFileId={setContohHalamanFileId}
      fieldErrors={fieldErrors}
      setFieldError={(k, msg) => setFieldErrors((prev) => ({ ...prev, [k]: msg }))}
      clearFieldError={(k) =>
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next[k];
          return next;
        })
      }
    />
  );
}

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
    expect(fileApi.viewPrivateFile).toHaveBeenCalledWith('file-surat', expect.objectContaining({ file_name: 'surat.pdf' }));
  });
});

describe('Step3Berkas poin 4 tautan naskah', () => {
  const base = {
    kategoriPendaftaran: 'Mushaf Baru',
    setSuratPermohonanFile: vi.fn(), setSuratPermohonanFileId: vi.fn(),
    setCoverFile: vi.fn(), setCoverFileId: vi.fn(),
    setContohHalamanFile: vi.fn(), setContohHalamanFileId: vi.fn(),
  };

  it('Audio/Visual menampilkan input tautan tanpa opsi APK', () => {
    render(<Step3Berkas {...base} isDigital={false} isAudioVisual />);
    expect(screen.getByText(/4\. Tautan Naskah Audio\/Visual/)).toBeInTheDocument();
    expect(document.getElementById('apk-download-url')).toBeInTheDocument();
    expect(document.getElementById('file-apk')).not.toBeInTheDocument();
  });

  it('Digital menampilkan input tautan tanpa opsi upload APK; naskah cetak tidak menampilkan poin 4', () => {
    const { unmount } = render(<Step3Berkas {...base} isDigital isAudioVisual={false} />);
    expect(document.getElementById('file-apk')).not.toBeInTheDocument();
    expect(document.getElementById('apk-download-url')).toBeInTheDocument();
    unmount();
    render(<Step3Berkas {...base} isDigital={false} isAudioVisual={false} />);
    expect(document.getElementById('apk-download-url')).not.toBeInTheDocument();
  });
});

describe('Step3Berkas magic-bytes validation', () => {
  it('menerima PDF normal, PDF dengan BOM/whitespace, PNG/JPEG normal, serta JPEG berekstensi .png di Cover', async () => {
    render(<Step3StatefulHarness />);

    fireEvent.change(document.getElementById('file-surat-permohonan'), {
      target: { files: [makePdfFile('surat_bom.pdf', '\uFEFF  \n')] },
    });
    fireEvent.change(document.getElementById('file-cover'), {
      target: { files: [makeJpegFile('cover_desain.png', 'image/png')] },
    });
    fireEvent.change(document.getElementById('file-contoh-halaman'), {
      target: { files: [makePdfFile('contoh_halaman.pdf')] },
    });

    await waitFor(() => {
      expect(screen.getAllByText('Valid')).toHaveLength(3);
    });

    fireEvent.click(screen.getAllByTitle('Hapus berkas')[1]);
    fireEvent.change(document.getElementById('file-cover'), {
      target: { files: [makePngFile('cover_asli.png')] },
    });

    await waitFor(() => {
      expect(screen.getAllByText('Valid')).toHaveLength(3);
    });
  });

  it('menolak file teks/HTML/EXE palsu atau gambar yang di-rename ke .pdf langsung di Langkah 3 tanpa badge Valid', async () => {
    render(<Step3StatefulHarness />);

    // File HTML di-rename ke .pdf
    fireEvent.change(document.getElementById('file-surat-permohonan'), {
      target: { files: [new File(['<html>palsu</html>'], 'surat_palsu.pdf', { type: 'application/pdf' })] },
    });
    // File executable di-rename ke .png
    fireEvent.change(document.getElementById('file-cover'), {
      target: { files: [new File(['MZ\x90\x00exe'], 'trojan_cover.png', { type: 'image/png' })] },
    });
    // Gambar PNG valid di-rename ke .pdf
    fireEvent.change(document.getElementById('file-contoh-halaman'), {
      target: { files: [new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'gambar_jadi.pdf', { type: 'application/pdf' })] },
    });

    await waitFor(() => {
      expect(screen.getByText(/surat_palsu\.pdf/)).toBeInTheDocument();
      expect(screen.getByText(/trojan_cover\.png/)).toBeInTheDocument();
      expect(screen.getByText(/gambar_jadi\.pdf/)).toBeInTheDocument();
    });
    expect(screen.queryByText('Valid')).not.toBeInTheDocument();
  });
});

function TashihInternalHarness({ kategori }) {
  const [sudah, setSudah] = useState(false);
  const [file, setFile] = useState(null);
  const [fileId, setFileId] = useState(null);
  return (
    <>
      <Step3Berkas
        kategoriPendaftaran={kategori}
        isDigital={false}
        sudahTashihInternal={sudah}
        setSudahTashihInternal={setSudah}
        buktiTashihInternalFile={file}
        setBuktiTashihInternalFile={setFile}
        buktiTashihInternalFileId={fileId}
        setBuktiTashihInternalFileId={setFileId}
        setFieldError={vi.fn()}
        clearFieldError={vi.fn()}
      />
      <output data-testid="tashih-file">{file?.name || ''}</output>
    </>
  );
}

describe('Step3Berkas tashih internal (opsional, semua kategori)', () => {
  it.each(['Mushaf Baru', 'Perpanjangan Tanda Tashih', 'Mushaf Luar Negeri'])('tampil untuk kategori %s; unggah PDF hanya muncul bila "Ya"', (kategori) => {
    render(<TashihInternalHarness kategori={kategori} />);
    expect(screen.getByText('Apakah naskah sudah ditashih internal?')).toBeInTheDocument();
    expect(screen.queryByLabelText(/Bukti Tashih Internal/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Ya, sudah'));
    expect(screen.getByLabelText(/Bukti Tashih Internal/)).toBeInTheDocument();
  });

  it('menerima PDF, dan memilih "Belum" menghapus bukti yang sudah dipilih', async () => {
    render(<TashihInternalHarness kategori="Mushaf Baru" />);
    fireEvent.click(screen.getByLabelText('Ya, sudah'));
    fireEvent.change(screen.getByLabelText(/Bukti Tashih Internal/), { target: { files: [makePdfFile('tashih-internal.pdf')] } });
    await waitFor(() => expect(screen.getByTestId('tashih-file')).toHaveTextContent('tashih-internal.pdf'));
    fireEvent.click(screen.getByLabelText('Belum'));
    expect(screen.getByTestId('tashih-file')).toHaveTextContent('');
    expect(screen.queryByLabelText(/Bukti Tashih Internal/)).not.toBeInTheDocument();
  });
});
