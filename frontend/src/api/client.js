/**
 * API Client untuk Sistem Pentashihan Mushaf LPMQ
 * Menangani base URL, header otentikasi JWT, dan error response envelope.
 */
import { showToast } from '@/components/ui/toast';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';

const responseError = (status) => ({
  400: 'Data belum dapat diproses. Periksa kembali isian formulir Anda.',
  401: 'Sesi masuk Anda berakhir atau tidak valid. Silakan masuk kembali.',
  403: 'Akun Anda tidak memiliki izin untuk tindakan ini. Hubungi petugas yang berwenang.',
  404: 'Data atau halaman yang diminta tidak ditemukan. Muat ulang daftar dan pilih kembali.',
  409: 'Data sudah berubah atau sedang diproses. Muat ulang detail sebelum mencoba lagi.',
  413: 'Data atau berkas terlalu besar. Kurangi ukurannya sebelum mengirim kembali.',
  422: 'Data belum memenuhi ketentuan. Periksa kembali isian atau berkas yang Anda kirim.',
  429: 'Terlalu banyak permintaan dalam waktu singkat. Tunggu beberapa saat sebelum mencoba lagi.',
  502: 'Layanan belum dapat dihubungi. Coba lagi beberapa saat kemudian.',
  503: 'Layanan sedang sibuk atau belum tersedia. Coba lagi beberapa saat kemudian.',
  504: 'Server belum merespons tepat waktu. Muat ulang untuk memeriksa hasilnya sebelum mengirim ulang.',
}[status] || 'Permintaan belum dapat diproses. Muat ulang untuk memeriksa hasilnya; hubungi administrator jika masalah berlanjut.');

export class ApiError extends Error {
  constructor(message, status, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

function errorMessageFrom(data, status) {
  const details = Array.isArray(data?.errors)
    ? [...new Set(data.errors.map(item => item?.message).filter(message => typeof message === 'string' && message.trim()))]
    : [];
  let errorMessage = typeof data?.message === 'string' && data.message.trim() ? data.message : responseError(status);
  if (details.length && !details.some(message => errorMessage.includes(message))) {
    errorMessage = `Periksa isian Anda: ${details.slice(0, 3).join(' ')}${details.length > 3 ? ' Periksa juga isian lainnya.' : ''}`;
  }
  return errorMessage;
}

export const getAuthToken = () => {
  return localStorage.getItem('lpmq_token');
};

export const setAuthToken = (token) => {
  if (token) {
    localStorage.setItem('lpmq_token', token);
  } else {
    localStorage.removeItem('lpmq_token');
  }
};

export const DATA_MUTATED_EVENT = 'lpmq:data-mutated';

function baseHeaders(token) {
  const headers = { Accept: 'application/json' };
  if (token) headers['Authorization'] = `Bearer ${token}`;
  // Peran aktif untuk pengguna multi-role; backend memakainya menyaring badge dan menu.
  try {
    const activeRole = localStorage.getItem('lpmq_active_role');
    if (activeRole) headers['X-Active-Role'] = activeRole;
  } catch { /* localStorage tidak tersedia */ }
  return headers;
}

function resolveUrl(endpoint) {
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return { cleanEndpoint, url: cleanEndpoint.startsWith('/api/') ? cleanEndpoint : `${API_BASE}${cleanEndpoint}` };
}

export async function apiClient(endpoint, options = {}) {
  // `silent`: untuk permintaan latar belakang (mis. polling badge) agar kegagalan tidak memunculkan toast.
  const { body, headers = {}, silent = false, responseType, ...customConfig } = options;
  const token = getAuthToken();

  const defaultHeaders = baseHeaders(token);
  if (!(body instanceof FormData)) {
    defaultHeaders['Content-Type'] = 'application/json';
  }

  const config = {
    method: body ? 'POST' : 'GET',
    cache: 'no-store',
    ...customConfig,
    headers: {
      ...defaultHeaders,
      ...headers,
    },
  };

  if (body) {
    config.body = body instanceof FormData ? body : JSON.stringify(body);
  }

  const { cleanEndpoint, url } = resolveUrl(endpoint);

  try {
    const response = await fetch(url, config);
    const contentType = response.headers.get('content-type');
    let data = null;

    if (responseType === 'blob' && response.ok) {
      try { data = await response.blob(); }
      catch {
        throw new ApiError('Berkas dari server tidak dapat dibaca.', response.status);
      }
    } else if (contentType && contentType.includes('application/json')) {
      try { data = await response.json(); }
      catch {
        throw new ApiError(response.ok
          ? 'Jawaban server tidak dapat dibaca. Muat ulang untuk memeriksa hasilnya sebelum mengirim ulang.'
          : responseError(response.status), response.status);
      }
    } else {
      data = await response.text();
    }

    if (!response.ok) throw new ApiError(errorMessageFrom(data, response.status), response.status, data);

    if (String(config.method).toUpperCase() !== 'GET' && typeof window !== 'undefined') {
      // Memberi tahu komponen (mis. badge sidebar) bahwa data antrean mungkin berubah.
      window.dispatchEvent(new CustomEvent(DATA_MUTATED_EVENT));
    }

    return data;
  } catch (error) {
    if (error instanceof ApiError) {
      const isLoginAttempt = cleanEndpoint === '/auth/login';
      if (!silent && (
        error.status === 0 ||
        (error.status === 401 && !isLoginAttempt) ||
        error.status === 403 ||
        error.status === 404 ||
        error.status === 429 ||
        error.status >= 500
      )) {
        showToast(error.message);
      }
      throw error;
    }
    if (error.name === 'AbortError') throw new ApiError('Permintaan dibatalkan. Periksa hasilnya sebelum mengirim ulang.', 0);
    const networkError = new ApiError('Tidak dapat menghubungi server. Periksa koneksi internet Anda, lalu muat ulang untuk memastikan hasil permintaan sebelum mengirim ulang.', 0);
    if (!silent) showToast(networkError.message);
    throw networkError;
  }
}

export const UPLOAD_INTERRUPTED = 'UPLOAD_INTERRUPTED';
export const UPLOAD_RESPONSE_LOST = 'UPLOAD_RESPONSE_LOST';

/**
 * Unggah multipart lewat XHR, karena fetch belum bisa melaporkan kemajuan unggah.
 * Galat jaringan dibedakan: putus saat berkas masih terkirim (aman dikirim ulang) atau
 * putus setelah berkas sampai (server mungkin sudah menyimpan; periksa dulu sebelum mengirim ulang).
 * Tidak memunculkan toast: pemanggil menampilkan galatnya di formulir.
 */
export function apiUpload(endpoint, formData, { method = 'POST', onProgress, timeout = 5 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let uploaded = false;
    xhr.open(method, resolveUrl(endpoint).url);
    xhr.timeout = timeout;
    for (const [name, value] of Object.entries(baseHeaders(getAuthToken()))) xhr.setRequestHeader(name, value);

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.min(99, Math.round((event.loaded / event.total) * 100)));
    };
    xhr.upload.onload = () => { uploaded = true; onProgress?.(100); };

    const lost = () => reject(uploaded
      ? new ApiError('Berkas sudah terkirim, tetapi jawaban server terputus. Permintaan Anda mungkin sudah tercatat; periksa hasilnya sebelum mengirim ulang.', 0, { code: UPLOAD_RESPONSE_LOST })
      : new ApiError('Koneksi terputus saat mengunggah berkas. Periksa sinyal internet Anda lalu kirim ulang.', 0, { code: UPLOAD_INTERRUPTED }));
    xhr.onerror = lost;
    xhr.ontimeout = lost;
    xhr.onabort = () => reject(new ApiError('Pengunggahan dibatalkan.', 0, { code: UPLOAD_INTERRUPTED }));

    xhr.onload = () => {
      let data = null;
      try { data = xhr.responseText ? JSON.parse(xhr.responseText) : null; } catch { data = null; }
      if (xhr.status >= 200 && xhr.status < 300) {
        if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(DATA_MUTATED_EVENT));
        resolve(data);
      } else {
        reject(new ApiError(errorMessageFrom(data, xhr.status), xhr.status, data));
      }
    };

    xhr.send(formData);
  });
}

export default apiClient;
