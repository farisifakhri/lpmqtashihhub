// Daftar acuan surah (nama sesuai Mushaf Standar Indonesia) dan jumlah ayatnya: [nama, jumlah ayat].
export const SURAHS = [
  ['Al-Fātiḥah', 7], ['Al-Baqarah', 286], ['Āli ‘Imrān', 200], ['An-Nisā\'', 176], ['Al-Mā\'idah', 120], ['Al-An‘ām', 165], ['Al-A‘rāf', 206], ['Al-Anfāl', 75], ['At-Taubah', 129], ['Yūnus', 109],
  ['Hūd', 123], ['Yūsuf', 111], ['Ar-Ra‘d', 43], ['Ibrāhīm', 52], ['Al-Ḥijr', 99], ['An-Naḥl', 128], ['Al-Isrā\'', 111], ['Al-Kahf', 110], ['Maryam', 98], ['Ṭāhā', 135],
  ['Al-Anbiyā\'', 112], ['Al-Ḥajj', 78], ['Al-Mu\'minūn', 118], ['An-Nūr', 64], ['Al-Furqān', 77], ['Asy-Syu‘arā\'', 227], ['An-Naml', 93], ['Al-Qaṣaṣ', 88], ['Al-‘Ankabūt', 69], ['Ar-Rūm', 60],
  ['Luqmān', 34], ['As-Sajdah', 30], ['Al-Aḥzāb', 73], ['Saba\'', 54], ['Fāṭir', 45], ['Yāsīn', 83], ['Aṣ-Ṣāffāt', 182], ['Ṣād', 88], ['Az-Zumar', 75], ['Gāfir', 85],
  ['Fuṣṣilat', 54], ['Asy-Syūrā', 53], ['Az-Zukhruf', 89], ['Ad-Dukhān', 59], ['Al-Jāṡiyah', 37], ['Al-Aḥqāf', 35], ['Muḥammad', 38], ['Al-Fatḥ', 29], ['Al-Ḥujurāt', 18], ['Qāf', 45],
  ['Aż-Żāriyāt', 60], ['Aṭ-Ṭūr', 49], ['An-Najm', 62], ['Al-Qamar', 55], ['Ar-Raḥmān', 78], ['Al-Wāqi‘ah', 96], ['Al-Ḥadīd', 29], ['Al-Mujādalah', 22], ['Al-Ḥasyr', 24], ['Al-Mumtaḥanah', 13],
  ['Aṣ-Ṣaff', 14], ['Al-Jumu‘ah', 11], ['Al-Munāfiqūn', 11], ['At-Tagābun', 18], ['Aṭ-Ṭalāq', 12], ['At-Taḥrīm', 12], ['Al-Mulk', 30], ['Al-Qalam', 52], ['Al-Ḥāqqah', 52], ['Al-Ma‘ārij', 44],
  ['Nūḥ', 28], ['Al-Jinn', 28], ['Al-Muzzammil', 20], ['Al-Muddaṡṡir', 56], ['Al-Qiyāmah', 40], ['Al-Insān', 31], ['Al-Mursalāt', 50], ['An-Naba\'', 40], ['An-Nāzi‘āt', 46], ['‘Abasa', 42],
  ['At-Takwīr', 29], ['Al-Infiṭār', 19], ['Al-Muṭaffifīn', 36], ['Al-Insyiqāq', 25], ['Al-Burūj', 22], ['Aṭ-Ṭāriq', 17], ['Al-A‘lā', 19], ['Al-Gāsyiyah', 26], ['Al-Fajr', 30], ['Al-Balad', 20],
  ['Asy-Syams', 15], ['Al-Lail', 21], ['Aḍ-Ḍuḥā', 11], ['Asy-Syarḥ', 8], ['At-Tīn', 8], ['Al-‘Alaq', 19], ['Al-Qadr', 5], ['Al-Bayyinah', 8], ['Az-Zalzalah', 8], ['Al-‘Ādiyāt', 11],
  ['Al-Qāri‘ah', 11], ['At-Takāṡur', 8], ['Al-‘Aṣr', 3], ['Al-Humazah', 9], ['Al-Fīl', 5], ['Quraisy', 4], ['Al-Mā‘ūn', 7], ['Al-Kauṡar', 3], ['Al-Kāfirūn', 6], ['An-Naṣr', 3],
  ['Al-Lahab', 5], ['Al-Ikhlāṣ', 4], ['Al-Falaq', 5], ['An-Nās', 6],
];

export const formatVerse = (surah, ayah) => (surah ? `QS. ${SURAHS[surah - 1]?.[0] || surah}${ayah ? `: ${ayah}` : ''}` : null);
