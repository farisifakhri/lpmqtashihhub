// Konversi bahasa Indonesia ke huruf Arab Pegon untuk isian STT.
// shortcut: aturan huruf sederhana (tanpa kamus lengkap), hasilnya wajib bisa dikoreksi distributor;
// tambahkan kata ke WORDS bila ejaan yang sama terus dikoreksi.

const WORDS = {
  'al-quran': 'القران', "al-qur'an": 'القران', alquran: 'القران', quran: 'قران', "qur'an": 'قران',
  mushaf: 'مصحف', juz: 'جزء', dan: 'دن', cm: 'چ م', x: 'x', amma: 'عم', "'amma": 'عم',
  tajwid: 'تجويد', terjemah: 'ترجمه', terjemahan: 'ترجمهن', tafsir: 'تفسير', rasm: 'رسم',
  usmani: 'عثماني', bahriyah: 'بحرية', indonesia: 'اندونيسيا', pt: 'ڤت', cv: 'چڤ', wakaf: 'وقف',
};

const DIGRAPHS = { ng: 'ڠ', ny: 'ۑ', sy: 'ش', kh: 'خ', dz: 'ذ', gh: 'غ' };
const CONSONANTS = {
  b: 'ب', c: 'چ', d: 'د', f: 'ف', g: 'ڬ', h: 'ه', j: 'ج', k: 'ك', l: 'ل', m: 'م', n: 'ن', p: 'ڤ',
  q: 'ق', r: 'ر', s: 'س', t: 'ت', v: 'ف', w: 'و', y: 'ي', z: 'ز', x: 'كس',
};
const VOWELS = 'aiueo';

// Pecah kata menjadi huruf Latin, digraf (ng, ny, ...) dihitung satu konsonan.
const letters = (word) => {
  const out = [];
  for (let i = 0; i < word.length; i += 1) {
    const pair = word.slice(i, i + 2);
    if (DIGRAPHS[pair]) { out.push(pair); i += 1; } else out.push(word[i]);
  }
  return out;
};

const transliterateWord = (word) => {
  const parts = letters(word.replace(/['’]/g, ''));
  let out = '';
  parts.forEach((part, i) => {
    if (!VOWELS.includes(part)) { out += DIGRAPHS[part] || CONSONANTS[part] || part; return; }
    const prev = parts[i - 1];
    if (i === 0) { out += { a: 'ا', e: 'ا', i: 'اي', u: 'او', o: 'او' }[part]; return; }
    if (prev === part) { out += { a: 'ء', e: 'ء', i: 'ئي', u: 'ءو', o: 'ءو' }[part]; return; } // "aa" di pemeliharaan
    if (part === 'i') { out += 'ي'; return; }
    if (part === 'u' || part === 'o') { out += 'و'; return; }
    if (part === 'e') return; // e pepet tidak ditulis
    // "a" di suku kata akhir yang tertutup (…an, …ak) tidak ditulis; selain itu memakai alif.
    const closedFinal = i === parts.length - 2 && !VOWELS.includes(parts[i + 1]);
    if (!closedFinal) out += 'ا';
  });
  return out;
};

export const toPegon = (text) => String(text || '')
  .trim()
  .split(/\s+/)
  .filter(Boolean)
  .map((token) => {
    const [, lead, core, trail] = token.match(/^([("]*)(.*?)([)",.:;]*)$/);
    const key = core.toLowerCase();
    const body = WORDS[key] ?? (/\d/.test(core) ? core : key.split('-').map(transliterateWord).join('-'));
    return `${lead}${body}${trail.replace(/,/g, '،')}`;
  })
  .join(' ');

// Penerbit mengisi "29,7x20" pada kolom berlabel cm; STT wajib menulis satuannya. Isian selain panjang x lebar (mis. "A4") dibiarkan.
export const withCm = (size) => String(size || '').trim()
  .replace(/^(\d+(?:[.,]\d+)?)\s*[x×]\s*(\d+(?:[.,]\d+)?)\s*(?:cm)?$/i, '$1 x $2 cm');

// Angka Latin -> angka Arab (dipakai kolom ukuran: "14,8" -> "١٤،٨")
export const toArabicDigits = (text) => String(text || '')
  .replace(/(\d),(\d)/g, '$1،$2')
  .replace(/\d/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[digit]);

export const MASEHI_MONTHS_PEGON = ['جانواري', 'فيبرواري', 'مارت', 'اڤريل', 'مي', 'جوني', 'جولي', 'اڬوستوس', 'سيڤتيمبر', 'اوكتوبر', 'نوفيمبر', 'ديسيمبر'];
export const HIJRI_MONTHS = ['محرم', 'صفر', 'ربيع الأول', 'ربيع الآخر', 'جمادى الأولى', 'جمادى الآخرة', 'رجب', 'شعبان', 'رمضان', 'شوال', 'ذو القعدة', 'ذو الحجة'];

const parseIsoDate = (iso) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return match ? { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) } : null;
};

// 'YYYY-MM-DD' -> "7 اڬوستوس 2026 م"
export const masehiPegon = (iso) => {
  const date = parseIsoDate(iso);
  return date ? `${date.d} ${MASEHI_MONTHS_PEGON[date.m - 1]} ${date.y} م` : '';
};

// 'YYYY-MM-DD' -> "24 صفر 1448 ه" (kalender Umm al-Qura; bisa selisih 1 hari dari ketetapan Kemenag, maka tetap bisa dikoreksi)
export const hijriPegon = (iso) => {
  if (!parseIsoDate(iso)) return '';
  const parts = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' })
    .formatToParts(new Date(`${iso}T12:00:00Z`));
  const get = (type) => Number(parts.find((p) => p.type === type)?.value);
  return `${get('day')} ${HIJRI_MONTHS[get('month') - 1]} ${get('year')} ه`;
};
