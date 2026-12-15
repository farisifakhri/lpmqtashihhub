import { z } from 'zod';

export const masterListQuerySchema = {
  query: z.object({
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
    include_inactive: z.enum(['true', 'false']).optional(),
    category_id: z.string().uuid('ID Kategori tidak valid').optional(),
    category: z.string().trim().max(64).optional(),
    search: z.string().trim().max(100).optional(),
    team_id: z.string().uuid('ID Tim tidak valid').optional(),
  }),
};

export const idParamSchema = {
  params: z.object({
    id: z.string().uuid('ID tidak valid atau bukan format UUID'),
  }),
};

export const createCategorySchema = {
  body: z.object({
    code: z.string().min(1, 'Kode kategori wajib diisi').max(20, 'Kode kategori maksimal 20 karakter'),
    name: z.string().min(2, 'Nama kategori wajib diisi').max(100, 'Nama kategori maksimal 100 karakter'),
    display_order: z.coerce.number().int().default(0),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  }),
};

export const updateCategorySchema = {
  params: z.object({
    id: z.string().uuid('ID Kategori tidak valid'),
  }),
  body: z.object({
    code: z.string().min(1, 'Kode kategori wajib diisi').max(20).optional(),
    name: z.string().min(2, 'Nama kategori wajib diisi').max(100).optional(),
    display_order: z.coerce.number().int().optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

export const createServiceTypeSchema = {
  body: z
    .object({
      category_id: z.string().uuid('ID Kategori tidak valid').optional(),
      category: z.string().optional(),
      name: z.string().min(3, 'Nama layanan minimal 3 karakter').max(150, 'Nama layanan maksimal 150 karakter'),
      service_kind: z.enum(['CETAK', 'DIGITAL', 'AUDIO_VISUAL', 'BRAILLE']).default('CETAK'),
      base_fee: z.coerce.number().nonnegative('Tarif tidak boleh negatif').optional(),
      baseCost: z.coerce.number().nonnegative('Tarif tidak boleh negatif').optional(),
      fee_unit: z.string().default('PER_STT'),
      unitLabel: z.string().optional(),
      duration_initial: z.coerce.number().int().positive('Durasi awal harus lebih dari 0').optional(),
      baseDurationDays: z.coerce.number().int().positive('Durasi awal harus lebih dari 0').optional(),
      duration_revision: z.coerce.number().int().positive('Durasi revisi harus lebih dari 0').optional(),
      revisionDurationDays: z.coerce.number().int().positive('Durasi revisi harus lebih dari 0').optional(),
      duration_dummy: z.coerce.number().int().positive('Durasi dumi/perpanjangan harus lebih dari 0').optional(),
      dummyDurationDays: z.coerce.number().int().positive('Durasi dumi/perpanjangan harus lebih dari 0').optional(),
      status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
    })
    .superRefine((data, ctx) => {
      if (!data.category_id && !data.category) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Kategori layanan wajib ditentukan (category_id atau category).',
          path: ['category_id'],
        });
      }
    }),
};

export const updateServiceTypeSchema = {
  params: z.object({
    id: z.string().uuid('ID Layanan tidak valid'),
  }),
  body: z.object({
    category_id: z.string().uuid('ID Kategori tidak valid').optional(),
    category: z.string().optional(),
    name: z.string().min(3, 'Nama layanan minimal 3 karakter').max(150).optional(),
    service_kind: z.enum(['CETAK', 'DIGITAL', 'AUDIO_VISUAL', 'BRAILLE']).optional(),
    base_fee: z.coerce.number().nonnegative('Tarif tidak boleh negatif').optional(),
    baseCost: z.coerce.number().nonnegative('Tarif tidak boleh negatif').optional(),
    fee_unit: z.string().optional(),
    unitLabel: z.string().optional(),
    duration_initial: z.coerce.number().int().positive('Durasi awal harus lebih dari 0').optional(),
    baseDurationDays: z.coerce.number().int().positive('Durasi awal harus lebih dari 0').optional(),
    duration_revision: z.coerce.number().int().positive('Durasi revisi harus lebih dari 0').optional(),
    revisionDurationDays: z.coerce.number().int().positive('Durasi revisi harus lebih dari 0').optional(),
    duration_dummy: z.coerce.number().int().positive('Durasi dumi/perpanjangan harus lebih dari 0').optional(),
    dummyDurationDays: z.coerce.number().int().positive('Durasi dumi/perpanjangan harus lebih dari 0').optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

export const createAddonSchema = {
  body: z.object({
    code: z.string().min(2, 'Kode addon minimal 2 karakter').max(50, 'Kode addon maksimal 50 karakter'),
    name: z.string().min(3, 'Nama addon minimal 3 karakter').max(150, 'Nama addon maksimal 150 karakter'),
    fee: z.coerce.number().nonnegative('Tarif addon tidak boleh negatif').default(0),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  }),
};

export const updateAddonSchema = {
  params: z.object({
    id: z.string().uuid('ID Addon tidak valid'),
  }),
  body: z.object({
    code: z.string().min(2).max(50).optional(),
    name: z.string().min(3).max(150).optional(),
    fee: z.coerce.number().nonnegative('Tarif addon tidak boleh negatif').optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

// Tarif & SLA per item jenis naskah (Data Induk). Durasi DASAR mutlak, TAMBAHAN berupa +HK.
export const updateJenisNaskahItemSchema = {
  params: z.object({
    id: z.string().uuid('ID item tidak valid'),
  }),
  body: z.object({
    code: z.string().trim().min(2).max(50).regex(/^[A-Z0-9_ -]+$/, 'Kode item hanya boleh huruf besar, angka, spasi, atau underscore').optional(),
    name: z.string().trim().min(2).max(150).optional(),
    group_number: z.coerce.number().int().min(1).max(3).optional(),
    category: z.coerce.number().int().min(1).max(3).optional(),
    sort_order: z.coerce.number().int().nonnegative().max(1000).optional(),
    role: z.enum(['DASAR', 'TAMBAHAN']).optional(),
    service_kind: z.enum(['CETAK', 'DIGITAL', 'AUDIO_VISUAL', 'BRAILLE']).optional(),
    unit_fee_rate: z.coerce.number().int().min(1).max(100).optional(),
    fee_per_unit: z.coerce.number().nonnegative('Tarif tidak boleh negatif').optional(),
    duration_initial: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).optional(),
    duration_revision: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).optional(),
    duration_dummy: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  }),
};

export const createJenisNaskahItemSchema = {
  body: z.object({
    code: z.string().trim().min(2).max(50).regex(/^[A-Z0-9_ -]+$/, 'Kode item hanya boleh huruf besar, angka, spasi, atau underscore').optional(),
    name: z.string().trim().min(2).max(150),
    group_number: z.coerce.number().int().min(1).max(3).optional(),
    category: z.coerce.number().int().min(1).max(3).optional(),
    sort_order: z.coerce.number().int().nonnegative().max(1000).optional(),
    role: z.enum(['DASAR', 'TAMBAHAN']).default('DASAR'),
    service_kind: z.enum(['CETAK', 'DIGITAL', 'AUDIO_VISUAL', 'BRAILLE']).default('CETAK'),
    unit_fee_rate: z.coerce.number().int().min(1).max(100).default(1),
    fee_per_unit: z.coerce.number().nonnegative('Tarif tidak boleh negatif').default(0),
    duration_initial: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).default(15),
    duration_revision: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).default(7),
    duration_dummy: z.coerce.number().int().nonnegative('Durasi tidak boleh negatif').max(365).default(3),
    status: z.enum(['ACTIVE', 'INACTIVE']).default('ACTIVE'),
  }),
};

export const reorderJenisNaskahItemsSchema = {
  body: z.object({
    ordered_ids: z.array(z.string().uuid('ID item tidak valid')).min(1).max(100),
  }),
};

const distributionTeamBody = z.object({
  name: z.string().trim().min(3, 'Nama kelompok minimal 3 karakter').max(150),
  decree_no: z.string().trim().min(1, 'Nomor SK wajib diisi').max(100),
  year: z.coerce.number().int().min(2000).max(2100),
  leader_user_id: z.string().uuid('Ketua tidak valid').nullable().optional(),
  active_from: z.coerce.date({ errorMap: () => ({ message: 'Tanggal mulai aktif tidak valid' }) }),
  active_to: z.coerce.date().nullable().optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional(),
  member_ids: z.array(z.string().uuid('ID anggota tidak valid')).max(200).optional(),
});
const activeRange = (data) => !data.active_to || !data.active_from || data.active_to >= data.active_from;
const rangeMessage = { message: 'Tanggal akhir aktif tidak boleh sebelum tanggal mulai', path: ['active_to'] };

export const createDistributionTeamSchema = {
  body: distributionTeamBody.refine(activeRange, rangeMessage),
};

export const updateDistributionTeamSchema = {
  params: z.object({ id: z.string().uuid('ID tidak valid atau bukan format UUID') }),
  body: distributionTeamBody.partial().refine(activeRange, rangeMessage),
};
