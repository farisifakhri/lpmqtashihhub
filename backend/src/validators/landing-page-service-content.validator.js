import { z } from 'zod';

const textField = (label, max) => z.string()
  .trim()
  .min(1, `${label} wajib diisi.`)
  .max(max, `${label} maksimal ${max.toLocaleString('id-ID')} karakter.`);

const contentFields = {
  title: textField('Judul Maklumat Pelayanan', 150),
  statement: textField('Pernyataan pelayanan', 10000),
  vision_title: textField('Judul visi', 100),
  vision_content: textField('Isi visi', 5000),
  mission_title: textField('Judul misi', 100),
  mission_content: textField('Isi misi', 5000),
  motto_title: textField('Judul motto', 100),
  motto_content: textField('Isi motto', 2000),
};

const isPublished = z.preprocess((value) => {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}, z.boolean());

export const updateLandingPageServiceContentSchema = {
  body: z.object({
    ...Object.fromEntries(
      Object.entries(contentFields).map(([field, schema]) => [field, schema.optional()]),
    ),
    is_published: isPublished.optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'Minimal satu perubahan harus dikirim.'),
};
