import { describe, it, expect, vi, afterEach } from 'vitest';
import { fileApi } from './file.api';
describe('Publisher private file API', () => {
  afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
  it('uploads binary bytes using the authenticated session', async () => {
    localStorage.setItem('lpmq_token', 'session-token');
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { id: 'file1' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const file = new File(['pdf'], 'sample.pdf', { type: 'application/pdf' });
    expect(await fileApi.upload(file)).toEqual({ id: 'file1' });
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining('/uploads'), expect.objectContaining({ headers: { 'Content-Type': 'application/pdf', 'X-File-Name': 'sample.pdf', Authorization: 'Bearer session-token' }, body: file }));
  });
  it('mengunggah ulang otomatis bila koneksi sempat putus, lalu berhasil', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'file2' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const pending = fileApi.upload(new File(['jpg'], 'IMG_2568.JPG', { type: 'image/jpeg' }));
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ id: 'file2' });
    expect(fetch).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
  it('setelah semua percobaan ulang gagal, menampilkan pesan yang menyebut berkas dan ukurannya', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetch);
    const file = new File([new Uint8Array(3 * 1024 * 1024)], 'IMG_2568.JPG', { type: 'image/jpeg' });
    const pending = fileApi.upload(file).catch((reason) => reason);
    await vi.runAllTimersAsync();
    const error = await pending;
    expect(fetch).toHaveBeenCalledTimes(3); // 1 kali + 2 kali ulang
    expect(error.message).toMatch(/Berkas "IMG_2568\.JPG" \(3\.0 MB\) gagal diunggah/);
    expect(error.message).not.toMatch(/Failed to fetch/);
    expect(error.network).toBe(true);
    vi.useRealTimers();
  });
  it('tidak mengulang unggahan yang dijawab server (mis. 413)', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Berkas terlalu besar.' }), { status: 413 }));
    vi.stubGlobal('fetch', fetch);
    await expect(fileApi.upload(new File(['x'], 'a.pdf', { type: 'application/pdf' }))).rejects.toThrow('Berkas terlalu besar.');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('preserves a permission error without initiating a download', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Akses ditolak' }), { status: 403 })));
    await expect(fileApi.downloadDocument('other-publisher')).rejects.toThrow('Akses ditolak');
  });
  it('refuses a success response that is not an official PDF', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })));
    await expect(fileApi.downloadDocument('doc1')).rejects.toThrow('PDF resmi');
  });
});
