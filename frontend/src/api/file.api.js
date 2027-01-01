import { ApiError, getAuthToken } from './client';
import { fetchFile } from './fetch-file';
import { downloadBlob, isPreviewable, openBlobInTab } from '@/lib/blob-file';

const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';

const statusMessageMap = {
  413: 'Ukuran berkas melebihi batas yang diizinkan server web (HTTP 413). Harap perkecil ukuran berkas atau periksa batas client_max_body_size pada Nginx/web server.',
  502: 'Server web tidak dapat menghubungi backend (HTTP 502 Bad Gateway). Periksa apakah service backend sedang berjalan.',
  503: 'Layanan belum tersedia atau pemindai keamanan tidak aktif (HTTP 503 Service Unavailable).',
  504: 'Unggahan berkas melebihi batas waktu (HTTP 504 Gateway Timeout).',
};

const UPLOAD_ATTEMPTS = 3;
const UPLOAD_RETRY_MS = 1500;
const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const privateImageUrlCache = new Map();
const privateImageUrlRequests = new Map();

const errorMessage = async response => {
  const data = await response.json().catch(() => null);
  return data?.message || data?.error?.message || statusMessageMap[response.status] || 'Berkas belum dapat diproses. Silakan coba kembali.';
};

const fetchProtectedBlob = async (path, { requirePdf = false } = {}) => {
  const response = await fetchFile(`${base}${path}`, {
    headers: { Authorization: `Bearer ${getAuthToken()}` },
  });
  if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
  if (requirePdf && !response.headers.get('content-type')?.includes('application/pdf')) {
    throw new Error('Server tidak mengembalikan PDF resmi. Silakan hubungi pengelola layanan.');
  }
  return response.blob();
};

// Sebagian OS/browser mengirim File.type kosong untuk .doc/.docx; backend menolak content-type tak dikenal
const mimeByExtension = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  jfif: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  avif: 'image/avif',
  heic: 'image/heic',
  heif: 'image/heif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  apk: 'application/vnd.android.package-archive',
};

const resolveUploadMime = file => {
  const extension = file.name?.split('.').pop()?.toLowerCase();
  const byExtension = mimeByExtension[extension];
  // Prioritaskan ekstensi untuk Word: browser kadang melaporkan zip/octet-stream
  if (byExtension && (!file.type || file.type === 'application/octet-stream' || extension === 'doc' || extension === 'docx')) {
    return byExtension;
  }
  return file.type || byExtension || 'application/octet-stream';
};

export const fileApi = {
  upload: async (file, options = {}) => {
    const headers = {
      'Content-Type': resolveUploadMime(file),
      'X-File-Name': encodeURIComponent(file.name),
      Authorization: `Bearer ${getAuthToken()}`,
    };
    if (options?.fieldLabel) {
      headers['X-File-Label'] = encodeURIComponent(options.fieldLabel);
    }
    // Koneksi putus sesaat (backend restart, jaringan goyah) dicoba ulang otomatis. Aman diulang:
    // server mengenali berkas yang sama lewat checksum, jadi tidak membuat duplikat.
    for (let attempt = 1; ; attempt += 1) {
      let response;
      try {
        response = await fetch(`${base}/uploads`, { method: 'POST', headers, body: file });
      } catch (err) {
        if (attempt < UPLOAD_ATTEMPTS) { await wait(attempt * UPLOAD_RETRY_MS); continue; }
        throw new ApiError('Koneksi ke server terputus saat mengunggah berkas. Periksa koneksi internet Anda, lalu coba lagi.', 0);
      }
      if ([502, 503, 504].includes(response.status) && attempt < UPLOAD_ATTEMPTS) { await wait(attempt * UPLOAD_RETRY_MS); continue; }
      if (!response.ok) throw new ApiError(await errorMessage(response), response.status);
      return (await response.json()).data;
    }
  },
  // file: { file_name, mime_type } bila diketahui, agar Word/APK langsung diunduh dengan nama aslinya.
  viewPrivateFile: async (id, file) => {
    if (file?.mime_type && !isPreviewable(file.mime_type)) return fileApi.downloadPrivateFile(id, file.file_name || undefined);
    return openBlobInTab(() => fetchProtectedBlob(`/uploads/${encodeURIComponent(id)}?inline=true`), file?.file_name || undefined);
  },
  getPrivateImageUrl: async (id) => {
    if (!id) return null;
    if (privateImageUrlCache.has(id)) return privateImageUrlCache.get(id);
    if (!privateImageUrlRequests.has(id)) {
      privateImageUrlRequests.set(id, fetchProtectedBlob(`/uploads/${encodeURIComponent(id)}?inline=true`)
        .then((blob) => {
          if (!blob.type?.startsWith('image/')) throw new Error('Berkas profil bukan gambar yang didukung.');
          const objectUrl = URL.createObjectURL(blob);
          privateImageUrlCache.set(id, objectUrl);
          return objectUrl;
        })
        .finally(() => privateImageUrlRequests.delete(id)));
    }
    return privateImageUrlRequests.get(id);
  },
  downloadPrivateFile: async (id, filename = 'dokumen') => {
    const blob = await fetchProtectedBlob(`/uploads/${encodeURIComponent(id)}`);
    downloadBlob(blob, filename);
  },
  viewOfficialDocument: async (id) => {
    return openBlobInTab(() => fetchProtectedBlob(`/official-documents/${encodeURIComponent(id)}/pdf`, { requirePdf: true }));
  },
  downloadDocument: async (id, filename = 'Surat-Tanda-Tashih.pdf') => {
    // ?download=1 menandai permintaan unduhan; peninjauan PDF tidak memakai penanda ini.
    const blob = await fetchProtectedBlob(`/official-documents/${encodeURIComponent(id)}/pdf?download=1`, { requirePdf: true });
    downloadBlob(blob, filename);
  },
  // bentuk: 'portrait' (punggung mushaf) atau 'landscape' (pojok cover depan)
  downloadSttLabel: async (id, bentuk) => {
    const blob = await fetchProtectedBlob(`/official-documents/${encodeURIComponent(id)}/label?bentuk=${bentuk}`, { requirePdf: true });
    downloadBlob(blob, `Label-Tashih-${bentuk}.pdf`);
  },
  viewVerificationDocument: async (id) => {
    return openBlobInTab(() => fetchProtectedBlob(`/verification-documents/${encodeURIComponent(id)}/pdf`, { requirePdf: true }));
  },
  downloadVerificationDocument: async (id, filename = 'Surat-Hasil-Verifikasi.pdf') => {
    const blob = await fetchProtectedBlob(`/verification-documents/${encodeURIComponent(id)}/pdf`, { requirePdf: true });
    downloadBlob(blob, filename);
  },
};
