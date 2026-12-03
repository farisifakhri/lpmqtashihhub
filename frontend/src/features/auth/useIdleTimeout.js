import { useCallback, useEffect, useRef, useState } from 'react';
import { authApi } from '@/api/auth.api';
import { setAuthToken } from '@/api/client';

// Peringatan muncul sebelum sesi benar-benar berakhir, agar isian yang belum tersimpan
// tidak hilang mendadak di formulir verifikasi yang panjang.
export const WARNING_SECONDS = 60;
const ACTIVITY_EVENTS = ['mousedown', 'keydown', 'wheel', 'touchstart', 'scroll'];
// Token hanya diperbarui sesekali; tanpa jeda ini tiap gerakan tetikus memanggil server.
const REFRESH_THROTTLE_MS = 60_000;

/**
 * Logout otomatis setelah pengguna diam selama `idleMinutes`.
 * Server tetap menolak token yang sudah lewat batas, jadi hook ini hanya
 * memberi peringatan dan membersihkan sesi lebih cepat di browser.
 */
export function useIdleTimeout({ idleMinutes, enabled, onTimeout }) {
  const [secondsLeft, setSecondsLeft] = useState(null);
  const deadlineRef = useRef(0);
  const lastRefreshRef = useRef(0);
  const onTimeoutRef = useRef(onTimeout);
  onTimeoutRef.current = onTimeout;

  const reset = useCallback(({ refresh = true } = {}) => {
    if (!enabled || !idleMinutes) return;
    deadlineRef.current = Date.now() + idleMinutes * 60_000;
    setSecondsLeft(null);
    const now = Date.now();
    if (refresh && now - lastRefreshRef.current > REFRESH_THROTTLE_MS) {
      lastRefreshRef.current = now;
      // Gagal menyegarkan bukan alasan mengakhiri sesi; penolakan server yang menentukan.
      authApi.refreshSession().then((res) => {
        if (res?.data?.token) setAuthToken(res.data.token);
      }).catch(() => {});
    }
  }, [enabled, idleMinutes]);

  useEffect(() => {
    if (!enabled || !idleMinutes) {
      setSecondsLeft(null);
      return undefined;
    }
    deadlineRef.current = Date.now() + idleMinutes * 60_000;
    lastRefreshRef.current = Date.now();

    const onActivity = () => {
      // Saat peringatan tampil, hitungan hanya berlanjut lewat tombol "Tetap Masuk".
      if (deadlineRef.current - Date.now() > WARNING_SECONDS * 1000) reset();
    };
    ACTIVITY_EVENTS.forEach((event) => window.addEventListener(event, onActivity, { passive: true }));

    const timer = setInterval(() => {
      const remaining = Math.ceil((deadlineRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        setSecondsLeft(0);
        onTimeoutRef.current?.();
        return;
      }
      setSecondsLeft(remaining <= WARNING_SECONDS ? remaining : null);
    }, 1000);

    return () => {
      ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, onActivity));
      clearInterval(timer);
    };
  }, [enabled, idleMinutes, reset]);

  return { secondsLeft, staySignedIn: reset };
}

export default useIdleTimeout;
