// Sistem Pengaduan Layanan Pentashihan LPMQ (publik, tanpa login).
//   1. Pengadu mengirim formulir (kesalahan cetak mushaf / pelayanan STT) + CAPTCHA -> MENUNGGU_VERIFIKASI
//   2. Admin (Helper Admin/ADMIN_INTERNAL, SUPERADMIN) menerima -> DITERIMA, atau menolak dengan alasan -> DITOLAK
//      Begitu diterima, pengaduan langsung diteruskan ke tab Tindak Lanjut (MENUNGGU_TINDAK_LANJUT)
//   3. Admin memilih penindaklanjut (pelayanan: verifikator/distributor/dokumentator; kesalahan cetak: pentashih);
//      penindaklanjut atau admin mengisi tindak lanjut (teks; kesalahan cetak boleh dilampiri PDF)
//   4. Setelah ada tindak lanjut, aduan dapat diselesaikan -> SELESAI
//   5. Pengadu memantau perkembangan melalui kode pengaduan dan kontaknya (tanpa data pribadi).
//   Kesalahan cetak: bila bukti kurang, petugas meminta bukti (BUTUH_BUKTI) dan pengadu melengkapinya lewat Lacak Pengaduan.
// Setiap perubahan status dicatat pada complaint_status_histories dan audit log.
import crypto from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../config/database.js';
import { fail, audit } from './workflow-utils.js';
import { emailProvider } from './email-provider.service.js';
import { getPhoneSearchVariants, normalizeSearch } from '../utils/search.js';
import { resolveRegion } from './region.service.js';
import { IDENTITY_SELECT, sealIdentity, withIdentity } from './complaint-identity.service.js';
import { notify } from './supervision-shared.js';
import { verifyCaptcha } from './captcha.service.js';
import { executeAntivirusScan } from './clamav.service.js';
import { scanPdfSecurity, readSecurePublisherDocument } from './secure-document.service.js';
import {
  COMPLAINT_ASSIGNEE_ROLES,
  COMPLAINT_MAX_ERROR_ITEMS,
  COMPLAINT_MAX_FILE_BYTES,
  COMPLAINT_STATUS_LABELS,
  COMPLAINT_TYPE_LABELS,
  createPrintErrorComplaintSchema,
  createServiceComplaintSchema,
} from '../validators/complaint.validator.js';

export const COMPLAINT_FILE_FIELDS = {
  gambar_surat_tashih: { type: 'SURAT_TANDA_TASHIH', label: 'Gambar Surat Tanda Tashih' },
  gambar_cover: { type: 'COVER_MUSHAF', label: 'Gambar Cover Mushaf' },
  gambar_kesalahan: { type: 'HALAMAN_SALAH', label: 'Gambar Halaman Salah' },
};

const CODE_PREFIX = { KESALAHAN_CETAK: 'ADU-KC', PELAYANAN: 'ADU-PL' };
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function getComplaintFilesDirectory() {
  return process.env.COMPLAINT_FILES_DIR
    ? path.resolve(process.env.COMPLAINT_FILES_DIR)
    : path.resolve('storage/private/complaints');
}

/** Kode pengaduan acak (40 bit) agar tidak dapat ditebak, mis. ADU-KC-20261111-7K3QX9AB */
export function generateComplaintCode(type, date = new Date()) {
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = Array.from(crypto.randomBytes(8), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
  return `${CODE_PREFIX[type]}-${ymd}-${suffix}`;
}

/** Samarkan nama untuk halaman pelacakan publik: "Ahmad Fauzi" -> "Ah*** Fa***" */
export function maskName(name = '') {
  return String(name).trim().split(/\s+/).filter(Boolean)
    .map((word) => `${word.slice(0, Math.min(2, word.length - 1) || 1)}***`)
    .join(' ');
}

// ---------------------------------------------------------------------------
// Berkas lampiran (JPG/JPEG/PNG/PDF, maks. 2 MB, diperiksa berdasarkan isi berkas)
// ---------------------------------------------------------------------------

const ALLOWED_EXTENSIONS = { 'image/jpeg': ['.jpg', '.jpeg'], 'image/png': ['.png'], 'application/pdf': ['.pdf'] };

export function detectComplaintFileType(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 8) return null;
  if (bytes.subarray(0, 5).toString('latin1') === '%PDF-') return 'application/pdf';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  return null;
}

const fileError = (label, message, field) => Object.assign(new Error(`${label}: ${message}`), {
  statusCode: 400,
  code: 'INVALID_FILE',
  errors: field ? [{ field, message }] : undefined,
});

/** Validasi satu berkas pengaduan dari isi (magic bytes), ekstensi, ukuran, konten aktif PDF, dan antivirus. */
export async function inspectComplaintFile(file, label, field) {
  const bytes = file?.buffer;
  if (!bytes || bytes.length === 0) throw fileError(label, 'berkas wajib diunggah.', field);
  if (bytes.length > COMPLAINT_MAX_FILE_BYTES) throw fileError(label, 'ukuran berkas melebihi 2 MB.', field);
  const mimeType = detectComplaintFileType(bytes);
  if (!mimeType) throw fileError(label, 'format berkas harus JPG, JPEG, PNG, atau PDF.', field);
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS[mimeType].includes(ext)) {
    throw fileError(label, 'ekstensi berkas tidak sesuai dengan isinya (gunakan JPG, JPEG, PNG, atau PDF).', field);
  }

  let fileHash;
  if (mimeType === 'application/pdf') {
    // Menolak PDF berisi JavaScript, aksi otomatis, berkas tertanam, dsb. (sudah termasuk antivirus)
    const scan = await scanPdfSecurity(bytes);
    fileHash = scan.file_hash;
  } else {
    fileHash = crypto.createHash('sha256').update(bytes).digest('hex');
    try {
      const av = await executeAntivirusScan(bytes);
      if (!av.clean) throw fileError(label, 'berkas terdeteksi mengandung ancaman oleh pemindai antivirus.', field);
    } catch (error) {
      if (error.code === 'INVALID_FILE') throw error;
      if (error.statusCode !== 503) throw error;
      console.warn(`[ClamAV Warning]: ${error.message}. Unggahan pengaduan diteruskan demi ketersediaan layanan.`);
    }
  }
  return { bytes, mimeType, fileHash, ext };
}

async function storeComplaintFile(inspected, originalName) {
  const dir = getComplaintFilesDirectory();
  await mkdir(dir, { recursive: true });
  const id = crypto.randomUUID();
  const ext = inspected.mimeType === 'application/pdf' ? '.pdf' : inspected.mimeType === 'image/png' ? '.png' : '.jpg';
  const absolutePath = path.join(dir, `${id}${ext}`);
  await writeFile(absolutePath, inspected.bytes, { flag: 'wx' });
  return {
    absolute_path: absolutePath,
    storage_path: path.relative(process.cwd(), absolutePath).replace(/\\/g, '/'),
    original_filename: path.basename(originalName || `lampiran${ext}`).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 200),
    file_size: inspected.bytes.length,
    file_hash: inspected.fileHash,
    mime_type: inspected.mimeType,
  };
}

const filesOf = (files, field) => {
  const raw = files?.[field];
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
};

// ---------------------------------------------------------------------------
// Notifikasi email (best-effort; kegagalan email tidak membatalkan proses)
// ---------------------------------------------------------------------------

async function emailReporter(complaint, event, extra = '') {
  const typeLabel = COMPLAINT_TYPE_LABELS[complaint.type];
  const statusLabel = COMPLAINT_STATUS_LABELS[complaint.status];
  const subject = event === 'SUBMITTED'
    ? `[LPMQ] Pengaduan Anda Diterima Sistem - ${complaint.complaint_code}`
    : `[LPMQ] Status Pengaduan ${complaint.complaint_code}: ${statusLabel}`;
  const message = event === 'SUBMITTED'
    ? `Terima kasih, ${typeLabel.toLowerCase()} Anda telah kami terima dengan kode ${complaint.complaint_code}. Simpan kode ini untuk memantau perkembangan pengaduan melalui menu Pengaduan > Lacak Pengaduan di portal Layanan Pentashihan LPMQ. Pelacakan memerlukan kode ini serta email atau nomor telepon yang Anda isi pada formulir.`
    : `Status pengaduan Anda dengan kode ${complaint.complaint_code} kini: ${statusLabel}.${extra ? ` ${extra}` : ''} Detail dapat dipantau melalui menu Pengaduan > Lacak Pengaduan.`;
  try {
    await emailProvider.sendEmail({
      to: complaint.email,
      toName: complaint.reporter_name,
      subject,
      template: `COMPLAINT_${event}`,
      payload: { kode_pengaduan: complaint.complaint_code, jenis_pengaduan: typeLabel, status: statusLabel, message },
    });
  } catch (error) {
    console.error(`Peringatan: Gagal mengirim email pengaduan ${event} (${complaint.complaint_code}):`, error.message);
  }
}

// ---------------------------------------------------------------------------
// Publik: referensi, kirim pengaduan, lacak
// ---------------------------------------------------------------------------

// ---- Kategori pengaduan (dikelola admin) ----
const categoryNames = async (type) => (await prisma.complaintCategory.findMany({
  where: { type },
  select: { name: true },
  orderBy: [{ sort_order: 'asc' }, { name: 'asc' }],
})).map((item) => item.name);

/** Pilihan pengadu harus salah satu kategori yang saat ini tersedia untuk jenis pengaduan tersebut. */
async function assertCategories(type, names, label) {
  const valid = new Set(await categoryNames(type));
  if (names.some((name) => !valid.has(name))) {
    fail(400, `${label} tidak tersedia lagi. Muat ulang halaman, lalu pilih kategori kembali.`);
  }
}

export async function getComplaintReference() {
  const [pelayanan, kesalahanCetak] = await Promise.all([categoryNames('PELAYANAN'), categoryNames('KESALAHAN_CETAK')]);
  return {
    jenis_pengaduan_pelayanan: pelayanan,
    jenis_kesalahan_cetak: kesalahanCetak,
    maks_ukuran_berkas: COMPLAINT_MAX_FILE_BYTES,
    maks_informasi_kesalahan: COMPLAINT_MAX_ERROR_ITEMS,
    format_berkas: ['JPG', 'JPEG', 'PNG', 'PDF'],
  };
}

export function listComplaintCategories(type) {
  return prisma.complaintCategory.findMany({ where: { type }, orderBy: [{ sort_order: 'asc' }, { name: 'asc' }] });
}

const duplicateCategory = (error) => {
  if (error?.code === 'P2002') fail(409, 'Kategori dengan nama tersebut sudah ada pada jenis pengaduan ini.');
  throw error;
};

export async function createComplaintCategory(data, user, req) {
  return prisma.$transaction(async (tx) => {
    const created = await tx.complaintCategory.create({ data: { type: data.type, name: data.name, sort_order: data.sort_order } });
    await audit(tx, user, 'COMPLAINT_CATEGORY_CREATED', 'ComplaintCategory', created.id, created, req);
    return created;
  }).catch(duplicateCategory);
}

export async function updateComplaintCategory(id, data, user, req) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.complaintCategory.findUnique({ where: { id } });
    if (!before) fail(404, 'Kategori pengaduan tidak ditemukan.');
    // Pengaduan yang sudah masuk menyimpan salinan nama lama, jadi riwayat tidak berubah.
    const updated = await tx.complaintCategory.update({ where: { id }, data: { name: data.name, sort_order: data.sort_order } });
    await audit(tx, user, 'COMPLAINT_CATEGORY_UPDATED', 'ComplaintCategory', id, updated, req, before);
    return updated;
  }).catch(duplicateCategory);
}

export async function deleteComplaintCategory(id, user, req) {
  return prisma.$transaction(async (tx) => {
    const before = await tx.complaintCategory.findUnique({ where: { id } });
    if (!before) fail(404, 'Kategori pengaduan tidak ditemukan.');
    if (await tx.complaintCategory.count({ where: { type: before.type } }) <= 1) {
      fail(400, 'Kategori terakhir tidak dapat dihapus. Formulir pengaduan memerlukan minimal satu kategori.');
    }
    await tx.complaintCategory.delete({ where: { id } });
    await audit(tx, user, 'COMPLAINT_CATEGORY_DELETED', 'ComplaintCategory', id, { deleted: true }, req, before);
  });
}

function reporterData(data) {
  const region = resolveRegion(data.provinsi_kode, data.kabupaten_kode, data.kecamatan_kode);
  const identity = {
    reporter_name: data.nama,
    reporter_gender: data.jenis_kelamin,
    reporter_age: data.usia,
    reporter_occupation: data.pekerjaan,
    address: data.alamat,
    postal_code: data.kode_pos,
    phone: data.telepon,
    email: data.email,
  };
  const columns = {
    province_code: region.province.kode,
    province_name: region.province.nama,
    regency_code: region.regency.kode,
    regency_name: region.regency.nama,
    district_code: region.district.kode,
    district_name: region.district.nama,
    reporter: { create: { data: sealIdentity(identity) } },
  };
  return { identity, columns };
}

const SUBMITTED_NOTE = 'Pengaduan berhasil dikirim dan menunggu verifikasi petugas LPMQ.';

function submissionResult(complaint) {
  return {
    kode_pengaduan: complaint.complaint_code,
    jenis_pengaduan: complaint.type,
    jenis_pengaduan_label: COMPLAINT_TYPE_LABELS[complaint.type],
    status: complaint.status,
    status_label: COMPLAINT_STATUS_LABELS[complaint.status],
    tanggal_pengaduan: complaint.created_at,
    email: complaint.email,
  };
}

/** Simpan pengaduan dengan kode unik; ulangi dengan kode baru bila terjadi tabrakan (sangat jarang). */
async function createWithUniqueCode(type, build) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await build(generateComplaintCode(type));
    } catch (error) {
      if (error?.code === 'P2002' && attempt < 2) continue;
      throw error;
    }
  }
  return null;
}

export async function createPrintErrorComplaint(body, files = {}) {
  const data = createPrintErrorComplaintSchema.body.parse(body);
  verifyCaptcha(data.captcha_token, data.captcha_jawaban);
  const reporter = reporterData(data);
  await assertCategories('KESALAHAN_CETAK', data.kesalahan.map((item) => item.jenis_kesalahan), 'Kategori kesalahan');

  // Periksa semua berkas lebih dulu sebelum ada yang disimpan
  const tashihFiles = filesOf(files, 'gambar_surat_tashih');
  const coverFiles = filesOf(files, 'gambar_cover');
  const errorFiles = filesOf(files, 'gambar_kesalahan');
  if (tashihFiles.length !== 1) throw fileError('Gambar Surat Tanda Tashih', 'berkas wajib diunggah.', 'gambar_surat_tashih');
  if (coverFiles.length !== 1) throw fileError('Gambar Cover Mushaf', 'berkas wajib diunggah.', 'gambar_cover');
  if (errorFiles.length !== data.kesalahan.length) {
    throw fileError('Gambar Halaman Salah', `setiap informasi kesalahan wajib dilampiri gambar halaman salah (${errorFiles.length} dari ${data.kesalahan.length} diunggah).`, 'gambar_kesalahan');
  }
  const inspectedTashih = await inspectComplaintFile(tashihFiles[0], 'Gambar Surat Tanda Tashih', 'gambar_surat_tashih');
  const inspectedCover = await inspectComplaintFile(coverFiles[0], 'Gambar Cover Mushaf', 'gambar_cover');
  const inspectedErrors = [];
  for (let i = 0; i < errorFiles.length; i += 1) {
    inspectedErrors.push(await inspectComplaintFile(errorFiles[i], `Gambar Halaman Salah (kesalahan ke-${i + 1})`, `kesalahan.${i}.gambar`));
  }

  const stored = [];
  try {
    const tashih = await storeComplaintFile(inspectedTashih, tashihFiles[0].originalname);
    stored.push(tashih);
    const cover = await storeComplaintFile(inspectedCover, coverFiles[0].originalname);
    stored.push(cover);
    const errorImages = [];
    for (let i = 0; i < inspectedErrors.length; i += 1) {
      const saved = await storeComplaintFile(inspectedErrors[i], errorFiles[i].originalname);
      stored.push(saved);
      errorImages.push(saved);
    }
    const attachmentData = ({ absolute_path, ...file }) => file;

    const complaint = await createWithUniqueCode('KESALAHAN_CETAK', (code) => prisma.$transaction(async (tx) => {
      const created = await tx.complaint.create({
        data: {
          complaint_code: code,
          type: 'KESALAHAN_CETAK',
          ...reporter.columns,
          publisher_name: data.nama_penerbit,
          mushaf_name: data.nama_mushaf,
          tashih_number: data.nomor_surat_tashih,
          attachments: {
            create: [
              { attachment_type: 'SURAT_TANDA_TASHIH', ...attachmentData(tashih) },
              { attachment_type: 'COVER_MUSHAF', ...attachmentData(cover) },
            ],
          },
          histories: { create: { status: 'MENUNGGU_VERIFIKASI', note: SUBMITTED_NOTE } },
        },
      });
      for (let i = 0; i < data.kesalahan.length; i += 1) {
        const item = data.kesalahan[i];
        await tx.complaintErrorItem.create({
          data: {
            complaint_id: created.id,
            position: i + 1,
            surah_ayat: item.surah_ayat,
            error_type: item.jenis_kesalahan,
            description: item.deskripsi,
            attachments: {
              create: { complaint_id: created.id, attachment_type: 'HALAMAN_SALAH', ...attachmentData(errorImages[i]) },
            },
          },
        });
      }
      return created;
    }));

    const submitted = { ...complaint, ...reporter.identity };
    await emailReporter(submitted, 'SUBMITTED');
    return submissionResult(submitted);
  } catch (error) {
    // Jangan tinggalkan berkas yatim bila pengaduan gagal disimpan
    await Promise.all(stored.map((file) => unlink(file.absolute_path).catch(() => {})));
    throw error;
  }
}

export async function createServiceComplaint(body) {
  const data = createServiceComplaintSchema.body.parse(body);
  verifyCaptcha(data.captcha_token, data.captcha_jawaban);
  const reporter = reporterData(data);
  await assertCategories('PELAYANAN', [data.jenis_pengaduan], 'Kategori pengaduan');
  const complaint = await createWithUniqueCode('PELAYANAN', (code) => prisma.complaint.create({
    data: {
      complaint_code: code,
      type: 'PELAYANAN',
      ...reporter.columns,
      registration_number: data.nomor_pendaftaran,
      registrant_publisher: data.penerbit_pendaftar,
      service_category: data.jenis_pengaduan,
      description: data.deskripsi,
      histories: { create: { status: 'MENUNGGU_VERIFIKASI', note: SUBMITTED_NOTE } },
    },
  }));
  const submitted = { ...complaint, ...reporter.identity };
  await emailReporter(submitted, 'SUBMITTED');
  return submissionResult(submitted);
}

const TRACK_FAILED = 'Kode pengaduan dan kontak tidak cocok. Periksa kode, lalu isi email atau nomor telepon yang dipakai saat mengirim pengaduan.';

/** Pesan yang sama untuk kode maupun kontak yang salah, agar kode yang ada tidak dapat ditebak. */
async function findTracked(kode, kontak, select) {
  const row = await prisma.complaint.findUnique({
    where: { complaint_code: String(kode || '').trim().toUpperCase() },
    select: { ...select, ...IDENTITY_SELECT },
  });
  const complaint = row && withIdentity(row);
  const contact = normalizeSearch(kontak).toLowerCase();
  const matches = contact && complaint
    && (contact === complaint.email?.toLowerCase() || getPhoneSearchVariants(contact).includes(complaint.phone));
  if (!matches) fail(404, TRACK_FAILED);
  return complaint;
}

/**
 * Pelacakan publik berdasarkan kode dan kontak pengadu. Hanya informasi yang diperlukan untuk memantau pengaduan:
 * tanpa email, telepon, alamat, lampiran, atau identitas petugas; nama pengadu disamarkan.
 */
export async function trackComplaint(kode, kontak) {
  const complaint = await findTracked(kode, kontak, {
    complaint_code: true,
    type: true,
    status: true,
    created_at: true,
    rejection_reason: true,
    final_result: true,
    final_explanation: true,
    resolved_on: true,
    histories: { select: { status: true, note: true, created_at: true }, orderBy: { created_at: 'asc' } },
  });
  return {
    kode_pengaduan: complaint.complaint_code,
    jenis_pengaduan: complaint.type,
    jenis_pengaduan_label: COMPLAINT_TYPE_LABELS[complaint.type],
    tanggal_pengaduan: complaint.created_at,
    nama_pengadu: maskName(complaint.reporter_name),
    status: complaint.status,
    status_label: COMPLAINT_STATUS_LABELS[complaint.status],
    riwayat: complaint.histories.map((item) => ({
      status: item.status,
      status_label: COMPLAINT_STATUS_LABELS[item.status],
      keterangan: item.note,
      tanggal: item.created_at,
    })),
    alasan_penolakan: complaint.status === 'DITOLAK' ? complaint.rejection_reason : null,
    hasil_penanganan: complaint.status === 'SELESAI'
      ? { hasil: complaint.final_result, keterangan: complaint.final_explanation, tanggal_selesai: complaint.resolved_on }
      : null,
  };
}

/** Bukti tambahan dari pengadu; pengaduan kembali ke tahap sebelum bukti diminta. */
export async function submitComplaintEvidence({ kode, kontak, keterangan }, files = []) {
  const complaint = await findTracked(kode, kontak, { id: true, status: true, complaint_code: true, decided_at: true, assignees: { select: { user_id: true } } });
  if (complaint.status !== 'BUTUH_BUKTI') fail(409, 'Pengaduan ini tidak sedang menunggu bukti tambahan.');
  if (!files.length) throw fileError('Bukti Tambahan', 'berkas wajib diunggah.', 'bukti');
  const inspected = [];
  for (const file of files) inspected.push(await inspectComplaintFile(file, 'Bukti Tambahan', 'bukti'));

  const stored = [];
  try {
    for (let i = 0; i < files.length; i += 1) stored.push(await storeComplaintFile(inspected[i], files[i].originalname));
    const status = complaint.decided_at ? 'MENUNGGU_TINDAK_LANJUT' : 'MENUNGGU_VERIFIKASI';
    await prisma.$transaction(async (tx) => {
      const result = await tx.complaint.updateMany({ where: { id: complaint.id, status: { in: ['BUTUH_BUKTI'] }, decided_at: complaint.decided_at }, data: { status } });
      if (result.count !== 1) fail(409, 'Status pengaduan sudah berubah. Lacak ulang pengaduan Anda.');
      await tx.complaintAttachment.createMany({
        data: stored.map(({ absolute_path, ...file }) => ({ complaint_id: complaint.id, attachment_type: 'BUKTI_TAMBAHAN', ...file })),
      });
      await tx.complaintStatusHistory.create({
        data: { complaint_id: complaint.id, status, note: `Pengadu mengirim ${stored.length} bukti tambahan.${keterangan ? ` Keterangan: ${keterangan}` : ''}` },
      });
      await notify(tx, complaint.assignees.map((item) => item.user_id), 'COMPLAINT_EVIDENCE_RECEIVED',
        `Bukti tambahan diterima: ${complaint.complaint_code}`, '/internal/complaints', 'Pengadu sudah melengkapi bukti yang diminta.');
    });
  } catch (error) {
    await Promise.all(stored.map((file) => unlink(file.absolute_path).catch(() => {})));
    throw error;
  }
  return trackComplaint(kode, kontak);
}

// ---------------------------------------------------------------------------
// Pengelolaan. `assignee` = null untuk admin (ADMIN_INTERNAL, SUPERADMIN); bila diisi user,
// datanya dibatasi pada pengaduan yang ditugaskan kepada user tersebut.
// ---------------------------------------------------------------------------

const OPEN_STATUSES = ['MENUNGGU_TINDAK_LANJUT', 'DALAM_PROSES'];
const assignedTo = (assignee) => (assignee ? { assignees: { some: { user_id: assignee.id } } } : {});

/** Aksi yang tersedia. Menyelesaikan aduan mensyaratkan minimal satu tindak lanjut. */
export function complaintActionsFor(status, { assigned = false, followUpCount = 0, type, accepted = false } = {}) {
  const evidence = type === 'KESALAHAN_CETAK' ? ['MINTA_BUKTI'] : [];
  if (OPEN_STATUSES.includes(status)) {
    return [
      ...(assigned ? [] : ['PILIH_PENINDAKLANJUT']),
      'TINDAK_LANJUT',
      ...evidence,
      ...(followUpCount > 0 ? ['SELESAIKAN'] : []),
      ...(assigned ? [] : [status === 'DALAM_PROSES' ? 'MENUNGGU_TINDAK_LANJUT' : 'DALAM_PROSES']),
    ];
  }
  if (assigned) return [];
  if (status === 'MENUNGGU_VERIFIKASI') return ['TERIMA', 'TOLAK', ...evidence];
  // Pengadu tidak kunjung melengkapi bukti: admin tetap dapat memutuskan atau melanjutkan.
  if (status === 'BUTUH_BUKTI') return accepted ? ['MENUNGGU_TINDAK_LANJUT'] : ['TERIMA', 'TOLAK'];
  return status === 'DITERIMA' ? ['MENUNGGU_TINDAK_LANJUT'] : [];
}

const actionsOf = (row, assignee, followUpCount) =>
  complaintActionsFor(row.status, { assigned: Boolean(assignee), followUpCount, type: row.type, accepted: Boolean(row.decided_at) });

const userBrief = { select: { id: true, name: true } };
const assigneesInclude = { orderBy: { created_at: 'asc' }, select: { user: userBrief } };
const flattenAssignees = (assignees = []) => assignees.map((item) => item.user);

const listSelect = {
  id: true,
  complaint_code: true,
  type: true,
  status: true,
  decided_at: true,
  ...IDENTITY_SELECT,
  publisher_name: true,
  mushaf_name: true,
  registration_number: true,
  registrant_publisher: true,
  service_category: true,
  created_at: true,
  updated_at: true,
  assignees: assigneesInclude,
  _count: { select: { follow_ups: true } },
};

/** Identitas terenkripsi tidak dapat dicari di database, jadi dicocokkan setelah dibuka. */
// shortcut: membuka identitas semua aduan sejenis saat mencari, tambahkan indeks hash bila aduan mencapai puluhan ribu.
async function matchReporters(base, search) {
  const term = search.toLowerCase();
  const phones = getPhoneSearchVariants(search);
  const rows = await prisma.complaint.findMany({ where: base, select: { id: true, ...IDENTITY_SELECT } });
  return rows.map(withIdentity).filter((row) => row.reporter_name?.toLowerCase().includes(term) || row.email?.toLowerCase().includes(term)
    || phones.some((phone) => row.phone?.includes(phone))).map((row) => row.id);
}

export async function listComplaints({ type, page = 1, limit = 10, status, search } = {}, assignee = null) {
  const cleanSearch = normalizeSearch(search);
  const base = { type, ...assignedTo(assignee) };
  const where = { ...base };
  if (status) where.status = status;
  if (cleanSearch) {
    where.OR = [
      { complaint_code: { contains: cleanSearch } },
      { id: { in: await matchReporters(base, cleanSearch) } },
      { province_name: { contains: cleanSearch } },
      { regency_name: { contains: cleanSearch } },
      { description: { contains: cleanSearch } },
      { assignees: { some: { user: { name: { contains: cleanSearch } } } } },
      ...(type === 'KESALAHAN_CETAK'
        ? [{ publisher_name: { contains: cleanSearch } }, { mushaf_name: { contains: cleanSearch } }, { tashih_number: { contains: cleanSearch } }]
        : [{ registration_number: { contains: cleanSearch } }, { registrant_publisher: { contains: cleanSearch } }]),
    ];
  }
  const [total, rows, grouped] = await Promise.all([
    prisma.complaint.count({ where }),
    prisma.complaint.findMany({ where, select: listSelect, orderBy: [{ created_at: 'desc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit }),
    prisma.complaint.groupBy({ by: ['status'], where: base, _count: { _all: true } }),
  ]);
  const counts = Object.fromEntries(Object.keys(COMPLAINT_STATUS_LABELS).map((key) => [key, 0]));
  for (const row of grouped) counts[row.status] = row._count._all;
  return {
    data: rows.map(({ _count, assignees, ...row }) => {
      const followUpCount = _count?.follow_ups || 0;
      const { reporter_name, email } = withIdentity(row);
      return {
        ...Object.fromEntries(Object.entries(row).filter(([key]) => !(key in IDENTITY_SELECT))),
        reporter_name,
        email,
        assignees: flattenAssignees(assignees),
        follow_up_count: followUpCount,
        allowed_actions: actionsOf(row, assignee, followUpCount),
      };
    }),
    counts,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

const attachmentSelect = {
  id: true, attachment_type: true, original_filename: true, file_size: true, mime_type: true, error_item_id: true, follow_up_id: true,
};
const errorItemsInclude = { orderBy: { position: 'asc' }, include: { attachments: { select: attachmentSelect } } };
const followUpsInclude = {
  orderBy: { created_at: 'asc' },
  select: { id: true, note: true, created_at: true, user: userBrief, attachments: { select: attachmentSelect } },
};

export async function getComplaintDetail(id, assignee = null) {
  const complaint = await prisma.complaint.findFirst({
    where: { id, ...assignedTo(assignee) },
    include: {
      reporter: IDENTITY_SELECT.reporter,
      decided_by: userBrief,
      final_report_by: userBrief,
      attachments: { select: attachmentSelect, orderBy: { created_at: 'asc' } },
      error_items: errorItemsInclude,
      follow_ups: followUpsInclude,
      assignees: assigneesInclude,
      histories: { orderBy: { created_at: 'asc' }, include: { changed_by: userBrief } },
    },
  });
  if (!complaint) fail(404, 'Pengaduan tidak ditemukan.');
  return {
    ...withIdentity(complaint),
    assignees: flattenAssignees(complaint.assignees),
    allowed_actions: actionsOf(complaint, assignee, complaint.follow_ups?.length || 0),
  };
}

/** Pengaduan dalam cakupan pengguna; 404 bila tidak ada atau tidak ditugaskan kepadanya. */
async function findScoped(id, assignee) {
  const complaint = await prisma.complaint.findFirst({ where: { id, ...assignedTo(assignee) }, select: { id: true, type: true, status: true } });
  if (!complaint) fail(404, 'Pengaduan tidak ditemukan.');
  return complaint;
}

export async function getComplaintAttachment(id, attachmentId, user, req, assignee = null) {
  await findScoped(id, assignee);
  const attachment = await prisma.complaintAttachment.findFirst({ where: { id: attachmentId, complaint_id: id } });
  if (!attachment) fail(404, 'Lampiran pengaduan tidak ditemukan.');
  const file = await readSecurePublisherDocument(attachment.storage_path);
  await audit(prisma, user, 'COMPLAINT_ATTACHMENT_VIEWED', 'Complaint', id, {
    attachment_id: attachment.id,
    attachment_type: attachment.attachment_type,
  }, req);
  return { content: file.content, filename: attachment.original_filename, mime_type: attachment.mime_type };
}

/**
 * Ubah status secara atomik: hanya berhasil bila status saat ini masih salah satu dari `from`
 * (mencegah dua petugas memproses pengaduan yang sama bersamaan), lalu catat riwayat & audit.
 * `forward` ({ status, note }) meneruskan ke status berikutnya dalam transaksi yang sama; keduanya masuk riwayat.
 * `guard`: syarat tambahan pada baris pengaduan.
 */
async function transition(id, from, to, data, note, user, req, action, { forward = null, guard = {} } = {}) {
  const complaint = await prisma.complaint.findUnique({ where: { id } });
  if (!complaint) fail(404, 'Pengaduan tidak ditemukan.');
  const finalStatus = forward?.status || to;
  const updated = await prisma.$transaction(async (tx) => {
    const result = await tx.complaint.updateMany({ where: { ...guard, id, status: { in: [].concat(from) } }, data: { ...data, status: finalStatus } });
    if (result.count !== 1) fail(409, 'Status pengaduan sudah berubah atau tindakan ini tidak tersedia. Muat ulang data sebelum mencoba lagi.');
    await tx.complaintStatusHistory.create({ data: { complaint_id: id, status: to, note, changed_by_id: user.id } });
    if (forward) {
      // +1 ms agar urutan riwayat tetap pasti walau kedua baris dibuat pada milidetik yang sama
      await tx.complaintStatusHistory.create({
        data: { complaint_id: id, status: forward.status, note: forward.note, changed_by_id: user.id, created_at: new Date(Date.now() + 1) },
      });
    }
    await audit(tx, user, action, 'Complaint', id, { from: complaint.status, to: finalStatus, note }, req);
    return tx.complaint.findUnique({ where: { id }, include: { reporter: IDENTITY_SELECT.reporter } });
  });
  return withIdentity(updated);
}

// Belum diterima: menunggu verifikasi, atau diminta melengkapi bukti sebelum diputuskan.
const UNDECIDED = ['MENUNGGU_VERIFIKASI', 'BUTUH_BUKTI'];
const FORWARDED_NOTE = 'Pengaduan diteruskan kepada petugas LPMQ untuk ditindaklanjuti.';

export async function acceptComplaint(id, { catatan } = {}, user, req) {
  const now = new Date();
  const note = catatan?.trim() || 'Pengaduan telah diverifikasi dan diterima untuk ditindaklanjuti oleh LPMQ.';
  const forward = { status: 'MENUNGGU_TINDAK_LANJUT', note: FORWARDED_NOTE };
  const updated = await transition(id, UNDECIDED, 'DITERIMA', { decided_at: now, decided_by_id: user.id }, note, user, req, 'COMPLAINT_ACCEPTED', { forward, guard: { decided_at: null } });
  await emailReporter(updated, 'STATUS', `Pengaduan Anda telah diterima. ${FORWARDED_NOTE}`);
  return getComplaintDetail(id);
}

export async function rejectComplaint(id, { alasan }, user, req) {
  const now = new Date();
  const updated = await transition(id, UNDECIDED, 'DITOLAK', {
    decided_at: now, decided_by_id: user.id, rejection_reason: alasan,
  }, alasan, user, req, 'COMPLAINT_REJECTED', { guard: { decided_at: null } });
  await emailReporter(updated, 'STATUS', `Alasan: ${alasan}`);
  return getComplaintDetail(id);
}

/** Minta pengadu melengkapi bukti. Catatan dikirim lewat email dan tampil di Lacak Pengaduan. */
export async function requestComplaintEvidence(id, { catatan }, user, req, assignee = null) {
  const { type } = await findScoped(id, assignee);
  if (type !== 'KESALAHAN_CETAK') fail(400, 'Bukti tambahan hanya dapat diminta untuk pengaduan kesalahan cetak.');
  const from = assignee ? OPEN_STATUSES : ['MENUNGGU_VERIFIKASI', ...OPEN_STATUSES];
  const updated = await transition(id, from, 'BUTUH_BUKTI', {}, catatan, user, req, 'COMPLAINT_EVIDENCE_REQUESTED');
  await emailReporter(updated, 'STATUS', `Bukti yang dibutuhkan: ${catatan} Unggah bukti melalui halaman Lacak Pengaduan.`);
  return getComplaintDetail(id, assignee);
}

const STATUS_SOURCES = {
  DALAM_PROSES: ['MENUNGGU_TINDAK_LANJUT'],
  MENUNGGU_TINDAK_LANJUT: ['DITERIMA', 'DALAM_PROSES', 'BUTUH_BUKTI'],
};

export async function updateComplaintStatus(id, { status, keterangan }, user, req) {
  const from = STATUS_SOURCES[status];
  if (!from) fail(400, 'Status tujuan tidak valid.');
  const updated = await transition(id, from, status, {}, keterangan, user, req, 'COMPLAINT_STATUS_CHANGED', {
    guard: { NOT: { status: 'BUTUH_BUKTI', decided_at: null } }, // yang belum diterima harus lewat keputusan admin
  });
  await emailReporter(updated, 'STATUS', keterangan);
  return getComplaintDetail(id);
}

// ---------------------------------------------------------------------------
// Penindaklanjut & tindak lanjut
// ---------------------------------------------------------------------------

const candidateWhere = (type) => ({ status: 'ACTIVE', roles: { some: { role: { code: { in: COMPLAINT_ASSIGNEE_ROLES[type] } } } } });

export async function listAssigneeCandidates(id) {
  const { type } = await findScoped(id, null);
  const users = await prisma.user.findMany({
    where: candidateWhere(type),
    select: { id: true, name: true, roles: { select: { role: { select: { code: true } } } } },
    orderBy: { name: 'asc' },
  });
  return users.map((user) => ({
    id: user.id,
    name: user.name,
    roles: user.roles.map((item) => item.role.code).filter((code) => COMPLAINT_ASSIGNEE_ROLES[type].includes(code)),
  }));
}

/** Tetapkan (atau ganti) daftar penindaklanjut. */
export async function assignComplaint(id, { user_ids: userIds }, user, req) {
  const { type } = await findScoped(id, null);
  const valid = await prisma.user.count({ where: { id: { in: userIds }, ...candidateWhere(type) } });
  if (valid !== userIds.length) fail(400, 'Penindaklanjut yang dipilih tidak aktif atau perannya tidak sesuai dengan jenis pengaduan ini.');
  await prisma.$transaction(async (tx) => {
    await touchOpen(tx, id);
    await tx.complaintAssignee.deleteMany({ where: { complaint_id: id, user_id: { notIn: userIds } } });
    await tx.complaintAssignee.createMany({ data: userIds.map((userId) => ({ complaint_id: id, user_id: userId })), skipDuplicates: true });
    await audit(tx, user, 'COMPLAINT_ASSIGNED', 'Complaint', id, { user_ids: userIds }, req);
  });
  return getComplaintDetail(id);
}

/** Kunci baris pengaduan dan pastikan masih dalam penanganan. */
async function touchOpen(tx, id) {
  const touched = await tx.complaint.updateMany({ where: { id, status: { in: OPEN_STATUSES } }, data: { updated_at: new Date() } });
  if (touched.count !== 1) fail(409, 'Pengaduan ini tidak sedang dalam tahap tindak lanjut. Muat ulang data sebelum mencoba lagi.');
}

/** Teks wajib; PDF opsional hanya untuk kesalahan cetak. Isinya internal LPMQ (tidak tampil di Lacak Pengaduan). */
export async function createComplaintFollowUp(id, { tindak_lanjut: note }, file, user, req, assignee = null) {
  const complaint = await findScoped(id, assignee);
  if (!OPEN_STATUSES.includes(complaint.status)) fail(409, 'Pengaduan ini tidak sedang dalam tahap tindak lanjut.');

  let stored = null;
  if (file) {
    if (complaint.type !== 'KESALAHAN_CETAK') throw fileError('Berkas Tindak Lanjut', 'pengaduan pelayanan hanya menerima tindak lanjut berupa teks.', 'berkas');
    if (file.buffer?.length > 0 && detectComplaintFileType(file.buffer) !== 'application/pdf') {
      throw fileError('Berkas Tindak Lanjut', 'format berkas harus PDF.', 'berkas');
    }
    const inspected = await inspectComplaintFile(file, 'Berkas Tindak Lanjut', 'berkas');
    stored = await storeComplaintFile(inspected, file.originalname);
  }

  try {
    await prisma.$transaction(async (tx) => {
      await touchOpen(tx, id);
      const followUp = await tx.complaintFollowUp.create({ data: { complaint_id: id, note, user_id: user.id } });
      if (stored) {
        const { absolute_path, ...attachment } = stored;
        await tx.complaintAttachment.create({
          data: { complaint_id: id, follow_up_id: followUp.id, attachment_type: 'TINDAK_LANJUT', ...attachment },
        });
      }
      await audit(tx, user, 'COMPLAINT_FOLLOW_UP_SUBMITTED', 'Complaint', id, { follow_up_id: followUp.id, has_file: Boolean(stored) }, req);
    });
  } catch (error) {
    if (stored) await unlink(stored.absolute_path).catch(() => {});
    throw error;
  }
  return getComplaintDetail(id, assignee);
}

const COMPLETED_RESULT = 'Tindak lanjut aduan telah diselesaikan';
const todayJakarta = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

/** Selesaikan aduan. Hanya `keterangan` (opsional) yang dapat dibaca pengadu, bukan isi tindak lanjut. */
export async function completeComplaint(id, { keterangan } = {}, user, req, assignee = null) {
  await findScoped(id, assignee);
  const followUps = await prisma.complaintFollowUp.count({ where: { complaint_id: id } });
  if (followUps === 0) fail(409, 'Isi tindak lanjut terlebih dahulu sebelum menyelesaikan aduan.');
  const explanation = keterangan?.trim() || 'Pengaduan Anda telah ditindaklanjuti oleh LPMQ.';
  const updated = await transition(id, OPEN_STATUSES, 'SELESAI', {
    final_result: COMPLETED_RESULT,
    final_explanation: explanation,
    resolved_on: new Date(`${todayJakarta()}T00:00:00.000Z`),
    final_report_at: new Date(),
    final_report_by_id: user.id,
  }, explanation, user, req, 'COMPLAINT_COMPLETED');
  await emailReporter(updated, 'STATUS', explanation);
  return getComplaintDetail(id, assignee);
}

/** Badge menu Pengaduan: aduan yang ditugaskan kepada user dan belum selesai, sesuai peran aktifnya. */
export function countAssignedComplaints(user) {
  const isPentashih = user.activeRole ? user.activeRole === 'PENTASHIH' : user.roles.includes('PENTASHIH');
  return prisma.complaint.count({
    where: { type: isPentashih ? 'KESALAHAN_CETAK' : 'PELAYANAN', status: { in: OPEN_STATUSES }, ...assignedTo(user) },
  });
}

/** Jumlah pengaduan yang menunggu verifikasi (badge menu Kelola Landing Page). */
export function countPendingComplaints() {
  return prisma.complaint.count({ where: { status: 'MENUNGGU_VERIFIKASI' } });
}
