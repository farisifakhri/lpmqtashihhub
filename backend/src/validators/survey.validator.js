import { z } from 'zod';

// Jenis survei adalah data (tabel survey_kinds), bukan daftar tetap: kodenya divalidasi bentuknya saja.
// Huruf besar dipaksakan agar "ipkp" dan "IPKP" tidak jadi dua jenis berbeda.
const KIND = z.preprocess(
  (v) => (typeof v === 'string' ? v.trim().toUpperCase() : v),
  z.string().min(2, 'Kode jenis minimal 2 karakter.').max(20, 'Kode jenis maksimal 20 karakter.')
    .regex(/^[A-Z0-9_]+$/, 'Kode jenis hanya boleh huruf, angka, dan garis bawah.'),
);

// Label mutu per huruf A–D, mis. {"A":"Bersih dari korupsi"}.
const MUTU_LABELS = z.record(z.enum(['A', 'B', 'C', 'D']), z.string().trim().max(100)).nullable().optional();

const kindBody = z.object({
  code: KIND,
  name: z.string().trim().min(3, 'Nama jenis minimal 3 karakter.').max(255, 'Nama jenis maksimal 255 karakter.'),
  description: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(2000).nullable().optional()),
  mutu_labels: MUTU_LABELS,
  show_landing: z.boolean().optional(),
  is_archived: z.boolean().optional(),
});

const idParams = { params: z.object({ id: z.string().uuid('ID tidak valid.') }) };

export const listKindsSchema = { query: z.object({ include_archived: z.enum(['true', 'false']).optional() }) };
export const createKindSchema = { body: kindBody };
export const updateKindSchema = { ...idParams, body: kindBody.partial() };
export const kindIdSchema = { ...idParams };

// Hapus paksa: ?force=true menghapus sekalian data yang menguncinya (lihat service).
const forceQuery = { query: z.object({ force: z.enum(['true', 'false']).optional() }) };
export const unsurIdSchema = { ...idParams, ...forceQuery };
export const reorderSchema = {
  body: z.object({ ids: z.array(z.string().uuid('ID tidak valid.')).min(1, 'Daftar urutan kosong.').max(500) }),
};
export const questionIdSchema = { ...idParams, ...forceQuery };
export const surveyIdSchema = { ...idParams, ...forceQuery };

const DATE = z.preprocess((v) => (v === '' ? undefined : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Format tanggal harus YYYY-MM-DD.').optional());
export const publicSurveyReportSchema = {
  ...idParams,
  query: z.object({ from: DATE, to: DATE }).refine((q) => !q.from || !q.to || q.from <= q.to, { message: 'Tanggal awal harus sebelum tanggal akhir.' }),
};
export const surveyReportSchema = publicSurveyReportSchema;

export const listUnsurSchema = {
  query: z.object({ kind: KIND.optional(), include_archived: z.enum(['true', 'false']).optional() }),
};

const unsurBody = z.object({
  // Kode dan jenis tidak lagi diisi di form; kode hanya dipakai unsur baku (A–I), jenis default IKM di database.
  code: z.preprocess((v) => (v === '' ? null : v), z.string().trim().max(30, 'Kode unsur maksimal 30 karakter.').nullable().optional()),
  name: z.string().trim().min(3, 'Nama unsur minimal 3 karakter.').max(255, 'Nama unsur maksimal 255 karakter.'),
  kind: KIND.optional(),
  definition: z.string().trim().max(2000, 'Definisi maksimal 2000 karakter.').optional().nullable(),
  is_archived: z.boolean().optional(),
  // Opsional: unsur khusus survei ini; kosong = unsur umum.
  survey_id: z.preprocess((x) => (x === '' ? null : x), z.string().uuid('Survei tidak valid.').nullable().optional()),
});

export const createUnsurSchema = { body: unsurBody };
// Tanpa default agar pembaruan sebagian (mis. arsipkan) tidak mengubah jenis unsur.
export const updateUnsurSchema = { ...idParams, body: unsurBody.partial() };

const optionBody = z.object({
  label: z.string().trim().min(1, 'Label opsi wajib diisi.').max(150, 'Label opsi maksimal 150 karakter.'),
  value: z.coerce.number().int().min(1, 'Nilai opsi antara 1 dan 5.').max(5, 'Nilai opsi antara 1 dan 5.'), // 1–4 skala pelayanan, 1–5 Likert anti-korupsi
});

const questionBody = z.object({
  text: z.string().trim().min(5, 'Teks pertanyaan minimal 5 karakter.').max(2000, 'Teks pertanyaan maksimal 2000 karakter.'),
  type: z.enum(['PILIHAN', 'ESAI'], { message: 'Tipe pertanyaan harus Pilihan atau Esai.' }),
  unsur_id: z.string({ message: 'Pilih unsur untuk pertanyaan ini.' }).uuid('Pilih unsur untuk pertanyaan ini.'),
  // Opsional: langsung masukkan pertanyaan ke susunan survei ini.
  survey_id: z.preprocess((x) => (x === '' ? null : x), z.string().uuid('Survei tidak valid.').nullable().optional()),
  options: z.array(optionBody).max(10, 'Maksimal 10 opsi jawaban.').default([]),
});

export const listQuestionsSchema = {
  query: z.object({ search: z.string().trim().max(191).optional(), type: z.enum(['PILIHAN', 'ESAI']).optional(), unsur_id: z.string().uuid().optional(), survey_id: z.string().uuid().optional() }),
};
export const createQuestionSchema = { body: questionBody };
export const updateQuestionSchema = { ...idParams, body: questionBody };

const STATUS = z.enum(['DRAFT', 'AKTIF', 'NONAKTIF'], { message: 'Status harus Pending, Aktif, atau Expired.' });
const optionalDate = (label) => z.preprocess((v) => (v === '' ? null : v), z.coerce.date({ message: `${label} tidak valid.` }).nullable().optional());

// Seperti sistem lama, survei cukup punya nama (topik) dan status; jenis, periode, dan pengantar opsional.
const surveyBody = z.object({
  name: z.string().trim().min(3, 'Nama survei minimal 3 karakter.').max(255, 'Nama survei maksimal 255 karakter.'),
  status: STATUS.default('DRAFT'),
  kind: KIND.default('IKM'),
  description: z.string().trim().max(5000, 'Pengantar maksimal 5000 karakter.').optional().nullable(),
  starts_at: optionalDate('Tanggal mulai'),
  ends_at: optionalDate('Tanggal selesai'),
  // Label mutu kustom; huruf yang kosong memakai label bawaan.
  mutu_labels: z.object(Object.fromEntries(['A', 'B', 'C', 'D'].map((g) => [g, z.string().trim().max(60, 'Label mutu maksimal 60 karakter.').optional()])))
    .strict().nullable().optional()
    .transform((v) => { if (!v) return v; const kept = Object.fromEntries(Object.entries(v).filter(([, l]) => l)); return Object.keys(kept).length ? kept : null; }),
});

const periodOrder = (b) => !b.starts_at || !b.ends_at || b.ends_at >= b.starts_at;
const periodMessage = { message: 'Tanggal selesai tidak boleh sebelum tanggal mulai.', path: ['ends_at'] };

export const listSurveysSchema = {
  query: z.object({ search: z.string().trim().max(191).optional(), status: STATUS.optional() }),
};
export const createSurveySchema = { body: surveyBody.refine(periodOrder, periodMessage) };
export const updateSurveySchema = {
  ...idParams,
  // Tanpa default agar pembaruan sebagian tidak menimpa status/jenis yang sudah ada.
  body: surveyBody.extend({ status: STATUS.optional(), kind: KIND.optional() }).partial().refine(periodOrder, periodMessage),
};

export const setSurveyItemsSchema = {
  ...idParams,
  body: z.object({
    items: z.array(z.object({
      unsur_id: z.string().uuid('Unsur tidak valid.'),
      question_id: z.string().uuid('Pertanyaan tidak valid.'),
    })).max(200, 'Maksimal 200 pertanyaan per survei.'),
  }),
};

export const listResponsesSchema = {
  ...idParams,
  query: z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

// ------------------------------------------------- Pengisian survei oleh penerbit
const likert5 = z.coerce.number().int().min(1, 'Nilai antara 1 dan 5.').max(5, 'Nilai antara 1 dan 5.');

export const registrationSurveySchema = { params: z.object({ registrationId: z.string().uuid('ID pengajuan tidak valid.') }) };

export const submitSurveyResponseSchema = {
  params: z.object({ registrationId: z.string().uuid('ID pengajuan tidak valid.'), surveyId: z.string().uuid('ID survei tidak valid.') }),
  body: z.object({
    answers: z.array(z.object({
      question_id: z.string().uuid('Pertanyaan tidak valid.'),
      option_id: z.string().uuid('Pilihan jawaban tidak valid.').optional().nullable(),
      essay_text: z.string().trim().max(2000, 'Jawaban esai maksimal 2000 karakter.').optional().nullable(),
    })).max(200).default([]),
    respondent_name: z.string().trim().max(255).optional().nullable(),
    gender: z.enum(['L', 'P']).optional().nullable(),
    age: z.coerce.number().int().min(10, 'Usia minimal 10 tahun.').max(100, 'Usia maksimal 100 tahun.').optional().nullable(),
    education: z.string().trim().max(50).optional().nullable(),
    occupation: z.string().trim().max(100).optional().nullable(),
    is_disabled: z.boolean().optional().nullable(),
    disability_type: z.enum(['FISIK', 'INTELEKTUAL', 'MENTAL', 'SENSORIK']).optional().nullable(),
    service_type: z.string().trim().max(255).optional().nullable(),
    service_category: z.enum(['DARING', 'LURING', 'HYBRID']).optional().nullable(),
    overall_satisfaction: likert5.optional().nullable(),
    nps_score: z.coerce.number().int().min(1, 'Skor antara 1 dan 10.').max(10, 'Skor antara 1 dan 10.').optional().nullable(),
    ak_transparency: likert5.optional().nullable(),
    ak_no_extortion: likert5.optional().nullable(),
    ak_no_broker: likert5.optional().nullable(),
    ak_no_gratification: likert5.optional().nullable(),
    feedback: z.string().trim().max(2000, 'Kritik dan saran maksimal 2000 karakter.').optional().nullable(),
  }),
};

export const deleteResponseSchema = {
  params: z.object({ id: z.string().uuid('ID survei tidak valid.'), responseId: z.string().uuid('ID jawaban tidak valid.') }),
};
