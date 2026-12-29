// Memindahkan data sistem tashih lama (Laravel/CRUDBooster) ke sistem ini: penerbit, STT, pengaduan, permohonan master, dan survei.
// Sumber hanya dibaca. Bawaannya pratinjau; penulisan butuh --execute dan database tujuan yang sudah dibersihkan.
//   LEGACY_DATABASE_URL=mysql://... node scripts/import-tashih-lama.js [--daftar-berkas=BERKAS] [--berkas=FOLDER_BERISI_uploads --execute]
// Tidak dipindah: permohonan yang belum selesai, password, dan akun petugas.
import 'dotenv/config';
import { randomUUID, createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { executeAntivirusScan } from '../src/services/clamav.service.js';
import { sealIdentity } from '../src/services/complaint-identity.service.js';
import { getComplaintFilesDirectory } from '../src/services/complaint.service.js';
import { getMasterRequestDocsDirectory } from '../src/services/master-request.service.js';
import { getPublisherDocsDirectory, scanPdfSecurity } from '../src/services/secure-document.service.js';
import { COVER_IMAGE_MIMES, detectMime } from '../src/services/storage.service.js';
import { LEGACY_SOURCE } from '../src/services/survey.service.js';

const arg = (name) => process.argv.find((item) => item.startsWith(`--${name}=`))?.slice(name.length + 3);
const EXTENSIONS = { 'application/pdf': '.pdf', 'image/png': '.png', 'image/jpeg': '.jpg' };
const UNKNOWN = 'Tidak tercatat';
const NOTE = 'Dipindahkan dari sistem tashih lama.';

const text = (value) => String(value ?? '').trim();
const cut = (value, length) => text(value).slice(0, length);
// Aplikasi lama menyimpan jam WIB tanpa zona; Prisma membacanya sebagai UTC.
const wib = (value) => value && new Date(value.getTime() - 7 * 3600_000);
const plusYears = (date, years) => { const next = new Date(date); next.setUTCFullYear(next.getUTCFullYear() + years); return next; };
export const parseOplah = (value) => {
  const number = Number(text(value).match(/\d[\d.,]*/)?.[0].replace(/[.,]/g, ''));
  return Number.isSafeInteger(number) && number < 2 ** 31 ? number : 0;
};
const parseDate = (value) => { const date = new Date(text(value)); return text(value) && !Number.isNaN(date.getTime()) ? date : null; };

/** Nomor di sistem ini harus unik; nomor lama yang dipakai dua kali diberi akhiran " (2)". */
export const uniqueNumbers = () => {
  const used = new Set();
  return (value) => {
    let result = value;
    for (let n = 2; used.has(result.toLowerCase()); n += 1) result = `${value} (${n})`;
    used.add(result.toLowerCase());
    return result;
  };
};

/** Jenis layanan yang paling mendekati isian jenis naskah lama, mis. "1. Al-Qur'an 30 Juz;3. Terjemah". */
export const serviceNameOf = (naskah, idJenisMushaf) => {
  const has = (pattern) => pattern.test(naskah);
  if (Number(idJenisMushaf) === 3) return "Mushaf Al-Qur'an Braille";
  if (has(/luar negeri/i)) return "Mushaf Al-Qur'an Luar Negeri";
  if (has(/digital|elektronik/i)) return "Mushaf Al-Qur'an Digital";
  if (has(/audio/i)) return "Al-Qur'an Audio/Visual";
  if (has(/kaligrafi/i)) return 'Kaligrafi';
  if (has(/metode/i)) return "Metode Baca Tulis Al-Qur'an";
  if (!has(/30 juz/i)) {
    if (has(/yasin/i)) return 'Surah Yasin dan Bacaan Tahlil';
    if (has(/juz 'amma/i)) return "Juz 'Amma dan Terjemahnya";
    if (has(/majmu|juz-juz pilihan/i)) return "Majmu' Syarif";
  }
  if (has(/tafsir/i)) return "Mushaf Al-Qur'an dan Tafsirnya";
  if (has(/terjemah perkata/i)) return "Mushaf Al-Qur'an Terjemah Perkata";
  if (has(/transliterasi/i)) return "Mushaf Al-Qur'an Transliterasi";
  if (has(/terjemah/i)) return "Mushaf Al-Qur'an dan Terjemahnya";
  if (has(/tajwid/i)) return "Mushaf Al-Qur'an Tajwid Warna/Kode Tajwid";
  if (has(/waqaf/i)) return "Mushaf Al-Qur'an Waqaf Ibtida'";
  return "Mushaf Al-Qur'an 30 Juz";
};

async function toPdf(bytes, mime) {
  const doc = await PDFDocument.create();
  const image = mime === 'image/png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
  const scale = Math.min(595 / image.width, 842 / image.height);
  const [width, height] = [image.width * scale, image.height * scale];
  doc.addPage([width, height]).drawImage(image, { x: 0, y: 0, width, height });
  return Buffer.from(await doc.save());
}

async function readLegacy(old) {
  const all = async (sql) => old.$queryRawUnsafe(sql);
  const byId = (rows) => new Map(rows.map((row) => [Number(row.id), row]));
  return {
    users: byId(await all("SELECT u.*, p.name AS peran FROM cms_users u LEFT JOIN cms_privileges p ON p.id = u.id_cms_privileges")),
    stt: await all(`SELECT k.id, k.nomor, k.kode, k.ukuran, k.oplah, k.tanggal_penetapan, k.scan_tanda_tashih, p.id AS proses_id, p.nomor_registrasi, p.jenis_permohonan, p.id_cms_users,
        p.id_m_jenis_naskah, p.id_m_jenis_mushaf, p.nama_produk, p.nama_percetakan, p.penanggung_jawab_produk, p.gambar_cover, p.created_at,
        p.nama_penerbit_asal, p.nama_lembaga_pentashih_asal, c.name AS negara_asal
      FROM proses_pentashihan_ukuran k JOIN proses_pentashihan p ON p.id = k.id_proses_pentashihan LEFT JOIN countries c ON c.id = p.id_countries
      WHERE COALESCE(k.nomor, '') <> '' AND p.status = 'Selesai' AND p.deleted_at IS NULL ORDER BY k.tanggal_penetapan, k.id`),
    provinces: byId(await all('SELECT id, code, name FROM province')),
    cities: byId(await all('SELECT id, code, name FROM city')),
    districts: byId(await all('SELECT id, code, name FROM district')),
    printComplaints: await all('SELECT * FROM laporan_mushaf_bermasalah WHERE deleted_at IS NULL'),
    printErrors: await all('SELECT d.*, j.name AS jenis FROM laporan_mushaf_bermasalah_detail d LEFT JOIN m_jenis_kesalahan j ON j.id = d.id_m_jenis_kesalahan WHERE d.deleted_at IS NULL ORDER BY d.id'),
    serviceComplaints: await all('SELECT * FROM laporan_layanan_bermasalah'),
    masters: await all('SELECT * FROM permohonan_mushaf'),
    masterKinds: await all('SELECT x.permohonan_mushaf_id, j.name FROM permohonan_mushaf_jenis x JOIN m_jenis_mushaf_dimohon j ON j.id = x.m_jenis_mushaf_dimohon_id ORDER BY x.id'),
    surveys: await all('SELECT * FROM survey_nama WHERE deleted_at IS NULL ORDER BY id'),
    unsur: byId(await all('SELECT * FROM survey_unsur')),
    questions: byId(await all('SELECT * FROM survey_pertanyaan')),
    options: await all('SELECT * FROM survey_opsi_pertanyaan WHERE deleted_at IS NULL ORDER BY id'),
    items: await all('SELECT * FROM survey_connect WHERE deleted_at IS NULL ORDER BY id'),
    answers: await all('SELECT * FROM survey_answer WHERE deleted_at IS NULL ORDER BY id'),
  };
}

/** Menyusun semua baris baru dan daftar berkas yang harus disalin, tanpa menulis apa pun. */
export function buildRows(old, target) {
  const rows = Object.fromEntries(['surveyUnsur', 'surveyQuestion', 'surveyOption', 'survey', 'surveyItem', 'user', 'userRole', 'publisher', 'publisherRegistration',
    'publisherRegistrationDocument', 'storedFile', 'registration', 'manuscript', 'manuscriptVariant', 'manuscriptFile', 'officialDocument', 'statusHistory',
    'complaint', 'complaintReporter', 'complaintErrorItem', 'complaintFollowUp', 'complaintAttachment', 'complaintStatusHistory',
    'masterMushafRequest', 'masterMushafRequestDocument', 'surveyResponse', 'surveyAnswer'].map((name) => [name, []]));
  const files = [];
  const notes = [];
  const adminId = target.adminId;
  const attach = (source, options) => { if (text(source)) files.push({ source: text(source), ...options }); };
  const stored = (source, label, ownerId, options, done) => attach(source, { label, kind: 'stored', ...options, done: (file) => {
    rows.storedFile.push({ id: file.id, owner_id: ownerId, file_name: file.name, mime_type: file.mime, file_size: file.size, checksum: file.hash });
    done(file);
  } });

  // --- Penerbit: hanya yang sudah aktif (atau dibekukan) di sistem lama
  const publisherOf = new Map();
  const publisherByEmail = new Map();
  const npwpUsed = new Set();
  const nibUsed = new Set();
  const once = (used, value) => { if (!value || used.has(value)) return null; used.add(value); return value; };
  const addPublisher = (user) => {
    const id = Number(user.id);
    const isPublisher = user.peran === 'Penerbit' && ['Aktif', 'Dibekukan'].includes(user.status);
    const type = { 1: 'LEMBAGA_PEMERINTAH', 4: 'YAYASAN', 5: 'YAYASAN' }[Number(user.id_m_jenis_lembaga)] || 'PERUSAHAAN';
    const entity = type !== 'PERUSAHAAN' ? type : [3, 6].includes(Number(user.id_m_jenis_lembaga)) ? 'CV' : 'PT';
    const email = text(user.email).toLowerCase();
    const created = wib(user.created_at) || new Date();
    const pic = cut(user.pic || user.name, 191);
    const publisher = {
      id: randomUUID(), user_id: null, legal_name: cut(user.name, 191), entity_type: entity, verification_status: isPublisher ? 'VERIFIED' : 'UNVERIFIED',
      address: cut(user.address, 191) || null, phone: cut(user.pic_phone || user.phone, 191) || null,
      nomor_induk_penerbit: cut(user.nomor_induk_penerbit, 50) || null, npwp: cut(user.npwp_value, 50) || null, nib: cut(user.nib_value, 50) || null, created_at: created,
    };
    if (isPublisher && target.emails.has(email)) notes.push(`Akun penerbit "${user.name}" tidak dibuat: email-nya sudah dipakai akun lain.`);
    if (isPublisher && !target.emails.has(email)) {
      target.emails.add(email);
      // Tanpa password: penerbit membuatnya lewat "Lupa kata sandi". Nomor WhatsApp tidak diisi karena belum tentu masih miliknya.
      const account = { id: randomUUID(), name: pic, email, status: user.status === 'Aktif' ? 'ACTIVE' : 'SUSPENDED', created_at: created };
      publisher.user_id = account.id;
      rows.user.push(account);
      rows.userRole.push({ user_id: account.id, role_id: target.publisherRoleId });
      publisherByEmail.set(email, publisher);
      const registration = {
        id: randomUUID(), registration_code: `REG-PUB-LAMA-${id}`, publisher_type: type, name: cut(user.name, 255), address: text(user.address), pic_name: pic,
        pic_phone: cut(user.pic_phone || user.phone, 50), email, npwp: publisher.npwp || '-', nib: publisher.nib, active_npwp: once(npwpUsed, publisher.npwp), active_nib: once(nibUsed, publisher.nib),
        nomor_induk_penerbit: publisher.nomor_induk_penerbit, status: 'DISETUJUI', decided_at: created, user_id: account.id, publisher_id: publisher.id, created_at: created,
      };
      rows.publisherRegistration.push(registration);
      for (const [column, documentType] of [['surat_permohonan', 'SURAT_PENDAFTARAN'], ['akte_notaris', 'AKTA_NOTARIS'], ['company_profile', 'PROFIL'], ['npwp', 'NPWP'], ['nib', 'NIB'], ['scan_ktp', 'KTP_PENANGGUNG_JAWAB']]) {
        attach(user[column], { label: `${documentType} ${user.name}`, kind: 'publisher', pdf: true, done: (file) => rows.publisherRegistrationDocument.push({
          id: randomUUID(), registration_id: registration.id, document_type: documentType, storage_path: file.path, original_filename: file.name, file_size: file.size, file_hash: file.hash, mime_type: file.mime,
        }) });
      }
    }
    rows.publisher.push(publisher);
    publisherOf.set(id, publisher);
    return publisher;
  };
  for (const user of old.users.values()) if (user.peran === 'Penerbit' && ['Aktif', 'Dibekukan'].includes(user.status)) addPublisher(user);

  // --- STT: satu permohonan per nomor, karena sistem lama memberi nomor sendiri untuk setiap ukuran
  const documentNo = uniqueNumbers();
  const registrationNo = uniqueNumbers();
  const registrationOf = new Map();
  for (const item of old.stt) {
    const owner = Number(item.id_cms_users);
    const publisher = publisherOf.get(owner) || addPublisher(old.users.get(owner) || { id: owner, name: `Penerbit ${UNKNOWN.toLowerCase()} (sistem lama)` });
    const ownerId = publisher.user_id || adminId;
    const naskah = text(item.id_m_jenis_naskah);
    const serviceName = serviceNameOf(naskah, item.id_m_jenis_mushaf);
    const serviceId = target.services.get(serviceName);
    if (!serviceId) throw new Error(`Jenis layanan "${serviceName}" tidak ada di Data Induk.`);
    const issued = item.tanggal_penetapan;
    const created = wib(item.created_at) || issued;
    const title = cut(item.nama_produk, 191) || UNKNOWN;
    const ukuran = cut(item.ukuran, 191).replace(/Ã—|×/g, 'x');
    const number = documentNo(text(item.nomor));
    if (number !== text(item.nomor)) notes.push(`Nomor STT ganda ${text(item.nomor)} disimpan sebagai "${number}".`);
    const category = item.jenis_permohonan === 'Surat Izin Edar' ? 'FOREIGN_MANUSCRIPT' : /perpanjangan/i.test(text(item.jenis_permohonan)) ? 'EXTENSION' : 'NEW';
    const registration = {
      id: randomUUID(), registration_no: registrationNo(text(item.nomor_registrasi) || `LAMA-${item.proses_id}`), publisher_id: publisher.id, service_type_id: serviceId, title,
      submission_source: LEGACY_SOURCE, registration_type: category === 'EXTENSION' ? 'EXTENSION' : 'NEW', registration_category: category, statement_accepted: true, status: 'COMPLETED',
      foreign_metadata: {
        nama_mushaf: title, nama_percetakan: text(item.nama_percetakan), penanggung_jawab_produk: text(item.penanggung_jawab_produk),
        ...(category === 'FOREIGN_MANUSCRIPT' && { negara_asal_mushaf: text(item.negara_asal), penerbit_asal_mushaf: text(item.nama_penerbit_asal), lembaga_pentashih_asal_mushaf: text(item.nama_lembaga_pentashih_asal) }),
      },
      stage_entered_at: issued, created_at: created,
    };
    rows.registration.push(registration);
    if (!registrationOf.has(Number(item.proses_id))) registrationOf.set(Number(item.proses_id), registration);
    const manuscript = { id: randomUUID(), registration_id: registration.id, seq_number: 1, title, created_at: created };
    rows.manuscript.push(manuscript);
    rows.manuscriptVariant.push({ id: randomUUID(), manuscript_id: manuscript.id, ukuran, oplah: parseOplah(item.oplah) });
    rows.statusHistory.push({ id: randomUUID(), registration_id: registration.id, from_status: 'DRAFT', to_status: 'COMPLETED', notes: `${NOTE} Nomor registrasi lama: ${text(item.nomor_registrasi) || '-'}.`, changed_at: issued });
    const document = {
      id: randomUUID(), registration_id: registration.id, document_type: 'SURAT_TANDA_TASHIH', document_no: number, status: 'ISSUED', qr_token: randomUUID(), file_id: null, issued_at: issued, valid_until: plusYears(issued, 2), created_at: issued,
      content_snapshot: { legacy: { id: Number(item.id), nomor: text(item.nomor) }, jenis_mushaf: naskah.split(';').map((name) => name.replace(/^\d+\.\s*/, '').trim()).filter(Boolean).join(', '), stt_volumes: [{ volume: 1, nomor: text(item.nomor), kode: text(item.kode), ukuran, oplah: text(item.oplah) }] },
    };
    rows.officialDocument.push(document);
    stored(item.scan_tanda_tashih, `STT ${number}`, ownerId, { pdf: true }, (file) => { document.file_id = file.id; });
    stored(item.gambar_cover, `Cover ${registration.registration_no}`, ownerId, { image: true }, (file) => rows.manuscriptFile.push({
      id: randomUUID(), registration_id: registration.id, manuscript_id: manuscript.id, type: 'COVER', file_id: file.id, checksum: file.hash, file_size: file.size, mime_type: file.mime, created_at: created,
    }));
  }

  // --- Pengaduan
  const regionOf = (row) => Object.fromEntries([['province', old.provinces, row.id_province], ['regency', old.cities, row.id_city], ['district', old.districts, row.id_district]]
    .flatMap(([name, map, id]) => { const found = map.get(Number(id)); return [[`${name}_code`, found?.code || '-'], [`${name}_name`, found?.name || UNKNOWN]]; }));
  const complaintCode = uniqueNumbers();
  const addComplaint = (row, type, prefix, status, identity, extra) => {
    const created = wib(row.created_at) || new Date();
    const complaint = { id: randomUUID(), complaint_code: complaintCode(cut(row.code_laporan, 34) || `${prefix}-LAMA-${row.id}`), type, status, ...regionOf(row), ...extra, created_at: created };
    if (status === 'SELESAI') Object.assign(complaint, { final_result: 'Selesai', final_explanation: text(row.desc_tindak_lanjut) || 'Selesai ditindaklanjuti di sistem lama.', final_report_at: parseDate(row.date_tindak_lanjut) || wib(row.updated_at) || created });
    rows.complaint.push(complaint);
    rows.complaintReporter.push({ complaint_id: complaint.id, data: sealIdentity({ ...identity, reporter_gender: { 'Laki-laki': 'LAKI_LAKI', Perempuan: 'PEREMPUAN' }[identity.reporter_gender] || null, reporter_age: Number.parseInt(identity.reporter_age, 10) || null, postal_code: text(row.postal_code) || null }) });
    rows.complaintStatusHistory.push({ id: randomUUID(), complaint_id: complaint.id, status, note: NOTE, created_at: complaint.final_report_at || created });
    return complaint;
  };
  const complaintFile = (source, complaint, attachmentType, extra = {}) => attach(source, { label: `Lampiran ${complaint.complaint_code}`, kind: 'complaint', done: (file) => rows.complaintAttachment.push({
    id: randomUUID(), complaint_id: complaint.id, attachment_type: attachmentType, storage_path: file.path, original_filename: file.name, file_size: file.size, file_hash: file.hash, mime_type: file.mime, ...extra,
  }) });
  const followUp = (complaint, note, date) => { const item = { id: randomUUID(), complaint_id: complaint.id, note, created_at: date || complaint.created_at }; rows.complaintFollowUp.push(item); return item; };
  const STATUS = { 'Belum ditindaklanjut': 'MENUNGGU_VERIFIKASI', 'Sedang ditindaklanjut': 'DALAM_PROSES', 'Selesai ditindaklanjut': 'SELESAI' };
  for (const row of old.printComplaints) {
    // Sebelum 2023 status tidak diisi; adanya berkas tindak lanjut berarti sudah selesai.
    const complaint = addComplaint(row, 'KESALAHAN_CETAK', 'ADU-KC', STATUS[row.status] || (text(row.tindak_lanjut) ? 'SELESAI' : 'MENUNGGU_VERIFIKASI'), {
      reporter_name: text(row.nama_pelapor), reporter_gender: row.gender_pelapor, reporter_age: row.age_pelapor, reporter_occupation: text(row.pekerjaan_pelapor), address: text(row.alamat_pelapor), phone: text(row.phone_pelapor), email: text(row.email_pelapor),
    }, { publisher_name: cut(row.nama_penerbit, 255), mushaf_name: cut(row.judul_mushaf, 255), tashih_number: cut(row.no_surat_tanda_tashih, 120) });
    complaintFile(row.scan_surat_tanda_tashih, complaint, 'SURAT_TANDA_TASHIH');
    complaintFile(row.scan_cover_mushaf, complaint, 'COVER_MUSHAF');
    old.printErrors.filter((item) => Number(item.id_laporan_mushaf_bermasalah) === Number(row.id)).forEach((item, index) => {
      const error = { id: randomUUID(), complaint_id: complaint.id, position: index + 1, surah_ayat: cut(`Halaman ${text(item.halaman) || '-'}`, 255), error_type: cut(item.jenis || 'Lainnya', 120), description: text(item.desc_masalah) || '-' };
      rows.complaintErrorItem.push(error);
      complaintFile(item.gambar, complaint, 'HALAMAN_SALAH', { error_item_id: error.id });
    });
    if (text(row.tindak_lanjut)) complaintFile(row.tindak_lanjut, complaint, 'TINDAK_LANJUT', { follow_up_id: followUp(complaint, 'Berkas tindak lanjut dari sistem lama.', complaint.final_report_at).id });
  }
  const CATEGORY = { terlambat_proses_tashih: 'Keterlambatan proses pentashihan master mushaf', salah_biaya_pnbp: 'Kesalahan penetapan biaya PNBP layanan tashih' };
  for (const row of old.serviceComplaints) {
    const complaint = addComplaint(row, 'PELAYANAN', 'ADU-PL', STATUS[row.status] || 'MENUNGGU_VERIFIKASI', {
      reporter_name: text(row.name_pengadu), reporter_gender: row.gender_pengadu, reporter_age: row.age_pengadu, reporter_occupation: text(row.job_pengadu), address: text(row.address_pengadu), phone: text(row.phone_pengadu), email: text(row.email_pengadu),
    }, { mushaf_name: cut(row.name_mushaf, 255) || null, registrant_publisher: cut(row.name_penerbit, 255), service_category: CATEGORY[row.type_complaint] || 'Pengaduan Lainnya', description: text(row.desc_complaint) });
    if (text(row.desc_tindak_lanjut)) followUp(complaint, text(row.desc_tindak_lanjut), complaint.final_report_at);
  }

  // --- Permohonan master
  for (const row of old.masters) {
    const created = wib(row.created_at) || new Date();
    const done = row.status === 'Sudah ditindaklanjut';
    const publisher = publisherByEmail.get(text(row.email).toLowerCase());
    const kinds = old.masterKinds.filter((item) => Number(item.permohonan_mushaf_id) === Number(row.id)).map((item) => text(item.name));
    const request = {
      id: randomUUID(), request_code: `MASTER-LAMA-${row.id}`, applicant_name: cut(row.name, 255), address: text(row.address), ...regionOf(row), postal_code: cut(row.code_post, 10), phone: cut(row.phone, 30), email: cut(row.email, 255),
      institution: cut(row.institution, 255), mushaf_type: kinds.map((name) => target.catalog.get(name.toLowerCase()) || name).join(',') || '-', mushaf_type_label: kinds.join(', ') || UNKNOWN, intended_use: text(row.permohonan_reason), statement_agreed_at: created,
      status: done ? 'DIKIRIM' : 'DIAJUKAN', admin_note: done ? 'Ditindaklanjuti di sistem lama; suratnya tidak tercatat di sini.' : NOTE, processed_at: done ? wib(row.updated_at) || created : null, publisher_id: publisher?.id || null, submitted_by_id: publisher?.user_id || null, created_at: created,
    };
    rows.masterMushafRequest.push(request);
    for (const [column, documentType] of [['permohonan_file', 'SURAT_PERMOHONAN'], ['profile_file', 'PROFIL_PEMOHON']]) {
      attach(row[column], { label: `${documentType} ${request.request_code}`, kind: 'master', pdf: true, done: (file) => rows.masterMushafRequestDocument.push({
        id: randomUUID(), request_id: request.id, document_type: documentType, storage_path: file.path, original_filename: file.name, file_size: file.size, file_hash: file.hash, mime_type: file.mime,
      }) });
    }
  }

  // --- Survei: pertanyaannya berbeda dari survei sekarang, jadi disimpan sebagai survei tersendiri yang nonaktif
  const surveyOf = new Map(old.surveys.map((survey) => [Number(survey.id), {
    id: randomUUID(), name: `${cut(survey.nama, 230)} (sistem lama)`, description: NOTE, starts_at: survey.date_from, ends_at: survey.date_to, status: 'NONAKTIF', sort_order: 900 + Number(survey.id), created_at: wib(survey.created_at) || new Date(),
  }]));
  const answers = old.answers.filter((answer) => surveyOf.has(Number(answer.survey_nama_id)) && old.questions.has(Number(answer.survey_pertanyaan_id)));
  const usedQuestions = new Set([...old.items.filter((item) => surveyOf.has(Number(item.survey_nama_id))), ...answers].map((item) => Number(item.survey_pertanyaan_id)));
  const questionOf = new Map([...usedQuestions].filter((id) => old.questions.has(id)).map((id) => [id, { id: randomUUID(), text: text(old.questions.get(id).nama), type: old.questions.get(id).type === 'Essay' ? 'ESAI' : 'PILIHAN' }]));
  const optionOf = new Map();
  old.options.filter((option) => questionOf.has(Number(option.survey_pertanyaan_id))).forEach((option, index) => {
    const row = { id: randomUUID(), question_id: questionOf.get(Number(option.survey_pertanyaan_id)).id, label: cut(option.nama, 150), value: Number(option.point) || 0, sort_order: index };
    rows.surveyOption.push(row);
    optionOf.set(`${option.survey_pertanyaan_id}:${row.value}`, row.id);
  });
  const unsurOf = new Map();
  const unsurIdOf = (oldId) => {
    if (!unsurOf.has(oldId)) {
      const name = cut(old.unsur.get(oldId)?.nama || UNKNOWN, 255);
      const standard = target.unsur.get(name.match(/\(([A-I]|\d+)\)$/)?.[1]);
      if (!standard) rows.surveyUnsur.push({ id: randomUUID(), name, definition: NOTE, sort_order: 900 + oldId, is_archived: true });
      unsurOf.set(oldId, standard || rows.surveyUnsur.at(-1).id);
    }
    return unsurOf.get(oldId);
  };
  rows.survey.push(...surveyOf.values());
  rows.surveyQuestion.push(...questionOf.values());
  const itemKeys = new Set();
  for (const item of [...old.items, ...answers]) {
    const [survey, question] = [surveyOf.get(Number(item.survey_nama_id)), questionOf.get(Number(item.survey_pertanyaan_id))];
    if (!survey || !question || itemKeys.has(survey.id + question.id)) continue;
    itemKeys.add(survey.id + question.id);
    rows.surveyItem.push({ id: randomUUID(), survey_id: survey.id, unsur_id: unsurIdOf(Number(item.survey_unsur_id)), question_id: question.id, sort_order: itemKeys.size });
  }
  const responseOf = new Map();
  const linked = new Set();
  for (const answer of answers) {
    const survey = surveyOf.get(Number(answer.survey_nama_id));
    const question = questionOf.get(Number(answer.survey_pertanyaan_id));
    const key = [survey.id, answer.type_answer, answer.users_id].join('|');
    let response = responseOf.get(key);
    // Pertanyaan yang sama muncul lagi berarti orang yang sama mengisi untuk kedua kalinya.
    if (!response || response.answered.has(question.id)) {
      const process = Number(answer.proses_pentashihan_id || text(answer.type_answer).match(/Download (\d+)/)?.[1]);
      // Satu permohonan hanya boleh tertaut ke satu kiriman per survei; kiriman ulang tetap disimpan tanpa tautan.
      const registrationId = registrationOf.get(process)?.id;
      const link = registrationId && !linked.has(`${survey.id}:${registrationId}`) ? registrationId : null;
      linked.add(`${survey.id}:${registrationId}`);
      response = { answered: new Set(), row: {
        id: randomUUID(), survey_id: survey.id, registration_id: link, respondent_name: cut(old.users.get(Number(answer.users_id))?.name, 255) || null,
        gender: ['L', 'P'].includes(answer.gender) ? answer.gender : null, age: Number.parseInt(answer.age, 10) || null, education: cut(answer.education, 50) || null, occupation: cut(answer.job, 100) || null, submitted_at: wib(answer.created_at) || new Date(),
      } };
      rows.surveyResponse.push(response.row);
      responseOf.set(key, response);
    }
    response.answered.add(question.id);
    const value = answer.point === null ? null : Number(answer.point);
    const optionId = optionOf.get(`${answer.survey_pertanyaan_id}:${value}`) || null;
    // Pilihan yang sudah dihapus di sistem lama: teks jawabannya tetap disimpan.
    rows.surveyAnswer.push({ id: randomUUID(), response_id: response.row.id, question_id: question.id, option_id: optionId, essay_text: optionId ? null : text(answer.answer) || null, value });
  }

  // --- Nomor STT berikutnya melanjutkan nomor tertinggi pada tahun penetapan terakhir
  const lastYear = Math.max(0, ...old.stt.map((item) => item.tanggal_penetapan.getUTCFullYear()));
  const lastNumber = Math.max(0, ...old.stt.filter((item) => item.tanggal_penetapan.getUTCFullYear() === lastYear).map((item) => Number(text(item.nomor).match(/^B-?(\d+)\//)?.[1]) || 0));
  return { rows, files, notes, lastNumber, lastYear };
}

async function copyFiles(jobs, folder, written, skipped) {
  const directories = { stored: path.resolve('storage/private'), publisher: getPublisherDocsDirectory(), complaint: getComplaintFilesDirectory(), master: getMasterRequestDocsDirectory() };
  await Promise.all(Object.values(directories).map((directory) => mkdir(directory, { recursive: true })));
  const root = path.resolve(folder) + path.sep;
  const copy = async (job) => {
    const source = path.resolve(root, job.source);
    if (!source.startsWith(root)) throw new Error('lokasi berkas tidak aman');
    let bytes = await readFile(source).catch((error) => { throw error.code === 'ENOENT' ? new Error('berkas tidak ada di server lama') : error; });
    // Jenis ditentukan dari isi berkas, bukan dari namanya: folder lama memuat berkas PHP kiriman pihak luar.
    let mime = detectMime(bytes, null, { fileName: path.basename(source) });
    if (!(job.image ? COVER_IMAGE_MIMES : Object.keys(EXTENSIONS)).includes(mime)) throw new Error(`jenis ${mime} tidak didukung`);
    if (mime === 'application/pdf') await scanPdfSecurity(bytes);
    else if (!(await executeAntivirusScan(bytes)).clean) throw new Error('terdeteksi mengandung ancaman oleh antivirus');
    if (job.pdf && mime !== 'application/pdf') { bytes = await toPdf(bytes, mime); mime = 'application/pdf'; }
    const id = randomUUID();
    const destination = path.join(directories[job.kind], job.kind === 'stored' ? id : `${id}${EXTENSIONS[mime]}`);
    written.push(destination);
    await writeFile(destination, bytes, { flag: 'wx' });
    job.done({ id, mime, size: bytes.length, hash: createHash('sha256').update(bytes).digest('hex'), path: path.relative(process.cwd(), destination).replace(/\\/g, '/'), name: `${path.parse(source).name}${EXTENSIONS[mime] || path.extname(source)}`.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-200) });
  };
  const queue = [...jobs];
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      try { await copy(job); }
      catch (error) {
        // Antivirus mati atau disk penuh bukan salah satu berkas: hentikan semuanya.
        if (error.statusCode === 503 || ['ENOSPC', 'EACCES', 'EPERM'].includes(error.code)) { queue.length = 0; throw error; }
        skipped.push(`${job.label}: ${error.message} (${job.source})`);
      }
    }
  }));
}

async function main() {
  if (!process.env.LEGACY_DATABASE_URL) throw new Error('Isi LEGACY_DATABASE_URL dengan alamat database lama.');
  const folder = arg('berkas');
  const execute = process.argv.includes('--execute');
  if (execute && !folder) throw new Error('--execute membutuhkan --berkas=FOLDER yang berisi folder uploads dari sistem lama.');
  const db = new PrismaClient();
  const old = new PrismaClient({ datasources: { db: { url: process.env.LEGACY_DATABASE_URL } } });
  const written = [];
  let saved = false;
  try {
    const existing = [await db.publisher.count(), await db.registration.count(), await db.complaint.count(), await db.masterMushafRequest.count(), await db.surveyResponse.count()];
    if (existing.some(Boolean)) {
      const message = `Database tujuan belum kosong (penerbit ${existing[0]}, permohonan ${existing[1]}, pengaduan ${existing[2]}, permohonan master ${existing[3]}, jawaban survei ${existing[4]}). Jalankan pembersihan lebih dulu.`;
      if (execute) throw new Error(message);
      console.warn(`PERHATIAN: ${message}`);
    }
    const admin = await db.user.findFirst({ where: { status: 'ACTIVE', deleted_at: null, roles: { some: { role: { code: 'SUPERADMIN' } } } }, orderBy: { created_at: 'asc' } });
    if (!admin) throw new Error('Tidak ada Super Admin aktif.');
    const target = {
      adminId: admin.id,
      emails: new Set((await db.user.findMany({ select: { email: true } })).map((item) => item.email.toLowerCase())),
      publisherRoleId: (await db.role.findUniqueOrThrow({ where: { code: 'PENERBIT' } })).id,
      services: new Map((await db.serviceType.findMany({ orderBy: { status: 'desc' } })).map((item) => [item.name, item.id])),
      catalog: new Map((await db.masterMushafCatalogItem.findMany()).map((item) => [item.name.toLowerCase(), item.code])),
      unsur: new Map((await db.surveyUnsur.findMany({ where: { code: { not: null } } })).map((item) => [item.code, item.id])),
    };
    const { rows, files, notes, lastNumber, lastYear } = buildRows(await readLegacy(old), target);

    if (arg('daftar-berkas')) await writeFile(arg('daftar-berkas'), `${[...new Set(files.map((file) => file.source))].join('\n')}\n`);
    const print = () => { for (const [name, items] of Object.entries(rows)) if (items.length) console.log(`  - ${name}: ${items.length}`); };
    notes.forEach((note) => console.log(`CATATAN: ${note}`));
    console.log(`Nomor STT terakhir: ${lastNumber} (tahun ${lastYear}).`);
    if (!execute) {
      console.log('Yang akan dipindahkan:'); print();
      console.log(`  - berkas: ${files.length}`);
      console.log('\nINI BARU PRATINJAU, belum ada yang ditulis.');
      return;
    }

    const skipped = [];
    await copyFiles(files, folder, written, skipped);
    await db.$transaction(async (tx) => {
      for (const [name, items] of Object.entries(rows)) {
        for (let start = 0; start < items.length; start += 500) await tx[name].createMany({ data: items.slice(start, start + 500) });
      }
      const sequence = await tx.documentNumberSequence.findUnique({ where: { sequence_key: 'SURAT_TANDA_TASHIH' } });
      const last_number = Math.max(lastNumber, sequence?.last_number || 0);
      await tx.documentNumberSequence.upsert({ where: { sequence_key: 'SURAT_TANDA_TASHIH' }, create: { sequence_key: 'SURAT_TANDA_TASHIH', document_type: 'SURAT_TANDA_TASHIH', year: lastYear, last_number }, update: { last_number } });
      await tx.auditLog.create({ data: { action: 'LEGACY_IMPORT', subject_type: 'System', after_json: { ...Object.fromEntries(Object.entries(rows).map(([name, items]) => [name, items.length])), skipped_files: skipped.length } } });
    }, { timeout: 300_000, maxWait: 10_000 });
    saved = true;
    skipped.forEach((item) => console.log(`DILEWATI: ${item}`));
    console.log('SELESAI. Yang dipindahkan:'); print();
    console.log(`  - berkas: ${written.length} disalin, ${skipped.length} dilewati`);
  } finally {
    if (!saved) for (const file of written) await rm(file, { force: true });
    await Promise.all([db.$disconnect(), old.$disconnect()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().then(() => process.exit(0)).catch((error) => {
    console.error(`DIBATALKAN: ${error.message}`);
    process.exit(1);
  });
}
