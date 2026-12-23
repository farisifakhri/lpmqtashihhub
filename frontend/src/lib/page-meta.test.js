import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { applyPageMeta, findPageMeta, PUBLIC_PAGES, SITE_URL } from './page-meta';

const read = (file) => readFileSync(path.resolve(import.meta.dirname, file), 'utf8');
const head = (selector, attribute) => document.head.querySelector(selector)?.getAttribute(attribute);

describe('page-meta', () => {
  beforeEach(() => { document.head.innerHTML = ''; });

  it('judul dan deskripsi setiap halaman publik unik', () => {
    const pages = Object.values(PUBLIC_PAGES);
    expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(pages.length);
  });

  it('setiap halaman publik terdaftar di router dan sitemap', () => {
    const router = read('../app/router.jsx');
    const sitemap = [...read('../../public/sitemap.xml').matchAll(/<loc>(.+?)<\/loc>/g)].map((match) => match[1]);
    expect(Object.keys(PUBLIC_PAGES).filter((page) => !router.includes(`path: '${page}'`))).toEqual([]);
    expect(sitemap.sort()).toEqual(Object.keys(PUBLIC_PAGES).map((page) => SITE_URL + page).sort());
  });

  it('memasang judul, deskripsi, dan alamat kanonik', () => {
    applyPageMeta('/FAQ/');
    expect(document.title).toBe('Pertanyaan yang Sering Diajukan (FAQ) | LPMQ Kemenag RI');
    expect(head('link[rel="canonical"]', 'href')).toBe(`${SITE_URL}/faq`);
    applyPageMeta('/landing');
    expect(head('link[rel="canonical"]', 'href')).toBe(`${SITE_URL}/`);
    expect(head('meta[name="robots"]', 'content')).toBe('index, follow');
    expect(document.head.querySelectorAll('meta[name="description"]')).toHaveLength(1);
  });

  it.each(['/internal', '/publisher/billing', '/surat/token-rahasia', '/reset-password', '/verify-documents/x', '/faq/ngawur', '/constructor'])(
    'menyembunyikan %s dari mesin pencari',
    (pathname) => {
      applyPageMeta('/faq');
      applyPageMeta(pathname);
      expect(findPageMeta(pathname)).toBeNull();
      expect(head('meta[name="robots"]', 'content')).toBe('noindex, nofollow');
      expect(document.head.querySelector('link[rel="canonical"]')).toBeNull();
    },
  );

  it('halaman rincian panduan tetap dapat diindeks', () => {
    expect(findPageMeta('/informasi/siaran-pers/12').path).toBe('/informasi/siaran-pers/12');
  });
});
