import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PublicLetterPage from './PublicLetterPage';

const extractPdfLines = vi.fn();
const comparePdfVisual = vi.fn();
const renderPdfPreview = vi.fn();
vi.mock('@/lib/pdf-qr', () => ({
  extractPdfLines: (...args) => extractPdfLines(...args),
  comparePdfVisual: (...args) => comparePdfVisual(...args),
  renderPdfPreview: (...args) => renderPdfPreview(...args),
}));

const show = () => render(
  <MemoryRouter initialEntries={['/surat/bast.h1.sig']}>
    <Routes><Route path="/surat/:token" element={<PublicLetterPage />} /></Routes>
  </MemoryRouter>,
);

const pdfResponse = () => new Response(JSON.stringify({ success: true, data: { file_base64: btoa('%PDF-asli'), mime_type: 'application/pdf', filename: 'BAST-1.pdf' } }), {
  headers: { 'Content-Type': 'application/json' },
});

const uploadPdf = async (name = 'bast-diedit.pdf') => {
  const file = new File(['%PDF-edit'], name, { type: 'application/pdf' });
  fireEvent.change(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan'), { target: { files: [file] } });
};

const visual = (overrides = {}) => ({
  pages: [{ uploaded: 'data:image/png;base64,UP', original: 'data:image/png;base64,OR', changed: false }],
  visualRatio: 0,
  pageCountDiffers: false,
  ...overrides,
});

// jsdom belum menyediakan Blob#arrayBuffer (peramban sudah).
if (!Blob.prototype.arrayBuffer) {
  Blob.prototype.arrayBuffer = function arrayBuffer() {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsArrayBuffer(this);
    });
  };
}

describe('PublicLetterPage (tujuan QR surat)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:surat');
    URL.revokeObjectURL = vi.fn();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('menampilkan surat asli dari tautan QR sebagai gambar halaman', async () => {
    const fetchMock = vi.fn().mockResolvedValue(pdfResponse());
    vi.stubGlobal('fetch', fetchMock);
    renderPdfPreview.mockResolvedValue(['data:image/png;base64,SURAT']);
    show();
    expect(await screen.findByAltText('Surat asli dari sistem LPMQ, halaman 1')).toHaveAttribute('src', 'data:image/png;base64,SURAT');
    expect(screen.getByRole('link', { name: /Unduh/ })).toHaveAttribute('download', 'BAST-1.pdf');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(/\/public\/surat\/bast\.h1\.sig$/), expect.anything());
  });

  it('jatuh ke iframe bila halaman PDF gagal dirender menjadi gambar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pdfResponse()));
    renderPdfPreview.mockRejectedValue(new Error('canvas tidak tersedia'));
    show();
    expect(await screen.findByTitle('Surat asli dari sistem LPMQ')).toHaveAttribute('src', 'blob:surat');
  });

  it('menolak kode QR yang tidak sah dan tidak menawarkan pembandingan', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Surat tidak ditemukan atau kode QR tidak sah.' }), { status: 404 })));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('kode QR tidak sah');
    expect(screen.queryByLabelText('Unggah PDF surat untuk dibandingkan')).not.toBeInTheDocument();
  });

  it('menunjukkan bagian yang diubah pada surat yang diunggah', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pdfResponse()));
    extractPdfLines
      .mockResolvedValueOnce(['BERITA ACARA SERAH TERIMA', 'Jumlah: 30 Jilid'])
      .mockResolvedValueOnce(['BERITA ACARA SERAH TERIMA', 'Jumlah: 3 Jilid']);
    comparePdfVisual.mockResolvedValue(visual({ visualRatio: 0.01 }));
    show();
    await uploadPdf();
    expect(await screen.findByRole('heading', { name: /Berkas BERBEDA dari surat asli/i })).toHaveFocus();
    expect(screen.getByText('Jumlah: 30 Jilid')).toBeInTheDocument();
    expect(screen.getByText('Jumlah: 3 Jilid')).toBeInTheDocument();
    expect(screen.getByAltText(/Berkas Anda \(area berbeda ditandai merah\), halaman 1/)).toHaveAttribute('src', 'data:image/png;base64,UP');
    expect(screen.getByAltText('Surat asli dari sistem, halaman 1')).toHaveAttribute('src', 'data:image/png;base64,OR');
  });

  it('menyatakan sama bila teks dan tampilan identik', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pdfResponse()));
    extractPdfLines.mockResolvedValue(['BERITA ACARA SERAH TERIMA', 'Jumlah: 30 Jilid']);
    comparePdfVisual.mockResolvedValue(visual());
    show();
    await uploadPdf('bast.pdf');
    expect(await screen.findByRole('heading', { name: /Sama dengan surat asli/i })).toBeInTheDocument();
    expect(screen.queryByText(/bagian teks berbeda/i)).not.toBeInTheDocument();
  });

  it('menolak unggahan bukan PDF', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(pdfResponse()));
    show();
    fireEvent.change(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan'), {
      target: { files: [new File(['x'], 'foto.png', { type: 'image/png' })] },
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Pilih berkas PDF');
    expect(extractPdfLines).not.toHaveBeenCalled();
  });
});
