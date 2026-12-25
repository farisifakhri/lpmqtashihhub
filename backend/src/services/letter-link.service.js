// Tautan QR "surat asli": setiap surat PDF memuat QR ke /surat/<token>, dan halaman itu
// menampilkan surat yang dirender ulang dari data resmi di sistem. Token ditandatangani HMAC
// agar tidak bisa ditebak dari ID atau nomor surat.
import { createHmac, timingSafeEqual } from 'node:crypto';
import QRCode from 'qrcode';
import { ENV } from '../config/env.js';

export const LETTER_KINDS = ['bukti-daftar', 'tanda-terima-fisik', 'bast', 'surat-master', 'sertifikat-penerbit', 'hasil-dumi', 'hasil-sidang', 'surat-tugas', 'laporan-kegiatan'];

// shortcut: kunci HMAC memakai JWT_SECRET, jadi mengganti JWT_SECRET membatalkan QR surat lama; pisahkan ke secret sendiri bila rotasi JWT dibutuhkan.
const sign = (kind, id) => createHmac('sha256', ENV.JWT_SECRET).update(`surat:${kind}:${id}`).digest('base64url').slice(0, 22);

export const letterToken = (kind, id) => `${kind}.${id}.${sign(kind, id)}`;

export function parseLetterToken(token) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [kind, id, sig] = parts;
  if (!LETTER_KINDS.includes(kind) || !id) return null;
  const expected = Buffer.from(sign(kind, id));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? { kind, id } : null;
}

/** Satu pengajuan punya beberapa tanda terima master (awal, perbaikan, dumi); waktu terima menunjuk surat yang tercetak. */
export const masterReceiptLetterId = (registrationId, receivedAt) => `${registrationId}~${new Date(receivedAt).getTime()}`;

const publicBaseUrl = () => (ENV.PUBLIC_APP_URL || 'https://tashih.kemenag.go.id').replace(/\/$/, '');

export const letterUrl = (kind, id) => `${publicBaseUrl()}/surat/${letterToken(kind, id)}`;

/** Isi QR STT; dipakai bersama oleh STT dan label cover agar hasil pindainya selalu sama. */
export const verifyDocumentUrl = (qrToken) => `${publicBaseUrl()}/verify-documents/${qrToken}`;

/** Menggambar QR surat asli; `x`,`y` adalah sudut kiri bawah. */
export async function drawLetterQr(pdf, page, kind, id, { x, y, size = 50 }) {
  const png = await QRCode.toBuffer(letterUrl(kind, id), { margin: 1, width: size * 4, errorCorrectionLevel: 'M' });
  page.drawImage(await pdf.embedPng(png), { x, y, width: size, height: size });
}
