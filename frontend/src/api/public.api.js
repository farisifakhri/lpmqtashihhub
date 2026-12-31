import apiClient, { ApiError } from './client';
import { fetchFile } from './fetch-file';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
const sttUrl = (token, suffix) => `${API_BASE}/public/verify-document/${encodeURIComponent(token)}/${suffix}`;
// Status ikut dibawa agar halaman dapat membedakan 404 (QR tidak terdaftar) dari gangguan lain.
const failWith = async (response, fallback) => {
  const body = await response.json().catch(() => ({}));
  const message = response.status === 429 ? 'Terlalu banyak pemeriksaan dalam waktu singkat. Tunggu sebentar lalu coba lagi.' : body.message || fallback;
  throw new ApiError(message, response.status, body);
};
// fetch langsung melempar TypeError berbahasa Inggris saat jaringan putus.
const send = (url, init, request = fetch) => request(url, init).catch(() => {
  throw new ApiError('Tidak dapat menghubungi server LPMQ. Periksa koneksi lalu coba lagi.', 0);
});
/** PDF publik sebagai File (nama berkas dari server). */
export const fetchPdf = async (url, fallback) => {
  const response = await send(url, undefined, fetchFile);
  if (!response.ok) await failWith(response, fallback);
  const name = decodeURIComponent(response.headers.get('X-File-Name') || '') || 'dokumen.pdf';
  return new File([await response.arrayBuffer()], name, { type: 'application/pdf' });
};

// Setiap lebar di sini wajib diizinkan publicSlideImageSchema di backend; 2800 untuk layar beresolusi tinggi.
const HERO_IMAGE_WIDTHS = [800, 1400, 2000, 2800];

export const publicApi = {
  verifyDocument: async (token) => {
    return apiClient(`/public/verify-document/${encodeURIComponent(token)}`);
  },
  getOriginalSttFile: (token) => fetchPdf(sttUrl(token, 'file'), 'Berkas asli STT tidak tersedia.'),
  // `url` = preview_url dari hasil pencarian.
  getSamplePage: (url) => fetchPdf(url, 'Contoh halaman naskah belum dapat dimuat.'),
  checkSttFile: async (token, file) => {
    const response = await send(sttUrl(token, 'check-file'), {
      method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file,
    });
    if (!response.ok) await failWith(response, 'PDF belum dapat diperiksa.');
    return (await response.json()).data;
  },
  publisherMap: () => apiClient('/public/publisher-map'),
  // Mengambil angka statistik ringkasan agregat (STT Terbit, Penerbit, Pentashih) untuk Landing Page
  getStatistics: () => apiClient('/public/statistics', { silent: true }),
  getLandingPageSlides: async () => {
    const response = await apiClient('/landing-page-slides', { method: 'GET', silent: true });
    const base = API_BASE.endsWith('/') ? API_BASE.slice(0, -1) : API_BASE;
    return {
      ...response,
      data: (response.data || []).map((slide) => {
        const src = `${base}/landing-page-slides/${encodeURIComponent(slide.id)}/image?v=${encodeURIComponent(slide.updated_at || '')}`;
        return {
          ...slide,
          src,
          srcSet: HERO_IMAGE_WIDTHS.map((width) => `${src}&w=${width} ${width}w`).join(', '),
          alt: slide.alt_text,
        };
      }),
    };
  },
  getLandingPageQuickLinks: () => apiClient('/landing-page-quick-links', { method: 'GET', silent: true }),
  getLandingPageServiceContent: () => apiClient('/landing-page-service-content', { method: 'GET', silent: true }),
  // { letter, province, search, page, limit } — tanpa NPWP/NIB
  publisherDirectory: (params = {}, options) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        const normalized = key === 'search' ? String(value).trim() : String(value);
        if (normalized) query.append(key, normalized);
      }
    });
    const queryString = query.toString();
    const endpoint = `/public/publisher-directory${queryString ? `?${queryString}` : ''}`;
    return options ? apiClient(endpoint, options) : apiClient(endpoint);
  },
  tashihSearch: (params = {}, options) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        const normalized = key === 'keyword' ? String(value).trim() : String(value);
        if (normalized) query.append(key, normalized);
      }
    });
    return apiClient(`/public/tashih-search?${query.toString()}`, { silent: true, ...(options || {}) });
  },
  surveys: () => apiClient('/public/surveys'),
  // { from, to } dalam format YYYY-MM-DD, opsional
  surveyReport: (id, { from, to } = {}) => {
    const query = new URLSearchParams();
    if (from) query.append('from', from);
    if (to) query.append('to', to);
    const queryString = query.toString();
    return apiClient(`/public/surveys/${encodeURIComponent(id)}/report${queryString ? `?${queryString}` : ''}`);
  },
};

export default publicApi;
