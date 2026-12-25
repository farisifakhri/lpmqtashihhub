import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it, vi } from 'vitest';

const html = readFileSync(path.resolve(import.meta.dirname, '../../index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const redirectOf = (href) => {
  const { protocol, hostname } = new URL(href);
  const replace = vi.fn();
  new Function('location', script)({ href, protocol, hostname, replace });
  return replace.mock.calls[0]?.[0];
};

it('mengalihkan domain resmi dari HTTP ke HTTPS tanpa mengubah alamat', () => {
  expect(redirectOf('http://tashihv2.lpmqkemenag.id/cek-status?u=http://a#b')).toBe('https://tashihv2.lpmqkemenag.id/cek-status?u=http://a#b');
  expect(redirectOf('http://tashih.kemenag.go.id/')).toBe('https://tashih.kemenag.go.id/');
});

it.each(['https://tashihv2.lpmqkemenag.id/', 'http://localhost:3000/', 'http://192.168.1.10/', 'http://palsulpmqkemenag.id/'])(
  'tidak mengalihkan %s',
  (href) => expect(redirectOf(href)).toBeUndefined(),
);
