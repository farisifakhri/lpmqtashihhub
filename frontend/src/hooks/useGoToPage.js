import { useRef } from 'react';

/**
 * Pindah halaman daftar sekaligus menggulir ke awal daftar.
 * Pasang listTopRef pada elemen awal daftar, beserta kelas scroll-mt-24 agar tidak tertutup header sticky.
 */
export function useGoToPage(setPage) {
  const listTopRef = useRef(null);
  const goToPage = (next) => {
    setPage(next);
    // Tanpa animasi: daftar menyusut saat memuat, gulir halus bisa terhenti di tengah.
    listTopRef.current?.scrollIntoView?.({ block: 'start' });
  };
  return [listTopRef, goToPage];
}
