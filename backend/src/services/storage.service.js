import { randomUUID, createHash } from 'node:crypto';
import { mkdir, writeFile, readFile, unlink } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import yauzl from 'yauzl';
import { prisma } from '../config/database.js';
import { fail, audit } from './workflow-utils.js';
import { executeAntivirusScan } from './clamav.service.js';
import { scanPdfSecurity } from './secure-document.service.js';

const root = fileURLToPath(new URL('../../storage/private/', import.meta.url));
export const MAX_UPLOAD_BYTES = 15 * 1024 * 1024; // 15 MB global body limit
export const MAX_APK_BYTES = 10 * 1024 * 1024; // 10 MB for APK files
export const MAX_DOC_BYTES = 10 * 1024 * 1024;
export const MAX_ZIP_ENTRIES = 10000;

// Batas 2 MB khusus berkas pendaftaran awal (surat permohonan, cover, contoh halaman) — field label dikirim via header x-file-label
export const REDUCED_MAX_BYTES = 2 * 1024 * 1024;
export const RECAP_FIELD_LABEL = 'Berkas Rekapan Telaah';
export const REDUCED_LIMIT_FIELD_LABELS = new Set(['Surat Permohonan', 'Contoh Halaman Mushaf', RECAP_FIELD_LABEL]);
// Cover mushaf: batas 5 MB dan boleh semua format gambar umum. Format tambahan hanya untuk cover agar berkas lain
// (logo, surat) yang dipakai di PDF tetap PNG/JPEG. SVG tidak diterima karena bisa memuat skrip.
export const COVER_FIELD_LABEL = 'Gambar Cover / Sampul Mushaf';
export const COVER_MAX_BYTES = 5 * 1024 * 1024;
export const COVER_ONLY_IMAGE_MIMES = ['image/gif', 'image/bmp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif'];
export const COVER_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', ...COVER_ONLY_IMAGE_MIMES];
// Batas ukuran per label isian; null = batas umum per tipe berkas.
export const fieldMaxBytes = (label) => label === COVER_FIELD_LABEL ? COVER_MAX_BYTES
  : REDUCED_LIMIT_FIELD_LABELS.has(label) ? REDUCED_MAX_BYTES : null;

export const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MIME_DOC = 'application/msword';
export const MIME_APK = 'application/vnd.android.package-archive';

// Content-type yang boleh dikirim klien untuk satu isi berkas (termasuk alias browser/OS & konversi gambar lintas format aman)
const COMPATIBLE_CLIENT_MIMES = {
  'application/pdf': [
    'application/pdf',
    'application/x-pdf',
    'application/acrobat',
    'applications/vnd.pdf',
    'text/pdf',
    'text/x-pdf',
    'application/octet-stream',
  ],
  'image/png': [
    'image/png',
    'image/x-png',
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/webp',
    'application/octet-stream',
  ],
  'image/jpeg': [
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'image/png',
    'image/x-png',
    'image/webp',
    'application/octet-stream',
  ],
  'image/webp': [
    'image/webp',
    'image/png',
    'image/x-png',
    'image/jpeg',
    'image/jpg',
    'image/pjpeg',
    'application/octet-stream',
  ],
  [MIME_APK]: [MIME_APK, 'application/octet-stream', 'application/zip', 'application/x-zip-compressed'],
  [MIME_DOCX]: [MIME_DOCX, 'application/octet-stream', 'application/zip', 'application/x-zip-compressed'],
  [MIME_DOC]: [MIME_DOC, 'application/octet-stream'],
};

const EXPECTED_MIMES_BY_EXTENSION = {
  '.pdf': ['application/pdf'],
  ...Object.fromEntries(['.png', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif', '.heic', '.heif']
    .map(ext => [ext, COVER_IMAGE_MIMES])),
  '.doc': [MIME_DOC],
  '.docx': [MIME_DOCX],
  '.apk': [MIME_APK],
};

const NORMALIZED_IMAGE_EXT = {
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/tiff': '.tiff',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
};
const IMAGE_FILE_EXTS = Object.keys(EXPECTED_MIMES_BY_EXTENSION).filter(ext => ext !== '.pdf' && !['.doc', '.docx', '.apk'].includes(ext));

const PDF_FORBIDDEN_PREFIXES = ['<!doctype', '<html', '<script', '<?php', '<svg'];

function decodeSafeHeader(value) {
  if (typeof value !== 'string') return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    decoded = value;
  }
  const cleaned = decoded.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return cleaned || null;
}

function sanitizeFileName(originalName) {
  const decoded = decodeSafeHeader(originalName);
  if (!decoded) return null;
  return path.basename(decoded.replace(/[\\/]/g, '/')).slice(0, 255) || null;
}

function formatUploadSubject(fileName = null, fieldLabel = null) {
  if (fieldLabel && fileName) return `Berkas '${fieldLabel}' (${fileName})`;
  if (fileName) return `Berkas (${fileName})`;
  if (fieldLabel) return `Berkas '${fieldLabel}'`;
  return 'Berkas';
}

// Ekstensi di luar daftar (mis. "surat.hta") ditambah ekstensi sesuai isinya, agar tidak dijalankan sebagai program setelah diunduh.
export function appendKnownExtension(fileName, detectedMime) {
  const ext = NORMALIZED_IMAGE_EXT[detectedMime]
    || Object.keys(EXPECTED_MIMES_BY_EXTENSION).find(key => EXPECTED_MIMES_BY_EXTENSION[key].includes(detectedMime));
  return `${fileName.slice(0, 250)}${ext || ''}`;
}

function normalizeImageFileName(safeFileName, detectedMime) {
  const targetExt = NORMALIZED_IMAGE_EXT[detectedMime];
  if (!safeFileName || !targetExt) return safeFileName;
  const currentExt = path.extname(safeFileName).toLowerCase();
  if (detectedMime === 'image/jpeg' && ['.jpg', '.jpeg', '.jfif'].includes(currentExt)) {
    return safeFileName;
  }
  if (detectedMime === 'image/tiff' && currentExt === '.tif') return safeFileName;
  if (currentExt === targetExt) return safeFileName;
  if (IMAGE_FILE_EXTS.includes(currentExt)) {
    return `${safeFileName.slice(0, -currentExt.length)}${targetExt}`;
  }
  return safeFileName;
}

async function resolveUploadedBytes(bytesOrFile) {
  if (Buffer.isBuffer(bytesOrFile)) return bytesOrFile;
  if (bytesOrFile && typeof bytesOrFile === 'object') {
    if (Buffer.isBuffer(bytesOrFile.buffer) && bytesOrFile.buffer.length > 0) {
      return bytesOrFile.buffer;
    }
    if (typeof bytesOrFile.path === 'string' && bytesOrFile.path.trim()) {
      return readFile(bytesOrFile.path);
    }
  }
  return bytesOrFile;
}

/**
 * @param {Buffer} bytes
 * @param {string|null} zipKind isi ZIP yang sudah diperiksa: 'docx' | 'apk'.
 *   Null berarti belum diperiksa dan ZIP diasumsikan APK (perilaku lama).
 * @param {{ fileName?: string|null, fieldLabel?: string|null }} [context]
 */
export function detectMime(bytes, zipKind = null, context = {}) {
  const subject = formatUploadSubject(context?.fileName, context?.fieldLabel);
  if (!Buffer.isBuffer(bytes) || !bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
    fail(400, `${subject} belum dipilih, kosong, atau melebihi batas yang didukung (PDF/gambar/Word max 10 MB, APK max 10 MB, total max 15 MB). Pilih berkas yang lebih kecil, lalu unggah kembali.`);
  }
  // Sesuai spesifikasi PDF (ISO 32000), %PDF- dapat muncul di dalam 1024 byte pertama (mis. setelah UTF-8 BOM / whitespace)
  const pdfHeadSlice = bytes.subarray(0, 1024);
  const pdfHeaderOffset = pdfHeadSlice.indexOf(Buffer.from('%PDF-'));
  if (pdfHeaderOffset !== -1) {
    const prefixLower = pdfHeadSlice.subarray(0, pdfHeaderOffset).toString('latin1').toLowerCase();
    const hasForbiddenPrefix = PDF_FORBIDDEN_PREFIXES.some((marker) => prefixLower.includes(marker));
    const pdfTailSlice = bytes.subarray(Math.max(0, bytes.length - 4096));
    if (!hasForbiddenPrefix && pdfTailSlice.includes(Buffer.from('%%EOF'))) {
      if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (PDF) melebihi batas ukuran 10 MB. Harap perkecil ukuran dokumen PDF, lalu unggah kembali.`);
      return 'application/pdf';
    }
  }
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (PNG) melebihi batas ukuran 10 MB. Harap perkecil ukuran gambar, lalu unggah kembali.`);
    return 'image/png';
  }
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) {
    if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (JPEG) melebihi batas ukuran 10 MB. Harap perkecil ukuran gambar, lalu unggah kembali.`);
    return 'image/jpeg';
  }
  if (bytes.length >= 12 && bytes.subarray(0, 4).toString('ascii') === 'RIFF' && bytes.subarray(8, 12).toString('ascii') === 'WEBP') {
    if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (WEBP) melebihi batas ukuran 10 MB. Harap perkecil ukuran gambar, lalu unggah kembali.`);
    return 'image/webp';
  }
  const coverImage = detectCoverOnlyImage(bytes);
  if (coverImage) {
    if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (gambar) melebihi batas ukuran 10 MB. Harap perkecil ukuran gambar, lalu unggah kembali.`);
    return coverImage;
  }
  // Word 97-2003 (.doc): kontainer OLE2 Compound File
  if (bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]))) {
    if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (Word) melebihi batas ukuran 10 MB. Harap perkecil ukuran dokumen, lalu unggah kembali.`);
    return MIME_DOC;
  }
  if (bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4B, 0x03, 0x04]))) {
    if (zipKind === 'docx') {
      if (bytes.length > MAX_DOC_BYTES) fail(400, `${subject} (Word) melebihi batas ukuran 10 MB. Harap perkecil ukuran dokumen, lalu unggah kembali.`);
      return MIME_DOCX;
    }
    if (bytes.length > MAX_APK_BYTES) fail(400, `${subject} (APK Android) melebihi batas ukuran 10 MB. Harap kompres atau gunakan versi yang lebih kecil.`);
    return MIME_APK;
  }
  fail(400, `${subject} tidak dikenali sebagai PDF, gambar (PNG, JPEG, WEBP; khusus cover juga GIF, BMP, TIFF, AVIF, HEIC), Word (.doc/.docx), atau APK Android yang didukung. Ekspor ulang ke salah satu format tersebut; mengganti nama atau ekstensi berkas saja tidak cukup.`);
}

// GIF, BMP, TIFF, AVIF, HEIC/HEIF dikenali dari tanda tangan biner, bukan dari nama/ekstensi berkas.
export function detectCoverOnlyImage(bytes) {
  const ascii = (from, to) => bytes.subarray(from, to).toString('latin1');
  if (bytes.length >= 6 && ['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (bytes.length >= 26 && ascii(0, 2) === 'BM' && bytes.readUInt32LE(2) === bytes.length) return 'image/bmp';
  if (bytes.length >= 4 && (bytes.subarray(0, 4).equals(Buffer.from([0x49, 0x49, 0x2A, 0x00]))
    || bytes.subarray(0, 4).equals(Buffer.from([0x4D, 0x4D, 0x00, 0x2A])))) return 'image/tiff';
  if (bytes.length >= 12 && ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (['avif', 'avis'].includes(brand)) return 'image/avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1'].includes(brand)) return 'image/heif';
  }
  return null;
}

/**
 * Validates APK archive structure by reading ZIP entries with yauzl.
 *
 * Rules:
 * 1. Must contain AndroidManifest.xml
 * 2. Must contain classes.dex (or classes*.dex) or resources.arsc
 * 3. Must not contain directory traversal paths ('../' or '..\')
 * 4. Must not exceed MAX_ZIP_ENTRIES
 */
export async function validateApkArchive(bytes) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (err, zipfile) => {
      if (err) {
        return reject({
          statusCode: 400,
          message: `Berkas arsip APK rusak atau tidak dapat dibaca: ${err.message}`,
        });
      }

      let entryCount = 0;
      let hasManifest = false;
      let hasDexOrArsc = false;

      zipfile.readEntry();

      zipfile.on('entry', (entry) => {
        entryCount++;
        if (entryCount > MAX_ZIP_ENTRIES) {
          zipfile.close();
          return reject({
            statusCode: 400,
            message: `Berkas APK melebihi batas maksimum ${MAX_ZIP_ENTRIES} entri berkas.`,
          });
        }

        const fileName = entry.fileName;
        if (fileName.includes('../') || fileName.includes('..\\') || path.isAbsolute(fileName)) {
          zipfile.close();
          return reject({
            statusCode: 400,
            message: 'Berkas APK memuat entri jalur tidak aman (directory traversal).',
          });
        }

        if (fileName === 'AndroidManifest.xml') {
          hasManifest = true;
        }

        if (
          fileName === 'classes.dex' ||
          (fileName.startsWith('classes') && fileName.endsWith('.dex')) ||
          fileName === 'resources.arsc'
        ) {
          hasDexOrArsc = true;
        }

        zipfile.readEntry();
      });

      zipfile.on('end', () => {
        if (!hasManifest) {
          return reject({
            statusCode: 400,
            message: 'Berkas ZIP tidak memuat AndroidManifest.xml. Berkas ini bukan paket aplikasi Android (APK) yang sah.',
          });
        }

        if (!hasDexOrArsc) {
          return reject({
            statusCode: 400,
            message: 'Berkas APK tidak memuat classes.dex atau resources.arsc. Berkas ini bukan paket aplikasi Android (APK) yang lengkap dan sah.',
          });
        }

        resolve({ entryCount, hasManifest, hasDexOrArsc });
      });

      zipfile.on('error', (zipErr) => {
        let msg = zipErr.message;
        if (msg.includes('invalid relative path') || msg.includes('..')) {
          msg = `Berkas APK memuat entri jalur tidak aman (directory traversal): ${zipErr.message}`;
        } else {
          msg = `Terjadi kesalahan saat membaca paket APK: ${zipErr.message}`;
        }
        reject({
          statusCode: 400,
          message: msg,
        });
      });
    });
  });
}

/**
 * Membedakan isi arsip ZIP: DOCX (OOXML Word) vs APK. Keduanya berbagi magic bytes PK\x03\x04,
 * jadi isinya harus dibaca, bukan ekstensi atau content-type kiriman klien.
 * @returns {Promise<'docx'|'apk'>}
 */
export async function classifyZipArchive(bytes) {
  return new Promise((resolve, reject) => {
    yauzl.fromBuffer(bytes, { lazyEntries: true, validateEntrySizes: true }, (err, zipfile) => {
      if (err) {
        return reject({ statusCode: 400, message: `Berkas arsip rusak atau tidak dapat dibaca: ${err.message}` });
      }
      let entryCount = 0;
      let isDocx = false;
      zipfile.readEntry();
      zipfile.on('entry', (entry) => {
        entryCount++;
        if (entryCount > MAX_ZIP_ENTRIES) {
          zipfile.close();
          return reject({ statusCode: 400, message: `Berkas arsip melebihi batas maksimum ${MAX_ZIP_ENTRIES} entri berkas.` });
        }
        if (entry.fileName === 'word/document.xml') {
          isDocx = true;
          zipfile.close();
          return resolve('docx');
        }
        zipfile.readEntry();
      });
      zipfile.on('end', () => resolve(isDocx ? 'docx' : 'apk'));
      zipfile.on('error', (zipErr) => reject({ statusCode: 400, message: `Terjadi kesalahan saat membaca arsip: ${zipErr.message}` }));
    });
  });
}

export async function upload(bytesOrFile, mime, user, originalName = null, fieldLabel = null) {
  const bytes = await resolveUploadedBytes(bytesOrFile);
  const rawFileName = sanitizeFileName(
    originalName || (bytesOrFile && typeof bytesOrFile === 'object' ? bytesOrFile.originalname : null)
  );
  const safeFieldLabel = decodeSafeHeader(fieldLabel);
  const subject = formatUploadSubject(rawFileName, safeFieldLabel);
  const normalizedMime = String(mime || (bytesOrFile && typeof bytesOrFile === 'object' ? bytesOrFile.mimetype : '') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();

  // ZIP bisa berupa DOCX atau APK; isinya diperiksa dulu agar deteksi tipe tidak salah
  let zipKind = null;
  if (Buffer.isBuffer(bytes) && bytes.subarray(0, 4).equals(Buffer.from([0x50, 0x4B, 0x03, 0x04]))) {
    try {
      zipKind = await classifyZipArchive(bytes);
    } catch (zipErr) {
      fail(zipErr.statusCode || 400, zipErr.message || `${subject} tidak dapat dibaca sebagai arsip yang valid.`);
    }
  }

  const detected = detectMime(bytes, zipKind, { fileName: rawFileName, fieldLabel: safeFieldLabel });
  const maxBytes = fieldMaxBytes(safeFieldLabel);
  if (maxBytes && bytes.length > maxBytes) {
    fail(400, `${subject} melebihi batas ukuran ${maxBytes / (1024 * 1024)} MB. Harap perkecil ukuran berkas, lalu unggah kembali.`);
  }
  if (COVER_ONLY_IMAGE_MIMES.includes(detected) && safeFieldLabel !== COVER_FIELD_LABEL) {
    fail(400, `${subject} berformat ${detected.replace('image/', '').toUpperCase()}. Format ini hanya diterima untuk gambar cover; gunakan PNG, JPEG, atau WEBP.`);
  }
  // Cover: semua jenis content-type gambar dari browser diterima selama isi berkasnya memang gambar.
  const compatibleMimes = safeFieldLabel === COVER_FIELD_LABEL && COVER_IMAGE_MIMES.includes(detected)
    ? [normalizedMime].filter(m => m.startsWith('image/') || m === 'application/octet-stream')
    : COMPATIBLE_CLIENT_MIMES[detected] || [detected];
  const ext = rawFileName ? path.extname(rawFileName).toLowerCase() : '';
  const allowedByExt = EXPECTED_MIMES_BY_EXTENSION[ext];
  const extMatches = !allowedByExt || allowedByExt.includes(detected);

  if (!compatibleMimes.includes(normalizedMime) || !extMatches) {
    fail(400, `${subject} tidak sesuai dengan isi berkasnya. Pilih ulang berkas asli dalam format PDF, PNG, JPEG, WEBP, Word (.doc/.docx), atau APK, lalu unggah kembali.`);
  }

  const safeFileName = ext && !allowedByExt ? appendKnownExtension(rawFileName, detected) : normalizeImageFileName(rawFileName, detected);

  // Validasi struktur berkas paket APK Android menggunakan daftar entri ZIP riil
  if (detected === MIME_APK) {
    try {
      await validateApkArchive(bytes);
    } catch (apkErr) {
      fail(apkErr.statusCode || 400, apkErr.message || 'Validasi paket APK gagal.');
    }
  }

  // Pemeriksaan string uji standar antivirus EICAR (hanya untuk pengujian integrasi non-destruktif)
  const eicarSig = 'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*';
  if (bytes.includes(Buffer.from(eicarSig))) {
    fail(400, 'Berkas terdeteksi mengandung string uji standar antivirus (EICAR). Unggahan ditolak.');
  }

  const id = randomUUID();
  await mkdir(root, { recursive: true });
  const targetPath = path.join(root, id);
  await writeFile(targetPath, bytes, { flag: 'wx' });

  // Pemindaian malware menggunakan ClamAV clamd daemon (INSTREAM socket); PDF juga ditolak bila memuat skrip atau berkas tertanam.
  try {
    const scanResult = detected === 'application/pdf'
      ? { clean: (await scanPdfSecurity(bytes)).is_clean }
      : await executeAntivirusScan(bytes);
    if (!scanResult.clean) {
      await unlink(targetPath).catch(() => {});
      fail(400, `Berkas terdeteksi mengandung malware (${scanResult.virus || 'ancaman terdeteksi'}) oleh pemindai ClamAV.`);
    }
  } catch (scanErr) {
    if (scanErr.statusCode === 503) {
      await unlink(targetPath).catch(() => {});
      fail(503, 'Pemindai antivirus tidak tersedia. Unggahan ditolak hingga pemindai dapat digunakan.');
    } else {
      await unlink(targetPath).catch(() => {});
      if (scanErr.statusCode) {
        fail(scanErr.statusCode, scanErr.message);
      }
      throw scanErr;
    }
  }

  try {
    return await prisma.$transaction(async tx => {
      const file = await tx.storedFile.create({ data: {
        id, owner_id: user.id, file_name: safeFileName, mime_type: detected, file_size: bytes.length,
        checksum: createHash('sha256').update(bytes).digest('hex'),
      } });
      await audit(tx, user, 'UPLOAD', 'StoredFile', id, file);
      return file;
    });
  } catch (error) {
    await unlink(targetPath).catch(() => {});
    throw error;
  }
}

export async function ownedFile(db, id, user) {
  const file = await db.storedFile.findUnique({ where: { id } });
  if (!file || file.owner_id !== user.id) fail(403, 'Berkas tidak tersedia untuk akun Anda. Unggah berkas menggunakan akun yang sedang masuk, lalu pilih hasil unggahan tersebut.');
  return file;
}

export async function readStoredFile(id) {
  const cleanIdMatch = String(id).match(/^[0-9a-f-]{36}/i);
  if (!cleanIdMatch) fail(404, 'Berkas tidak ditemukan.');
  const cleanId = cleanIdMatch[0];

  const exactPath = path.join(root, id);
  try {
    return await readFile(exactPath);
  } catch (err) {
    if (err.code === 'ENOENT') {
      const fallbacks = [cleanId, cleanId + '.pdf', cleanId + '.png', cleanId + '.jpg', cleanId + '.jpeg', cleanId + '.apk', cleanId + '.doc', cleanId + '.docx'];
      for (const candidate of fallbacks) {
        if (candidate === id) continue;
        try {
          return await readFile(path.join(root, candidate));
        } catch {}
      }
      fail(404, 'Fisik berkas tidak ditemukan di penyimpanan server.');
    }
    throw err;
  }
}


