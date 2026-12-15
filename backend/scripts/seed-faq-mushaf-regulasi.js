import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Ringkasan jawaban dari FAQ resmi Layanan Tashih Online LPMQ.
const faqs = [
  {
    category: 'REGULASI',
    question: "Apa itu Lajnah Pentashihan Mushaf Al-Qur'an?",
    answer: "Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) adalah unit pelaksana teknis Kementerian Agama yang bertugas melakukan pentashihan mushaf, mengawasi penerbitan, pencetakan, dan peredarannya, serta membina penerbit, pencetak, distributor, dan pengguna mushaf di Indonesia. Dasar hukum: Pasal 1 PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: "Apa itu Mushaf Al-Qur'an Standar Indonesia?",
    answer: "Mushaf Al-Qur'an Standar Indonesia adalah mushaf dengan cara penulisan (rasm), harakat, tanda baca, dan tanda waqaf yang dibakukan berdasarkan kesepakatan musyawarah kerja ulama Al-Qur'an Indonesia, ditetapkan oleh Pemerintah, dan menjadi pedoman penerbitan mushaf di Indonesia. Dasar hukum: Pasal 1 PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: "Apa itu Mushaf Al-Qur'an?",
    answer: "Mushaf Al-Qur'an adalah lembaran atau media yang berisi ayat-ayat Al-Qur'an, lengkap 30 juz dan/atau sebagian surah atau ayat, dalam bentuk cetak maupun digital. Dasar hukum: Pasal 1 PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: "Apa itu pentashihan mushaf Al-Qur'an?",
    answer: "Pentashihan adalah kegiatan meneliti, memeriksa, dan membetulkan master mushaf yang akan diterbitkan dengan membacanya secara saksama, cermat, dan berulang-ulang sampai tidak ditemukan kesalahan, termasuk pada terjemah dan tafsir Kementerian Agama. Dasar hukum: Pasal 1 PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: 'Apa itu Surat Tanda Tashih atau Izin Edar?',
    answer: 'Surat Tanda Tashih mengesahkan mushaf dalam negeri yang telah ditashih dan boleh diterbitkan; Surat Izin Edar mengesahkan mushaf luar negeri yang telah diperiksa dan boleh diedarkan di Indonesia. Mushaf yang diterbitkan, dicetak, atau diedarkan di Indonesia wajib memiliki salah satunya. Surat ditulis dalam huruf Arab Pegon, ditetapkan Kepala LPMQ atas rekomendasi tim pentashih, berlaku dua tahun dan dapat diperpanjang. Perubahan materi atau desain mengharuskan proses pengajuan dari awal; cetak ulang selama masa berlaku harus dilaporkan, dan surat harus disertakan pada mushaf sesuai peruntukannya. Dasar hukum: Pasal 1, 2, dan 16 PMA Nomor 44 Tahun 2016.',
  },
  {
    category: 'MUSHAF_STANDAR_INDONESIA',
    question: 'Apa yang dimaksud Mushaf Standar Indonesia?',
    answer: "Mushaf Standar Indonesia adalah Mushaf Al-Qur'an yang cara penulisan (rasm), harakat, tanda baca, dan tanda waqafnya dibakukan berdasarkan kesepakatan musyawarah kerja ulama Al-Qur'an Indonesia, ditetapkan Pemerintah, dan dijadikan pedoman penerbitan mushaf di Indonesia. Dasar hukum: PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: "Bagaimana Pentashih melakukan pentashihan mushaf Al-Qur'an?",
    answer: "Pentashih memeriksa master mushaf dengan saksama sesuai prosedur. Prosesnya paling singkat satu bulan atau menyesuaikan jenis dan kualitas naskah. Hasilnya dibahas dalam sidang reguler bersama pakar Al-Qur'an yang ditunjuk Kepala LPMQ; sidang diadakan paling sedikit dua bulan sekali. LPMQ dapat melakukan pentashihan ulang sampai tidak ada kesalahan. Jika kesalahan sudah tidak ditemukan, LPMQ menerbitkan Surat Tanda Tashih. Dasar hukum: Pasal 14 dan 15 PMA Nomor 44 Tahun 2016.",
  },
  {
    category: 'REGULASI',
    question: "Siapakah Pentashih Mushaf Al-Qur'an?",
    answer: "Pentashih adalah orang dengan kualifikasi tertentu yang ditunjuk Kementerian Agama untuk melaksanakan pentashihan mushaf. Kompetensinya meliputi hafal Al-Qur'an 30 juz, memahami ulumul Qur'an khususnya rasm, qira'at, dabt, dan waqaf ibtida, serta menguasai teknis pentashihan. Dasar hukum: Pasal 1 dan 12 PMA Nomor 44 Tahun 2016.",
  },
];

function normalizeQuestion(question) {
  return question.trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');
}

async function main() {
  const categories = [...new Set(faqs.map((faq) => faq.category))];
  const existingFaqs = await prisma.landingPageFaq.findMany({
    where: { category: { in: categories } },
    select: { id: true, category: true, question: true, created_by_id: true, updated_by_id: true },
  });
  const existingByQuestion = new Map(
    existingFaqs.map((faq) => [`${faq.category}:${normalizeQuestion(faq.question)}`, faq]),
  );
  const categoryIndexes = new Map();
  const orderedAt = Date.now();
  let created = 0;
  let updated = 0;
  let skipped = 0;

  for (const faq of faqs) {
    const key = `${faq.category}:${normalizeQuestion(faq.question)}`;
    const existingId = existingByQuestion.get(key);
    const categoryIndex = categoryIndexes.get(faq.category) ?? 0;
    categoryIndexes.set(faq.category, categoryIndex + 1);
    const createdAt = new Date(orderedAt - categoryIndex * 60_000);

    if (existingId) {
      if (existingId.created_by_id === null && existingId.updated_by_id === null) {
        await prisma.landingPageFaq.update({
          where: { id: existingId.id },
          data: {
            question: faq.question,
            answer: faq.answer,
            is_published: true,
            created_at: createdAt,
          },
        });
        updated += 1;
      } else {
        skipped += 1;
      }
      continue;
    }

    const savedFaq = await prisma.landingPageFaq.create({
      data: {
        category: faq.category,
        question: faq.question,
        answer: faq.answer,
        is_published: true,
        created_at: createdAt,
      },
      select: { id: true, created_by_id: true, updated_by_id: true },
    });
    existingByQuestion.set(key, savedFaq.id);
    created += 1;
  }

  const counts = categories
    .map((category) => `${category}: ${faqs.filter((faq) => faq.category === category).length}`)
    .join(', ');
  console.log(`FAQ kategori lain: ${created} ditambahkan, ${updated} data seed diperbarui, ${skipped} data admin dipertahankan (${counts}).`);
}

main()
  .catch((error) => {
    console.error('FAQ kategori Mushaf Standar Indonesia/Regulasi tidak dapat diisi:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
