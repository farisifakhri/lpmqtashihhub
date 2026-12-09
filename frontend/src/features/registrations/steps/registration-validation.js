/**
 * Helper validasi dan normalisasi formulir permohonan naskah baru LPMQ.
 */

export const normalizeWhatsApp = (value) => {
  if (!value) return '';
  let cleaned = value.trim().replace(/[^\d+]/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = '+62' + cleaned.slice(1);
  } else if (cleaned.startsWith('62')) {
    cleaned = '+' + cleaned;
  } else if (!cleaned.startsWith('+') && cleaned.length > 0) {
    cleaned = '+62' + cleaned;
  }
  return cleaned;
};

export const validateWhatsApp = (value) => {
  if (!value || !value.trim()) return null;
  const normalized = normalizeWhatsApp(value);
  const regex = /^\+62[2-9][0-9]{7,12}$/;
  if (!regex.test(normalized)) {
    return 'Format nomor WhatsApp tidak valid. Gunakan format seperti 081234567890 atau +6281234567890 (minimal 10 digit).';
  }
  return null;
};

export const validateEmail = (value) => {
  if (!value || !value.trim()) return null;
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!regex.test(value.trim().toLowerCase())) {
    return 'Format alamat email tidak valid (contoh: pj.mushaf@penerbit.com).';
  }
  return null;
};

export const isValidOplah = (value) => {
  const normalized = String(value ?? '').trim();
  const amount = Number(normalized);
  return normalized !== '' && Number.isInteger(amount) && amount >= 1 && amount <= 10_000_000;
};

export const validateSizeRows = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) {
    return { index: 0, field: 'ukuran', message: 'Ukuran (cm) wajib diisi.' };
  }

  for (const [index, row] of rows.entries()) {
    if (typeof row?.ukuran !== 'string' || !row.ukuran.trim()) {
      return {
        index,
        field: 'ukuran',
        message: `Ukuran (cm) pada entri ${index + 1} wajib diisi.`,
      };
    }

    if (!String(row.oplah ?? '').trim()) {
      return {
        index,
        field: 'oplah',
        message: `Oplah pada entri ${index + 1} wajib diisi.`,
      };
    }

    const amount = Number(row.oplah);
    if (!Number.isInteger(amount) || amount < 1) {
      return {
        index,
        field: 'oplah',
        message: `Oplah pada entri ${index + 1} harus berupa bilangan bulat minimal 1.`,
      };
    }

    if (amount > 10_000_000) {
      return {
        index,
        field: 'oplah',
        message: `Oplah pada entri ${index + 1} maksimal 10.000.000 eksemplar.`,
      };
    }
  }

  return null;
};

export const validateHttpsUrl = (value) => {
  if (!value || !value.trim()) return null;
  if (value.trim().length > 191) return 'Tautan maksimal 191 karakter. Gunakan tautan pendek/berbagi.';

  try {
    const parsedUrl = new URL(value.trim());
    if (parsedUrl.protocol === 'https:') return null;
  } catch {
    return 'Tautan aplikasi harus berupa URL HTTPS yang valid.';
  }

  return 'Tautan aplikasi harus menggunakan protokol HTTPS.';
};

export const formatFileSize = (bytes) => {
  if (!bytes || bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

const CLIENT_MIME_ALIASES = {
  'application/pdf': ['application/pdf', 'application/x-pdf'],
  'image/png': ['image/png', 'image/x-png'],
  'image/jpeg': ['image/jpeg', 'image/jpg', 'image/pjpeg'],
  'image/webp': ['image/webp'],
};

const PDF_FORBIDDEN_PREFIXES = ['<!doctype', '<html', '<script', '<?php', '<svg'];

const isAllowedClientMime = (fileType, allowedMimes = []) => {
  if (!fileType) return true;
  const normalized = fileType.split(';')[0].trim().toLowerCase();
  if (allowedMimes.includes(normalized)) return true;
  return allowedMimes.some((allowed) => (CLIENT_MIME_ALIASES[allowed] || []).includes(normalized));
};

const readFileSliceBytes = async (blob) => {
  if (!blob) return new Uint8Array(0);
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result || []));
    reader.onerror = () => reject(reader.error || new Error('Gagal membaca isi berkas.'));
    reader.readAsArrayBuffer(blob);
  });
};

const findAsciiSequence = (bytes, needle) => {
  const target = Array.from(needle, (ch) => ch.charCodeAt(0));
  if (bytes.length < target.length) return -1;
  outer: for (let i = 0; i <= bytes.length - target.length; i += 1) {
    for (let j = 0; j < target.length; j += 1) {
      if (bytes[i + j] !== target[j]) continue outer;
    }
    return i;
  }
  return -1;
};

const bytesStartWith = (bytes, signature) =>
  bytes.length >= signature.length && signature.every((val, idx) => bytes[idx] === val);

const decodeLatin1 = (bytes) => Array.from(bytes, (b) => String.fromCharCode(b)).join('');

export const detectFileSignature = async (file) => {
  if (!file || typeof file.slice !== 'function' || file.size === 0) return null;

  const headBytes = await readFileSliceBytes(file.slice(0, 1024));
  const pdfOffset = findAsciiSequence(headBytes, '%PDF-');
  if (pdfOffset !== -1) {
    const prefixLower = decodeLatin1(headBytes.subarray(0, pdfOffset)).toLowerCase();
    const hasForbiddenPrefix = PDF_FORBIDDEN_PREFIXES.some((marker) => prefixLower.includes(marker));
    const tailStart = Math.max(0, file.size - 4096);
    const tailBytes = tailStart === 0 && file.size <= 1024
      ? headBytes
      : await readFileSliceBytes(file.slice(tailStart, file.size));
    if (!hasForbiddenPrefix && findAsciiSequence(tailBytes, '%%EOF') !== -1) {
      return 'application/pdf';
    }
    return null;
  }

  if (bytesStartWith(headBytes, [137, 80, 78, 71, 13, 10, 26, 10])) {
    return 'image/png';
  }
  if (headBytes.length >= 4 && headBytes[0] === 255 && headBytes[1] === 216 && headBytes[2] === 255) {
    return 'image/jpeg';
  }
  if (
    headBytes.length >= 12 &&
    decodeLatin1(headBytes.subarray(0, 4)) === 'RIFF' &&
    decodeLatin1(headBytes.subarray(8, 12)) === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (bytesStartWith(headBytes, [0x50, 0x4b, 0x03, 0x04])) {
    return 'application/vnd.android.package-archive';
  }
  // Format gambar tambahan khusus cover (sama dengan deteksi backend).
  const ascii = (from, to) => decodeLatin1(headBytes.subarray(from, to));
  if (['GIF87a', 'GIF89a'].includes(ascii(0, 6))) return 'image/gif';
  if (headBytes.length >= 26 && ascii(0, 2) === 'BM'
    && new DataView(headBytes.buffer, headBytes.byteOffset).getUint32(2, true) === file.size) return 'image/bmp';
  if (bytesStartWith(headBytes, [0x49, 0x49, 0x2a, 0x00]) || bytesStartWith(headBytes, [0x4d, 0x4d, 0x00, 0x2a])) return 'image/tiff';
  if (ascii(4, 8) === 'ftyp') {
    const brand = ascii(8, 12);
    if (['avif', 'avis'].includes(brand)) return 'image/avif';
    if (['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis'].includes(brand)) return 'image/heic';
    if (['mif1', 'msf1'].includes(brand)) return 'image/heif';
  }
  return null;
};

// Cover mushaf: semua format gambar umum (tanpa SVG, yang bisa memuat skrip), maksimal 5 MB.
export const COVER_IMAGE_MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif'];
export const COVER_IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif', '.heic', '.heif'];
export const COVER_MAX_BYTES = 5 * 1024 * 1024;

export const validateSelectedFile = (file, { allowedExtensions, allowedMimes, maxBytes, fieldLabel }) => {
  if (!file) return null;

  if (file.size === 0) {
    return `Berkas '${fieldLabel}' (${file.name}) tidak boleh berupa berkas kosong (0 byte).`;
  }

  if (file.size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    const currentMb = (file.size / (1024 * 1024)).toFixed(1);
    return `Ukuran berkas '${fieldLabel}' (${file.name}) melebihi batas ${maxMb} MB (ukuran berkas Anda: ${currentMb} MB). Harap pilih berkas dengan ukuran maksimal ${maxMb} MB.`;
  }

  const name = file.name.toLowerCase();
  const hasExt = allowedExtensions.some((ext) => name.endsWith(ext.toLowerCase()));
  const hasMime = allowedMimes && file.type ? isAllowedClientMime(file.type, allowedMimes) : true;

  if (!hasExt && !hasMime) {
    return `Format berkas '${fieldLabel}' (${file.name}) tidak didukung. Format yang diizinkan: ${allowedExtensions.join(', ')}.`;
  }

  return null;
};

const EXPECTED_SIGS_BY_KIND = {
  pdf: ['application/pdf'],
  image: ['image/png', 'image/jpeg', 'image/webp'],
  coverImage: ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp', 'image/tiff', 'image/avif', 'image/heic', 'image/heif'],
  apk: ['application/vnd.android.package-archive'],
  document: ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'],
};

const IMAGE_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.jfif', '.webp', '.gif', '.bmp', '.tif', '.tiff', '.avif', '.heic', '.heif'];

export const validateSelectedFileContent = async (file, options) => {
  const syncError = validateSelectedFile(file, options);
  if (syncError) return syncError;
  if (!file) return null;

  const { expectedKind = 'document', fieldLabel, allowedExtensions = [] } = options;
  let detected = null;
  try {
    detected = await detectFileSignature(file);
  } catch {
    return `Berkas '${fieldLabel}' (${file.name}) tidak dapat dibaca. Pastikan berkas tidak rusak lalu unggah ulang.`;
  }

  const allowedSigs = EXPECTED_SIGS_BY_KIND[expectedKind] || EXPECTED_SIGS_BY_KIND.document;
  if (!detected || !allowedSigs.includes(detected)) {
    return `Berkas '${fieldLabel}' (${file.name}) tidak sesuai dengan format aslinya atau rusak. Pilih ulang berkas asli dalam format ${allowedExtensions.join(', ')}.`;
  }

  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.pdf') && detected !== 'application/pdf') {
    return `Berkas '${fieldLabel}' (${file.name}) berekstensi .pdf tetapi isi berkasnya bukan dokumen PDF asli.`;
  }
  if (IMAGE_EXTENSIONS.some((ext) => lowerName.endsWith(ext)) && !EXPECTED_SIGS_BY_KIND.coverImage.includes(detected)) {
    return `Berkas '${fieldLabel}' (${file.name}) berekstensi gambar tetapi isi berkasnya bukan gambar asli.`;
  }
  if (lowerName.endsWith('.apk') && detected !== 'application/vnd.android.package-archive') {
    return `Berkas '${fieldLabel}' (${file.name}) berekstensi .apk tetapi isi berkasnya bukan paket APK Android asli.`;
  }

  return null;
};
