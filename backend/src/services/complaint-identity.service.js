// Identitas pengadu: disimpan terpisah (complaint_reporters) dan dienkripsi AES-256-GCM.
import crypto from 'node:crypto';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';

const FIELDS = ['reporter_name', 'reporter_gender', 'reporter_age', 'reporter_occupation', 'address', 'postal_code', 'phone', 'email'];
const pick = (row) => Object.fromEntries(FIELDS.map((field) => [field, row[field]]));

/** Pilihan kolom untuk membaca identitas, termasuk kolom lama yang belum dienkripsi. */
export const IDENTITY_SELECT = { reporter: { select: { data: true } }, ...Object.fromEntries(FIELDS.map((field) => [field, true])) };

// Kunci pertama untuk menulis. JWT_SECRET tetap dicoba saat membaca agar data sebelum COMPLAINT_IDENTITY_KEY diisi tidak hilang.
const keys = () => [ENV.COMPLAINT_IDENTITY_KEY, ENV.JWT_SECRET].filter(Boolean)
  .map((secret) => crypto.createHash('sha256').update(`complaint-reporter:${secret}`).digest());

export function sealIdentity(identity) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keys()[0], iv);
  const content = Buffer.concat([cipher.update(JSON.stringify(identity), 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), content]).toString('base64');
}

export function openIdentity(data) {
  const raw = Buffer.from(data, 'base64');
  for (const key of keys()) {
    try {
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 });
      decipher.setAuthTag(raw.subarray(12, 28));
      return JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8'));
    } catch { /* coba kunci berikutnya */ }
  }
  console.error('Identitas pengadu tidak dapat dibuka. Periksa COMPLAINT_IDENTITY_KEY.');
  return {};
}

/** Gabungkan identitas terbaca ke data pengaduan sehingga bentuknya sama seperti sebelum dienkripsi. */
export const withIdentity = ({ reporter, ...complaint }) => ({ ...complaint, ...(reporter && openIdentity(reporter.data)) });

/** Pindahkan identitas lama ke bentuk terenkripsi, lalu kosongkan kolom aslinya. Aman diulang. */
export async function encryptLegacyReporters() {
  if (!ENV.COMPLAINT_IDENTITY_KEY) throw new Error('Isi COMPLAINT_IDENTITY_KEY di .env sebelum mengenkripsi identitas pengadu.');
  const rows = await prisma.complaint.findMany({ where: { email: { not: null } }, select: { id: true, updated_at: true, ...IDENTITY_SELECT } });
  for (const row of rows) {
    const identity = pick(row);
    const data = sealIdentity(identity);
    if (JSON.stringify(openIdentity(data)) !== JSON.stringify(identity)) throw new Error(`Enkripsi pengaduan ${row.id} gagal diverifikasi. Data asli tidak diubah.`);
    await prisma.$transaction([
      prisma.complaintReporter.upsert({ where: { complaint_id: row.id }, create: { complaint_id: row.id, data }, update: { data } }),
      prisma.complaint.update({ where: { id: row.id }, data: { ...Object.fromEntries(FIELDS.map((field) => [field, null])), updated_at: row.updated_at } }),
    ]);
  }
  return rows.length;
}
