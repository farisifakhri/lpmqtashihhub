import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileApi } from '@/api/file.api';
import { openProtectedPdf } from '@/api/master-request.api';
import { paymentApi } from '@/api/payment.api';
import { isAllowedServiceDocumentFile } from '@/features/information/service-document.constants';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const reply = (type) => vi.fn().mockImplementation(async () => new Response('isi', { headers: { 'Content-Type': type } }));

describe('membuka dan mengunduh berkas', () => {
  let tab;
  let downloads;
  beforeEach(() => {
    tab = { location: { href: '' }, opener: window, close: vi.fn() };
    downloads = [];
    vi.useFakeTimers();
    vi.spyOn(window, 'open').mockImplementation(() => tab);
    URL.createObjectURL = vi.fn(() => 'blob:berkas');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { downloads.push(this.download); });
  });
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('PDF tampil di tab baru yang dibuka sebelum berkas dimuat', async () => {
    vi.stubGlobal('fetch', reply('application/pdf'));
    const opening = openProtectedPdf('/surat');
    expect(window.open).toHaveBeenCalledOnce();
    await opening;
    expect(tab.location.href).toBe('blob:berkas');
    expect(tab.opener).toBeNull();
    expect(downloads).toEqual([]);
  });

  it('jaringan gagal atau ditolak server: tab kosong ditutup dan pesannya jelas', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(openProtectedPdf('/surat')).rejects.toThrow('Tidak dapat menghubungi server');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 502 })));
    await expect(openProtectedPdf('/surat')).rejects.toThrow('Dokumen belum dapat dibuka.');
    expect(tab.close).toHaveBeenCalledTimes(2);
  });

  it('popup diblokir: berkas diunduh, halaman aplikasi tidak ditimpa', async () => {
    tab = null;
    const before = window.location.href;
    vi.stubGlobal('fetch', reply('application/pdf'));
    await openProtectedPdf('/surat');
    expect(downloads).toEqual(['dokumen.pdf']);
    expect(window.location.href).toBe(before);
  });

  it('materi Word langsung diunduh dengan nama aslinya, tanpa tab kosong', async () => {
    vi.stubGlobal('fetch', reply(DOCX));
    await fileApi.viewPrivateFile('m1', { file_name: 'Materi Pembinaan.docx', mime_type: DOCX });
    expect(window.open).not.toHaveBeenCalled();
    expect(downloads).toEqual(['Materi Pembinaan.docx']);
  });

  it('jenis yang belum diketahui: tab ditutup dan berkas diunduh dengan ekstensi yang benar', async () => {
    vi.stubGlobal('fetch', reply(DOCX));
    await fileApi.viewPrivateFile('m1');
    expect(tab.close).toHaveBeenCalledOnce();
    expect(downloads).toEqual(['dokumen.docx']);
  });

  it('alamat unduhan tidak dicabut saat itu juga', async () => {
    vi.stubGlobal('fetch', reply('image/png'));
    await fileApi.downloadPrivateFile('c1', 'Sampul.pdf');
    expect(downloads).toEqual(['Sampul.png']);
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:berkas');
  });

  it('unggah bukti bayar: galat HTML dari Nginx menjadi pesan, bukan SyntaxError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>413</html>', { status: 413 })));
    await expect(paymentApi.uploadReceipt(new File(['x'], 'bukti.pdf', { type: 'application/pdf' }))).rejects.toThrow('HTTP 413');
  });
});

it('DOCX yang dilaporkan browser sebagai ZIP diterima; ekstensi lain ditolak', () => {
  for (const type of ['', 'application/zip', 'application/x-zip-compressed', DOCX]) {
    expect(isAllowedServiceDocumentFile({ name: 'Panduan.DOCX', type })).toBe(true);
  }
  expect(isAllowedServiceDocumentFile({ name: 'arsip.zip', type: 'application/zip' })).toBe(false);
  expect(isAllowedServiceDocumentFile(null)).toBe(false);
});
