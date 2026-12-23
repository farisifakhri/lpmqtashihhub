const MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID;
const CONSENT_KEY = 'lpmq-analytics-consent';

export const isAnalyticsConfigured = Boolean(MEASUREMENT_ID);

export function getConsent() {
  try { return localStorage.getItem(CONSENT_KEY); } catch { return null; }
}

export function setConsent(value) {
  try { localStorage.setItem(CONSENT_KEY, value); } catch { /* penyimpanan diblokir: pertanyaan muncul lagi nanti */ }
}

/** Tarik persetujuan: hapus pilihan dan cookie Google Analytics, lalu muat ulang agar skripnya hilang. */
export function resetConsent() {
  try { localStorage.removeItem(CONSENT_KEY); } catch { /* penyimpanan diblokir */ }
  const parentDomain = window.location.hostname.split('.').slice(-2).join('.');
  document.cookie.split(';').map((cookie) => cookie.split('=')[0].trim()).filter((name) => name.startsWith('_ga')).forEach((name) => {
    document.cookie = `${name}=; Max-Age=0; path=/`;
    document.cookie = `${name}=; Max-Age=0; path=/; domain=.${parentDomain}`;
  });
  window.location.reload();
}

/** Catat kunjungan halaman publik setelah pengguna setuju. Alamat dikirim tanpa query agar kode dan token tidak ikut. */
export function trackPage(pathname, isPublic) {
  if (!MEASUREMENT_ID) return;
  const allowed = isPublic && getConsent() === 'granted';
  window[`ga-disable-${MEASUREMENT_ID}`] = !allowed;
  if (!allowed) return;
  const { origin } = window.location;
  const page = {
    page_location: origin + pathname,
    page_title: document.title,
    page_referrer: document.referrer.startsWith(origin) ? origin : document.referrer,
  };
  if (window.gtag) {
    window.gtag('set', page);
    window.gtag('event', 'page_view');
    return;
  }
  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag() { window.dataLayer.push(arguments); };
  // `set` wajib sebelum `js`: kalau tidak, Google mencatat alamat asli lengkap dengan kode dan token.
  window.gtag('set', page);
  window.gtag('js', new Date());
  window.gtag('config', MEASUREMENT_ID);
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(MEASUREMENT_ID)}`;
  document.head.appendChild(script);
}
