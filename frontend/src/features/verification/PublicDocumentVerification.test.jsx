import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { PublicDocumentVerification } from './PublicDocumentVerification';
import { publicApi } from '@/api/public.api';

const renderPdfPreview = vi.fn();
const readLabelPages = vi.fn();
vi.mock('@/lib/pdf-qr', () => ({ renderPdfPreview: (...args) => renderPdfPreview(...args), readLabelPages: (...args) => readLabelPages(...args) }));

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
const sttPdf = () => new Response('%PDF-stt', {
  headers: {
    'Content-Type': 'application/pdf',
    'Content-Disposition': 'inline; filename="STT_LPMQ_2026_6C3E0E.pdf"',
  },
});

describe('PublicDocumentVerification (tujuan QR STT)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    URL.createObjectURL = vi.fn(() => 'blob:stt');
    URL.revokeObjectURL = vi.fn();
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

  it('menampilkan STT asli langsung di halaman sebagai gambar (tidak putih di ponsel)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(sttPdf());
    vi.stubGlobal('fetch', fetchMock);
    renderPdfPreview.mockResolvedValue(['data:image/png;base64,STT']);
    const open = vi.spyOn(window, 'open');
    show();
    expect(await screen.findByAltText('STT asli dari arsip LPMQ, halaman 1')).toHaveAttribute('src', 'data:image/png;base64,STT');
    expect(fetchMock).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`/public/verify-document/${TOKEN}/file$`)));
    expect(screen.getByRole('link', { name: /Unduh/ })).toHaveAttribute('download', 'STT_LPMQ_2026_6C3E0E.pdf');
    expect(screen.getByLabelText('Unggah PDF surat untuk dibandingkan')).toBeInTheDocument();
    expect(open).not.toHaveBeenCalled();
  });

  it('label tashih yang diunggah diperiksa sebagai label, bukan dibandingkan dengan surat', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    renderPdfPreview.mockResolvedValue(['data:image/png;base64,STT']);
    readLabelPages.mockResolvedValue([{ qr: `https://tashihv2.lpmqkemenag.id/verify-documents/${TOKEN}`, lines: ['STT/LPMQ/2026/6C3E0E'], image: 'data:image/png;base64,LABEL' }]);
    show();
    fireEvent.change(await screen.findByLabelText('Unggah PDF surat untuk dibandingkan'), { target: { files: [new File(['%PDF-label'], 'label.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Label cocok dengan STT ini')).toBeInTheDocument();
    expect(screen.queryByText(/BERBEDA dari surat asli/)).not.toBeInTheDocument();
  });

  it('jatuh ke iframe bila halaman PDF gagal dirender menjadi gambar', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(sttPdf()));
    renderPdfPreview.mockRejectedValue(new Error('canvas tidak tersedia'));
    show();
    expect(await screen.findByTitle('STT asli dari arsip LPMQ')).toHaveAttribute('src', 'blob:stt');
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
