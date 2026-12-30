import { z } from 'zod';

const isValidDateOnly = (value) => {
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day;
};

const dateOnly = z.string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.')
  .refine(isValidDateOnly, 'Tanggal tidak valid.')
  .optional();

const reportIds = [
  'publisher-registrations',
  'registrations',
  'verification-assignments',
  'payments',
  'assignments-initial',
  'assignments-revision',
  'assignments-dummy',
  'pentashih-performance',
  'official-documents',
  'stt-recap',
  'physical-exemplar-receipts',
  'coaching-activities',
  'coaching-participants',
  'coaching-materials',
  'supervision-activities',
  'supervision-inspections',
  'supervision-findings',
  'supervision-sanctions',
  'supervision-inventory',
];

export const dashboardReportExportSchema = {
  params: z.object({ reportId: z.enum(reportIds) }),
  query: z.object({
    format: z.enum(['xlsx', 'pdf']),
    from: dateOnly,
    to: dateOnly,
    search: z.string().trim().max(191).optional(),
    status: z.string().trim().max(64).optional(),
  }).strict().refine(
    ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
    { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] }
  ),
};

const makeQuery = (statuses = []) => ({
  query: z.object({
    from: dateOnly,
    to: dateOnly,
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
    search: z.string().trim().max(191).optional(),
    status: statuses.length ? z.enum(statuses).optional() : z.string().trim().max(64).optional(),
  }).refine(
    ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
    { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] }
  ),
});

const myRecapFields = {
  from: dateOnly,
  to: dateOnly,
  search: z.string().trim().max(191).optional(),
  status: z.enum(['ASSIGNED', 'IN_PROGRESS', 'COMPLETED', 'OVERDUE', 'REVOKED']).optional(),
  stage: z.enum(['INITIAL', 'REVISION', 'DUMMY']).optional(),
};
const periodRule = [
  ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
  { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] },
];
export const myRecapQuerySchema = { query: z.object({
  ...myRecapFields, page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20),
}).refine(...periodRule) };
export const myRecapExportSchema = { query: z.object({ ...myRecapFields, format: z.enum(['xlsx', 'pdf']) }).refine(...periodRule) };

export const dashboardSummaryQuerySchema = makeQuery();

const slaSummaryQueryBase = z.object({
  from: dateOnly,
  to: dateOnly,
  detail_category: z.enum(['publisher_verification', 'master_physical', 'initial', 'revision', 'dummy']).default('publisher_verification'),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
const slaSummaryQuery = slaSummaryQueryBase.refine(
  ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
  { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] }
);

export const slaSummaryQuerySchema = { query: slaSummaryQuery };
export const slaReportExportSchema = {
  query: slaSummaryQueryBase.omit({ detail_category: true, page: true, limit: true }).extend({
    format: z.enum(['xlsx', 'pdf']),
  }).refine(
    ({ from, to }) => (!from && !to) || (Boolean(from && to) && from <= to),
    { message: 'Tanggal awal dan akhir harus diisi berurutan.', path: ['to'] }
  ),
};

export const publisherRegistrationReportQuerySchema = makeQuery([
  'DIAJUKAN',
  'PERLU_PERBAIKAN',
  'DISETUJUI',
  'DITOLAK',
]);

export const registrationReportQuerySchema = makeQuery([
  'DRAFT',
  'READY_FOR_VERIFICATION',
  'VERIFICATION_ASSIGNED',
  'IN_VERIFICATION',
  'REVISION_REQUIRED',
  'WAITING_VERIFICATION_APPROVAL',
  'VERIFICATION_APPROVED',
  'AWAITING_PAYMENT',
  'PAYMENT_VERIFICATION',
  'WAITING_DISTRIBUTOR_RECEIPT',
  'WAITING_DISTRIBUTION',
  'TASHIH_IN_PROGRESS',
  'READY_FOR_STT',
  'STT_ISSUED',
  'DOCUMENTATION_IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
  'PHYSICAL_HANDOVER_CORRECTION_REQUIRED',
]);

export const verificationReportQuerySchema = makeQuery([
  'ASSIGNED',
  'IN_PROGRESS',
  'WAITING_APPROVAL',
  'WAITING_SIGNATURE',
  'READY_TO_SEND',
  'COMPLETED',
  'REVOKED',
]);

export const paymentReportQuerySchema = makeQuery([
  'UNPAID',
  'PAID',
  'VERIFIED',
  'EXPIRED',
  'CANCELLED',
]);

export const assignmentReportQuerySchema = makeQuery([
  'ASSIGNED',
  'IN_PROGRESS',
  'COMPLETED',
  'OVERDUE',
  'REVOKED',
]);

export const officialDocumentReportQuerySchema = makeQuery([
  'DRAFT',
  'SIGNED',
  'ISSUED',
  'REVOKED',
  'EXPIRED',
]);

export const sttRecapReportQuerySchema = makeQuery();

export const exemplarReportQuerySchema = makeQuery([
  'PENDING',
  'RECEIVED',
  'WAIVED',
  'NOT_APPLICABLE',
]);

const supervisionActivityStatuses = [
  'DRAF',
  'DIAJUKAN',
  'DIKEMBALIKAN',
  'DISETUJUI',
  'BERLANGSUNG',
  'MENUNGGU_LAPORAN',
  'SELESAI',
  'DIBATALKAN',
];

export const coachingActivityReportQuerySchema = makeQuery(supervisionActivityStatuses);
export const coachingParticipantReportQuerySchema = makeQuery([
  'DIUNDANG',
  'KONFIRMASI',
  'BERHALANGAN',
  'HADIR',
  'TIDAK_HADIR',
]);
export const coachingMaterialReportQuerySchema = makeQuery(['USULAN', 'BERLAKU', 'DITARIK']);

export const supervisionActivityReportQuerySchema = makeQuery(supervisionActivityStatuses);
export const supervisionInspectionReportQuerySchema = makeQuery();
export const supervisionFindingReportQuerySchema = makeQuery([
  'BARU',
  'TERVERIFIKASI',
  'MENUNGGU_PENERBIT',
  'DIPERIKSA_ULANG',
  'DITUTUP',
]);
export const supervisionSanctionReportQuerySchema = makeQuery(['MENUNGGU', 'DISETUJUI', 'DITOLAK']);
export const supervisionInventoryReportQuerySchema = makeQuery(['DALAM_NEGERI', 'LUAR_NEGERI', 'DIGITAL']);
