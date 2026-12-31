import { z } from 'zod';

const booleanFromForm = z.preprocess((value) => {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}, z.boolean());

const slideFields = {
  title: z.string().trim().max(255, 'Judul slide maksimal 255 karakter.'),
  description: z.string().trim().max(1000, 'Deskripsi maksimal 1.000 karakter.').optional().or(z.literal('')),
  alt_text: z.string().trim().min(1, 'Teks alternatif wajib diisi.').max(255, 'Teks alternatif maksimal 255 karakter.'),
  display_order: z.preprocess((value) => value === '' || value === undefined ? 0 : Number(value), z.number().int().min(0).max(999)),
  is_published: booleanFromForm,
};

export const landingPageSlideIdSchema = {
  params: z.object({ id: z.string().uuid('ID slide tidak valid.') }),
};

// Daftar tertutup agar pengunjung tidak bisa menyuruh server mengolah ukuran sembarang.
// Harus memuat semua lebar di HERO_IMAGE_WIDTHS (frontend/src/api/public.api.js).
export const publicSlideImageSchema = {
  ...landingPageSlideIdSchema,
  query: z.looseObject({ w: z.enum(['800', '1400', '2000', '2800'], 'Lebar gambar tidak tersedia.').transform(Number).optional() }),
};

export const createLandingPageSlideSchema = {
  body: z.object(slideFields).strict(),
};

export const updateLandingPageSlideSchema = {
  body: z.object({
    title: slideFields.title.optional(),
    description: slideFields.description.optional(),
    alt_text: slideFields.alt_text.optional(),
    display_order: slideFields.display_order.optional(),
    is_published: z.preprocess((value) => {
      if (value === undefined || value === null || value === '') return undefined;
      return booleanFromForm.parse(value);
    }, z.boolean().optional()),
  }).strict().refine((value) => Object.keys(value).length > 0, 'Minimal satu perubahan harus dikirim.'),
};
