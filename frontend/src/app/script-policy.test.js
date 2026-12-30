import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { addScriptPolicy } from '../../script-policy.js';

const html = readFileSync(path.resolve(import.meta.dirname, '../../index.html'), 'utf8').replace(/\r\n/g, '\n');
const policyOf = (page) => page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];

describe('kebijakan skrip halaman', () => {
  it('mengizinkan hanya skrip situs dan skrip tema bawaan', () => {
    const themeScript = html.match(/<script>([\s\S]*?)<\/script>/)[1];
    const hash = createHash('sha256').update(themeScript).digest('base64');
    expect(policyOf(addScriptPolicy(html))).toBe(`script-src 'self' 'sha256-${hash}'; base-uri 'self'; form-action 'self'`);
  });

  it('memberi hash yang sama walau berkas memakai akhir baris Windows', () => {
    expect(policyOf(addScriptPolicy(html.replace(/\n/g, '\r\n')))).toBe(policyOf(addScriptPolicy(html)));
  });

  it('mengizinkan Google Analytics hanya bila dipasang', () => {
    expect(policyOf(addScriptPolicy(html, 'G-UJI'))).toContain(' https://www.googletagmanager.com;');
  });
});
