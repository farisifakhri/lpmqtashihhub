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

// Jeda kirim ulang saat koneksi putus (mis. diputus gateway di depan Nginx), untuk permintaan yang aman diulang.
export const NETWORK_RETRY_DELAYS = [1000, 3000];

/**
 * fetch yang dikirim ulang hanya bila koneksi putus tanpa jawaban server (fetch melempar TypeError).
 * Jawaban server apa pun (termasuk 4xx/5xx) dan pembatalan (AbortError) tidak diulang.
 * Pakai HANYA untuk permintaan idempoten: pengulangan bisa terjadi walau permintaan pertama sudah diproses.
 */
export async function fetchWithRetry(url, init, delays = []) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await fetch(url, init);
    } catch (error) {
      if (error?.name === 'AbortError' || attempt >= delays.length) throw error;
      await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
    }
  }
}

/** Kegagalan karena koneksi putus (bukan jawaban server), ditandai oleh apiClient dan fileApi. */
export const isNetworkError = (error) => error instanceof ApiError && error.network === true;

export async function apiClient(endpoint, options = {}) {
  // `silent`: untuk permintaan latar belakang (mis. polling badge) agar kegagalan tidak memunculkan toast.
  // `retryDelays`: kirim ulang saat koneksi putus; hanya untuk permintaan idempoten (lihat fetchWithRetry).
  const { body, headers = {}, silent = false, retryDelays = [], ...customConfig } = options;
  const token = getAuthToken();

  const defaultHeaders = {
    Accept: 'application/json',
  };

  if (!(body instanceof FormData)) {
    defaultHeaders['Content-Type'] = 'application/json';
  }

  if (token) {
    defaultHeaders['Authorization'] = `Bearer ${token}`;
  }

  // Peran aktif untuk pengguna multi-role; backend memakainya menyaring badge dan menu.
  try {
    const activeRole = localStorage.getItem('lpmq_active_role');
    if (activeRole) defaultHeaders['X-Active-Role'] = activeRole;
  } catch { /* localStorage tidak tersedia */ }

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

  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = cleanEndpoint.startsWith('/api/') ? cleanEndpoint : `${API_BASE}${cleanEndpoint}`;

  try {
    const response = await fetchWithRetry(url, config, retryDelays);
    const contentType = response.headers.get('content-type');
    let data = null;

    if (contentType && contentType.includes('application/json')) {
      try { data = await response.json(); }
      catch {
        throw new ApiError(response.ok
          ? 'Jawaban server tidak dapat dibaca. Muat ulang untuk memeriksa hasilnya sebelum mengirim ulang.'
          : responseError(response.status), response.status);
      }
    } else {
      data = await response.text();
    }

    if (!response.ok) {
      const details = Array.isArray(data?.errors)
        ? [...new Set(data.errors.map(item => item?.message).filter(message => typeof message === 'string' && message.trim()))]
        : [];
      let errorMessage = typeof data?.message === 'string' && data.message.trim() ? data.message : responseError(response.status);
      if (details.length && !details.some(message => errorMessage.includes(message))) {
        errorMessage = `Periksa isian Anda: ${details.slice(0, 3).join(' ')}${details.length > 3 ? ' Periksa juga isian lainnya.' : ''}`;
      }
      throw new ApiError(errorMessage, response.status, data);
    }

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
    networkError.network = true;
    if (!silent) showToast(networkError.message);
    throw networkError;
  }
}

export default apiClient;
