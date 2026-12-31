import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublicDocumentVerification } from './PublicDocumentVerification';
import { publicApi } from '@/api/public.api';

const readLabelPages = vi.fn();
const extractPdfLines = vi.fn();
const comparePdfVisual = vi.fn();
vi.mock('@/lib/pdf-qr', () => ({
  readLabelPages: (...args) => readLabelPages(...args),
  extractPdfLines: (...args) => extractPdfLines(...args),
  comparePdfVisual: (...args) => comparePdfVisual(...args),
}));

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

const TOKEN = 'fb52d39f-c2c6-4606-b8c3-e99ac785a214';
const show = () => render(
  <MemoryRouter initialEntries={[`/verify-documents/${TOKEN}`]}>
    <Routes><Route path="/verify-documents/:token" element={<PublicDocumentVerification />} /></Routes>
  </MemoryRouter>,
);
const sttPdf = () => new Response(JSON.stringify({ success: true, data: { file_base64: btoa('%PDF-stt'), mime_type: 'application/pdf' } }), {
  headers: { 'Content-Type': 'application/json' },
});

describe('PublicDocumentVerification (tujuan QR STT)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(publicApi, 'verifyDocument').mockResolvedValue({
      data: {
        document_type: 'SURAT_TANDA_TASHIH', document_no: 'STT/LPMQ/2026/6C3E0E', title: "Mushaf Al-qur'an",
        publisher_name: 'Afdhal final test', service_name: "Mushaf Al-Qur'an 30 Juz", status: 'ISSUED', is_valid: true,
        issued_at: '2026-11-27T12:13:46Z', valid_until: '2028-11-26T12:13:46Z', signatories: [{ name_position_snapshot: 'Budi (Pemaraf)' }], signed_by: 'Dr. H. Abdul Aziz Sidqi, M.Ag.', original_file_available: true,
      },
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('menyebut Kepala LPMQ sebagai penetap, bukan Pemaraf', async () => {
    show();
    expect(await screen.findByText('Dr. H. Abdul Aziz Sidqi, M.Ag.')).toBeInTheDocument();
    expect(screen.queryByText(/Pemaraf/)).not.toBeInTheDocument();
  });

  it('tidak menampilkan atau menawarkan unduhan STT asli, pembandingan tetap tersedia', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sttPdf());
    vi.stubGlobal('fetch', fetchMock);
    const { container } = show();
    expect(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/public/verify-document/${TOKEN}/file$`)), expect.anything());
    expect(screen.queryByRole('link', { name: /Buka|Unduh/ })).not.toBeInTheDocument();
    expect(container.querySelector('img, iframe, a[download]')).toBeNull();
  });

  it('hasil pembandingan menunjukkan bagian yang diubah tanpa menampilkan gambar STT asli', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    readLabelPages.mockResolvedValue(null);
    extractPdfLines.mockResolvedValueOnce(['Kode: I1AFIB1']).mockResolvedValueOnce(['Kode: PALSU']);
    comparePdfVisual.mockResolvedValue({ pages: [{ uploaded: 'data:image/png;base64,UP', original: 'data:image/png;base64,OR', changed: true }], visualRatio: 0.01, pageCountDiffers: false });
    const { container } = show();
    fireEvent.change(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan'), { target: { files: [new File(['%PDF-edit'], 'stt.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Berkas BERBEDA dari surat asli')).toBeInTheDocument();
    expect(screen.getByText('Kode: PALSU')).toBeInTheDocument();
    expect([...container.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(['data:image/png;base64,UP']);
    expect(screen.queryByText('Surat asli dari sistem')).not.toBeInTheDocument();
  });

  it('label tashih yang diunggah diperiksa sebagai label, bukan dibandingkan dengan surat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    readLabelPages.mockResolvedValue([{ qr: `https://tashihv2.lpmqkemenag.id/verify-documents/${TOKEN}`, lines: ['STT/LPMQ/2026/6C3E0E'], image: 'data:image/png;base64,LABEL' }]);
    show();
    fireEvent.change(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan'), { target: { files: [new File(['%PDF-label'], 'label.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Label cocok dengan STT ini')).toBeInTheDocument();
    expect(screen.queryByText(/BERBEDA dari surat asli/)).not.toBeInTheDocument();
  });

  it('menampilkan alasan bila berkas asli belum dibuka untuk publik', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Berkas asli STT ini belum dibuka untuk publik.' }), { status: 409 })));
    show();
    expect(await screen.findByRole('alert')).toHaveTextContent('belum dibuka untuk publik');
    expect(screen.getByText('MUSHAF TERDAFTAR')).toBeInTheDocument();
  });

  const showStatus = async (extra) => {
    const { data } = await publicApi.verifyDocument();
    publicApi.verifyDocument.mockResolvedValue({ data: { ...data, original_file_available: false, ...extra } });
    show();
  };

  it('STT berlaku: menampilkan cover dan kode agar pembeli mencocokkannya dengan mushaf', async () => {
    await showStatus({ cover_available: true, volumes: [{ kode: 'I1IA42026001', ukuran: 'A4' }] });
    expect(await screen.findByText(/Mushaf ini terdaftar\. Cocokkan cover dengan mushaf di tangan Anda\./)).toBeInTheDocument();
    const kartu = within(screen.getByText('MUSHAF TERDAFTAR').closest('section'));
    for (const isi of ["Mushaf Al-qur'an", 'Afdhal final test', 'A4', 'I1IA42026001']) expect(kartu.getByText(isi)).toBeInTheDocument();
    const cover = screen.getByAltText("Cover Mushaf Al-qur'an");
    expect(cover.getAttribute('src')).toMatch(new RegExp(`/public/verify-document/${TOKEN}/cover$`));
    // Format cover yang tidak didukung peramban (mis. TIFF): gambar disembunyikan dan ajakannya menyesuaikan.
    fireEvent.error(cover);
    expect(screen.queryByAltText("Cover Mushaf Al-qur'an")).not.toBeInTheDocument();
    expect(screen.getByText(/Cocokkan judul, penerbit, dan kode/)).toBeInTheDocument();
  });

  it('STT lewat 2 tahun: menyatakan telah ditashih, bukan tidak berlaku', async () => {
    await showStatus({ status: 'EXPIRED', is_valid: false });
    expect(await screen.findByText('TELAH DITASHIH')).toBeInTheDocument();
    expect(screen.getByText(/Izin cetaknya sudah berakhir\. Cetakan sebelum tanggal 26 November 2028 tetap sah\./)).toBeInTheDocument();
    expect(screen.queryByText(/TIDAK BERLAKU/)).not.toBeInTheDocument();
  });

  it('STT lama tanpa kode per ukuran: kartu memuat nomor STT seperti pada labelnya', async () => {
    await showStatus({});
    const kartu = within((await screen.findByText('MUSHAF TERDAFTAR')).closest('section'));
    expect(kartu.getByText('STT/LPMQ/2026/6C3E0E')).toBeInTheDocument();
  });

  it('dokumen selain STT tetap memakai pesan lama, tanpa kartu mushaf', async () => {
    await showStatus({ document_type: 'BERITA_ACARA_TASHIH' });
    expect(await screen.findByText('DOKUMEN RESMI TERCATAT & TERVERIFIKASI')).toBeInTheDocument();
    expect(screen.queryByText('MUSHAF TERDAFTAR')).not.toBeInTheDocument();
  });

  it('STT dicabut: tidak berlaku', async () => {
    await showStatus({ status: 'REVOKED', is_valid: false });
    expect(await screen.findByText('TIDAK BERLAKU (DICABUT)')).toBeInTheDocument();
    expect(screen.queryByText(/tetap sah/)).not.toBeInTheDocument();
  });
});
