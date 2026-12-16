// Pembagian Kelompok Kerja Pentashihan CPNS 2025 (sumber: PDF pembagian kelompok).
// Penanggung jawab (PJ) tiap kelompok bukan anggota; daftar ini hanya anggota bernomor.
// Dipakai prisma/seed.js dan scripts/sync-pentashih-groups.js.
export const PENTASHIH_GROUPS_2025 = [
  {
    id: 'kelompok-1',
    name: 'Kelompok 1',
    members: [
      'Nur Azka Inayatussahara',
      'Ahmad Jauhari Abbas',
      'Saiful Akmal',
      'Aisyah',
      'Ahmad Hariyanto',
      'Fikri Mustofa',
      'Ida Nur Laila Sari',
      'Ismail Reza Anggara',
      'Anisa Resti Damayanti',
      'Sakinah Nst',
      'Solihin', // Cadangan/rotasi (*)
    ],
  },
  {
    id: 'kelompok-2',
    name: 'Kelompok 2',
    members: [
      'Siti Iyam Muslimah',
      'Muhammad Syafqy Abda',
      'Muhammad Addien Nastiar',
      'Aufa Aqiq Filosofi',
      'Muhamad Rizki Ridho',
      "Muhamad A'thoillah Mubarok",
      'Siti Nur Ismah',
      'Firda Sholihah',
      'Tammiya Nurfuadi',
      'Indah Rhowdlotul Jannah',
      'Ilhamani', // Cadangan/rotasi (*)
    ],
  },
  {
    id: 'kelompok-3',
    name: 'Kelompok 3',
    members: [
      'Abdul Wahid',
      'Septia Aisyah Rusda',
      'Munafisah',
      'Rafi Dinilhaq',
      'Muhammad Ilham Mursyid',
      'Tamama Zuhriyah',
      'Bayu Muhammad',
      'Vina Hidayati',
      'Shera Diva Zahiyah',
      'Inayah Nur Wafiq',
    ],
  },
  {
    id: 'kelompok-4',
    name: 'Kelompok 4',
    members: [
      'Minnatul Maula',
      'Muhammad Ibnu Abbas',
      'Raziq Ahmadi',
      'Fathy Fatullah Muchtar',
      'Muhammad Azhar Fuadi',
      'Mohammad Iqbal Muadzin',
      'Iqbal Hayyis Surur',
      'Himmah Aliyah',
      "Ra'yal Aidin Al Fadhli",
      'Ali Mustawa Ritonga',
    ],
  },
  {
    id: 'kelompok-5',
    name: 'Kelompok 5',
    members: [
      'Ami Muftil Anami',
      'Ahmad Akmal Mujaddid',
      'Ali Fitriana Rahmat',
      'Lalu Nuzul Ilham Hadi',
      'Ayun Matsani Rizki Syauqi',
      'Muhamad Hasin Tuba',
      'Hairatu Saleha',
      'Alya Izzat Mulyadi Razak',
      'Afrokhul Banat',
      'Alkurni Isnaeni',
    ],
  },
  {
    id: 'kelompok-6',
    name: 'Kelompok 6',
    members: [
      'Fuadiyati Firdausiana',
      'Maria Ulfah',
      'Mohammad Adi Junanto',
      'Salaful Amin',
      'Meyke Alif Alviani',
      'Muhammad Azzam',
      'Ivva Amalia',
      'Siti Aisyah Fatihaturrizqiyah',
      'Syifa Nasibah Mujahidah',
      'Haiva Satriana Zahrah Siregar',
    ],
  },
];

export const normalizeName = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/\b(dr|dra|drs|h|hj)\.?\s+/gi, '')
    .replace(/['’`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

// Cocokkan nama daftar ke akun: nama persis (tanpa gelar depan) dulu, baru awalan (gelar belakang).
// Lebih dari satu akun cocok = ambigu, tidak dipilih agar tidak salah orang.
export function matchMember(targetName, users) {
  const target = normalizeName(targetName);
  const names = users.map(u => ({ user: u, norm: normalizeName(u.name) }));
  const exact = names.filter(n => n.norm === target || n.norm.split(',')[0].trim() === target);
  if (exact.length === 1) return { user: exact[0].user };
  if (exact.length > 1) return { ambiguous: exact.map(n => n.user.name), candidates: exact.map(n => n.user) };
  const prefix = names.filter(n => n.norm.startsWith(`${target} `) || n.norm.startsWith(`${target},`));
  if (prefix.length === 1) return { user: prefix[0].user };
  return prefix.length > 1 ? { ambiguous: prefix.map(n => n.user.name), candidates: prefix.map(n => n.user) } : {};
}
