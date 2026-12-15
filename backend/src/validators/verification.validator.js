import { z } from 'zod';

const idParams = z.object({ id: z.string().uuid('ID pengajuan tidak valid.') });
export const registrationIdSchema = { params: idParams };
const dateTime = z.string().datetime({ offset: true });

export const declarePhysicalMasterSchema = {
  params: idParams,
  body: z.object({
    format: z.literal('A4'),
    binding_method: z.literal('PER_JUZ'),
    volume_count: z.number().int().min(1).max(100),
    sent_at: dateTime.optional(),
    delivery_method: z.string().trim().min(2).max(191).optional(),
    notes: z.string().trim().max(191).optional(),
  }).strict(),
};

export const receivePhysicalMasterSchema = {
  params: idParams,
  body: z.object({
    decision: z.enum(['RECEIVED', 'RETURNED']),
    receipt_no: z.string().trim().min(3).max(191).optional(),
    condition: z.string().trim().min(2).max(191),
    volume_count: z.number().int().min(1).max(100),
    notes: z.string().trim().max(191).optional(),
  }).strict().superRefine((data, ctx) => {
    if (data.decision === 'RECEIVED' && !data.receipt_no) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['receipt_no'], message: 'Nomor tanda terima wajib diisi saat master diterima.' });
    }
    if (data.decision === 'RETURNED' && !data.notes) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['notes'], message: 'Alasan pengembalian master wajib diisi.' });
    }
  }),
};

export const createVerificationAssignmentSchema = {
  params: idParams,
  body: z.object({
    verifier_id: z.string().uuid('ID verifikator tidak valid.').optional(),
    // Legacy clients may still send this field; the backend always generates the official number.
    nota_no: z.string().trim().max(191).optional(),
    notes: z.string().trim().max(191).optional(),
    override_core_team: z.boolean().optional(),
  }).strict(),
};

export const verificationInboxSchema = {
  query: z.object({
    status: z.preprocess(
      (val) => (val === 'NEED_APPROVAL' ? 'WAITING_APPROVAL' : val),
      z.enum(['ASSIGNED', 'IN_PROGRESS', 'WAITING_APPROVAL', 'WAITING_SIGNATURE', 'READY_TO_SEND', 'COMPLETED', 'REVOKED']).optional()
    ),
    registration_status: z.string().trim().max(191).optional(),
    handover_ready: z.enum(['true']).optional(),
    // Riwayat lacak berkas: draf yang sudah disahkan Kepala (belum/sudah dikirim ke penerbit)
    history: z.enum(['true']).optional(),
    my_tasks: z.enum(['true', 'false']).optional(),
    search: z.string().trim().max(191).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
  }),
};

export const VALID_CHECKLIST_CODES = [
  'COMPLETENESS_JUZ',
  'COMPLETENESS_SURAH',
  'PAGE_ORDER',
  'MSI_CONFORMITY',
  'TAJWID_COLOR',
  'TRANSLATION_KEMENAG',
  'BRAILLE_PEDOMAN',
  'TRANSLITERATION_PEDOMAN',
  'REGISTRATION_DATA',
  'DIGITAL_FILES',
  'PHYSICAL_MASTER',
  'MANUSCRIPT_CONTENT',
];

const checklistItem = z.object({
  code: z.enum(VALID_CHECKLIST_CODES),
  result: z.enum(['SESUAI', 'TIDAK_SESUAI', 'TIDAK_BERLAKU']),
  notes: z.string().trim().max(1000).optional(),
}).strict().superRefine((item, ctx) => {
  if (item.result === 'TIDAK_SESUAI' && !item.notes) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['notes'], message: 'Catatan wajib diisi untuk butir yang tidak sesuai.' });
});

// Konten mushaf berstatus Kurang/Koreksi dihitung tidak sesuai, sama seperti butir checklist Tidak Sesuai.
export const CONTENT_ISSUE_STATUSES = ['KURANG', 'KOREKSI'];
export const contentIssues = (review) => (Array.isArray(review?.items) ? review.items : [])
  .filter(item => CONTENT_ISSUE_STATUSES.includes(item?.status));

export const verificationDraftSchema = {
  params: idParams,
  body: z.object({
    decision: z.enum(['PASSED', 'REJECTED']),
    checklist: z.array(checklistItem).min(4).max(8),
    notes: z.string().trim().max(2000).optional(),
    letter_text: z.string().trim().min(20).max(10000),
    billing_no: z.string().trim().min(3).max(191).optional(),
    billing_file_id: z.string().uuid().optional(),
    attachment_file_ids: z.array(z.string().uuid()).max(5).default([]),
    mushaf_content_review: z.record(z.any()).optional().nullable(),
    pemaraf_id: z.string().uuid().optional().nullable(),
    pemaraf_ids: z.array(z.string().uuid('Pemaraf tidak valid.')).min(1).max(20).optional(),
  }).strict().superRefine((data, ctx) => {
    const codes = data.checklist.map(item => item.code);
    const issues = contentIssues(data.mushaf_content_review);
    const hasIssue = data.checklist.some(item => item.result === 'TIDAK_SESUAI') || issues.length > 0;
    issues.forEach((item) => {
      if (!String(item.notes ?? '').trim()) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['mushaf_content_review', 'items'], message: `Catatan wajib diisi untuk konten mushaf "${item.category || 'tanpa nama'}" yang tidak sesuai.` });
    });
    if (new Set(codes).size !== data.checklist.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['checklist'], message: 'Seluruh butir checklist harus diisi masing-masing satu kali tanpa duplikasi.' });
    if (data.decision === 'PASSED' && hasIssue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['decision'], message: 'Hasil lolos memerlukan seluruh butir checklist dan konten mushaf sesuai.' });
    if (data.decision === 'PASSED' && !data.billing_no) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['billing_no'], message: 'Kode billing PNBP wajib diisi sebelum surat lolos diajukan.' });
    if (data.decision === 'REJECTED' && data.billing_no) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['billing_no'], message: 'Kode billing hanya untuk surat yang lolos verifikasi.' });
    if (data.decision === 'REJECTED' && data.billing_file_id) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['billing_file_id'], message: 'Lampiran billing hanya untuk surat yang lolos verifikasi.' });
    if (data.decision === 'REJECTED' && !hasIssue) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['decision'], message: 'Penolakan memerlukan minimal satu butir checklist atau konten mushaf yang tidak sesuai.' });
    if (data.decision === 'REJECTED' && !data.notes) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['notes'], message: 'Alasan penolakan wajib diisi.' });
    if (new Set(data.attachment_file_ids).size !== data.attachment_file_ids.length) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['attachment_file_ids'], message: 'Lampiran yang sama tidak boleh dipilih dua kali.' });
  }),
};

export const assignmentIdSchema = { params: idParams };

export const feeCalculationSchema = {
  params: idParams,
  body: z.object({
    is_extension: z.boolean().optional().default(false),
    manuscripts: z.array(z.object({
      id: z.string().optional(),
      title: z.string().trim().max(255).optional(),
      dasar: z.string().trim().min(1, 'Item dasar wajib dipilih.'),
      // Media (kelompok 2) dipilih terpisah dari jenis naskah (kelompok 1) dan tidak bertarif.
      media: z.string().trim().min(1).nullable().optional(),
      tambahan: z.array(z.string().trim()).default([]),
      variants: z.array(z.object({
        ukuran: z.string().trim().max(100).optional(),
        oplah: z.number().int().min(0).optional(),
      })).optional(),
      variant_count: z.number().int().min(1).max(100).optional(),
    })).min(1, 'Minimal satu naskah mushaf dalam kalkulasi.').max(20, 'Maksimal 20 naskah mushaf.'),
  }).strict(),
};

export const saveChecklistSchema = {
  params: idParams,
  body: z.object({
    checklist: z.array(checklistItem).min(1).max(8).optional(),
    decision: z.enum(['PASSED', 'REJECTED', 'REVISION_REQUIRED']).optional(),
    notes: z.string().trim().max(2000).optional(),
    letter_text: z.string().trim().max(10000).optional(),
    billing_no: z.string().trim().max(191).optional(),
    billing_file_id: z.string().uuid().optional(),
    attachment_file_ids: z.array(z.string().uuid()).max(5).default([]),
  }).strict(),
};

export const verificationDraftIdSchema = { params: z.object({ id: z.string().uuid(), documentId: z.string().uuid() }) };
export const verificationAttachmentSchema = { params: z.object({ documentId: z.string().uuid(), fileId: z.string().uuid() }) };
export const documentIdSchema = { params: idParams };
export const returnVerificationSchema = {
  params: idParams,
  body: z.object({
    reason: z.string().trim().min(5, 'Alasan pengembalian draf surat hasil verifikasi minimal 5 karakter.').max(1000),
  }).strict(),
};
export const sendVerificationSchema = {
  params: idParams,
  body: z.object({
    channel: z.enum(['IN_APP', 'EMAIL']).default('IN_APP').optional(),
    notes: z.string().trim().max(1000).optional(),
  }).strict().optional(),
};


export const signVerificationSchema = { params: idParams };
export const retryVerificationSchema = { params: idParams };

export const revokeAssignmentSchema = {
  params: z.object({ id: z.string().uuid('ID penugasan tidak valid.') }),
  body: z.object({
    reason: z.string().trim().min(5, 'Alasan pencabutan penugasan minimal 5 karakter.').max(500),
  }).strict(),
};

export const reassignAssignmentSchema = {
  params: z.object({ id: z.string().uuid('ID penugasan tidak valid.') }),
  body: z.object({
    verifier_id: z.string().uuid('ID verifikator pengganti tidak valid.'),
    // Legacy clients may still send this field; the backend always generates the official number.
    nota_no: z.string().trim().max(191).optional(),
    notes: z.string().trim().max(191).optional(),
    reason: z.string().trim().min(5, 'Alasan penggantian verifikator minimal 5 karakter.').max(500),
  }).strict(),
};

export const latestAssignmentSchema = {
  params: z.object({ id: z.string().uuid('ID pengajuan tidak valid.') }),
};
