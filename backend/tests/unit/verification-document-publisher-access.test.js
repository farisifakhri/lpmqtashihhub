import test from 'node:test';
import assert from 'node:assert/strict';
import { getVerificationDocument } from '../../src/services/verification-review.service.js';
import { prisma } from '../../src/config/database.js';

const publisher = { id: 'u-pub', roles: ['PENERBIT'], publisherId: 'pub-1' };
const otherPublisher = { id: 'u-pub-2', roles: ['PENERBIT'], publisherId: 'pub-2' };

const withDoc = async (doc, fn) => {
  const original = prisma.verificationDocument.findUnique;
  prisma.verificationDocument.findUnique = async () => ({ registration: { publisher_id: 'pub-1' }, assignment: null, ...doc });
  try { await fn(); } finally { prisma.verificationDocument.findUnique = original; }
};

test('Penerbit pemilik dapat meninjau Disposisi/Nota Dinas yang resmi diterbitkan (ISSUED)', async () => {
  await withDoc({ id: 'nd-1', document_type: 'NOTA_DINAS_VERIFIKASI', status: 'ISSUED' }, async () => {
    const doc = await getVerificationDocument('nd-1', publisher);
    assert.equal(doc.id, 'nd-1');
  });
});

test('Penerbit pemilik dapat meninjau surat hasil yang sudah terkirim (SENT)', async () => {
  await withDoc({ id: 'sh-1', document_type: 'SURAT_HASIL_VERIFIKASI', status: 'SENT' }, async () => {
    const doc = await getVerificationDocument('sh-1', publisher);
    assert.equal(doc.id, 'sh-1');
  });
});

test('Surat hasil yang gagal terkirim (EMAIL_FAILED) atau masih draf tetap tertutup bagi penerbit', async () => {
  for (const status of ['EMAIL_FAILED', 'SIGNED', 'DRAFT']) {
    await withDoc({ id: 'sh-2', document_type: 'SURAT_HASIL_VERIFIKASI', status }, async () => {
      await assert.rejects(() => getVerificationDocument('sh-2', publisher), (err) => err.statusCode === 403);
    });
  }
});

test('Penerbit lain tidak dapat meninjau Disposisi milik penerbit lain', async () => {
  await withDoc({ id: 'nd-1', document_type: 'NOTA_DINAS_VERIFIKASI', status: 'ISSUED' }, async () => {
    await assert.rejects(() => getVerificationDocument('nd-1', otherPublisher), (err) => err.statusCode === 403);
  });
});
