// Nama unduhan mengikuti berkas aslinya; jangan paksa ".pdf" karena rekap bisa berupa Word/ZIP.
const EXT_BY_MIME = {
  'application/pdf': '.pdf',
  'application/msword': '.doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': '.docx',
  'application/zip': '.zip',
};

export const storedFileName = (file, base) => file?.file_name || `${base}${EXT_BY_MIME[file?.mime_type] || ''}`;

export const fileSizeLabel = (bytes) => {
  if (!bytes) return '';
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
};
