import { useRef } from 'react';

/**
 * Pindah halaman daftar sekaligus menggulir ke awal daftar.
 * Pasang listTopRef pada elemen awal daftar, beserta kelas scroll-mt-24 agar tidak tertutup header sticky.
 * Selama pindah halaman, daftar pemakai harus tetap menampilkan baris lama (lihat `moving` di pemakainya):
 * kalau baris dikosongkan dulu, tabel mengempis, layar berkedip, dan gulir halus terhenti di tengah.
 */
export function useGoToPage(setPage) {
  const listTopRef = useRef(null);
  const goToPage = (next) => {
    setPage(next);
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    listTopRef.current?.scrollIntoView?.({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  return [listTopRef, goToPage];
}
