import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectMime,
  classifyZipArchive,
  MIME_DOC,
  MIME_DOCX,
  MIME_APK,
} from '../../src/services/storage.service.js';

/** Membangun arsip ZIP uncompressed minimal yang sah (local header + central dir + EOCD). */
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

const docxBytes = () => createZipBuffer([
  { name: '[Content_Types].xml', content: '<Types/>' },
  { name: 'word/document.xml', content: '<w:document/>' },
]);

const apkBytes = () => createZipBuffer([
  { name: 'AndroidManifest.xml', content: 'manifest' },
  { name: 'classes.dex', content: 'dex' },
]);

test('detectMime mengenali Word 97-2003 (.doc) dari magic bytes OLE2', () => {
  const doc = Buffer.concat([
    Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]),
    Buffer.alloc(512),
  ]);
  assert.equal(detectMime(doc), MIME_DOC);
});

test('detectMime memetakan ZIP ke DOCX hanya bila isinya sudah diklasifikasi docx', () => {
  const zip = docxBytes();
  assert.equal(detectMime(zip, 'docx'), MIME_DOCX);
  // Tanpa klasifikasi, ZIP tetap diperlakukan sebagai APK (perilaku lama)
  assert.equal(detectMime(zip), MIME_APK);
});

test('classifyZipArchive membedakan DOCX dari APK berdasarkan isi arsip', async () => {
  assert.equal(await classifyZipArchive(docxBytes()), 'docx');
  assert.equal(await classifyZipArchive(apkBytes()), 'apk');
});

test('detectMime menolak berkas tak dikenal dengan menyebut Word sebagai format yang didukung', () => {
  assert.throws(
    () => detectMime(Buffer.from('bukan berkas apa pun yang dikenali')),
    (err) => err.statusCode === 400 && err.message.includes('Word (.doc/.docx)')
  );
});
