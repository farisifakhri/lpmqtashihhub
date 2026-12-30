import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import { readdir, readFile, stat, writeFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { prisma } from '../../src/config/database.js';
import { detectMime, upload } from '../../src/services/storage.service.js';
import { validateRegulationFile } from '../../src/services/regulation.service.js';
import { validateServiceDocumentFile } from '../../src/services/service-document.service.js';

const storageRoot = fileURLToPath(new URL('../../storage/private/', import.meta.url));
const dummyUser = { id: 'usr-upload-test', roles: ['PENERBIT'] };

const makeValidPdf = (prefix = '') =>
  Buffer.concat([
    Buffer.from(prefix, 'utf8'),
    Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF'),
  ]);

const makeValidPng = () =>
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82]);

const makeValidJpeg = (trailingBytes = []) =>
  Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9, ...trailingBytes]);

const makeValidWebp = () =>
  Buffer.from([
    0x52, 0x49, 0x46, 0x46,
    0x24, 0x00, 0x00, 0x00,
    0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20,
  ]);

async function withMockedUploadTx(fn) {
  const origTx = prisma.$transaction;
  let createdId = null;
  prisma.$transaction = async (callback) => {
    const fakeTx = {
      storedFile: {
        create: async ({ data }) => {
          createdId = data.id;
          return { ...data, created_at: new Date() };
        },
      },
      auditLog: {
        create: async () => ({ id: 'audit-1' }),
      },
    };
    return callback(fakeTx);
  };
  try {
    return await fn();
  } finally {
    prisma.$transaction = origTx;
    if (createdId) {
      await unlink(path.join(storageRoot, createdId)).catch(() => {});
    }
  }
}

test('detectMime mendukung PDF normal, BOM UTF-8, whitespace awal, serta PNG/JPEG/WEBP', () => {
  assert.equal(detectMime(makeValidPdf()), 'application/pdf');
  assert.equal(detectMime(makeValidPdf('\uFEFF')), 'application/pdf');
  assert.equal(detectMime(makeValidPdf('   \r\n  ')), 'application/pdf');
  assert.equal(detectMime(makeValidPng()), 'image/png');
  assert.equal(detectMime(makeValidJpeg()), 'image/jpeg');
  assert.equal(detectMime(makeValidJpeg([0x00, 0x00])), 'image/jpeg');
  assert.equal(detectMime(makeValidWebp()), 'image/webp');
});

test('upload menerima PDF normal, PNG normal, JPEG normal, dan PDF dengan BOM/whitespace', async () => {
  const pdfRecord = await withMockedUploadTx(() =>
    upload(makeValidPdf('\uFEFF \n'), 'application/pdf', dummyUser, 'surat_permohonan.pdf', 'Surat Permohonan')
  );
  assert.equal(pdfRecord.mime_type, 'application/pdf');
  assert.equal(pdfRecord.file_name, 'surat_permohonan.pdf');

  const pngRecord = await withMockedUploadTx(() =>
    upload(makeValidPng(), 'image/png', dummyUser, 'sampul.png', 'Gambar Cover / Sampul Mushaf')
  );
  assert.equal(pngRecord.mime_type, 'image/png');
  assert.equal(pngRecord.file_name, 'sampul.png');

  const jpgAliasRecord = await withMockedUploadTx(() =>
    upload(makeValidJpeg([0x00]), 'image/pjpeg', dummyUser, 'sampul.jpg', 'Gambar Cover / Sampul Mushaf')
  );
  assert.equal(jpgAliasRecord.mime_type, 'image/jpeg');
  assert.equal(jpgAliasRecord.file_name, 'sampul.jpg');

  const xPdfRecord = await withMockedUploadTx(() =>
    upload(makeValidPdf(), 'application/x-pdf', dummyUser, 'contoh_halaman.pdf', 'Contoh Halaman Mushaf')
  );
  assert.equal(xPdfRecord.mime_type, 'application/pdf');
});

test('upload menerima gambar JPEG/WEBP valid berekstensi .png dengan menormalisasi MIME dan ekstensi', async () => {
  const jpgAsPng = await withMockedUploadTx(() =>
    upload(makeValidJpeg(), 'image/png', dummyUser, 'cover_desain.png', 'Gambar Cover / Sampul Mushaf')
  );
  assert.equal(jpgAsPng.mime_type, 'image/jpeg');
  assert.equal(jpgAsPng.file_name, 'cover_desain.jpg');

  const webpAsPng = await withMockedUploadTx(() =>
    upload(makeValidWebp(), 'image/png', dummyUser, 'cover_webp.png', 'Gambar Cover / Sampul Mushaf')
  );
  assert.equal(webpAsPng.mime_type, 'image/webp');
  assert.equal(webpAsPng.file_name, 'cover_webp.webp');
});

test('upload mendukung sumber file Multer diskStorage (file.path) tanpa file.buffer', async () => {
  const tempPath = path.join(os.tmpdir(), `lpmq-disk-upload-${Date.now()}.pdf`);
  await writeFile(tempPath, makeValidPdf('  '));
  try {
    const record = await withMockedUploadTx(() =>
      upload(
        { path: tempPath, originalname: 'disk_surat.pdf', mimetype: 'application/pdf' },
        undefined,
        dummyUser,
        null,
        'Surat Permohonan'
      )
    );
    assert.equal(record.mime_type, 'application/pdf');
    assert.equal(record.file_name, 'disk_surat.pdf');
  } finally {
    await unlink(tempPath).catch(() => {});
  }
});

test('upload menolak file palsu/HTML/EXE/polyglot atau gambar yang di-rename menjadi .pdf dengan detail field & nama file', async () => {
  const rejectCases = [
    {
      bytes: Buffer.from('<html><body>Bukan PDF</body></html>'),
      mime: 'application/pdf',
      name: 'palsu.pdf',
      label: 'Surat Permohonan',
    },
    {
      bytes: Buffer.from('MZ\x90\x00\x03\x00\x00\x00PE_HEADER'),
      mime: 'image/png',
      name: 'trojan.png',
      label: 'Gambar Cover / Sampul Mushaf',
    },
    {
      bytes: Buffer.from('<html><script>alert(1)</script>%PDF-1.4\n%%EOF</html>'),
      mime: 'application/pdf',
      name: 'polyglot.pdf',
      label: 'Contoh Halaman Mushaf',
    },
    {
      bytes: makeValidPng(),
      mime: 'application/pdf',
      name: 'gambar_jadi_pdf.pdf',
      label: 'Surat Permohonan',
    },
    {
      bytes: makeValidJpeg(),
      mime: 'application/octet-stream',
      name: 'foto_rename.pdf',
      label: 'Contoh Halaman Mushaf',
    },
    {
      bytes: makeValidPdf(),
      mime: 'image/png',
      name: 'pdf_jadi_gambar.png',
      label: 'Gambar Cover / Sampul Mushaf',
    },
  ];

  for (const item of rejectCases) {
    await assert.rejects(
      upload(item.bytes, item.mime, dummyUser, item.name, item.label),
      (err) =>
        err.statusCode === 400 &&
        err.message.includes(item.label) &&
        err.message.includes(item.name)
    );
  }
});

const COVER = 'Gambar Cover / Sampul Mushaf';
const makeGif = () => Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1');
const makeBmp = () => { const b = Buffer.alloc(30); b.write('BM', 0, 'latin1'); b.writeUInt32LE(30, 2); return b; };
const makeTiff = () => Buffer.from([0x49, 0x49, 0x2a, 0x00, 8, 0, 0, 0]);
const makeFtyp = (brand) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from(`ftyp${brand}`, 'latin1'), Buffer.alloc(12)]);

test('cover menerima GIF/BMP/TIFF/AVIF/HEIC dengan content-type gambar apa pun', async () => {
  const cases = [
    [makeGif(), 'image/gif', 'cover.gif', 'image/gif'],
    [makeBmp(), 'image/bmp', 'cover.bmp', 'image/bmp'],
    [makeTiff(), 'image/tiff', 'cover.tif', 'image/tiff'],
    [makeFtyp('avif'), 'image/avif', 'cover.avif', 'image/avif'],
    [makeFtyp('heic'), 'application/octet-stream', 'IMG_0001.HEIC', 'image/heic'],
  ];
  for (const [bytes, mime, name, expected] of cases) {
    const stored = await withMockedUploadTx(() => upload(bytes, mime, dummyUser, name, COVER));
    assert.equal(stored.mime_type, expected, name);
  }
});

test('format gambar khusus cover ditolak untuk berkas lain', async () => {
  await assert.rejects(
    withMockedUploadTx(() => upload(makeGif(), 'image/gif', dummyUser, 'logo.gif', 'Logo Penerbit')),
    (err) => err.statusCode === 400 && err.message.includes('hanya diterima untuk gambar cover'),
  );
});

test('cover dibatasi 5 MB, berkas pendaftaran lain tetap 2 MB', async () => {
  const png = (size) => Buffer.concat([makeValidPng(), Buffer.alloc(size - 16)]);
  const ok = await withMockedUploadTx(() => upload(png(4 * 1024 * 1024), 'image/png', dummyUser, 'cover.png', COVER));
  assert.equal(ok.mime_type, 'image/png');
  await assert.rejects(upload(png(5 * 1024 * 1024 + 1), 'image/png', dummyUser, 'cover.png', COVER),
    (err) => err.statusCode === 400 && err.message.includes('5 MB'));
  const bigPdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(2 * 1024 * 1024), Buffer.from('\n%%EOF')]);
  await assert.rejects(upload(bigPdf, 'application/pdf', dummyUser, 's.pdf', 'Surat Permohonan'),
    (err) => err.statusCode === 400 && err.message.includes('2 MB'));
});

test('PDF berisi skrip ditolak di semua pintu unggah dan tidak tertinggal di penyimpanan', async () => {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.catalog.set(PDFName.of('OpenAction'), doc.context.obj({ S: 'JavaScript', JS: PDFString.of('app.alert(1)') }));
  const scripted = Buffer.from(await doc.save());
  const rejected = (err) => err.statusCode === 400 && err.message.includes('konten aktif yang dilarang');
  await assert.rejects(withMockedUploadTx(() => upload(scripted, 'application/pdf', dummyUser, 'surat.pdf')), rejected);
  const sizes = await Promise.all((await readdir(storageRoot, { withFileTypes: true })).filter(item => item.isFile())
    .map(item => stat(path.join(storageRoot, item.name)).then(info => [item.name, info.size])));
  for (const [name] of sizes.filter(([, size]) => size === scripted.length)) {
    assert.notDeepEqual(await readFile(path.join(storageRoot, name)), scripted);
  }
  await assert.rejects(validateRegulationFile(scripted, 'aturan.pdf'), rejected);
  await assert.rejects(validateServiceDocumentFile({ buffer: scripted, originalname: 'sop.pdf' }), rejected);
});

test('nama berkas berekstensi program ditambah ekstensi sesuai isinya', async () => {
  const name = async (bytes, mime, original) => (await withMockedUploadTx(() => upload(bytes, mime, dummyUser, original))).file_name;
  assert.equal(await name(makeValidPdf(), 'application/pdf', 'surat.hta'), 'surat.hta.pdf');
  assert.equal(await name(makeValidPng(), 'image/png', 'logo.pdf.exe'), 'logo.pdf.exe.png');
  assert.equal(await name(makeValidPdf(), 'application/pdf', 'Surat Permohonan.pdf'), 'Surat Permohonan.pdf');
  assert.equal(await name(makeValidPdf(), 'application/pdf', 'surat'), 'surat');
});

test('regulasi hanya menerima dokumen dan gambar yang isinya cocok dengan ekstensinya', async () => {
  const ole = Buffer.from('d0cf11e0a1b11ae1', 'hex');
  const zip = Buffer.from('504b030414000000', 'hex');
  for (const [bytes, original] of [[makeValidPdf(), 'aturan.PDF'], [ole, 'data.xls'], [zip, 'aturan.docx'], [makeValidPng(), 'alur.png'], [makeValidJpeg(), 'alur.jpeg']]) {
    assert.equal(await validateRegulationFile(bytes, original), true, original);
  }
  const html = Buffer.from('<script>alert(1)</script>');
  for (const [bytes, original] of [[Buffer.from('MZ program'), 'aturan.exe'], [html, 'aturan.html'], [html, 'aturan.pdf'], [zip, 'aturan.docm'], [zip, 'aturan'], [zip, undefined]]) {
    await assert.rejects(validateRegulationFile(bytes, original), (err) => err.statusCode === 400 && err.message.includes('Jenis berkas tidak didukung'), String(original));
  }
});
