// Satu sumber nama & urutan 8 butir checklist verifikasi: dipakai meja kerja verifikator dan tampilan hasil di penerbit.
// Ubah nama tampilan di sini agar keduanya selalu sama.
export const CHECKLIST_DEFINITIONS = [
  {
    code: 'COMPLETENESS_JUZ',
    title: '1. Kelengkapan Juz',
    description: 'Pemeriksaan kelengkapan mushaf 30 juz secara utuh.',
  },
  {
    code: 'COMPLETENESS_SURAH',
    title: '2. Kelengkapan Surah',
    description: 'Pemeriksaan kelengkapan 114 surah mulai Al-Fatihah sampai An-Nas.',
  },
  {
    code: 'PAGE_ORDER',
    title: '3. Urutan Halaman',
    description: 'Pemeriksaan kerapian dan keteraturan urutan halaman mushaf tanpa ada yang tertukar atau terlewat.',
  },
  {
    code: 'MSI_CONFORMITY',
    title: '4. Kesesuaian Dengan Kaidah Penulisan Mushaf Standar Indonesia',
    description: 'Pemeriksaan kaidah rasm Usmani, tanda harakat, tanda waqaf, dan tanda baca sesuai pedoman Mushaf Standar Indonesia (MSI).',
  },
  {
    code: 'TAJWID_COLOR',
    title: '5. Kesesuaian Dengan Kaidah Tajwid Warna',
    description: 'Pemeriksaan penerapan kode dan panduan tajwid warna sesuai pedoman LPMQ (bila menggunakan tajwid warna).',
  },
  {
    code: 'TRANSLATION_KEMENAG',
    title: '6. Kesesuaian Dengan Terjemah Kemenag',
    description: "Pemeriksaan teks terjemahan Al-Qur'an Kementerian Agama RI edisi mutakhir (bila mushaf berterjemah).",
  },
  {
    code: 'BRAILLE_PEDOMAN',
    title: "7. Kesesuaian Dengan Pedoman Penulisan Al-Qur'an Braille Kemenag",
    description: "Pemeriksaan sistem simbol dan standarisasi Al-Qur'an Braille Kemenag RI (khusus mushaf braille).",
  },
  {
    code: 'TRANSLITERATION_PEDOMAN',
    title: '8. Kesesuaian Dengan Pedoman Transliterasi',
    description: 'Pemeriksaan pedoman transliterasi Arab-Latin SKB Menteri Agama dan Mendikbud (bila memuat transliterasi).',
  },
];
