import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Jawaban diringkas dari FAQ resmi Layanan Tashih Online LPMQ.
const faqs = [
  {
    question: 'Apa kegunaan Layanan Tashih Online?',
    answer: 'Layanan ini memudahkan penerbit mengajukan Surat Tanda Tashih untuk mushaf yang akan dicetak dan diedarkan. Masyarakat juga dapat melaporkan kesalahan mushaf Al-Qur’an dan mengetahui mushaf yang telah ditashih LPMQ.',
  },
  {
    question: 'Apa konsekuensi bagi penerbit jika mushaf yang didaftarkan tidak lolos verifikasi?',
    answer: 'Surat Tanda Tashih tidak diterbitkan untuk mushaf tersebut. Penerbit dapat mendaftarkannya kembali setelah melakukan perbaikan sesuai arahan verifikator LPMQ.',
  },
  {
    question: 'Apa saja aspek verifikasi master mushaf Al-Qur’an?',
    answer: 'Ada empat aspek: kelengkapan administrasi, kebenaran naskah, kesesuaian dengan Mushaf Standar Indonesia dan pedoman pentashihan, serta pendaftaran online.',
  },
  {
    question: 'Apa saja dokumen yang dilampirkan saat mendaftar sebagai penerbit Al-Qur’an?',
    answer: 'Untuk perusahaan CV/PT: surat pendaftaran akun penerbit, akta notaris, SIUP, NPWP, profil perusahaan, dan TDP. Untuk lembaga pemerintah atau yayasan: surat pendaftaran akun penerbit, NPWP, dan profil lembaga. Ukuran maksimal setiap dokumen adalah 2 MB.',
  },
  {
    question: 'Apa saja informasi yang ada pada Layanan Tashih online?',
    answer: 'Situs memuat informasi regulasi penerbitan mushaf, mushaf yang beredar di Indonesia, LPMQ, layanan, siaran pers, konsultasi dan tanya jawab, serta Mushaf Standar Indonesia (MSI).',
  },
  {
    question: 'Apa saja informasi yang terdapat pada qr code Surat Tanda Tashih?',
    answer: 'QR Code memuat judul mushaf, nama penerbit, nomor Surat Tanda Tashih, status pentashihan, deskripsi mushaf, dan sampulnya.',
  },
  {
    question: 'Apa saja layanan yang ada pada Layanan Tashih online?',
    answer: 'Layanan yang tersedia adalah pengajuan Surat Tanda Tashih dan pengaduan kesalahan mushaf.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) jika menemukan kesalahan informasi pada qr code Surat Tanda Tashih?',
    answer: 'Segera laporkan kesalahan kepada LPMQ melalui menu konsultasi di Layanan Tashih Online agar informasinya dapat diperbaiki.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) jika terlanjur registrasi mushaf lebih dari satu kali untuk satu mushaf?',
    answer: 'Cetak bukti registrasi yang dianggap benar, bubuhkan tanda tangan dan stempel, lalu kirimkan bersama print out master mushaf ke kantor LPMQ. LPMQ akan menghapus registrasi duplikat yang ditunjuk pemohon.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) setelah membetulkan master mushaf Al-Qur’an?',
    answer: 'Kirim ke kantor LPMQ surat perihal perbaikan master yang ditujukan kepada Kepala LPMQ, rekap perbaikan, print out atau dumi sesuai surat LPMQ, dan naskah awal yang telah ditashih. Unggah juga rekap perbaikan melalui akun penerbit: List Tashih, pilih nomor registrasi, lalu klik Kirim Revisi.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) setelah mendapat surat LPMQ perihal hasil pentashihan master mushaf (pengembalian naskah master atau permohonan dumi)?',
    answer: 'Ambil master yang telah ditashih di kantor LPMQ paling lambat 30 hari setelah pemberitahuan, tindak lanjuti surat LPMQ, periksa seluruh halaman, betulkan halaman yang salah sesuai koreksi, rekap pembetulan, lalu cetak master yang sudah diperbaiki.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) setelah menerima surat penerbitan surat tanda tashih dan Surat Tanda Tashih?',
    answer: 'Gunakan Surat Tanda Tashih sesuai ketentuan, periksa QR Code, cetak dan edarkan mushaf yang telah memperoleh tanda tashih, serta kirim lima eksemplar hasil cetak kepada LPMQ untuk dokumentasi.',
  },
  {
    question: 'Apa yang harus dilakukan pemohon (penerbit) setelah mengirim pembetulan master mushaf dan mengunggah rekap pembetualan ke dalam Layanan Tashih Online?',
    answer: 'Tunggu pentashihan tahap berikutnya oleh LPMQ. Jika masih ada kesalahan, master dikembalikan untuk diperbaiki lagi. Jika tidak ditemukan kesalahan pada dumi, LPMQ menerbitkan Surat Tanda Tashih.',
  },
  {
    question: 'Apa yang harus dilakukan penerbit jika master mushaf yang didaftarkan lolos verifikasi?',
    answer: 'Master akan memasuki proses pentashihan sesuai prosedur LPMQ. Penerbit kemudian menunggu informasi hasil pentashihan.',
  },
  {
    question: 'Apa yang harus dilakukan penerbit setelah mengajukan permohonan Surat Tanda Tashih melalui Layanan Tashih Online serta mengirim bukti registrasi dan print out master mushaf ke LPMQ?',
    answer: 'Tunggu pemberitahuan hasil verifikasi dari LPMQ. Proses verifikasi dilakukan paling lama dua hari kerja sejak bukti registrasi dan print out master mushaf diterima.',
  },
  {
    question: 'Apa yang harus dilakukan setelah mendaftar sebagai penerbit Al-Qur’an?',
    answer: 'Tunggu hasil verifikasi akun penerbit dari LPMQ. Prosesnya paling lama dua hari kerja; pemberitahuan dikirim ke email yang didaftarkan. Periksa juga folder spam.',
  },
  {
    question: 'Apakah Layanan Tashih Online menggantikan proses pentashihan mushaf Al-Qur’an dengan manual?',
    answer: 'Tidak. Pemeriksaan dan pentashihan master tetap dilakukan secara manual. Layanan online memudahkan proses administrasi permohonan Surat Tanda Tashih.',
  },
  {
    question: 'Apakah naskah master mushaf Al-Qur’an yang didapat dari LPMQ langsung diberi Surat Tanda Tashih dan diizinkan untuk dicetak dan disebarluaskan?',
    answer: 'Tidak. Sebelum dicetak dan diedarkan, master dari LPMQ tetap harus diregistrasikan melalui Layanan Tashih Online dan mengikuti mekanisme pentashihan yang berlaku.',
  },
  {
    question: 'Apakah pemohon (penerbit) dapat mengubah data dan informasi mushaf yang didaftarkan? Bagaimana caranya jika bisa?',
    answer: 'Data dan informasi mushaf dapat diubah sebelum Surat Tanda Tashih diterbitkan. Pemohon mengirim surat permohonan kepada Kepala LPMQ dengan mencantumkan informasi sebelumnya dan perubahan yang diminta.',
  },
  {
    question: 'Apakah seluruh masyarakat dapat mengajukan permohonan Surat Tanda Tashih?',
    answer: 'Perorangan tidak dapat mengajukan permohonan. Permohonan dapat diajukan oleh perusahaan (PT/CV), yayasan, atau lembaga pemerintah yang terdaftar sebagai penerbit Al-Qur’an.',
  },
  {
    question: 'Apakah yang dimaksud Layanan Tashih Online?',
    answer: 'Layanan Tashih Online adalah aplikasi berbasis web yang memuat informasi penerbitan mushaf Al-Qur’an di Indonesia, termasuk regulasi, alur dan prosedur permohonan Surat Tanda Tashih, informasi LPMQ dan penerbit, serta Mushaf Standar Indonesia.',
  },
  {
    question: 'Bagaimana cara melaporkan pengaduan seputar kesalahan pada mushaf Al-Qur’an melalui tashih online?',
    answer: 'Isi data pelapor (nama, email, alamat, telepon, dan pekerjaan), data mushaf (judul, penerbit, nomor Surat Tanda Tashih), lalu unggah foto sampul, halaman Surat Tanda Tashih, dan halaman yang bermasalah. Pengaduan juga dapat disampaikan melalui Facebook LPMQ, call center, atau langsung ke kantor LPMQ.',
  },
  {
    question: 'Bagaimana cara mendaftar sebagai penerbit Al-Qur’an?',
    answer: 'Kunjungi halaman pendaftaran penerbit, isi formulir, unggah dokumen persyaratan, lalu klik KIRIM.',
  },
  {
    question: 'Bagaimana cara mengajukan permohonan naskah master mushaf Al-Qur’an melalui Layanan Tashih Online?',
    answer: 'Kirim surat permohonan master mushaf kepada Kepala LPMQ, kunjungi bit.ly/masterlpmq, lalu isi formulir dan unggah surat permohonan. LPMQ akan menindaklanjuti melalui email yang didaftarkan.',
  },
  {
    question: 'Bagaimana cara mengajukan permohonan Surat Tanda Tashih (registrasi mushaf) melalui Layanan Tashih Online?',
    answer: 'Login dengan akun penerbit, buka List Tashih lalu Add Data, isi spesifikasi dan deskripsi mushaf, unggah surat permohonan, sampul, dan halaman kedua Surah Al-Baqarah. Simpan data, cetak bukti registrasi, tanda tangani dan stempel, lalu kirim bukti registrasi bersama print out master mushaf ke kantor LPMQ.',
  },
  {
    question: 'Bagaimana cara mengubah profil dan data penerbit?',
    answer: 'Penerbit dapat mengubah sendiri foto profil dan kata sandi. Untuk perubahan data lainnya, ajukan surat kepada Kepala LPMQ dengan mencantumkan data semula dan data yang diubah.',
  },
  {
    question: 'Bagaimana langkah mengajukan permohonan surat tanda tashih melalui Layanan Tashih Online?',
    answer: 'Ada lima langkah: pendaftaran akun penerbit, permohonan Surat Tanda Tashih, proses pentashihan naskah, penerbitan Surat Tanda Tashih, dan dokumentasi mushaf.',
  },
  {
    question: 'Bagaimana pemohon (penerbit) mengetahui bahwa LPMQ telah menerbitkan Surat Tanda Tashih?',
    answer: 'LPMQ mengirim surat penerbitan dan Surat Tanda Tashih melalui layanan online. Login, buka menu Penerbitan Tanda Tashih, lalu isi surat pernyataan dan rencana pencetakan. Tautan unduhan akan muncul setelah formulir tersebut diisi.',
  },
  {
    question: 'Bagaimana pemohon (penerbit) mengetahui hasil verifikasi master mushaf yang telah didaftarkan?',
    answer: 'LPMQ mengirim pemberitahuan melalui Layanan Tashih Online. Login, buka List Tashih, pilih view detail pada nomor registrasi yang dimaksud, lalu unduh berkas pada bagian file verifikasi.',
  },
  {
    question: 'Bagaimana pemohon (penerbit) mengetahui informasi hasil pentashihan master mushaf setelah menunggu proses pentashihan?',
    answer: 'LPMQ mengirim surat pengembalian master atau permohonan dumi melalui Layanan Tashih Online. Login, buka List Tashih dan view detail nomor registrasi, lalu periksa Riwayat Koreksi. Surat LPMQ dapat diunduh dari kolom lampiran.',
  },
  {
    question: 'Berapa lama pemohon (penerbit) menunggu informasi hasil pentashihan master mushaf?',
    answer: 'Waktu maksimal bergantung pada jenis naskah: mushaf 30 juz 30 hari kerja; mushaf dan terjemah 45; tajwid warna/kode tajwid 45; waqaf ibtida’ 45; qiraat 45; transliterasi 45; audio/visual 60; digital 30; terjemah perkata 90; tafsir 90; mushaf luar negeri 30; Braille 120; Surah Yasin dan bacaan Tahlil 10; Juz ‘Amma dan terjemah 10; Majmu’ Syarif 10; metode baca tulis Al-Qur’an 30; dan kaligrafi 10 hari kerja.',
  },
  {
    question: 'Berapa lama Surat Tanda Tashih dapat diterima pemohon dari tanggal permohonan (registrasi mushaf)?',
    answer: 'Lama penerimaan bergantung pada jenis mushaf, proses koreksi (pentashihan oleh LPMQ), dan revisi atau pembetulan oleh pemohon/penerbit.',
  },
  {
    question: 'Mengapa pemohon (penerbit) wajib mengecek qr code pada surat tanda tashih?',
    answer: 'Pengecekan QR Code membantu memastikan informasi mushaf yang akan dicetak dan diedarkan tidak keliru.',
  },
];

function normalizeQuestion(question) {
  return question.trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ');
}

async function main() {
  const existingFaqs = await prisma.landingPageFaq.findMany({
    where: { category: 'LAYANAN_TASHIH_ONLINE' },
    select: { id: true, question: true, created_by_id: true, updated_by_id: true },
  });
  const existingByQuestion = new Map(
    existingFaqs.map((faq) => [normalizeQuestion(faq.question), faq]),
  );

  let created = 0;
  let updated = 0;
  let skipped = 0;
  const orderedAt = Date.now();

  for (const [index, faq] of faqs.entries()) {
    const key = normalizeQuestion(faq.question);
    const existing = existingByQuestion.get(key);
    const createdAt = new Date(orderedAt - index * 60_000);

    if (existing) {
      if (existing.created_by_id === null && existing.updated_by_id === null) {
        await prisma.landingPageFaq.update({
          where: { id: existing.id },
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
        category: 'LAYANAN_TASHIH_ONLINE',
        question: faq.question,
        answer: faq.answer,
        is_published: true,
        created_at: createdAt,
      },
      select: { id: true, created_by_id: true, updated_by_id: true },
    });
    existingByQuestion.set(key, savedFaq);
    created += 1;
  }

  console.log(`FAQ kategori Layanan Tashih Online: ${created} ditambahkan, ${updated} data seed diperbarui, ${skipped} data admin dipertahankan (total ${faqs.length}).`);
}

main()
  .catch((error) => {
    console.error('FAQ Layanan Tashih Online tidak dapat diisi:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
