import { z } from 'zod';

// Kelompok master pada formulir permohonan. Label tampilannya ada di
// frontend/src/features/master-requests/master-request.constants.jsx (MASTER_CATEGORIES); ubah keduanya bersamaan.
export const MASTER_CATALOG_CATEGORIES = ['MUSHAF', 'ISYARAT', 'BRAILLE', 'LAINNYA'];

// Kode master disimpan pada permohonan (mushaf_type, dipisah koma), jadi tanpa koma atau spasi.
export const MASTER_CODE_PATTERN = /^[A-Z0-9_]{2,60}$/;

const isWebUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:';
  } catch {
    return false;
  }
};

// Tautan unduh dicetak di surat persetujuan dan dibuka penerbit: hanya alamat web http(s).
// URL dinormalkan (karakter non-ASCII di-encode) agar tercetak utuh pada PDF. Kosong = belum ada tautan.
const downloadUrl = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.string({ error: 'Tautan unduh harus berupa teks.' })
    .trim()
    .refine(isWebUrl, 'Tautan unduh harus berupa alamat web lengkap yang diawali "https://" atau "http://".')
    .transform((value) => new URL(value).href)
    .refine((value) => value.length <= 1000, 'Tautan unduh maksimal 1000 karakter.')
    .nullable(),
);

const name = z.string({ error: 'Nama master wajib diisi.' })
  .trim()
  .min(3, 'Nama master minimal 3 karakter.')
  .max(255, 'Nama master maksimal 255 karakter.');
const category = z.enum(MASTER_CATALOG_CATEGORIES, { error: 'Kategori master tidak dikenal.' });
const displayOrder = z.preprocess(
  (value) => (value === undefined || value === null || value === '' ? undefined : Number(value)),
  z.number({ error: 'Urutan harus berupa angka.' }).int('Urutan harus bilangan bulat.')
    .min(0, 'Urutan minimal 0.').max(9999, 'Urutan maksimal 9999.').optional(),
);
const bool = z.preprocess((value) => {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}, z.boolean({ error: 'Nilai harus ya atau tidak.' }));

// Kode dibuat server dari nama dan tidak dapat diubah, sehingga tidak diterima di body.
export const createCatalogItemSchema = {
  body: z.object({
    name,
    category: category.optional().default('LAINNYA'),
    download_url: downloadUrl.optional(),
    display_order: displayOrder,
    is_active: bool.optional().default(true),
  }).strict(),
};

export const updateCatalogItemSchema = {
  body: z.object({
    name: name.optional(),
    category: category.optional(),
    download_url: downloadUrl.optional(),
    display_order: displayOrder,
    is_active: bool.optional(),
  }).strict().refine((value) => Object.values(value).some((field) => field !== undefined), 'Minimal satu perubahan harus dikirim.'),
};

export const catalogItemIdSchema = {
  params: z.object({
    id: z.string().uuid('ID master tidak valid.'),
  }),
};
