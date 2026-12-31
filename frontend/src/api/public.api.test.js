import { expect, it, vi } from 'vitest';
import apiClient from './client';
import { publicApi } from './public.api';

vi.mock('./client', () => ({ default: vi.fn(), ApiError: class extends Error {} }));

it('menyusun kembali PDF biner dari JSON base64 tanpa mengubah isinya', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: { pdf_base64: 'JVBERgD/gA==' } }))));
  const blob = await publicApi.getOriginalSttFile('abc');
  vi.unstubAllGlobals();
  expect(blob.type).toBe('application/pdf');
  const bytes = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve([...new Uint8Array(reader.result)]);
    reader.readAsArrayBuffer(blob);
  });
  expect(bytes).toEqual([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0x80]);
});

it('menawarkan gambar slide dalam empat lebar dan tetap menyediakan gambar asli', async () => {
  apiClient.mockResolvedValue({ success: true, data: [{ id: 'a', updated_at: '2026-12-30T07:37:21.857Z', alt_text: 'Layanan' }] });

  const { data: [slide] } = await publicApi.getLandingPageSlides();

  expect(slide.src).toMatch(/\/landing-page-slides\/a\/image\?v=2026-12-30T07%3A37%3A21\.857Z$/);
  expect(slide.srcSet.split(', ')).toEqual([800, 1400, 2000, 2800].map((width) => `${slide.src}&w=${width} ${width}w`));
});
