import { z } from 'zod';

// Kode ikon yang boleh dipakai; sama persis dengan QUICK_LINK_ICONS di
// frontend/src/features/landing-page/quick-link-icons.js — tambah di kedua tempat.
export const QUICK_LINK_ICONS = [
  'LogIn', 'UserPlus', 'Users', 'Clock', 'CalendarClock', 'BookOpen', 'ShieldCheck',
  'FileSearch', 'FileCheck2', 'FilePlus', 'FileText', 'ClipboardList', 'Search',
  'Download', 'Building2', 'Landmark', 'MapPin', 'Phone', 'Mail', 'Megaphone',
  'HelpCircle', 'Target', 'LinkIcon',
];

// Tautan dibatasi ke rute internal, anchor, atau http(s) — mencegah javascript:
// dan data: yang bisa dipakai menyuntik skrip lewat landing page publik.
const href = z.string().trim().min(1, 'Tautan wajib diisi.').max(500, 'Tautan maksimal 500 karakter.')
  .refine((value) => /^(\/[^\s]*|#[^\s]+|https?:\/\/[^\s]+)$/i.test(value),
    'Tautan harus diawali "/", "#", "http://" atau "https://".');

const title = z.string().trim().min(3, 'Judul minimal 3 karakter.').max(120, 'Judul maksimal 120 karakter.');
const description = z.string().trim().min(1, 'Deskripsi wajib diisi.').max(255, 'Deskripsi maksimal 255 karakter.');
const icon = z.enum(QUICK_LINK_ICONS, { errorMap: () => ({ message: 'Ikon tidak dikenal.' }) });
const displayOrder = z.preprocess(
  (value) => (value === undefined || value === '' ? undefined : Number.parseInt(value, 10)),
  z.number().int().min(0).max(999),
);
const bool = z.preprocess((value) => {
  if (value === 'true' || value === '1') return true;
  if (value === 'false' || value === '0') return false;
  return value;
}, z.boolean());

export const listQuickLinksSchema = {
  query: z.object({
    is_published: z.preprocess((value) => {
      if (value === undefined || value === '' || value === 'ALL') return undefined;
      if (value === 'true' || value === '1') return true;
      if (value === 'false' || value === '0') return false;
      return value;
    }, z.boolean().optional()),
  }),
};

export const createQuickLinkSchema = {
  body: z.object({
    title,
    description,
    href,
    icon,
    open_new_tab: bool.optional().default(false),
    display_order: displayOrder.optional(),
    is_published: bool.optional().default(true),
  }).strict(),
};

export const updateQuickLinkSchema = {
  body: z.object({
    title: title.optional(),
    description: description.optional(),
    href: href.optional(),
    icon: icon.optional(),
    open_new_tab: bool.optional(),
    display_order: displayOrder.optional(),
    is_published: bool.optional(),
  }).strict().refine((value) => Object.keys(value).length > 0, 'Minimal satu perubahan harus dikirim.'),
};

export const reorderQuickLinksSchema = {
  body: z.object({
    ids: z.array(z.string().uuid('ID pintasan tidak valid.')).min(1, 'Daftar urutan tidak boleh kosong.').max(60),
  }).strict(),
};

export const quickLinkIdSchema = {
  params: z.object({
    id: z.string().uuid('ID pintasan tidak valid.'),
  }),
};
