import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient, isNetworkError } from './client';
import { subscribeToasts } from '@/components/ui/toast';

afterEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const reply = (status, data, contentType = 'application/json') => ({
  ok: status >= 200 && status < 300, status,
  headers: { get: () => contentType }, json: async () => data, text: async () => data,
});

describe('pesan kesalahan API', () => {
  it('menampilkan detail validasi pada formulir yang hanya membaca error.message', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(400, { message: 'Validasi input gagal', errors: [{ field: 'notes', message: 'Catatan wajib diisi.' }] })));
    await expect(apiClient('/test')).rejects.toMatchObject({ status: 400, message: 'Periksa isian Anda: Catatan wajib diisi.' });
  });
  it('mempertahankan petunjuk backend tanpa mengulang detail', async () => {
    const message = 'Periksa isian Anda: Catatan wajib diisi.';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(400, { message, errors: [{ message: 'Catatan wajib diisi.' }] })));
    await expect(apiClient('/test')).rejects.toMatchObject({ message });
  });
  it('menjelaskan gangguan koneksi tanpa menampilkan Failed to fetch', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiClient('/test')).rejects.toMatchObject({ status: 0, message: expect.stringContaining('Periksa koneksi internet') });
  });
  it('kegagalan koneksi ditandai network agar pemanggil bisa membedakannya dari jawaban server', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    const error = await apiClient('/test').catch((reason) => reason);
    expect(isNetworkError(error)).toBe(true);
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(500, { message: 'Galat server' })));
    expect(isNetworkError(await apiClient('/test').catch((reason) => reason))).toBe(false);
  });
  it('retryDelays mengirim ulang hanya saat koneksi putus, bukan saat server menjawab', async () => {
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockResolvedValueOnce(reply(200, { data: 'ok' }));
    vi.stubGlobal('fetch', fetch);
    await expect(apiClient('/test', { method: 'PUT', body: { a: 1 }, retryDelays: [0, 0] })).resolves.toEqual({ data: 'ok' });
    expect(fetch).toHaveBeenCalledTimes(2);

    const rejected = vi.fn().mockResolvedValue(reply(400, { message: 'Data salah' }));
    vi.stubGlobal('fetch', rejected);
    await expect(apiClient('/test', { method: 'PUT', body: { a: 1 }, retryDelays: [0, 0] })).rejects.toMatchObject({ status: 400 });
    expect(rejected).toHaveBeenCalledTimes(1);

    const down = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', down);
    await expect(apiClient('/test', { method: 'PUT', body: { a: 1 }, retryDelays: [0, 0] })).rejects.toMatchObject({ status: 0 });
    expect(down).toHaveBeenCalledTimes(3);
  });
  it('tanpa retryDelays permintaan tidak dikirim ulang (mis. submit)', async () => {
    const fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetch);
    await apiClient('/test', { method: 'POST' }).catch(() => {});
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('menggunakan pesan layanan untuk halaman error HTML dari proxy', async () => {
    const received = [];
    const unsubscribe = subscribeToasts(toast => received.push(toast.message));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(503, '<html>internal proxy configuration</html>', 'text/html')));
    await expect(apiClient('/test')).rejects.toMatchObject({ status: 503, message: 'Layanan sedang sibuk atau belum tersedia. Coba lagi beberapa saat kemudian.' });
    expect(received).toContain('Layanan sedang sibuk atau belum tersedia. Coba lagi beberapa saat kemudian.');
    unsubscribe();
  });
  it('membedakan respons JSON rusak dari putus koneksi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ...reply(200), json: async () => { throw new SyntaxError('Unexpected token'); } }));
    await expect(apiClient('/test')).rejects.toMatchObject({ status: 200, message: expect.stringContaining('Jawaban server tidak dapat dibaca') });
  });
  it('tidak menampilkan floating toast untuk 401 pada /auth/login agar terhindar dari double alert', async () => {
    const received = [];
    const unsubscribe = subscribeToasts(toast => received.push(toast.message));
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(reply(401, { message: 'Email atau password tidak sesuai.' })));
    await expect(apiClient('/auth/login', { body: { email: 'test@example.com', password: 'wrong' } })).rejects.toMatchObject({
      status: 401,
      message: 'Email atau password tidak sesuai.',
    });
    expect(received).toEqual([]);
    unsubscribe();

  });
});
