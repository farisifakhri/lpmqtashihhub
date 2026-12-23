import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (file) => readFileSync(path.resolve(import.meta.dirname, file), 'utf8');
const patterns = [...read('../../../scripts/nginx-spa-routes.conf').matchAll(/^location ~\* (\S+) \{/gm)]
  .map((match) => new RegExp(match[1], 'i'));
const routes = [...read('router.jsx').matchAll(/(?:path:\s*|supervisionRoute\()'([^'*]+)'/g)]
  .map((match) => `/${match[1].replace(/^\//, '')}`)
  .filter((route) => route !== '/404');
const isKnown = (url) => patterns.some((pattern) => pattern.test(url));

describe('nginx-spa-routes.conf', () => {
  it('mengenali semua rute di router.jsx', () => {
    expect(routes.length).toBeGreaterThan(80);
    expect(routes.filter((route) => !isKnown(route.replace(/:\w+/g, 'contoh-1')))).toEqual([]);
  });

  it.each(['/404', '/halaman-ngawur', '/login/ngawur', '/informasi', '/informasi/ngawur', '/loginx', '/internalx', '/api/v1/x', '/assets/x.js'])(
    'tidak mengenali %s',
    (url) => expect(isKnown(url)).toBe(false),
  );
});
