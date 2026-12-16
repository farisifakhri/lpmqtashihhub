import test from 'node:test';
import assert from 'node:assert/strict';
import { reviewSchema, distributorReviewSchema } from '../../src/validators/workflow.validator.js';
import { recordReview, approveDistribution } from '../../src/services/distribution.service.js';
import { prisma } from '../../src/config/database.js';

test('B-06: reviewSchema menerima hasil telaah tanpa recap_file_id; bila diisi wajib UUID', () => {
  // Tanpa recap_file_id -> diterima (berkas rekap opsional)
  const withoutRecap = reviewSchema.body.safeParse({
    result: 'PASSED',
    notes: 'Lolos telaah sidang',
  });
  assert.equal(withoutRecap.success, true, 'reviewSchema harus menerima hasil telaah tanpa berkas rekap');
  assert.equal(reviewSchema.body.safeParse({ result: 'PASSED', recap_file_id: null }).success, true);

  // recap_file_id bukan UUID -> gagal validasi
  const invalidUuid = reviewSchema.body.safeParse({
    result: 'PASSED',
    notes: 'Lolos telaah sidang',
    recap_file_id: 'not-a-valid-uuid',
  });
  assert.equal(invalidUuid.success, false, 'reviewSchema harus menolak format non-UUID');

  // Format valid -> berhasil
  const valid = reviewSchema.body.safeParse({
    result: 'PASSED',
    notes: 'Lolos telaah sidang',
    recap_file_id: '123e4567-e89b-12d3-a456-426614174000',
  });
  assert.ok(valid.success, 'reviewSchema harus menerima berkas rekap UUID yang valid');
});

test('B-06: reviewSchema recap_link hanya https, kosong jadi null', () => {
  const ok = reviewSchema.body.safeParse({ result: 'PASSED', recap_link: '  https://drive.google.com/file/d/abc  ' });
  assert.equal(ok.success, true);
  assert.equal(ok.data.recap_link, 'https://drive.google.com/file/d/abc');
  const empty = reviewSchema.body.safeParse({ result: 'PASSED', recap_link: '   ' });
  assert.equal(empty.success, true);
  assert.equal(empty.data.recap_link, null);
  for (const bad of ['http://drive.google.com/x', 'javascript:alert(1)', 'bukan tautan']) {
    assert.equal(reviewSchema.body.safeParse({ result: 'PASSED', recap_link: bad }).success, false, bad);
  }
});

test('B-06: distributorReviewSchema allows distributor review without recap_file_id and accepts revision_kind', () => {
  const distReview = distributorReviewSchema.body.safeParse({
    result: 'REVISION_REQUIRED',
    notes: 'Perlu revisi rasm usmani',
    revision_kind: 'NASKAH_PERBAIKAN',
  });
  assert.ok(distReview.success, 'distributorReviewSchema harus mengizinkan keputusan tanpa recap_file_id');
});

test('B-06: reviewSchema and distributorReviewSchema allow empty/omitted notes', () => {
  const pentashihNoNotes = reviewSchema.body.safeParse({
    result: 'PASSED',
    recap_file_id: '123e4567-e89b-12d3-a456-426614174000',
  });
  assert.ok(pentashihNoNotes.success, 'reviewSchema harus mengizinkan catatan kosong atau diabaikan');
  assert.equal(pentashihNoNotes.data.notes, '');

  const distNoNotes = distributorReviewSchema.body.safeParse({
    result: 'PASSED',
  });
  assert.ok(distNoNotes.success, 'distributorReviewSchema harus mengizinkan catatan kosong');
  assert.equal(distNoNotes.data.notes, '');
});

test('B-06: recordReview requires existing StoredFile and updates all assigned juz items collectively', async () => {
  const originalTx = prisma.$transaction;
  let updatedJuz = null;
  let createdReview = null;

  try {
    prisma.$transaction = async (callback) => {
      const mockTx = {
        $queryRaw: async () => [],
        assignment: {
          findUnique: async () => ({
            id: 'assign-1',
            assignee_id: 'pentashih-1',
            registration_id: 'reg-1',
            status: 'IN_PROGRESS',
            reviews: [],
            juz_items: [
              { id: 'juz-1', juz_number: 1, result: null },
              { id: 'juz-2', juz_number: 2, result: null },
            ],
          }),
          update: async () => ({ status: 'COMPLETED' }),
        },
        registration: {
          findUnique: async () => ({
            id: 'reg-1',
            status: 'TASHIH_IN_PROGRESS',
          }),
        },
        storedFile: {
          findUnique: async ({ where }) => {
            if (where.id === '123e4567-e89b-12d3-a456-426614174000') {
              return { id: where.id, mime_type: 'application/pdf' };
            }
            return null;
          },
        },
        assignmentJuz: {
          updateMany: async (args) => {
            updatedJuz = args;
            return { count: 2 };
          },
        },
        tashihReview: {
          create: async ({ data }) => {
            createdReview = { id: 'rev-1', ...data };
            return createdReview;
          },
        },
        auditLog: {
          create: async () => ({}),
        },
      };
      return callback(mockTx);
    };

    // 1. Berkas rekap tidak ditemukan di storage -> throws 404
    await assert.rejects(
      () => recordReview(
        'assign-1',
        {
          result: 'PASSED',
          notes: 'Telaah selesai',
          recap_file_id: '999e4567-e89b-12d3-a456-426614174999',
        },
        { id: 'pentashih-1', roles: ['PENTASHIH'] }
      ),
      (err) => {
        assert.equal(err.statusCode, 404);
        assert.ok(err.message.includes('Berkas rekapan yang diunggah tidak ditemukan'));
        return true;
      }
    );

    // 1b. Ada juz Perlu Perbaikan tapi hasil umum Lolos -> 422, tidak ada juz yang ditulis
    await assert.rejects(
      () => recordReview(
        'assign-1',
        { result: 'PASSED', juz_items: [{ juz_number: 1, result: 'PASSED' }, { juz_number: 2, result: 'REVISION_REQUIRED' }] },
        { id: 'pentashih-1', roles: ['PENTASHIH'] }
      ),
      (err) => err.statusCode === 422 && /Perlu Perbaikan Naskah/.test(err.message)
    );
    assert.equal(updatedJuz, null);

    // 2. Berkas rekap valid -> sukses, juz_items diupdate keseluruhan, tashih_review tersimpan
    const res = await recordReview(
      'assign-1',
      {
        result: 'PASSED',
        notes: 'Seluruh juz 1-2 lolos bersih',
        recap_file_id: '123e4567-e89b-12d3-a456-426614174000',
      },
      { id: 'pentashih-1', roles: ['PENTASHIH'] }
    );

    assert.equal(res.id, 'rev-1');
    assert.equal(res.recap_file_id, '123e4567-e89b-12d3-a456-426614174000');
    assert.equal(updatedJuz.data.result, 'PASSED');
    assert.equal(createdReview.recap_file_id, '123e4567-e89b-12d3-a456-426614174000');
  } finally {
    prisma.$transaction = originalTx;
  }
});

test('B-06: approveDistribution tidak lagi menolak karena berkas rekap (rekap opsional)', async () => {
  const originalTx = prisma.$transaction;

  try {
    prisma.$transaction = async (callback) => {
      const mockTx = {
        $queryRaw: async () => [],
        registration: {
          findUnique: async () => ({
            id: 'reg-1',
            status: 'TASHIH_IN_PROGRESS',
          }),
        },
        assignment: {
          findFirst: async () => ({ iteration: 1 }),
          findMany: async () => [
            {
              id: 'a1',
              status: 'COMPLETED',
              reviews: [{ id: 'r1', result: 'PASSED', recap_file_id: null }],
            },
          ],
        },
      };
      return callback(mockTx);
    };

    // Kelengkapan tidak lagi gagal karena rekap; bila gagal, penyebabnya hal lain dari mock ini.
    await approveDistribution(
      'reg-1',
      { result: 'PASSED', notes: 'Rekomendasi STT' },
      { id: 'dist-1', roles: ['DISTRIBUTOR'] }
    ).catch(err => {
      assert.doesNotMatch(err.message, /dokumen rekap hasil telaah internal belum diunggah/i);
    });
  } finally {
    prisma.$transaction = originalTx;
  }
});
