import { beforeEach, expect, it, vi } from 'vitest';

const ID = 'G-UJI123';
const scripts = () => document.head.querySelectorAll('script[src*="googletagmanager"]');

const load = async (id) => {
  vi.resetModules();
  vi.stubEnv('VITE_GA_MEASUREMENT_ID', id);
  return import('./analytics');
};

beforeEach(() => {
  localStorage.clear();
  document.head.innerHTML = '';
  delete window.gtag;
  delete window.dataLayer;
});

it('tidak memuat pelacak tanpa ID atau tanpa persetujuan', async () => {
  let analytics = await load('');
  analytics.setConsent('granted');
  analytics.trackPage('/', true);
  expect(scripts()).toHaveLength(0);

  localStorage.clear();
  analytics = await load(ID);
  analytics.trackPage('/', true);
  analytics.setConsent('denied');
  analytics.trackPage('/', true);
  expect(scripts()).toHaveLength(0);
});

it('hanya mencatat halaman publik setelah pengguna setuju', async () => {
  const analytics = await load(ID);
  analytics.setConsent('granted');
  analytics.trackPage('/faq', true);
  analytics.trackPage('/surat/token-rahasia', false);
  expect(scripts()).toHaveLength(1);
  expect(window[`ga-disable-${ID}`]).toBe(true);
  expect(JSON.stringify(window.dataLayer.map((entry) => [...entry]))).not.toContain('token-rahasia');
  expect(window.dataLayer.at(-1)[2].page_location).toBe(`${window.location.origin}/faq`);
});
