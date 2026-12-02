import { z } from 'zod';

const allowedRoles = [
  'SUPERADMIN',
  'ADMIN_INTERNAL',
  'VERIFIKATOR',
  'DISTRIBUTOR',
  'PENTASHIH',
  'DOKUMENTATOR',
  'KEPALA_LPMQ',
  'PEMARAF',
];

const activityTypes = [
  'AUDIT_ACTION',
  'VERIFICATION',
  'VERIFICATION_DOCUMENT',
  'PHYSICAL_INTAKE',
  'PHYSICAL_HANDOVER',
  'DISTRIBUTOR_COMPARISON',
  'PENTASHIH_ASSIGNMENT',
  'TASHIH_REVIEW',
  'DOCUMENTATION',
  'PARAF',
  'DOCUMENT_SIGNATURE',
  'Kepala_LPMQ_APPROVAL',
];

const uuid = z.string().uuid('User ID tidak valid.');
const dateOnly = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.')
  .optional();

const withDateRange = z.object({
  role: z.enum(allowedRoles).optional(),
  user_id: uuid.optional(),
  from: dateOnly,
  to: dateOnly,
  activity_type: z.enum(activityTypes).optional(),
  status: z.string().trim().max(64).optional(),
  search: z.string().trim().max(191).optional(),
}).refine(
  ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
  { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] }
);

export const userActivityUsersQuerySchema = {
  query: z.object({
    role: z.enum(allowedRoles).optional(),
    search: z.string().trim().max(191).optional(),
    status: z.enum(['ACTIVE', 'INACTIVE', 'SUSPENDED']).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

export const userActivitySummaryQuerySchema = { query: withDateRange };

export const userActivityDetailsQuerySchema = {
  query: withDateRange.extend({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

export const userActivityExportSchema = {
  query: withDateRange.extend({
    format: z.enum(['xlsx', 'pdf']),
  }),
};
