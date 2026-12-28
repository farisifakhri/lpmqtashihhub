import { z } from 'zod';
import { hasUnprintable } from '../services/supervision-letter.service.js';

const dateOnly = label => z.string({ error: `${label} wajib diisi.` }).regex(/^\d{4}-\d{2}-\d{2}$/, `${label} tidak valid.`)
  .refine(value => { const date = new Date(`${value}T00:00:00Z`); return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value); }, `${label} tidak valid.`);
const text = (label, max, min = 1) => z.string({ error: `${label} wajib diisi.` }).trim()
  .min(min, min === 1 ? `${label} wajib diisi.` : `${label} minimal ${min} karakter.`).max(max, `${label} maksimal ${max} karakter.`);
// Isian yang tercetak di PDF
const printed = (label, max) => text(label, max).refine(value => !hasUnprintable(value), `${label} tercetak di PDF dan belum mendukung huruf Arab. Tulis dalam huruf Latin.`);
const optional = schema => z.preprocess(value => (value === '' || value === null ? undefined : value), schema.optional());
const choice = (label, values) => z.enum(values, { error: `${label} wajib dipilih.` });
const id = z.string().trim().min(1).max(191);
const files = (min = 0) => z.array(id).min(min, 'Unggah minimal satu berkas.').max(20, 'Maksimal 20 berkas.');
const flag = z.enum(['true', 'false']).optional().transform(value => value === 'true');

const paging = { page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(10) };
const search = optional(z.string().trim().max(191));
const params = z.object({ id });

const KINDS = ['PEMBINAAN', 'PENGAWASAN'];
const FINDING_STATUSES = ['BARU', 'TERVERIFIKASI', 'MENUNGGU_PENERBIT', 'DIPERIKSA_ULANG', 'DITUTUP'];
const SEVERITIES = ['KRITIS', 'MAYOR', 'MINOR'];
const REFERENCE_STATUSES = ['USULAN', 'BERLAKU', 'DITARIK'];

export const activityListSchema = { query: z.object({
  kind: choice('Jenis kegiatan', KINDS), status: optional(z.enum(['DRAF', 'DIAJUKAN', 'DIKEMBALIKAN', 'DISETUJUI', 'BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI', 'DIBATALKAN'])),
  type: optional(z.string().max(40)), scale: optional(z.string().max(20)), province: optional(z.string().max(120)), search,
  from: optional(dateOnly('Tanggal awal')), to: optional(dateOnly('Tanggal akhir')), mine: flag, ...paging,
}) };

const plan = z.object({
  title: printed('Judul kegiatan', 255), scale: choice('Skala', ['WILAYAH', 'REGIONAL', 'NASIONAL']),
  province: optional(z.string().trim().max(120)), location: optional(printed('Lokasi', 255)), objective: optional(printed('Tujuan', 5000)),
  starts_on: dateOnly('Tanggal mulai'), ends_on: dateOnly('Tanggal selesai'),
  coaching_type: optional(z.enum(['PEMBINAAN_PENTASHIHAN', 'PELAKU_USAHA', 'PENGGUNA', 'BIMBINGAN'])),
  method: optional(z.enum(['LURING', 'DARING', 'HIBRIDA'])),
  object_type: optional(z.enum(['PENTASHIHAN', 'PENERBITAN_PENCETAKAN', 'PEREDARAN'])),
  instrument_id: optional(id),
  members: z.array(z.object({ user_id: id, role: z.enum(['KETUA', 'ANGGOTA']) })).max(30, 'Tim maksimal 30 orang.').default([]),
  target_publisher_ids: z.array(id).max(200, 'Maksimal 200 penerbit sasaran.').transform(ids => [...new Set(ids)]).optional(),
});
const planRules = schema => schema
  .refine(data => data.starts_on <= data.ends_on, { message: 'Tanggal selesai tidak boleh sebelum tanggal mulai.', path: ['ends_on'] })
  .refine(data => data.scale !== 'WILAYAH' || data.province, { message: 'Provinsi wajib dipilih untuk skala wilayah.', path: ['province'] })
  .refine(data => new Set(data.members.map(member => member.user_id)).size === data.members.length, { message: 'Anggota tim tidak boleh ganda.', path: ['members'] })
  .refine(data => data.members.filter(member => member.role === 'KETUA').length <= 1, { message: 'Ketua tim hanya satu orang.', path: ['members'] });
const kindRules = data => (data.kind === 'PEMBINAAN' ? data.coaching_type && data.method : data.object_type);
export const createActivitySchema = { body: planRules(plan.extend({ kind: choice('Jenis kegiatan', KINDS), finding_id: optional(id) }))
  .refine(kindRules, { message: 'Jenis pembinaan dan metode, atau objek pengawasan, wajib dipilih.', path: ['type'] }) };
export const updateActivitySchema = { params, body: planRules(plan)
  .refine(data => (data.coaching_type && data.method) || data.object_type, { message: 'Jenis pembinaan dan metode, atau objek pengawasan, wajib dipilih.', path: ['type'] }) };

export const idSchema = { params };
export const actionSchema = { params: z.object({ id, aksi: z.string().max(20) }), body: z.object({ note: optional(z.string().trim().max(2000)) }).default({}) };
export const participantsSchema = { params, body: z.object({ publisher_ids: z.array(id).max(200).default([]), user_ids: z.array(id).max(200).default([]) }) };
const score = z.number({ error: 'Nilai harus angka 0-100.' }).int('Nilai harus bilangan bulat.').min(0, 'Nilai minimal 0.').max(100, 'Nilai maksimal 100.').nullable().optional();
export const attendanceSchema = { params, body: z.object({ items: z.array(z.object({
  id, attendance: z.enum(['HADIR', 'TIDAK_HADIR']).optional(), pre_score: score, post_score: score,
}).strict()).min(1, 'Isi minimal satu peserta.').max(500) }) };
export const invitationSchema = { params, body: z.union([
  z.object({ hadir: z.boolean() }).strict(), z.object({ feedback: text('Umpan balik', 2000) }).strict(),
]) };
export const setMaterialsSchema = { params, body: z.object({ material_ids: z.array(id).max(50).transform(ids => [...new Set(ids)]) }) };
export const filesSchema = { params, body: z.object({ file_ids: files(1) }) };
export const reportSchema = { params, body: z.object({ report_summary: printed('Ringkasan laporan', 10000), recommendation: printed('Rekomendasi', 10000) }) };

export const materialListSchema = { query: z.object({ search, status: optional(z.enum(REFERENCE_STATUSES)), ...paging }) };
export const materialSchema = { body: z.object({
  title: printed('Judul materi', 255), file_id: id, valid_from: dateOnly('Tanggal mulai berlaku'), valid_until: optional(dateOnly('Tanggal akhir berlaku')),
}).refine(data => !data.valid_until || data.valid_until >= data.valid_from, { message: 'Tanggal akhir berlaku tidak boleh sebelum tanggal mulai.', path: ['valid_until'] }) };
export const instrumentSchema = { body: z.object({
  name: text('Nama instrumen', 255),
  items: z.array(z.object({ question: text('Pertanyaan', 500), answer_type: z.enum(['YA_TIDAK', 'TEKS']), required: z.boolean().default(true) })).min(1, 'Isi minimal satu butir.').max(100, 'Maksimal 100 butir.'),
}) };
export const instrumentDecisionSchema = { params, body: z.object({ status: z.enum(['BERLAKU', 'DITARIK']) }) };
export const inventoryListSchema = { query: z.object({ search, origin: optional(z.enum(['DALAM_NEGERI', 'LUAR_NEGERI', 'DIGITAL'])), ...paging }) };
export const sttLookupSchema = { query: z.object({ nomor: text('Nomor STT', 191) }) };
export const summarySchema = { query: z.object({ kind: choice('Jenis kegiatan', KINDS) }) };

const mushaf = z.object({
  id: optional(id), title: optional(printed('Judul mushaf', 255)), publisher_name: optional(printed('Nama penerbit', 255)), stt_number: optional(z.string().trim().max(191)),
  origin: optional(z.enum(['DALAM_NEGERI', 'LUAR_NEGERI', 'DIGITAL'])), format: optional(z.string().trim().max(120)),
  print_year: optional(z.coerce.number().int().min(1900, 'Tahun cetak tidak valid.').max(2100, 'Tahun cetak tidak valid.')),
}).refine(data => data.id || (data.title && data.publisher_name && data.origin), 'Isi judul, penerbit, dan asal mushaf.');
export const inspectionSchema = { params, body: z.object({
  client_key: z.string().uuid('Kunci perangkat tidak valid.'), inspected_at: z.coerce.date(), place: printed('Tempat pemeriksaan', 255),
  province: optional(z.string().trim().max(120)), latitude: z.number().min(-90).max(90).nullable().optional(), longitude: z.number().min(-180).max(180).nullable().optional(),
  notes: optional(z.string().trim().max(5000)), mushaf,
  answers: z.array(z.object({ item_id: id, answer: text('Jawaban', 1000), note: optional(z.string().trim().max(1000)) })).max(100), file_ids: files(),
}) };

const findingFields = {
  error_type: printed('Jenis temuan', 120), severity: choice('Tingkat temuan', SEVERITIES),
  surah: optional(z.coerce.number().int().min(1).max(114)), ayah: optional(z.coerce.number().int().min(1)), page: optional(z.string().trim().max(60)),
  description: text('Uraian temuan', 5000, 5), file_ids: files().default([]),
};
const ayahNeedsSurah = [data => !data.ayah || data.surah, { message: 'Pilih surah sebelum ayat.', path: ['surah'] }];
export const findingListSchema = { query: z.object({
  status: optional(z.enum(FINDING_STATUSES)), severity: optional(z.enum(SEVERITIES)), province: optional(z.string().max(120)), search, mine: flag, ...paging,
}) };
export const createFindingSchema = { body: z.object({ inspection_id: id, ...findingFields }).refine(...ayahNeedsSurah) };
export const convertComplaintSchema = { params, body: z.object({ mushaf, ...findingFields }).refine(...ayahNeedsSurah) };
export const mergeComplaintSchema = { params: z.object({ id, temuanId: id }) };
export const findingActionSchema = { params: z.object({ id, aksi: z.string().max(20) }), body: z.object({
  note: optional(z.string().trim().max(5000)), due_on: optional(dateOnly('Tenggat')), severity: optional(z.enum(SEVERITIES)),
}).default({}) };
export const appointVerifierSchema = { params, body: z.object({ user_id: id }) };
export const attachCoachingSchema = { params, body: z.object({ activity_id: id }) };
export const sanctionSchema = { params, body: z.object({
  form: choice('Bentuk sanksi', ['TEGURAN', 'PERINGATAN', 'PENARIKAN_LARANGAN_EDAR', 'PENCABUTAN_IZIN']), reason: text('Alasan', 5000, 10),
}) };
export const sanctionDecisionSchema = { params: z.object({ id, sanksiId: id }), body: z.object({ decision: z.enum(['DISETUJUI', 'DITOLAK']), note: optional(z.string().trim().max(5000)) }) };
export const publisherFindingListSchema = { query: z.object({ status: optional(z.enum(FINDING_STATUSES.slice(2))), ...paging }) };
export const complianceListSchema = { query: z.object({ search, ...paging }) };
export const coachingHistorySchema = { query: z.object({ search, participant: optional(z.enum(['PENERBIT', 'PENTASHIH'])), publisher_id: optional(id), ...paging }) };
export const pagingSchema = { query: z.object(paging) };
export const findingResponseSchema = { params, body: z.object({ content: text('Tanggapan', 5000, 10), file_ids: files(1) }) };
