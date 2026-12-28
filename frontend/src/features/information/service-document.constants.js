export const SERVICE_DOCUMENT_CATEGORIES = [
  'Panduan Memohon Surat Tanda Tashih',
  'Pedoman Pentashihan Mushaf Al-Qur’an',
  'Produk LPMQ',
  'Permohonan Master Mushaf Al-Qur’an',
  'Mushaf Standar Indonesia',
  'Mushaf Isyarat',
];

export const SERVICE_DOCUMENT_MIME_PDF = 'application/pdf';
export const SERVICE_DOCUMENT_MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const SERVICE_DOCUMENT_ACCEPT = `.pdf,.docx,${SERVICE_DOCUMENT_MIME_PDF},${SERVICE_DOCUMENT_MIME_DOCX}`;
export const SERVICE_DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;

const ALLOWED_MIME_TYPES = new Set([
  SERVICE_DOCUMENT_MIME_PDF,
  'application/x-pdf',
  SERVICE_DOCUMENT_MIME_DOCX,
  'application/octet-stream',
]);

/** Memeriksa apakah file yang dipilih berformat PDF atau DOCX berdasarkan ekstensi dan tipe MIME browser. */
export function isAllowedServiceDocumentFile(file) {
  if (!file) return false;
  const lowerName = String(file.name || '').toLowerCase();
  const hasAllowedExt = lowerName.endsWith('.pdf') || lowerName.endsWith('.docx');
  if (!hasAllowedExt) return false;
  if (!file.type) return true;
  return ALLOWED_MIME_TYPES.has(file.type.toLowerCase());
}

/** Mengembalikan label format berkas ('DOCX' atau 'PDF') untuk tampilan UI. */
export function getServiceDocumentFormat(document) {
  const mime = String(document?.mime_type || '').toLowerCase();
  const name = String(document?.file_name || '').toLowerCase();
  if (mime === SERVICE_DOCUMENT_MIME_DOCX || name.endsWith('.docx')) return 'DOCX';
  return 'PDF';
}

/** Mengembalikan nama berkas unduhan beserta ekstensi aslinya. */
export function getServiceDocumentDownloadName(document) {
  if (document?.file_name) return document.file_name;
  const ext = getServiceDocumentFormat(document).toLowerCase();
  return `${document?.title || 'dokumen'}.${ext}`;
}
