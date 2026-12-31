import { expect, it, vi } from 'vitest';
import apiClient from './client';
import { publicApi } from './public.api';

vi.mock('./client', () => ({ default: vi.fn(), ApiError: class extends Error {} }));

it('menawarkan gambar slide dalam empat lebar dan tetap menyediakan gambar asli', async () => {
  apiClient.mockResolvedValue({ success: true, data: [{ id: 'a', updated_at: '2026-12-30T07:37:21.857Z', alt_text: 'Layanan' }] });

  const { data: [slide] } = await publicApi.getLandingPageSlides();

  expect(slide.src).toMatch(/\/landing-page-slides\/a\/image\?v=2026-12-30T07%3A37%3A21\.857Z$/);
  expect(slide.srcSet.split(', ')).toEqual([800, 1400, 2000, 2800].map((width) => `${slide.src}&w=${width} ${width}w`));
});
