import { createHash } from 'node:crypto';

/**
 * Kebijakan skrip halaman: hanya skrip hasil build situs ini yang boleh berjalan, sehingga skrip sisipan
 * (dari isian, konten, atau tautan) diblokir browser. Hanya dipasang saat build karena server dev memakai skrip sisipan.
 */
export function addScriptPolicy(html, analyticsId = '') {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    // Browser menghitung hash setelah menyeragamkan akhir baris menjadi LF.
    .map(([, code]) => `'sha256-${createHash('sha256').update(code.replace(/\r\n?/g, '\n')).digest('base64')}'`);
  const policy = [
    ['script-src', "'self'", ...hashes, ...(analyticsId ? ['https://www.googletagmanager.com'] : [])].join(' '),
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
  return html.replace(/<meta charset="UTF-8" \/>/, (charset) => `${charset}\n  <meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

export function scriptPolicyPlugin() {
  let analyticsId;
  return {
    name: 'script-policy',
    apply: 'build',
    configResolved(config) { analyticsId = config.env.VITE_GA_MEASUREMENT_ID; },
    transformIndexHtml: { order: 'post', handler: (html) => addScriptPolicy(html, analyticsId) },
  };
}
