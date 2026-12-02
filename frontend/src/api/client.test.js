import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from './client';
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

  it('mengembalikan Blob ekspor dan mempertahankan autentikasi serta peran aktif', async () => {
    localStorage.setItem('lpmq_token', 'report-session');
    localStorage.setItem('lpmq_active_role', 'ADMIN_INTERNAL');
    const blob = new Blob(['pdf-data'], { type: 'application/pdf' });
    const fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: { get: (name) => (name === 'content-type' ? 'application/pdf' : null) },
      blob: async () => blob,
    });
    vi.stubGlobal('fetch', fetch);

    await expect(apiClient('/reports/sample/export?format=pdf', {
      responseType: 'blob',
      silent: true,
      headers: { Accept: 'application/pdf' },
    })).resolves.toBe(blob);

    expect(fetch).toHaveBeenCalledWith(
      `${import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1'}/reports/sample/export?format=pdf`,
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: 'application/pdf',
          Authorization: 'Bearer report-session',
          'X-Active-Role': 'ADMIN_INTERNAL',
        }),
      })
    );
  });
});
