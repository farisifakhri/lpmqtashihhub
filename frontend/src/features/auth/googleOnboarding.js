const STORAGE_KEY = 'lpmq_google_onboarding';

/**
 * Menyimpan sementara token onboarding dan profil Google di sessionStorage.
 */
export function saveGoogleOnboardingState(payload) {
  if (!payload?.onboardingToken || !payload?.profile?.email) return;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({
      onboardingToken: payload.onboardingToken,
      profile: payload.profile,
    }));
  } catch {
    // Abaikan bila sessionStorage tidak tersedia
  }
}

/**
 * Membaca data onboarding Google sementara dari sessionStorage.
 */
export function readGoogleOnboardingState() {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.onboardingToken || !parsed?.profile?.email) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Menghapus data onboarding Google sementara setelah registrasi selesai atau dibatalkan.
 */
export function clearGoogleOnboardingState() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Abaikan bila sessionStorage tidak tersedia
  }
}
