import { prisma } from '../config/database.js';
import { fail, audit } from './workflow-utils.js';

// Mutu pelayanan menurut PermenPANRB 14/2017 (nilai konversi 25–100).
const MUTU = [
  { min: 88.31, grade: 'A', label: 'Sangat Baik' },
  { min: 76.61, grade: 'B', label: 'Baik' },
  { min: 65.0, grade: 'C', label: 'Kurang Baik' },
  { min: 25.0, grade: 'D', label: 'Tidak Baik' },
];

const round2 = (n) => Math.round(n * 100) / 100;

// labels: label kustom per huruf (Survey.mutu_labels, lalu SurveyKind.mutu_labels); kosong = label bawaan.
// kindLabels dilewatkan pemanggil yang sudah memuat jenisnya, agar fungsi ini tetap sinkron.
export function mutuFor(indexValue, kind = 'IKM', labels = null, kindLabels = null) {
  if (indexValue == null) return null;
  const mutu = MUTU.find((m) => indexValue >= m.min) || MUTU[MUTU.length - 1];
  const label = labels?.[mutu.grade] || kindLabels?.[mutu.grade] || mutu.label;
  return { ...mutu, label };
}

// Survei AKTIF yang lewat tanggal selesai ditampilkan "BERAKHIR" tanpa perlu diubah manual.
export function displayStatus(survey, now = new Date()) {
  if (survey.status === 'AKTIF' && survey.ends_at && new Date(survey.ends_at) < now) return 'BERAKHIR';
  return survey.status;
}

const withAudit = (user, req, actionName, subjectType, fn) =>
  prisma.$transaction(async (tx) => {
    const result = await fn(tx);
    await audit(tx, user, actionName, subjectType, result.id, result, req);
    return result;
  });

// ---------------------------------------------------------------- Unsur
export async function listUnsur({ kind, include_archived } = {}) {
  return prisma.surveyUnsur.findMany({
    where: { ...(kind ? { kind } : {}), ...(include_archived === 'true' ? {} : { is_archived: false }) },
    orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    include: { survey: { select: { id: true, name: true } }, _count: { select: { items: true } } },
  });
}

async function requireUnsurSurvey(tx, surveyId) {
  if (surveyId && !(await tx.survey.findUnique({ where: { id: surveyId }, select: { id: true } }))) fail(400, 'Survei yang dipilih tidak ditemukan. Muat ulang halaman lalu pilih kembali.');
}

// 9 unsur SKM, Pedoman Menteri PANRB No. 9 Tahun 2024, BAB III hlm. 12–13 (urutan = sort_order).
// Nama mengikuti rekap "Indeks Persepsi Kualitas Pelayanan" di tashih.lpmqkemenag.id lama.
const STANDARD_IKM_UNSUR = [
  ['A', 'Persyaratan Pelayanan Pentashihan', 'Syarat yang harus dipenuhi dalam pengurusan suatu jenis pelayanan, baik persyaratan teknis maupun administratif.'],
  ['B', 'Sistem, Mekanisme, dan Prosedur Pelayanan', 'Tata cara pelayanan yang dibakukan bagi pemberi dan penerima pelayanan, termasuk pengaduan.'],
  ['C', 'Waktu Penyelesaian Pelayanan', 'Jangka waktu yang diperlukan untuk menyelesaikan seluruh proses pelayanan dari setiap jenis pelayanan.'],
  ['D', 'Biaya/Tarif', 'Ongkos yang dikenakan kepada penerima layanan dalam mengurus dan/atau memperoleh pelayanan dari penyelenggara yang besarnya ditetapkan berdasarkan kesepakatan antara penyelenggara dan masyarakat.'],
  ['E', 'Produk Spesifikasi Jenis Pelayanan', 'Hasil pelayanan yang diberikan dan diterima sesuai dengan ketentuan yang telah ditetapkan.'],
  ['F', 'Kompetensi Pelaksana', 'Kemampuan yang harus dimiliki oleh pelaksana meliputi pengetahuan, keahlian, keterampilan, dan pengalaman.'],
  ['G', 'Perilaku Pelaksana', 'Sikap petugas dalam memberikan pelayanan.'],
  ['H', 'Penanganan Pengaduan, Saran dan Masukan', 'Tata cara pelaksanaan penanganan pengaduan dan tindak lanjut.'],
  ['I', 'Sarana dan Prasarana', 'Segala sesuatu yang dapat dipakai sebagai alat dalam mencapai maksud dan tujuan. Prasarana adalah segala sesuatu yang merupakan penunjang utama terselenggaranya suatu proses. Sarana digunakan untuk benda yang bergerak dan prasarana untuk benda yang tidak bergerak.'],
].map(([code, name, definition], i) => ({ code, name, definition, kind: 'IKM', sort_order: i + 1 }));

// 10 unsur "Indeks Persepsi Anti Korupsi" di tashih.lpmqkemenag.id lama (kode 1–10 sesuai rekapnya).
const STANDARD_IPAK_UNSUR = [
  ['1', 'Manipulasi Peraturan', 'Tidak ada pelaksanaan pelayanan yang menyimpang dari peraturan atau prosedur yang berlaku.'],
  ['2', 'Penyalahgunaan Jabatan', 'Tidak ada petugas yang memanfaatkan jabatan atau kewenangannya untuk kepentingan pribadi dalam pelayanan.'],
  ['3', 'Menjual Pengaruh', 'Tidak ada pihak yang menawarkan kemudahan layanan dengan memanfaatkan pengaruh atau kedekatan dengan petugas.'],
  ['4', 'Transparansi Biaya', 'Biaya pelayanan diinformasikan secara terbuka dan sesuai dengan ketentuan.'],
  ['5', 'Biaya Tambahan', 'Tidak ada pungutan di luar biaya resmi yang ditetapkan.'],
  ['6', 'Hadiah', 'Petugas tidak meminta atau menerima hadiah, imbalan, atau gratifikasi terkait pelayanan.'],
  ['7', 'Transparansi Pembayaran', 'Pembayaran dilakukan melalui saluran resmi dengan bukti pembayaran yang jelas.'],
  ['8', 'Percaloan', 'Tidak ada praktik percaloan atau perantara tidak resmi dalam pelayanan.'],
  ['9', 'Perbuatan Curang', 'Tidak ada perbuatan curang, seperti mendahulukan pemohon tertentu di luar ketentuan.'],
  ['10', 'Transaksi Rahasia', 'Tidak ada kesepakatan atau transaksi tersembunyi antara petugas dan pengguna layanan.'],
  // Pengukuran Perilaku Anti-Korupsi (skala Likert 1–5).
  ['11', 'Transparansi Pelayanan', 'Keterbukaan informasi mengenai standar dan prosedur pemberian layanan kepada pengguna layanan.'],
  ['12', 'Integritas Petugas Pelayanan', 'Sikap petugas yang bebas dari pungutan liar, percaloan, dan penerimaan imbalan di luar ketentuan yang berlaku.'],
].map(([code, name, definition], i) => ({ code, name, definition, kind: 'IPAK', sort_order: 11 + i }));

export const STANDARD_UNSUR = [...STANDARD_IKM_UNSUR, ...STANDARD_IPAK_UNSUR];

// Pertanyaan Data Persepsi baku, Pedoman Menteri PANRB No. 9/2024 hlm. 16–18, varian Campuran (Hybrid):
// layanan pentashihan memadukan pendaftaran daring dan penyerahan master fisik luring.
const STANDARD_SCALE = [['Sangat baik', 4], ['Baik', 3], ['Kurang baik', 2], ['Tidak baik', 1]].map(([label, value]) => ({ label, value }));
export const STANDARD_QUESTIONS = [
  ['A', 'Bagaimana penilaian Bapak/Ibu tentang kesesuaian persyaratan pelayanan yang harus dipenuhi dengan persyaratan pelayanan yang diinformasikan?'],
  ['B', 'Bagaimana penilaian Bapak/Ibu mengenai kemudahan prosedur yang dijalani untuk mendapatkan layanan?'],
  ['C', 'Bagaimana penilaian Bapak/Ibu mengenai kesesuaian jangka waktu penyelesaian pelayanan dengan yang diinformasikan?'],
  ['D', 'Bagaimana penilaian Bapak/Ibu mengenai kesesuaian biaya pelayanan yang dibayarkan dengan yang diinformasikan?'],
  ['E', 'Bagaimana pendapat Saudara tentang kesesuaian produk pelayanan antara yang ada pada publikasi dengan pelayanan yang diberikan?'],
  ['F', 'Bagaimana kecepatan respon (membuka halaman, konten, pencarian informasi, unduh/unggah) dari aplikasi sistem pelayanan yang diberikan?'],
  ['F', 'Bagaimana penilaian Bapak/Ibu mengenai kesigapan petugas pelayanan?'],
  ['G', 'Bagaimana kemudahan dalam penggunaan fitur pada aplikasi sistem layanan?'],
  ['G', 'Bagaimana penilaian Bapak/Ibu mengenai perilaku/kemampuan petugas pelayanan?'],
  ['H', 'Bagaimana penilaian Bapak/Ibu mengenai ketersediaan sarana/media untuk menyampaikan pengaduan/saran?'],
  ['I', 'Bagaimana penilaian Bapak/Ibu tentang kualitas isi/konten dari aplikasi sistem layanan?'],
  ['I', 'Bagaimana penilaian Bapak/Ibu terhadap ketersediaan sarana dan prasarana pelayanan di Unit Penyelenggara Pelayanan?'],
].map(([code, text]) => ({ code, text }));

// Mengisi bank soal dengan pertanyaan baku; aman diulang (teks yang sama pada unsur yang sama dilewati).
export async function seedStandardQuestions(user, req) {
  return prisma.$transaction(async (tx) => {
    const unsur = await tx.surveyUnsur.findMany({ where: { code: { in: [...new Set(STANDARD_QUESTIONS.map((q) => q.code))] } } });
    const unsurByCode = new Map(unsur.map((u) => [u.code, u]));
    let created = 0;
    let existing = 0;
    const missing = new Set();
    for (const std of STANDARD_QUESTIONS) {
      const target = unsurByCode.get(std.code);
      if (!target) { missing.add(STANDARD_UNSUR.find((s) => s.code === std.code).name); continue; }
      if (await tx.surveyQuestion.findFirst({ where: { unsur_id: target.id, text: std.text }, select: { id: true } })) { existing += 1; continue; }
      await tx.surveyQuestion.create({ data: { text: std.text, type: 'PILIHAN', unsur_id: target.id, options: { create: optionRows('PILIHAN', STANDARD_SCALE) } } });
      created += 1;
    }
    const result = { created, existing, missing_unsur: [...missing] };
    await audit(tx, user, 'SURVEY_QUESTION_SEED_STANDARD', 'SurveyQuestion', 'standard', result, req);
    return result;
  });
}

// Membuat ulang unsur baku yang hilang dan mengembalikan urutannya. Unsur buatan sendiri dengan nama
// yang sama (mis. "Persyaratan" yang dibuat ulang setelah dihapus) dijadikan unsur baku, bukan diduplikasi.
export async function restoreStandardUnsur(user, req) {
  await prisma.$transaction(async (tx) => {
    for (const std of STANDARD_UNSUR) {
      const existing = await tx.surveyUnsur.findFirst({ where: { code: std.code } })
        || await tx.surveyUnsur.findFirst({ where: { name: std.name }, orderBy: { created_at: 'asc' } });
      const data = { code: std.code, name: std.name, kind: std.kind, is_standard: true, sort_order: std.sort_order, is_archived: false };
      if (existing) await tx.surveyUnsur.update({ where: { id: existing.id }, data: { ...data, definition: existing.definition || std.definition } });
      else await tx.surveyUnsur.create({ data: { ...data, definition: std.definition } });
    }
    await audit(tx, user, 'SURVEY_UNSUR_RESTORE_STANDARD', 'SurveyUnsur', 'standard', { codes: STANDARD_UNSUR.map((s) => s.code) }, req);
  });
  return listUnsur();
}

export async function createUnsur(data, user, req) {
  return withAudit(user, req, 'SURVEY_UNSUR_CREATE', 'SurveyUnsur', async (tx) => {
    await requireUnsurSurvey(tx, data.survey_id);
    return tx.surveyUnsur.create({ data });
  });
}

export async function updateUnsur(id, data, user, req) {
  return withAudit(user, req, 'SURVEY_UNSUR_UPDATE', 'SurveyUnsur', async (tx) => {
    const unsur = await tx.surveyUnsur.findUnique({ where: { id } });
    if (!unsur) fail(404, 'Unsur survei tidak ditemukan.');
    // 9 unsur baku PANRB berlaku untuk semua survei; mengikatnya ke satu survei membuatnya hilang dari survei lain.
    if (unsur.is_standard && data.survey_id) fail(422, 'Unsur baku berlaku untuk semua survei dan tidak dapat dikhususkan ke satu survei.');
    await requireUnsurSurvey(tx, data.survey_id);
    return tx.surveyUnsur.update({ where: { id }, data });
  });
}

export async function deleteUnsur(id, { force } = {}, user, req) {
  return withAudit(user, req, 'SURVEY_UNSUR_DELETE', 'SurveyUnsur', async (tx) => {
    const unsur = await tx.surveyUnsur.findUnique({ where: { id }, include: { _count: { select: { items: true } } } });
    if (!unsur) fail(404, 'Unsur survei tidak ditemukan.');
    // force: unsur dikeluarkan dari susunan survei yang memakainya; pertanyaannya tetap ada di bank soal tanpa unsur.
    if (unsur._count.items && force !== 'true') fail(409, 'Unsur ini sudah dipakai pada survei. Hapus paksa untuk mengeluarkannya dari susunan survei tersebut.');
    await tx.surveyItem.deleteMany({ where: { unsur_id: id } });
    return tx.surveyUnsur.delete({ where: { id } });
  });
}

// Urutan tampil unsur mengikuti daftar id yang dikirim (hasil seret di halaman Nama Unsur).
export async function reorderUnsur(ids, user, req) {
  await withAudit(user, req, 'SURVEY_UNSUR_REORDER', 'SurveyUnsur', async (tx) => {
    const found = await tx.surveyUnsur.count({ where: { id: { in: ids } } });
    if (found !== ids.length) fail(400, 'Sebagian unsur tidak ditemukan. Muat ulang halaman lalu susun kembali.');
    for (const [index, id] of ids.entries()) await tx.surveyUnsur.update({ where: { id }, data: { sort_order: index + 1 } });
    return { ids };
  });
  return listUnsur();
}

// ---------------------------------------------------------------- Jenis survei
// Jenis survei (IKM, IPAK, IPKP, ...) adalah data, bukan daftar tetap di kode. `code` dipakai
// sebagai nilai Survey.kind/SurveyUnsur.kind, jadi mengubahnya ikut memindahkan survei & unsurnya.
export async function listSurveyKinds({ include_archived } = {}) {
  return prisma.surveyKind.findMany({
    where: include_archived === 'true' ? {} : { is_archived: false },
    orderBy: [{ sort_order: 'asc' }, { code: 'asc' }],
  });
}

async function requireKindCodeFree(tx, code, exceptId = null) {
  const existing = await tx.surveyKind.findUnique({ where: { code } });
  if (existing && existing.id !== exceptId) fail(409, `Kode jenis "${code}" sudah dipakai jenis survei lain.`);
}

export async function createSurveyKind(data, user, req) {
  return withAudit(user, req, 'SURVEY_KIND_CREATE', 'SurveyKind', async (tx) => {
    await requireKindCodeFree(tx, data.code);
    const last = await tx.surveyKind.findFirst({ orderBy: { sort_order: 'desc' }, select: { sort_order: true } });
    return tx.surveyKind.create({ data: { ...data, sort_order: (last?.sort_order ?? 0) + 1 } });
  });
}

export async function updateSurveyKind(id, data, user, req) {
  return withAudit(user, req, 'SURVEY_KIND_UPDATE', 'SurveyKind', async (tx) => {
    const kind = await tx.surveyKind.findUnique({ where: { id } });
    if (!kind) fail(404, 'Jenis survei tidak ditemukan.');
    const code = data.code;
    if (code && code !== kind.code) {
      // Kode baku dipakai logika lain (mis. IKM tidak memuat unsur baku otomatis), jadi dikunci.
      if (kind.is_standard) fail(422, 'Kode jenis baku tidak dapat diubah. Ubah namanya saja, atau buat jenis baru.');
      await requireKindCodeFree(tx, code, id);
      // Survei & unsur menyimpan kode, bukan id: keduanya ikut dipindahkan agar tidak terlepas dari jenisnya.
      await tx.survey.updateMany({ where: { kind: kind.code }, data: { kind: code } });
      await tx.surveyUnsur.updateMany({ where: { kind: kind.code }, data: { kind: code } });
    }
    return tx.surveyKind.update({ where: { id }, data });
  });
}

export async function deleteSurveyKind(id, user, req) {
  return withAudit(user, req, 'SURVEY_KIND_DELETE', 'SurveyKind', async (tx) => {
    const kind = await tx.surveyKind.findUnique({ where: { id } });
    if (!kind) fail(404, 'Jenis survei tidak ditemukan.');
    if (kind.is_standard) fail(422, 'Jenis baku tidak dapat dihapus. Arsipkan bila tidak dipakai lagi.');
    // Survei/unsur yatim akan kehilangan jenisnya, jadi penghapusan ditolak selama masih dipakai.
    const [surveys, unsur] = await Promise.all([
      tx.survey.count({ where: { kind: kind.code } }),
      tx.surveyUnsur.count({ where: { kind: kind.code } }),
    ]);
    if (surveys || unsur) {
      fail(409, `Jenis ini masih dipakai ${surveys} survei dan ${unsur} unsur. Pindahkan atau hapus dulu, atau arsipkan jenis ini.`);
    }
    return tx.surveyKind.delete({ where: { id } });
  });
}

export async function reorderSurveyKinds(ids, user, req) {
  await withAudit(user, req, 'SURVEY_KIND_REORDER', 'SurveyKind', async (tx) => {
    const found = await tx.surveyKind.count({ where: { id: { in: ids } } });
    if (found !== ids.length) fail(400, 'Sebagian jenis survei tidak ditemukan. Muat ulang halaman lalu susun kembali.');
    for (const [index, id] of ids.entries()) await tx.surveyKind.update({ where: { id }, data: { sort_order: index + 1 } });
    return { ids };
  });
  return listSurveyKinds();
}

// ---------------------------------------------------------------- Bank pertanyaan
const questionInclude = {
  unsur: { select: { id: true, code: true, name: true, sort_order: true } },
  options: { orderBy: { sort_order: 'asc' } },
  _count: { select: { items: true, answers: true } },
  items: { select: { survey: { select: { id: true, name: true } } } },
};

// "Nama survei" di form pertanyaan: tambahkan ke akhir susunan survei itu (seperti Pemilihan Survey sistem lama).
async function attachToSurvey(tx, questionId, unsurId, surveyId) {
  if (!surveyId) return;
  const survey = await tx.survey.findUnique({ where: { id: surveyId }, select: { id: true } });
  if (!survey) fail(400, 'Survei yang dipilih tidak ditemukan. Muat ulang halaman lalu pilih kembali.');
  if (await tx.surveyItem.findFirst({ where: { survey_id: surveyId, question_id: questionId } })) return;
  // Menambah di akhir boleh walau survei sudah dijawab: jawaban lama tidak berubah, indeks dirata-rata dari jawaban yang ada.
  if (!unsurId) fail(400, 'Pilih unsur sebelum menambahkan pertanyaan ke survei.');
  const last = await tx.surveyItem.findFirst({ where: { survey_id: surveyId }, orderBy: { sort_order: 'desc' } });
  await tx.surveyItem.create({ data: { survey_id: surveyId, unsur_id: unsurId, question_id: questionId, sort_order: (last?.sort_order ?? -1) + 1 } });
}

function assertOptions(type, options) {
  if (type === 'PILIHAN' && (!options || options.length < 2)) fail(400, 'Pertanyaan pilihan memerlukan minimal 2 opsi jawaban.');
}

const optionRows = (type, options) =>
  type === 'PILIHAN' ? options.map((o, i) => ({ label: o.label, value: o.value, sort_order: i })) : [];

export async function listQuestions({ search, type, unsur_id, survey_id } = {}) {
  const cleanSearch = typeof search === 'string' ? search.trim() : '';
  return prisma.surveyQuestion.findMany({
    // survey_id: hanya pertanyaan yang sudah masuk susunan survei itu.
    where: {
      ...(type ? { type } : {}),
      ...(unsur_id ? { unsur_id } : {}),
      ...(survey_id ? { items: { some: { survey_id } } } : {}),
      ...(cleanSearch ? { text: { contains: cleanSearch } } : {}),
    },
    // Dikelompokkan per unsur sesuai urutan Pedoman; pertanyaan tanpa unsur (data lama) tampil terakhir.
    orderBy: [{ unsur: { sort_order: 'asc' } }, { created_at: 'asc' }],
    include: questionInclude,
  });
}

async function requireUnsur(tx, unsurId) {
  if (!unsurId) return; // duplikat pertanyaan lama yang belum dikelompokkan
  if (!(await tx.surveyUnsur.findUnique({ where: { id: unsurId } }))) fail(400, 'Unsur yang dipilih tidak ditemukan. Muat ulang halaman lalu pilih kembali.');
}

export async function createQuestion({ text, type, unsur_id, survey_id, options }, user, req) {
  assertOptions(type, options);
  return withAudit(user, req, 'SURVEY_QUESTION_CREATE', 'SurveyQuestion', async (tx) => {
    await requireUnsur(tx, unsur_id);
    const created = await tx.surveyQuestion.create({ data: { text, type, unsur_id, options: { create: optionRows(type, options) } } });
    await attachToSurvey(tx, created.id, unsur_id, survey_id);
    return tx.surveyQuestion.findUnique({ where: { id: created.id }, include: questionInclude });
  });
}

export async function updateQuestion(id, { text, type, unsur_id, survey_id, options }, user, req) {
  assertOptions(type, options);
  return withAudit(user, req, 'SURVEY_QUESTION_UPDATE', 'SurveyQuestion', async (tx) => {
    await requireUnsur(tx, unsur_id);
    const question = await tx.surveyQuestion.findUnique({ where: { id }, include: questionInclude });
    if (!question) fail(404, 'Pertanyaan survei tidak ditemukan.');
    // Pertanyaan yang sudah dijawab: isi (teks, tipe, opsi) dikunci agar jawaban lama tetap
    // bermakna sama — ubah lewat Duplikat. Penempatan (unsur & survei) tetap boleh diperbaiki,
    // misal saat admin lupa memilih survei; itu tidak mengubah makna jawaban yang sudah masuk.
    const terkunci = question._count.answers > 0;
    if (terkunci) {
      const isiBerubah = text !== question.text
        || type !== question.type
        || options?.length !== question.options.length
        || (options || []).some((o, i) => o.label !== question.options[i]?.label || o.value !== question.options[i]?.value);
      if (isiBerubah) fail(409, 'Pertanyaan ini sudah memiliki jawaban sehingga teks, tipe, dan opsinya tidak dapat diubah. Gunakan Duplikat untuk membuat versi baru. Unsur dan penempatan survei tetap dapat diperbaiki.');
    } else {
      await tx.surveyOption.deleteMany({ where: { question_id: id } });
      await tx.surveyQuestion.update({ where: { id }, data: { text, type, options: { create: optionRows(type, options) } } });
    }
    await tx.surveyQuestion.update({ where: { id }, data: { unsur_id } });
    // Unsur pertanyaan berubah: susunan survei yang memakainya ikut pindah unsur agar laporan tetap benar.
    if (unsur_id && unsur_id !== question.unsur_id) await tx.surveyItem.updateMany({ where: { question_id: id }, data: { unsur_id } });
    await attachToSurvey(tx, id, unsur_id, survey_id);
    return tx.surveyQuestion.findUnique({ where: { id }, include: questionInclude });
  });
}

export async function duplicateQuestion(id, user, req) {
  const question = await prisma.surveyQuestion.findUnique({ where: { id }, include: questionInclude });
  if (!question) fail(404, 'Pertanyaan survei tidak ditemukan.');
  return createQuestion({ text: `${question.text} (salinan)`, type: question.type, unsur_id: question.unsur_id, options: question.options }, user, req);
}

export async function deleteQuestion(id, { force } = {}, user, req) {
  return withAudit(user, req, 'SURVEY_QUESTION_DELETE', 'SurveyQuestion', async (tx) => {
    const question = await tx.surveyQuestion.findUnique({ where: { id }, include: questionInclude });
    if (!question) fail(404, 'Pertanyaan survei tidak ditemukan.');
    // Jawaban responden adalah data laporan; selama belum dijawab, pertanyaan boleh dihapus
    // dan ikut dikeluarkan dari susunan survei yang memakainya.
    // force: jawaban responden atas pertanyaan ini ikut terhapus sehingga laporan survei berubah.
    if (question._count.answers && force !== 'true') fail(409, 'Pertanyaan ini sudah memiliki jawaban responden. Hapus paksa bila jawabannya memang ingin dibuang.');
    await tx.surveyAnswer.deleteMany({ where: { question_id: id } });
    await tx.surveyItem.deleteMany({ where: { question_id: id } });
    return tx.surveyQuestion.delete({ where: { id } });
  });
}

// ---------------------------------------------------------------- Survei
const surveyListInclude = { _count: { select: { items: true, responses: true } } };

const surveyDetailInclude = {
  ...surveyListInclude,
  items: {
    orderBy: { sort_order: 'asc' },
    include: { unsur: true, question: { include: { options: { orderBy: { sort_order: 'asc' } } } } },
  },
};

const present = (survey) => survey && { ...survey, display_status: displayStatus(survey) };

async function requireSurvey(tx, id, include = surveyListInclude) {
  const survey = await tx.survey.findUnique({ where: { id }, include });
  if (!survey) fail(404, 'Survei tidak ditemukan.');
  return survey;
}

export async function listSurveys({ search, status } = {}) {
  const cleanSearch = typeof search === 'string' ? search.trim() : '';
  const surveys = await prisma.survey.findMany({
    where: { ...(status ? { status } : {}), ...(cleanSearch ? { name: { contains: cleanSearch } } : {}) },
    orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }],
    include: surveyListInclude,
  });
  return surveys.map(present);
}

export async function getSurvey(id) {
  return present(await requireSurvey(prisma, id, surveyDetailInclude));
}

export async function createSurvey(data, user, req) {
  return present(await withAudit(user, req, 'SURVEY_CREATE', 'Survey', async (tx) => {
    const survey = await tx.survey.create({ data, include: surveyListInclude });
    // Survei baru langsung memuat unsur baku jenisnya beserta pertanyaan pilihannya.
    // IKM dikecualikan: unsurnya disusun manual lewat Pemilihan Survei seperti sebelumnya.
    if (survey.kind === 'IKM') return survey;
    const unsur = await tx.surveyUnsur.findMany({
      where: { kind: survey.kind, is_standard: true, is_archived: false },
      orderBy: { sort_order: 'asc' },
      include: { questions: { where: { type: 'PILIHAN' }, orderBy: { created_at: 'asc' }, select: { id: true } } },
    });
    const items = unsur.flatMap((u) => u.questions.map((q) => ({ survey_id: survey.id, unsur_id: u.id, question_id: q.id }))).map((it, i) => ({ ...it, sort_order: i }));
    if (!items.length) return survey;
    await tx.surveyItem.createMany({ data: items });
    return tx.survey.findUnique({ where: { id: survey.id }, include: surveyListInclude });
  }));
}

export async function updateSurvey(id, data, user, req) {
  return present(await withAudit(user, req, 'SURVEY_UPDATE', 'Survey', async (tx) => {
    const survey = await requireSurvey(tx, id);
    const startsAt = data.starts_at !== undefined ? data.starts_at : survey.starts_at;
    const endsAt = data.ends_at !== undefined ? data.ends_at : survey.ends_at;
    if (startsAt && endsAt && new Date(endsAt) < new Date(startsAt)) fail(400, 'Tanggal selesai tidak boleh sebelum tanggal mulai.');
    return tx.survey.update({ where: { id }, data, include: surveyListInclude });
  }));
}

export async function deleteSurvey(id, { force } = {}, user, req) {
  return withAudit(user, req, 'SURVEY_DELETE', 'Survey', async (tx) => {
    const survey = await requireSurvey(tx, id);
    // Jawaban responden adalah data laporan; force menghapusnya sekalian, jadi laporan survei ini hilang.
    if (survey._count.responses && force !== 'true') {
      fail(409, 'Survei ini sudah memiliki jawaban responden. Nonaktifkan survei, atau hapus paksa bila jawabannya memang ingin dibuang.');
    }
    await tx.surveyResponse.deleteMany({ where: { survey_id: id } }); // jawaban ikut terhapus (cascade)
    return tx.survey.delete({ where: { id } });
  });
}

// Urutan tampil survei mengikuti daftar id yang dikirim (hasil seret di halaman Nama Survei).
export async function reorderSurveys(ids, user, req) {
  await withAudit(user, req, 'SURVEY_REORDER', 'Survey', async (tx) => {
    const found = await tx.survey.count({ where: { id: { in: ids } } });
    if (found !== ids.length) fail(400, 'Sebagian survei tidak ditemukan. Muat ulang halaman lalu susun kembali.');
    for (const [index, id] of ids.entries()) await tx.survey.update({ where: { id }, data: { sort_order: index + 1 } });
    return { ids };
  });
  return listSurveys();
}

export async function setSurveyItems(id, items, user, req) {
  await withAudit(user, req, 'SURVEY_ITEMS_SET', 'Survey', async (tx) => {
    const survey = await requireSurvey(tx, id);
    if (survey._count.responses) fail(409, 'Susunan pertanyaan terkunci karena survei sudah memiliki jawaban.');
    const questionIds = items.map((i) => i.question_id);
    if (new Set(questionIds).size !== questionIds.length) fail(400, 'Satu pertanyaan hanya boleh muncul sekali dalam survei.');
    const [unsurRows, questions] = await Promise.all([
      tx.surveyUnsur.findMany({ where: { id: { in: [...new Set(items.map((i) => i.unsur_id))] } }, select: { id: true, survey_id: true } }),
      tx.surveyQuestion.findMany({ where: { id: { in: questionIds } }, select: { id: true, unsur_id: true } }),
    ]);
    if (unsurRows.length !== new Set(items.map((i) => i.unsur_id)).size || questions.length !== questionIds.length) {
      fail(400, 'Sebagian unsur atau pertanyaan tidak ditemukan. Muat ulang halaman lalu susun kembali.');
    }
    // Unsur yang sudah ada di survei ini (mis. hasil Duplikat) tetap boleh dipakai.
    const current = new Set((await tx.surveyItem.findMany({ where: { survey_id: id }, select: { unsur_id: true } })).map((i) => i.unsur_id));
    if (unsurRows.some((u) => u.survey_id && u.survey_id !== id && !current.has(u.id))) fail(400, 'Unsur khusus survei lain tidak dapat dipakai pada survei ini.');
    const unsurOf = new Map(questions.map((q) => [q.id, q.unsur_id]));
    if (items.some((i) => unsurOf.get(i.question_id) && unsurOf.get(i.question_id) !== i.unsur_id)) {
      fail(400, 'Pertanyaan harus ditempatkan pada unsur yang sama dengan unsurnya di bank soal.');
    }
    await tx.surveyItem.deleteMany({ where: { survey_id: id } });
    await tx.surveyItem.createMany({ data: items.map((i, idx) => ({ survey_id: id, unsur_id: i.unsur_id, question_id: i.question_id, sort_order: idx })) });
    return { id, items };
  });
  return getSurvey(id);
}

export async function setSurveyStatus(id, status, user, req) {
  return present(await withAudit(user, req, status === 'AKTIF' ? 'SURVEY_ACTIVATE' : 'SURVEY_DEACTIVATE', 'Survey', async (tx) => {
    await requireSurvey(tx, id);
    return tx.survey.update({ where: { id }, data: { status }, include: surveyListInclude });
  }));
}

export async function duplicateSurvey(id, user, req) {
  const source = await requireSurvey(prisma, id, surveyDetailInclude);
  return present(await withAudit(user, req, 'SURVEY_DUPLICATE', 'Survey', (tx) =>
    tx.survey.create({
      data: {
        name: `${source.name} (salinan)`,
        kind: source.kind,
        description: source.description,
        starts_at: source.starts_at,
        ends_at: source.ends_at,
        status: 'DRAFT',
        items: { create: source.items.map((i) => ({ unsur_id: i.unsur_id, question_id: i.question_id, sort_order: i.sort_order })) },
      },
      include: surveyListInclude,
    })));
}

// ---------------------------------------------------------------- Jawaban & laporan
export async function listResponses(id, { page = 1, limit = 20 } = {}) {
  await requireSurvey(prisma, id);
  const where = { survey_id: id };
  // Pertanyaan berasal dari bank soal bersama (SurveyQuestion dipakai banyak survei lewat
  // SurveyItem), jadi `answers` harus dibatasi ke pertanyaan survei ini. Tanpa batas ini,
  // jawaban atas pertanyaan yang sudah dicabut dari survei — atau milik survei lain —
  // ikut tampil di rincian responden.
  const items = await prisma.surveyItem.findMany({
    where: { survey_id: id },
    orderBy: { sort_order: 'asc' },
    select: { question_id: true },
  });
  const questionIds = items.map((item) => item.question_id);
  const order = new Map(questionIds.map((questionId, index) => [questionId, index]));

  const [total, rows] = await Promise.all([
    prisma.surveyResponse.count({ where }),
    prisma.surveyResponse.findMany({
      where,
      orderBy: { submitted_at: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        registration: { select: { registration_no: true, publisher: { select: { legal_name: true } } } },
        answers: {
          where: { question_id: { in: questionIds } },
          include: { question: { select: { text: true, type: true } }, option: { select: { label: true } } },
        },
      },
    }),
  ]);
  // Urutkan jawaban mengikuti susunan pertanyaan survei, bukan urutan pengisian.
  const sorted = rows.map((row) => ({
    ...row,
    answers: [...row.answers].sort((a, b) => (order.get(a.question_id) ?? 0) - (order.get(b.question_id) ?? 0)),
  }));
  return { items: sorted, pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) } };
}

const countBy = (rows, keyFn) => {
  const map = new Map();
  for (const row of rows) {
    const key = keyFn(row) ?? 'Tidak diisi';
    map.set(key, (map.get(key) || 0) + 1);
  }
  // Persentase per responden (bukan per baris jawaban) agar totalnya 100%.
  return [...map.entries()].map(([label, count]) => ({ label, count, percent: rows.length ? round2((count / rows.length) * 100) : 0 }));
};

const ageBucket = (age) => (age == null ? null : age < 30 ? '< 30 tahun' : age < 40 ? '30–39 tahun' : age < 50 ? '40–49 tahun' : '≥ 50 tahun');

// Rentang tanggal pengisian (YYYY-MM-DD, inklusif sampai akhir hari `to`).
const submittedRange = ({ from, to } = {}) => {
  const range = {};
  if (from) range.gte = new Date(`${from}T00:00:00`);
  if (to) range.lte = new Date(`${to}T23:59:59.999`);
  return Object.keys(range).length ? { submitted_at: range } : {};
};

export async function getSurveyReport(id, range = {}) {
  const survey = await requireSurvey(prisma, id, surveyDetailInclude);
  // Label mutu bawaan jenis survei (mis. IPAK "Bersih dari korupsi"); Survey.mutu_labels tetap menimpanya.
  const kindRow = await prisma.surveyKind.findUnique({ where: { code: survey.kind }, select: { name: true, mutu_labels: true } });
  const kindLabels = kindRow?.mutu_labels || null;
  const kindName = kindRow?.name || survey.kind;
  const responseWhere = { survey_id: id, ...submittedRange(range) };
  const [answers, responses] = await Promise.all([
    prisma.surveyAnswer.findMany({
      where: { response: responseWhere },
      select: { response_id: true, question_id: true, value: true, essay_text: true, response: { select: { respondent_name: true, submitted_at: true } } },
    }),
    prisma.surveyResponse.findMany({ where: responseWhere }),
  ]);

  const unsurByQuestion = new Map(survey.items.map((i) => [i.question_id, i.unsur]));
  // Nilai tertinggi opsi per pertanyaan: skala 1–4 (unsur pelayanan) atau 1–5 (Likert anti-korupsi).
  const scaleMax = new Map(survey.items.map((i) => [i.question_id, Math.max(4, ...(i.question.options || []).map((o) => o.value))]));
  const perUnsur = new Map();
  for (const item of survey.items) {
    if (item.question.type === 'PILIHAN' && !perUnsur.has(item.unsur_id)) perUnsur.set(item.unsur_id, { unsur: item.unsur, sum: 0, norm: 0, count: 0, scale: 4, respondents: new Set() });
  }
  for (const a of answers) {
    const unsur = unsurByQuestion.get(a.question_id);
    const bucket = unsur && perUnsur.get(unsur.id);
    if (!bucket || a.value == null) continue;
    const max = scaleMax.get(a.question_id) || 4;
    bucket.sum += a.value;
    bucket.norm += 1 + ((a.value - 1) * 3) / (max - 1); // disetarakan ke skala 1–4 agar konversi 25–100 sama
    bucket.count += 1;
    bucket.scale = Math.max(bucket.scale, max);
    bucket.respondents.add(a.response_id);
  }

  const unsur = [...perUnsur.values()]
    .sort((a, b) => a.unsur.sort_order - b.unsur.sort_order)
    .map(({ unsur: u, sum, norm, count, scale, respondents }) => {
      const average = count ? round2(sum / count) : null; // NRR pada skala aslinya
      const nrr4 = count ? norm / count : null;
      const converted = nrr4 == null ? null : round2(nrr4 * 25);
      return { id: u.id, code: u.code, name: u.name, definition: u.definition, sum, answers: count, respondents: respondents.size, scale, average, converted, mutu: mutuFor(converted, survey.kind, survey.mutu_labels, kindLabels) };
    });
  const scored = unsur.filter((u) => u.converted != null);
  const averageAll = scored.length ? scored.reduce((s, u) => s + u.converted / 25, 0) / scored.length : null;
  const indexValue = averageAll == null ? null : round2(averageAll * 25);
  const questionText = new Map(survey.items.map((i) => [i.question_id, i.question.text]));

  return {
    survey: present({ ...survey, items: undefined }),
    respondents: responses.length,
    unsur,
    average: averageAll == null ? null : round2(averageAll),
    index: indexValue,
    kind_name: kindName,
    kind_mutu_labels: kindLabels,
    mutu: mutuFor(indexValue, survey.kind, survey.mutu_labels, kindLabels),
    demographics: {
      gender: countBy(responses, (r) => (r.gender === 'L' ? 'Laki-laki' : r.gender === 'P' ? 'Perempuan' : null)),
      age: countBy(responses, (r) => ageBucket(r.age)),
      // Per tahun seperti rekap sistem lama, urut usia.
      age_years: countBy([...responses].sort((a, b) => (a.age ?? Infinity) - (b.age ?? Infinity)), (r) => (r.age == null ? null : `${r.age} Tahun`)),
      education: countBy(responses, (r) => r.education),
      occupation: countBy(responses, (r) => r.occupation),
      disability: countBy(responses, (r) => (r.is_disabled === true ? 'Ya' : r.is_disabled === false ? 'Tidak' : null)),
      disability_type: countBy(responses.filter((r) => r.is_disabled), (r) => r.disability_type),
      service_type: countBy(responses, (r) => r.service_type),
      service_category: countBy(responses, (r) => r.service_category),
    },
    satisfaction: { average: avgOf(responses, 'overall_satisfaction'), distribution: countBy(responses.filter((r) => r.overall_satisfaction != null), (r) => r.overall_satisfaction) },
    nps: npsOf(responses),
    anti_corruption: AK_FIELDS.map((key) => ({ key, average: avgOf(responses, key), answers: responses.filter((r) => r[key] != null).length })),
    essays: [
      ...answers
        .filter((a) => a.essay_text?.trim())
        .map((a) => ({ question: questionText.get(a.question_id), text: a.essay_text, respondent: a.response.respondent_name, submitted_at: a.response.submitted_at })),
      ...responses
        .filter((r) => r.feedback?.trim())
        .map((r) => ({ question: 'Kritik dan saran', text: r.feedback, respondent: r.respondent_name, submitted_at: r.submitted_at })),
    ],
  };
}

const AK_FIELDS = ['ak_transparency', 'ak_no_extortion', 'ak_no_broker', 'ak_no_gratification'];

// ------------------------------------------------- Hasil survei publik (halaman Informasi)
// Survei DRAFT belum pernah diisi publik, jadi tidak ditampilkan.
const PUBLIC_STATUSES = ['AKTIF', 'NONAKTIF'];

export async function listPublicSurveys() {
  const [surveys, kinds] = await Promise.all([
    prisma.survey.findMany({
      where: { status: { in: PUBLIC_STATUSES } },
      orderBy: [{ sort_order: 'asc' }, { created_at: 'desc' }],
      select: { id: true, name: true, kind: true, starts_at: true, ends_at: true },
    }),
    prisma.surveyKind.findMany({ where: { is_archived: false }, select: { code: true, name: true, show_landing: true, sort_order: true } }),
  ]);
  // Landing page memilih survei lewat show_landing jenisnya, bukan daftar IKM/IPAK tetap di frontend.
  const byCode = new Map(kinds.map((k) => [k.code, k]));
  return surveys.map((s) => ({
    ...s,
    kind_name: byCode.get(s.kind)?.name || s.kind,
    show_landing: byCode.get(s.kind)?.show_landing ?? false,
    kind_order: byCode.get(s.kind)?.sort_order ?? 999,
  }));
}

// Agregat (+ definisi unsur) saja. Kritik & saran responden tidak dibuka ke publik:
// hanya SUPERADMIN yang membacanya lewat /admin/surveys/:id/report.
export async function getPublicSurveyReport(id, range = {}) {
  const survey = await prisma.survey.findUnique({ where: { id }, select: { status: true } });
  if (!survey || !PUBLIC_STATUSES.includes(survey.status)) fail(404, 'Survei tidak ditemukan.');
  const report = await getSurveyReport(id, range);
  const { id: surveyId, name, kind, description, starts_at, ends_at, mutu_labels } = report.survey;
  return {
    survey: { id: surveyId, name, kind, kind_name: report.kind_name, kind_mutu_labels: report.kind_mutu_labels, description, starts_at, ends_at, mutu_labels },
    respondents: report.respondents,
    unsur: report.unsur,
    average: report.average,
    index: report.index,
    mutu: report.mutu,
    demographics: {
      gender: report.demographics.gender,
      education: report.demographics.education,
      occupation: report.demographics.occupation,
      age: report.demographics.age_years,
    },
  };
}

function avgOf(rows, key) {
  const values = rows.map((r) => r[key]).filter((v) => v != null);
  return values.length ? round2(values.reduce((s, v) => s + v, 0) / values.length) : null;
}

// Net Promoter Score skala 1–10: % promotor (9–10) dikurangi % detraktor (1–6).
export function npsOf(rows) {
  const scores = rows.map((r) => r.nps_score).filter((v) => v != null);
  if (!scores.length) return { score: null, respondents: 0, promoters: 0, passives: 0, detractors: 0 };
  const promoters = scores.filter((s) => s >= 9).length;
  const detractors = scores.filter((s) => s <= 6).length;
  return { score: round2(((promoters - detractors) / scores.length) * 100), respondents: scores.length, promoters, passives: scores.length - promoters - detractors, detractors };
}

// ---------------------------------------------------- Pengisian survei oleh penerbit
// Penerbit hanya boleh membaca/mengisi survei untuk pengajuannya sendiri (jawaban membuka STT pengajuan itu).
export async function assertSurveyRegistrationAccess(registrationId, user) {
  const reg = await prisma.registration.findUnique({ where: { id: registrationId }, select: { publisher_id: true } });
  if (!reg) fail(404, 'Pengajuan tidak ditemukan.');
  if (user.roles.includes('SUPERADMIN')) return;
  if (!user.publisherId || reg.publisher_id !== user.publisherId) fail(403, 'Pengajuan ini bukan milik penerbit Anda.');
}

// Survei yang wajib diisi penerbit sebelum mencetak STT: seluruh survei AKTIF yang punya pertanyaan.
export async function listSurveysForRegistration(registrationId) {
  const surveys = await prisma.survey.findMany({
    where: { status: 'AKTIF', items: { some: {} } },
    orderBy: [{ sort_order: 'asc' }, { created_at: 'asc' }],
    include: {
      ...surveyDetailInclude,
      responses: {
        where: { registration_id: registrationId },
        select: { id: true, submitted_at: true, respondent_name: true, gender: true, age: true, education: true, occupation: true },
      },
    },
  });
  return surveys.map((s) => {
    const r = s.responses[0];
    return {
      ...present(s),
      answered: s.responses.length > 0,
      answered_at: r?.submitted_at || null,
      // Data responden survei yang sudah diisi dipakai ulang di survei berikutnya (cukup diisi sekali).
      respondent: r ? { respondent_name: r.respondent_name, gender: r.gender, age: r.age, education: r.education, occupation: r.occupation } : null,
      responses: undefined,
    };
  });
}

// Dipakai gerbang cetak STT: daftar nama survei yang belum diisi penerbit.
export async function pendingSurveysForRegistration(registrationId) {
  return (await listSurveysForRegistration(registrationId)).filter((s) => !s.answered).map((s) => s.name);
}

export async function submitSurveyResponse(surveyId, registrationId, data, user, req) {
  return withAudit(user, req, 'SURVEY_RESPONSE_SUBMIT', 'Survey', async (tx) => {
    const survey = await tx.survey.findUnique({
      where: { id: surveyId },
      include: { items: { include: { question: { include: { options: true } } } } },
    });
    if (!survey) fail(404, 'Survei tidak ditemukan.');
    if (survey.status !== 'AKTIF') fail(409, 'Survei ini sedang tidak aktif sehingga belum dapat diisi.');
    if (await tx.surveyResponse.findFirst({ where: { survey_id: surveyId, registration_id: registrationId }, select: { id: true } })) {
      fail(409, 'Survei ini sudah Anda isi untuk pengajuan tersebut.');
    }

    const byQuestion = new Map(survey.items.map((i) => [i.question_id, i.question]));
    const jawaban = [];
    for (const a of data.answers || []) {
      const q = byQuestion.get(a.question_id);
      if (!q) fail(400, 'Ada jawaban untuk pertanyaan di luar survei ini. Muat ulang halaman lalu isi kembali.');
      if (q.type === 'ESAI') {
        jawaban.push({ question_id: q.id, essay_text: a.essay_text || null });
        continue;
      }
      const option = q.options.find((o) => o.id === a.option_id);
      if (!option) fail(400, `Pilihan jawaban tidak sah untuk pertanyaan "${q.text.slice(0, 60)}".`);
      jawaban.push({ question_id: q.id, option_id: option.id, value: option.value });
    }
    // Pertanyaan pilihan wajib dijawab; esai boleh dikosongkan.
    const wajib = survey.items.filter((i) => i.question.type === 'PILIHAN').map((i) => i.question_id);
    const terjawab = new Set(jawaban.filter((j) => j.option_id).map((j) => j.question_id));
    if (wajib.some((id) => !terjawab.has(id))) fail(400, 'Seluruh pertanyaan pilihan wajib dijawab sebelum survei dikirim.');

    return tx.surveyResponse.create({
      data: {
        survey_id: surveyId,
        registration_id: registrationId,
        respondent_name: data.respondent_name || null,
        gender: data.gender || null,
        age: data.age ?? null,
        education: data.education || null,
        occupation: data.occupation || null,
        is_disabled: data.is_disabled ?? null,
        disability_type: data.disability_type || null,
        service_type: data.service_type || null,
        service_category: data.service_category || null,
        overall_satisfaction: data.overall_satisfaction ?? null,
        nps_score: data.nps_score ?? null,
        ak_transparency: data.ak_transparency ?? null,
        ak_no_extortion: data.ak_no_extortion ?? null,
        ak_no_broker: data.ak_no_broker ?? null,
        ak_no_gratification: data.ak_no_gratification ?? null,
        feedback: data.feedback || null,
        answers: { create: jawaban },
      },
      select: { id: true, submitted_at: true },
    });
  });
}

// Super Admin menghapus satu jawaban responden (mis. uji coba atau isian ganda).
// Laporan dihitung langsung dari data, jadi indeks ikut menyesuaikan tanpa perhitungan ulang.
export async function deleteSurveyResponse(surveyId, responseId, user, req) {
  return withAudit(user, req, 'SURVEY_RESPONSE_DELETE', 'Survey', async (tx) => {
    const response = await tx.surveyResponse.findUnique({
      where: { id: responseId },
      select: { id: true, survey_id: true, respondent_name: true, registration: { select: { registration_no: true } } },
    });
    if (!response || response.survey_id !== surveyId) fail(404, 'Jawaban survei tidak ditemukan.');
    await tx.surveyResponse.delete({ where: { id: responseId } }); // jawaban per pertanyaan ikut (cascade)
    return { id: responseId, respondent: response.registration?.registration_no || response.respondent_name || null };
  });
}
