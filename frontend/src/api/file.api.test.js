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
  it('mencoba ulang otomatis saat koneksi putus sesaat (Failed to fetch), lalu berhasil', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('', { status: 502 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { id: 'file2' } }), { status: 201 }));
    vi.stubGlobal('fetch', fetch);
    const result = fileApi.upload(new File(['jpg'], 'cover.jpeg', { type: 'image/jpeg' }));
    await vi.runAllTimersAsync();
    expect(await result).toEqual({ id: 'file2' });
    expect(fetch).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });
  it('setelah 3 kali koneksi putus memberi pesan yang jelas, bukan "Failed to fetch"', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const result = fileApi.upload(new File(['jpg'], 'cover.jpeg', { type: 'image/jpeg' }));
    const assertion = expect(result).rejects.toThrow(/Koneksi ke server terputus/);
    await vi.runAllTimersAsync();
    await assertion;
    vi.useRealTimers();
  });
  it('tidak mengulang penolakan validasi (400)', async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ message: 'Melebihi 2 MB' }), { status: 400 }));
    vi.stubGlobal('fetch', fetch);
    await expect(fileApi.upload(new File(['jpg'], 'cover.jpeg', { type: 'image/jpeg' }))).rejects.toThrow('Melebihi 2 MB');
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
