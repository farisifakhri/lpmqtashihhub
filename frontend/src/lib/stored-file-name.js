// Nama unduhan mengikuti berkas aslinya; jangan paksa ".pdf" karena rekap bisa berupa Word/ZIP.
const EXT_BY_MIME = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/vnd.android.package-archive': '.apk',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/bmp': '.bmp',
  'image/tiff': '.tiff',
  'image/avif': '.avif',
  'image/heic': '.heic',
  'image/heif': '.heif',
  'application/zip': '.zip',
};
const SAME_TYPE = { '.jpeg': '.jpg', '.jfif': '.jpg', '.tif': '.tiff' };
const KNOWN_EXT = new RegExp(`(${[...Object.values(EXT_BY_MIME), ...Object.keys(SAME_TYPE)].join('|').replaceAll('.', '\\.')})$`, 'i');

/** Ekstensi mengikuti isi berkas: "Sampul.pdf" yang ternyata PNG menjadi "Sampul.png". */
export const withFileExtension = (name, mime = '') => {
  const expected = EXT_BY_MIME[mime.split(';')[0]];
  const current = name.match(KNOWN_EXT)?.[0].toLowerCase();
  if (!expected || (SAME_TYPE[current] || current) === expected) return name;
  // Word dan APK juga berupa ZIP; nama aslinya lebih tepat.
  if (expected === '.zip' && ['.docx', '.apk'].includes(current)) return name;
  return `${name.replace(KNOWN_EXT, '')}${expected}`;
};

export const storedFileName = (file, base) => file?.file_name || `${base}${EXT_BY_MIME[file?.mime_type] || ''}`;

export const fileSizeLabel = (bytes) => {
  if (!bytes) return '';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};
