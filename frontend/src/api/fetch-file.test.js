import { afterEach, expect, it, vi } from 'vitest';
import { fetchFile } from './fetch-file';

afterEach(() => vi.unstubAllGlobals());

it('meminta JSON dan mengembalikan berkas biner tanpa mengubah isinya', async () => {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { file_base64: 'JVBERgD/gA==', mime_type: 'application/pdf' } }), { headers: { 'Content-Type': 'application/json' } }));
  vi.stubGlobal('fetch', fetchMock);
  const response = await fetchFile('/x', { headers: { Authorization: 'Bearer t' } });
  expect(fetchMock).toHaveBeenCalledWith('/x', { headers: { Authorization: 'Bearer t', 'X-File-As-Json': '1' } });
  expect(response.headers.get('content-type')).toBe('application/pdf');
  expect([...new Uint8Array(await response.arrayBuffer())]).toEqual([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x80]);
});

it('meneruskan galat dan respons biner dari server lama apa adanya', async () => {
  const galat = new Response(JSON.stringify({ message: 'Ditolak' }), { status: 403, headers: { 'Content-Type': 'application/json' } });
  const biner = new Response('%PDF-', { headers: { 'Content-Type': 'application/pdf' } });
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(galat).mockResolvedValueOnce(biner));
  expect(await fetchFile('/x')).toBe(galat);
  expect(await fetchFile('/x')).toBe(biner);
});
