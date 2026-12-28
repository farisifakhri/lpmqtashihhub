import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { prisma } from '../../src/config/database.js';
import {
  downloadAdminServiceDocument,
  downloadPublicServiceDocument,
} from '../../src/controllers/service-document.controller.js';
import {
  handleServiceDocumentUpload,
  SERVICE_DOCUMENT_MAX_BYTES,
} from '../../src/routes/service-document.routes.js';
import {
  createServiceDocument,
  getServiceDocumentFile,
  listPublicServiceDocuments,
  MAX_SERVICE_DOCUMENT_SIZE,
  MIME_DOCX,
  MIME_PDF,
  validateServiceDocumentFile,
  validateServiceDocumentPdf,
} from '../../src/services/service-document.service.js';
import {
  createServiceDocumentSchema,
  listServiceDocumentsSchema,
  SERVICE_DOCUMENT_CATEGORIES,
  updateServiceDocumentSchema,
} from '../../src/validators/service-document.validator.js';

function createZipBuffer(entries) {
  const fileRecords = [];
  const cdRecords = [];
  let offset = 0;
  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, 'utf8');
    const contentBuf = Buffer.from(content || '');
    const lfh = Buffer.alloc(30 + nameBuf.length);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt32LE(contentBuf.length, 18);
    lfh.writeUInt32LE(contentBuf.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(lfh, 30);
    const cdh = Buffer.alloc(46 + nameBuf.length);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 4);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt32LE(contentBuf.length, 20);
    cdh.writeUInt32LE(contentBuf.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    nameBuf.copy(cdh, 46);
    fileRecords.push(lfh, contentBuf);
    cdRecords.push(cdh);
    offset += lfh.length + contentBuf.length;
  }
  const cdBuf = Buffer.concat(cdRecords);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);
  return Buffer.concat([...fileRecords, cdBuf, eocd]);
}

const validPdfBytes = () => Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF\n');
const validDocxBytes = () => createZipBuffer([
  { name: '[Content_Types].xml', content: '<Types/>' },
  { name: 'word/document.xml', content: '<w:document/>' },
]);

test('service document schemas allow only the six requested categories', () => {
  assert.equal(SERVICE_DOCUMENT_CATEGORIES.length, 6);
  assert.equal(createServiceDocumentSchema.body.safeParse({
    title: 'Pedoman Pentashihan',
    category: 'Pedoman Pentashihan Mushaf Al-Qur’an',
  }).success, true);
  assert.equal(createServiceDocumentSchema.body.safeParse({
    title: 'Dokumen Lain',
    category: 'Kategori Lain',
  }).success, false);
  assert.equal(updateServiceDocumentSchema.body.safeParse({}).success, false);
});

test('service document query parses pagination and publication filters', () => {
  assert.deepEqual(listServiceDocumentsSchema.query.parse({}), { page: 1, limit: 10 });
  assert.deepEqual(listServiceDocumentsSchema.query.parse({
    page: '2',
    limit: '25',
    category: 'Produk LPMQ',
    is_published: 'false',
  }), {
    page: 2,
    limit: 25,
    category: 'Produk LPMQ',
    is_published: false,
  });
  assert.equal(listServiceDocumentsSchema.query.safeParse({ limit: '101' }).success, false);
});

test('public document listing always excludes drafts and scopes an optional category', async () => {
  const originalDelegate = Object.getOwnPropertyDescriptor(prisma, 'serviceDocument');
  const mockDelegate = {};
  try {
    mockDelegate.count = async ({ where }) => {
      assert.deepEqual(where, { is_published: true, category: 'Produk LPMQ' });
      return 1;
    };
    mockDelegate.findMany = async (query) => {
      assert.deepEqual(query.where, { is_published: true, category: 'Produk LPMQ' });
      assert.equal(query.skip, 10);
      assert.equal(query.take, 10);
      assert.equal(query.select.storage_path, undefined);
      return [{ id: 'doc-1', title: 'Dokumen Terbit', category: 'Produk LPMQ' }];
    };
    Object.defineProperty(prisma, 'serviceDocument', { configurable: true, value: mockDelegate });

    const result = await listPublicServiceDocuments({ page: 2, limit: 10, category: 'Produk LPMQ' });
    assert.equal(result.items[0].title, 'Dokumen Terbit');
    assert.deepEqual(result.pagination, { total: 1, page: 2, limit: 10, totalPages: 1 });
  } finally {
    if (originalDelegate) Object.defineProperty(prisma, 'serviceDocument', originalDelegate);
    else delete prisma.serviceDocument;
  }
});

test('public document download rejects unpublished documents', async () => {
  const originalDelegate = Object.getOwnPropertyDescriptor(prisma, 'serviceDocument');
  try {
    Object.defineProperty(prisma, 'serviceDocument', {
      configurable: true,
      value: { findUnique: async () => ({ id: 'doc-1', is_published: false }) },
    });
    await assert.rejects(getServiceDocumentFile('doc-1'), (error) => error.statusCode === 404);
  } finally {
    if (originalDelegate) Object.defineProperty(prisma, 'serviceDocument', originalDelegate);
    else delete prisma.serviceDocument;
  }
});

test('service document upload rejects a spoofed PDF before antivirus processing', async () => {
  await assert.rejects(
    validateServiceDocumentPdf({
      originalname: 'dokumen.pdf',
      buffer: Buffer.from('not a PDF'),
    }),
    (error) => error.statusCode === 400 && /PDF/.test(error.message)
  );
});

test('service document validation accepts valid DOCX and rejects spoofed ZIP or oversized files', async () => {
  const prevAv = process.env.AV_SCAN_MODE;
  process.env.AV_SCAN_MODE = 'off';
  try {
    const validatedDocx = await validateServiceDocumentFile({
      originalname: 'template-surat.docx',
      buffer: validDocxBytes(),
    });
    assert.equal(validatedDocx.fileName, 'template-surat.docx');
    assert.equal(validatedDocx.mimeType, MIME_DOCX);
    assert.equal(validatedDocx.ext, '.docx');

    const plainZip = createZipBuffer([{ name: 'readme.txt', content: 'bukan docx' }]);
    await assert.rejects(
      validateServiceDocumentFile({ originalname: 'palsu.docx', buffer: plainZip }),
      (error) => error.statusCode === 400 && /DOCX/i.test(error.message)
    );

    await assert.rejects(
      validateServiceDocumentFile({ originalname: 'catatan.txt', buffer: Buffer.from('plain text') }),
      (error) => error.statusCode === 400 && /PDF atau DOCX/.test(error.message)
    );

    await assert.rejects(
      validateServiceDocumentFile({
        originalname: 'besar.docx',
        buffer: Buffer.alloc(MAX_SERVICE_DOCUMENT_SIZE + 1),
      }),
      (error) => error.statusCode === 413 && /2 MB/.test(error.message)
    );

    // Berkas tepat 2 MB tetap diterima
    const exactlyMaxPdf = Buffer.concat([
      Buffer.from('%PDF-1.4\n'),
      Buffer.alloc(MAX_SERVICE_DOCUMENT_SIZE - '%PDF-1.4\n%%EOF\n'.length, ' '),
      Buffer.from('%%EOF\n'),
    ]);
    assert.equal(exactlyMaxPdf.length, MAX_SERVICE_DOCUMENT_SIZE);
    const validatedAtLimit = await validateServiceDocumentFile({
      originalname: 'pas-2mb.pdf',
      buffer: exactlyMaxPdf,
    });
    assert.equal(validatedAtLimit.mimeType, MIME_PDF);
  } finally {
    if (prevAv === undefined) delete process.env.AV_SCAN_MODE;
    else process.env.AV_SCAN_MODE = prevAv;
  }
});

test('multer middleware enforces 2 MB limit with clear 413 error message', async () => {
  assert.equal(SERVICE_DOCUMENT_MAX_BYTES, 2 * 1024 * 1024);
  assert.equal(MAX_SERVICE_DOCUMENT_SIZE, 2 * 1024 * 1024);

  const boundary = '----LpmqTestBoundary';
  const payload = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="besar.pdf"\r\nContent-Type: application/pdf\r\n\r\n`),
    Buffer.alloc(SERVICE_DOCUMENT_MAX_BYTES + 1, 0x20),
    Buffer.from(`\r\n--${boundary}--\r\n`),
  ]);
  const req = Readable.from([payload]);
  req.headers = {
    'content-type': `multipart/form-data; boundary=${boundary}`,
    'content-length': String(payload.length),
  };

  const caught = await new Promise((resolve) => {
    handleServiceDocumentUpload(req, {}, (err) => resolve(err));
  });
  assert.equal(caught?.statusCode, 413);
  assert.equal(caught?.code, 'FILE_TOO_LARGE');
  assert.match(caught?.message || '', /2 MB/);
});

test('create and download service document preserves Content-Type and attachment filename for PDF and DOCX', async () => {
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'lpmq-svc-doc-'));
  const prevDir = process.env.SERVICE_DOCUMENTS_STORAGE_DIR;
  const prevAv = process.env.AV_SCAN_MODE;
  process.env.SERVICE_DOCUMENTS_STORAGE_DIR = tempDir;
  process.env.AV_SCAN_MODE = 'off';

  const origTx = prisma.$transaction;
  const origDelegate = Object.getOwnPropertyDescriptor(prisma, 'serviceDocument');
  const savedDocs = new Map();

  try {
    prisma.$transaction = async (fn) => fn({
      serviceDocument: {
        create: async ({ data }) => {
          const row = { id: `doc-${savedDocs.size + 1}`, ...data };
          savedDocs.set(row.id, row);
          return row;
        },
      },
      auditLog: { create: async () => ({}) },
    });
    Object.defineProperty(prisma, 'serviceDocument', {
      configurable: true,
      value: { findUnique: async ({ where }) => savedDocs.get(where.id) || null },
    });

    const user = { id: 'admin-1' };
    const createdPdf = await createServiceDocument({
      data: { title: 'Panduan PDF', category: 'Produk LPMQ', is_published: true },
      file: { originalname: 'panduan.pdf', buffer: validPdfBytes() },
      user,
    });
    const createdDocx = await createServiceDocument({
      data: { title: 'Format Surat DOCX', category: 'Produk LPMQ', is_published: true },
      file: { originalname: 'format-surat.docx', buffer: validDocxBytes() },
      user,
    });

    assert.equal(createdPdf.mime_type, MIME_PDF);
    assert.match(createdPdf.storage_path, /\.pdf$/);
    assert.equal(createdDocx.mime_type, MIME_DOCX);
    assert.match(createdDocx.storage_path, /\.docx$/);

    const mockRes = () => {
      const headers = {};
      return {
        headers,
        statusCode: null,
        body: null,
        setHeader(k, v) { headers[k.toLowerCase()] = v; },
        status(code) { this.statusCode = code; return this; },
        send(payload) { this.body = payload; return this; },
      };
    };

    const resDocx = mockRes();
    await downloadPublicServiceDocument({ params: { id: createdDocx.id } }, resDocx, (err) => { throw err; });
    assert.equal(resDocx.statusCode, 200);
    assert.equal(resDocx.headers['content-type'], MIME_DOCX);
    assert.match(resDocx.headers['content-disposition'], /^attachment; filename="format-surat\.docx"/);
    assert.deepEqual(resDocx.body, validDocxBytes());

    const resPdf = mockRes();
    await downloadAdminServiceDocument({ params: { id: createdPdf.id } }, resPdf, (err) => { throw err; });
    assert.equal(resPdf.statusCode, 200);
    assert.equal(resPdf.headers['content-type'], MIME_PDF);
    assert.match(resPdf.headers['content-disposition'], /^attachment; filename="panduan\.pdf"/);
  } finally {
    prisma.$transaction = origTx;
    if (origDelegate) Object.defineProperty(prisma, 'serviceDocument', origDelegate);
    else delete prisma.serviceDocument;
    if (prevDir === undefined) delete process.env.SERVICE_DOCUMENTS_STORAGE_DIR;
    else process.env.SERVICE_DOCUMENTS_STORAGE_DIR = prevDir;
    if (prevAv === undefined) delete process.env.AV_SCAN_MODE;
    else process.env.AV_SCAN_MODE = prevAv;
    await rm(tempDir, { recursive: true, force: true });
  }
});
