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
export const SERVICE_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;

/**
 * Memeriksa ekstensi PDF/DOCX. Tipe MIME tidak dipakai: sebagian browser dan aplikasi kantor di Windows
 * melaporkan DOCX sebagai ZIP. Isi berkas tetap diperiksa server.
 */
export const isAllowedServiceDocumentFile = (file) => /\.(pdf|docx)$/i.test(file?.name || '');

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
