import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { getDocumentationDetail } from '../../src/services/documentation.service.js';
import { appendKnownExtension } from '../../src/services/storage.service.js';

test('nama lampiran mengikuti jenis berkasnya, bukan selalu .pdf', () => {
  assert.equal(appendKnownExtension('lampiran-1', 'application/pdf'), 'lampiran-1.pdf');
  assert.equal(appendKnownExtension('lampiran-1', 'image/png'), 'lampiran-1.png');
  assert.equal(appendKnownExtension('lampiran-1', 'image/webp'), 'lampiran-1.webp');
  assert.equal(appendKnownExtension('lampiran-1', 'application/vnd.android.package-archive'), 'lampiran-1.apk');
  assert.equal(appendKnownExtension('lampiran-1', 'application/octet-stream'), 'lampiran-1');
});

test('berkas pendaftaran tanpa mime_type dilengkapi dari berkas tersimpan', async () => {
  const original = [prisma.registration.findUnique, prisma.auditLog.findMany, prisma.storedFile.findMany];
  let where;
  prisma.registration.findUnique = async () => ({
    id: 'reg-1', status: 'STT_ISSUED', manuscript_files: [
      { id: 'm1', file_id: 'f1', mime_type: null, file_size: null },
      { id: 'm2', file_id: 'f2', mime_type: 'application/pdf', file_size: 20 },
    ],
  });
  prisma.auditLog.findMany = async () => [];
  prisma.storedFile.findMany = async (args) => { where = args.where; return [{ id: 'f1', mime_type: 'image/png', file_size: 10 }]; };
  try {
    const { manuscript_files: files } = await getDocumentationDetail('reg-1', { id: 'dok-1', roles: ['DOKUMENTATOR'] });
    assert.deepEqual(where, { id: { in: ['f1'] } });
    assert.deepEqual(files.map((f) => [f.mime_type, f.file_size]), [['image/png', 10], ['application/pdf', 20]]);
  } finally {
    [prisma.registration.findUnique, prisma.auditLog.findMany, prisma.storedFile.findMany] = original;
  }
});
