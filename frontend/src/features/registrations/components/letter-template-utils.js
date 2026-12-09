/**
 * Utilitas bersama untuk format surat (.doc) yang diunduh penerbit.
 * Word membaca berkas .doc ini sebagai HTML, jadi setiap isian pengguna wajib di-escape
 * agar karakter seperti "&" atau "<" tidak merusak isi surat.
 */
export const escapeHtml = (value) => String(value ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

/** Isian kosong atau hanya spasi diganti titik-titik agar surat tetap bisa diisi tangan. */
export const filledOr = (value, placeholder) => {
  const text = value == null ? '' : String(value).trim();
  return text || placeholder;
};

/** Menormalkan isian surat: nilai kosong memakai placeholder bawaan. */
export const normalizeLetterData = (data, placeholders) => Object.fromEntries(
  Object.entries(placeholders).map(([key, placeholder]) => [key, filledOr(data?.[key], placeholder)]),
);

/** Versi ter-escape dari setiap nilai teks, untuk disisipkan ke HTML surat. */
export const escapeLetterData = (values) => Object.fromEntries(
  Object.entries(values).map(([key, value]) => [key, typeof value === 'string' ? escapeHtml(value) : value]),
);

export const todayLetterDate = () => new Date().toLocaleDateString('id-ID', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

/** Mengunduh HTML surat sebagai dokumen Microsoft Word (.doc). */
export function downloadWordDoc(filename, htmlContent) {
  const blob = new Blob(['﻿', htmlContent], {
    type: 'application/msword;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename.endsWith('.doc') ? filename : `${filename}.doc`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Potongan nama berkas yang aman; isian kosong atau titik-titik memakai fallback. */
export const letterFileSlug = (value, fallback) => {
  const slug = String(value ?? '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  return slug || fallback;
};
