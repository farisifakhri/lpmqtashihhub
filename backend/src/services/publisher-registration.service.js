import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { fail, audit } from './workflow-utils.js';
import { emailProvider, sendOutboxEmail } from './email-provider.service.js';
import { renderPublisherCertificatePdf } from './publisher-certificate-pdf.service.js';
import { getNextDocumentNumber } from './document-number.service.js';
import {
  saveSecurePublisherDocument,
  readSecurePublisherDocument,
} from './secure-document.service.js';
import {
  computeActiveIdentifiers,
  coordinatesSchema,
  createPublisherRegistrationSchema,
  revisionIdentitySchema,
} from '../validators/publisher-registration.validator.js';
import { buildAdminPublisherRegistrationWhere } from './queue-filters.js';
import { computeAccountSla } from './sla.service.js';
import { KEPALA_NAME } from '../utils/officials.js';

const CONSENT_ACTION = 'ACCEPT_POLICY';

const STATUS_LABELS = {
  DIAJUKAN: 'Menunggu Verifikasi Petugas',
  PERLU_PERBAIKAN: 'Perlu Perbaikan',
  DISETUJUI: 'Disetujui',
  DITOLAK: 'Ditolak',
};

const REVISION_DOCUMENT_LABELS = {
  SURAT_PENDAFTARAN: 'Surat Permohonan Pendaftaran',
  AKTA_NOTARIS: 'Akta Notaris & SK Kemenkumham',
  PROFIL: 'Profil Instansi / Perusahaan',
  NPWP: 'NPWP Badan Usaha',
  NIB: 'Nomor Induk Berusaha (NIB)',
  KTP_PENANGGUNG_JAWAB: 'KTP Pimpinan / Penanggung Jawab',
};

/**
 * Menghasilkan kode pendaftaran acak berentropi tinggi (REG-PUB-XXXXXXXX)
 */
export function generateRegistrationCode() {
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // Tanpa karakter ambigu (0, 1, I, O)
  let code = 'REG-PUB-';
  const randomBytes = crypto.randomBytes(8);
  for (let i = 0; i < 8; i++) {
    code += chars[randomBytes[i] % chars.length];
  }
  return code;
}

/**
 * Validasi kelengkapan berkas fisik sesuai jenis penerbit
 */
export function validateRequiredDocuments(jenisPenerbit, files = {}) {
  const missing = [];
  const hasFile = (f) => Boolean(Array.isArray(f) ? f.length > 0 && f[0] : f);
  if (!hasFile(files.dokumen_surat_pendaftaran)) missing.push('Surat Permohonan Pendaftaran');
  if (['PERUSAHAAN', 'YAYASAN'].includes(jenisPenerbit) && !hasFile(files.dokumen_akta_notaris)) {
    missing.push('Akta Notaris & SK Kemenkumham');
  }
  if (!hasFile(files.dokumen_profil)) missing.push('Profil Instansi/Perusahaan');
  if (!hasFile(files.dokumen_npwp)) missing.push('NPWP Badan Hukum');
  if (jenisPenerbit === 'PERUSAHAAN' && !hasFile(files.dokumen_nib)) {
    missing.push('Nomor Induk Berusaha (NIB)');
  }
  if (!hasFile(files.dokumen_ktp)) missing.push('KTP Pimpinan / Penanggung Jawab');

  if (missing.length > 0) {
    const err = new Error(`Dokumen persyaratan berikut belum diunggah: ${missing.join(', ')}.`);
    err.statusCode = 400;
    err.code = 'DOCUMENT_REQUIRED';
    err.errors = missing.map(name => ({ field: name, message: `${name} wajib diunggah.` }));
    throw err;
  }
}

/**
 * Kirim email notifikasi untuk 4 peristiwa pendaftaran penerbit
 */
export async function sendPublisherRegistrationEmail(event, { email, name, code, reason, revisionToken, documentsToRevise = [] }) {
  const frontendUrl = (ENV.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  let subject = '';
  let template = event;
  let payload = { email, name, code };

  switch (event) {
    case 'PUBLISHER_REGISTRATION_SUBMITTED':
      subject = `[LPMQ] Pendaftaran Akun Penerbit Diterima - ${code}`;
      // Tanpa nama penerbit: email ini terkirim sebelum diperiksa petugas, jadi isian orang luar bisa menitipkan tautan.
      payload.message = `Permohonan pendaftaran akun penerbit Anda telah berhasil diterima dengan kode ${code}. Petugas LPMQ akan memverifikasi kelengkapan dokumen Anda.`;
      break;

    case 'PUBLISHER_REGISTRATION_NEEDS_REVISION':
      subject = `[LPMQ] Permintaan Perbaikan Dokumen Pendaftaran - ${code}`;
      payload.reason = reason;
      payload.revision_url = `${frontendUrl}/pendaftaran-penerbit/perbaikan?token=${revisionToken}`;
      payload.revision_documents = documentsToRevise.map(type => REVISION_DOCUMENT_LABELS[type] || type);
      payload.message = [
        `Halo ${name},`,
        '',
        'Pendaftaran akun penerbit Anda memerlukan perbaikan.',
        `Nomor pendaftaran: ${code}`,
        `Catatan petugas: ${reason || 'Silakan periksa kembali data pendaftaran.'}`,
        payload.revision_documents.length
          ? `Berkas yang perlu diperbaiki:\n- ${payload.revision_documents.join('\n- ')}`
          : 'Berkas tertentu tidak ditandai. Perbaiki data identitas atau kontak sesuai catatan petugas.',
        '',
        `Buka tautan aman ini untuk memperbaiki pendaftaran: ${payload.revision_url}`,
        'Tautan berlaku selama 14 hari dan hanya dapat digunakan satu kali.',
        '',
        'Simpan nomor pendaftaran ini untuk mengecek status permohonan Anda.',
      ].join('\n');
      break;

    case 'PUBLISHER_REGISTRATION_APPROVED':
      subject = `[LPMQ] Pendaftaran Akun Penerbit Disetujui - ${code}`;
      payload.login_url = `${frontendUrl}/login`;
      payload.message = `Selamat! Pendaftaran akun penerbit untuk ${name} telah disetujui. Akun Anda kini aktif dan dapat digunakan untuk masuk ke Sistem Layanan Pentashihan Mushaf Al-Qur'an.`;
      break;

    case 'PUBLISHER_REGISTRATION_REJECTED':
      subject = `[LPMQ] Pemberitahuan Penolakan Pendaftaran Penerbit - ${code}`;
      payload.reason = reason;
      payload.message = `Mohon maaf, permohonan pendaftaran akun penerbit untuk ${name} tidak dapat disetujui dengan alasan: ${reason}. Anda dapat mengajukan permohonan baru setelah melengkapi persyaratan yang sesuai.`;
      break;

    default:
      return { email_status: 'SKIPPED' };
  }

  try {
    // Tautan perbaikan adalah kunci akses: hanya dicetak di lingkungan yang emailnya tidak benar-benar terkirim.
    if (ENV.MAIL_DRIVER !== 'smtp') console.log(`[NOTIFIKASI LOKAL/DEV] ${event}: Penerbit=${name}, Email=${email}, Kode=${code}${revisionToken ? `, Token=${revisionToken}, Tautan=${payload.revision_url}` : ''}`);
    const result = await emailProvider.sendEmail({
      to: email,
      toName: name,
      subject,
      template,
      payload,
    });
    return {
      email_status: ENV.MAIL_DRIVER === 'smtp' && result?.success ? 'SENT' : 'SIMULATED',
    };
  } catch (err) {
    console.error(`Peringatan: Gagal mengirim email ${event} ke ${email}:`, err.message);
    return { email_status: 'FAILED' };
  }
}

// ---------------------------------------------------------------------------
// 1. PENDAFTARAN PUBLIK
// ---------------------------------------------------------------------------

export async function registerPublisher(body, files = {}, req = null) {
  // 1. Validasi skema isian formulir teks
  const validated = createPublisherRegistrationSchema.body.parse(body);

  // 2. Validasi dokumen persyaratan per jenis penerbit
  validateRequiredDocuments(validated.jenis_penerbit, files);

  // 3. Periksa keunikan email di antara akun User aktif dan pendaftaran aktif
  const existingUser = await prisma.user.findFirst({
    where: { email: validated.email },
  });
  if (existingUser) {
    const err = new Error('Alamat email sudah terdaftar di sistem. Gunakan alamat email lain atau masuk ke akun Anda.');
    err.statusCode = 409;
    err.code = 'DUPLICATE_ACTIVE_REGISTRATION';
    throw err;
  }

  // 4. Periksa keunikan NPWP & NIB di antara pendaftaran aktif (bukan DITOLAK)
  const existingActiveNpwp = await prisma.publisherRegistration.findFirst({
    where: { active_npwp: validated.npwp.trim() },
  });
  if (existingActiveNpwp) {
    const err = new Error('Nomor NPWP sudah terdaftar pada permohonan pendaftaran aktif lain. Satu badan hukum hanya dapat memiliki satu permohonan aktif.');
    err.statusCode = 409;
    err.code = 'DUPLICATE_ACTIVE_REGISTRATION';
    throw err;
  }

  if (validated.nib && validated.nib.trim()) {
    const existingActiveNib = await prisma.publisherRegistration.findFirst({
      where: { active_nib: validated.nib.trim() },
    });
    if (existingActiveNib) {
      const err = new Error('Nomor NIB sudah terdaftar pada permohonan pendaftaran aktif lain.');
      err.statusCode = 409;
      err.code = 'DUPLICATE_ACTIVE_REGISTRATION';
      throw err;
    }
  }

  // 5. Simpan dan periksa keamanan seluruh dokumen yang diunggah
  const processedDocs = [];
  const docMapping = [
    { field: 'dokumen_surat_pendaftaran', type: 'SURAT_PENDAFTARAN', label: 'Surat Permohonan Pendaftaran' },
    { field: 'dokumen_akta_notaris', type: 'AKTA_NOTARIS', label: 'Akta Notaris & SK Kemenkumham' },
    { field: 'dokumen_profil', type: 'PROFIL', label: 'Profil Instansi / Lembaga' },
    { field: 'dokumen_npwp', type: 'NPWP', label: 'NPWP Badan Hukum' },
    { field: 'dokumen_nib', type: 'NIB', label: 'Nomor Induk Berusaha (NIB)' },
    { field: 'dokumen_ktp', type: 'KTP_PENANGGUNG_JAWAB', label: 'KTP Pimpinan / Penanggung Jawab' },
  ];

  for (const item of docMapping) {
    const raw = files[item.field];
    const file = Array.isArray(raw) ? raw[0] : raw;
    if (file && file.buffer) {
      const savedDoc = await saveSecurePublisherDocument(
        file.buffer,
        file.originalname,
        item.type
      );
      processedDocs.push({
        document_type: item.type,
        ...savedDoc,
      });
    }
  }

  // 6. Buat kode pendaftaran unik
  let registrationCode;
  while (!registrationCode) {
    const candidate = generateRegistrationCode();
    const exists = await prisma.publisherRegistration.findUnique({
      where: { registration_code: candidate },
    });
    if (!exists) registrationCode = candidate;
  }

  const activeIdentifiers = computeActiveIdentifiers('DIAJUKAN', validated.npwp, validated.nib);
  const passwordHash = validated.password ? await bcrypt.hash(validated.password, 10) : null;

  // 7. Simpan akun User (status INACTIVE) dan data pendaftaran dalam transaksi
  const result = await prisma.$transaction(async tx => {
    // Cari role PENERBIT
    const penerbitRole = await tx.role.findFirst({ where: { code: 'PENERBIT' } });

    // Buat User akun sementara
    const user = await tx.user.create({
      data: {
        name: validated.nama_penanggung_jawab,
        email: validated.email,
        password_hash: passwordHash,
        status: 'INACTIVE', // Akun tidak dapat login sebelum pendaftaran DISETUJUI
        roles: penerbitRole ? { create: { role_id: penerbitRole.id } } : undefined,
      },
    });

    // Buat PublisherRegistration
    const registration = await tx.publisherRegistration.create({
      data: {
        registration_code: registrationCode,
        publisher_type: validated.jenis_penerbit,
        name: validated.nama_penerbit,
        address: validated.alamat_lengkap,
        latitude: validated.latitude ?? null,
        longitude: validated.longitude ?? null,
        pic_name: validated.nama_penanggung_jawab,
        pic_phone: validated.telepon_penanggung_jawab,
        email: validated.email,
        npwp: validated.npwp.trim(),
        nib: validated.nib ? validated.nib.trim() : null,
        active_npwp: activeIdentifiers.active_npwp,
        active_nib: activeIdentifiers.active_nib,
        status: 'DIAJUKAN',
        user_id: user.id,
        documents: {
          create: processedDocs.map(d => ({
            document_type: d.document_type,
            storage_path: d.storage_path,
            original_filename: d.original_filename,
            file_size: d.file_size,
            file_hash: d.file_hash,
            mime_type: d.mime_type,
            has_links: d.has_links,
            detected_links: d.detected_links || [],
          })),
        },
      },
    });

    // Bukti persetujuan syarat dan kebijakan privasi. Tanpa aktor: akun dengan jejak audit tidak dapat dihapus permanen.
    if (validated.versi_kebijakan) {
      await audit(tx, { id: null }, CONSENT_ACTION, 'PublisherRegistration', registration.id, { version: validated.versi_kebijakan }, req);
    }

    return registration;
  });

  // 8. Kirim email notifikasi tanpa ditunggu: SMTP lambat (timeout 3×15 dtk) membuat proxy memutus
  // koneksi sehingga pendaftar melihat galat jaringan padahal datanya sudah tersimpan.
  // Fungsi ini sudah menangkap galatnya sendiri.
  void sendPublisherRegistrationEmail('PUBLISHER_REGISTRATION_SUBMITTED', {
    email: validated.email,
    name: validated.nama_penerbit,
    code: registrationCode,
  });

  return {
    kode_pendaftaran: result.registration_code,
    nama_penerbit: result.name,
    email: result.email,
    status: result.status,
    created_at: result.created_at,
    sla: await computeAccountSla(prisma, result),
  };
}

// ---------------------------------------------------------------------------
// 2. CEK STATUS PUBLIK
// ---------------------------------------------------------------------------

function buildRegistrationTimeline(status, createdAt, updatedAt) {
  const isApproved = status === 'DISETUJUI';
  const isRevision = status === 'PERLU_PERBAIKAN';
  const isRejected = status === 'DITOLAK';
  const isSubmitted = status === 'DIAJUKAN';

  return [
    {
      step: 1,
      title: 'Pendaftaran Berkas',
      description: 'Permohonan pendaftaran akun penerbit dan dokumen kelengkapan berhasil diajukan.',
      status: 'COMPLETED',
      timestamp: createdAt,
    },
    {
      step: 2,
      title: 'Verifikasi Administrasi & Legalitas',
      description: isSubmitted
        ? 'Dokumen persyaratan sedang dalam antrean verifikasi petugas internal LPMQ.'
        : 'Verifikasi berkas persyaratan telah selesai diperiksa oleh petugas.',
      status: isSubmitted ? 'IN_PROGRESS' : 'COMPLETED',
      timestamp: isSubmitted ? null : updatedAt,
    },
    {
      step: 3,
      title: isApproved
        ? 'Pendaftaran Disetujui'
        : isRevision
        ? 'Perlu Perbaikan Dokumen'
        : isRejected
        ? 'Permohonan Ditolak'
        : 'Penetapan Keputusan',
      description: isApproved
        ? 'Akun penerbit resmi aktif dan sertifikat tanda terdaftar diterbitkan.'
        : isRevision
        ? 'Terdapat berkas yang memerlukan revisi sesuai catatan petugas.'
        : isRejected
        ? 'Permohonan pendaftaran tidak memenuhi kriteria dan ditolak.'
        : 'Menunggu penetapan persetujuan dan penerbitan akun resmi.',
      status: isApproved ? 'COMPLETED' : isRevision ? 'WARNING' : isRejected ? 'FAILED' : 'PENDING',
      timestamp: isSubmitted ? null : updatedAt,
    },
  ];
}

export async function checkPublisherRegistrationStatus(queryInput) {
  if (!queryInput || typeof queryInput !== 'string') {
    const err = new Error('Kode pendaftaran atau email wajib disertakan.');
    err.statusCode = 400;
    throw err;
  }

  const query = queryInput.trim();
  const isEmail = query.includes('@');

  if (isEmail) {
    const normalizedEmail = query.toLowerCase();
    // Respons SELALU generik untuk mencegah enumerasi email (P0 Security Fix).
    // Data sensitif (kode pendaftaran, status, alasan) HANYA dikirim ke email pemilik.
    const GENERIC_RESPONSE = {
      is_email_search: true,
      message: 'Jika email terdaftar, informasi status pendaftaran dan kode akses telah dikirimkan ke email tersebut.',
    };

    const regs = await prisma.publisherRegistration.findMany({
      where: { email: normalizedEmail },
      orderBy: { created_at: 'desc' },
      select: {
        id: true,
        registration_code: true,
        name: true,
        status: true,
        reason: true,
        created_at: true,
        updated_at: true,
      },
    });

    if (regs.length === 0) {
      return GENERIC_RESPONSE;
    }

    // Kirim ringkasan status ke email pemilik via Outbox — data TIDAK dikembalikan ke HTTP response.
    for (const reg of regs) {
      const statusLabel = STATUS_LABELS[reg.status] || reg.status;
      try {
        await sendOutboxEmail(prisma, {
          registrationId: reg.id,
          documentId: null,
          idempotencyKey: `pub_status_email_${reg.id}_${Math.floor(Date.now() / 60000)}`,
          recipientEmail: normalizedEmail,
          recipientName: reg.name,
          subject: `Status Pendaftaran Akun Penerbit - ${reg.registration_code}`,
          template: 'PUBLISHER_STATUS_INFO',
          payload: {
            registration_code: reg.registration_code,
            status: reg.status,
            status_label: statusLabel,
            reason: ['PERLU_PERBAIKAN', 'DITOLAK'].includes(reg.status) ? reg.reason : undefined,
          },
        });
      } catch (emailErr) {
        console.warn(`[StatusCheck] Gagal kirim email outbox status untuk ${reg.registration_code}:`, emailErr.message);
      }
    }
    console.info(`[StatusCheck] Email status dikirim via outbox ke ${normalizedEmail.replace(/(.)[^@]*(@.*)/, '$1***$2')} (${regs.length} pendaftaran)`);

    return GENERIC_RESPONSE;
  }

  // Pencarian dengan kode pendaftaran resmi
  const reg = await prisma.publisherRegistration.findUnique({
    where: { registration_code: query.toUpperCase() },
    select: {
      id: true,
      registration_code: true,
      status: true,
      reason: true,
      version: true,
      decided_at: true,
      created_at: true,
      updated_at: true,
    },
  });

  if (!reg) {
    const err = new Error('Kode pendaftaran tidak ditemukan. Pastikan Anda memasukkan kode dengan benar sesuai email konfirmasi.');
    err.statusCode = 404;
    err.code = 'REGISTRATION_NOT_FOUND';
    throw err;
  }

  const responseData = {
    kode_pendaftaran: reg.registration_code,
    status: reg.status,
    status_label: STATUS_LABELS[reg.status] || reg.status,
    alasan: ['PERLU_PERBAIKAN', 'DITOLAK'].includes(reg.status) ? reg.reason : null,
    tanggal_pengajuan: reg.created_at,
    tanggal_pembaruan: reg.updated_at,
    timeline: buildRegistrationTimeline(reg.status, reg.created_at, reg.updated_at),
    sla: await computeAccountSla(prisma, reg),
  };

  if (reg.status === 'PERLU_PERBAIKAN') {
    responseData.instruksi = 'Silakan periksa kotak masuk email terdaftar Anda untuk mengakses tautan perbaikan dokumen.';
  }

  return responseData;
}

// ---------------------------------------------------------------------------
// 3. PERBAIKAN LEWAT TAUTAN SEKALI PAKAI
// ---------------------------------------------------------------------------

export async function getPublisherRegistrationRevision(rawToken) {
  if (!rawToken || typeof rawToken !== 'string') {
    const err = new Error('Token perbaikan tidak valid.');
    err.statusCode = 400;
    err.code = 'TOKEN_INVALID_OR_EXPIRED';
    throw err;
  }

  const trimmed = rawToken.trim();
  // Kode pendaftaran tidak kedaluwarsa dan sering dibagikan, jadi data kontak tidak ikut ditampilkan pada mode ini.
  const byCode = trimmed.toUpperCase().startsWith('REG-PUB-');
  let reg = null;

  if (byCode) {
    reg = await prisma.publisherRegistration.findUnique({
      where: { registration_code: trimmed.toUpperCase() },
      include: {
        documents: {
          where: { is_replaced: false },
          orderBy: { created_at: 'desc' },
        },
      },
    });

    if (!reg) {
      const err = new Error('Kode pendaftaran perbaikan tidak ditemukan.');
      err.statusCode = 404;
      err.code = 'REGISTRATION_NOT_FOUND';
      throw err;
    }
  } else {
    const tokenHash = crypto.createHash('sha256').update(trimmed).digest('hex');
    const tokenRecord = await prisma.publisherRevisionToken.findUnique({
      where: { token_hash: tokenHash },
      include: {
        registration: {
          include: {
            documents: {
              where: { is_replaced: false },
              orderBy: { created_at: 'desc' },
            },
          },
        },
      },
    });

    if (!tokenRecord || tokenRecord.used_at || tokenRecord.expires_at < new Date()) {
      const err = new Error('Tautan perbaikan sudah tidak berlaku atau pernah digunakan. Hubungi Sekretariat LPMQ jika Anda memerlukan bantuan.');
      err.statusCode = 410;
      err.code = 'TOKEN_INVALID_OR_EXPIRED';
      throw err;
    }

    reg = tokenRecord.registration;
  }

  if (reg.status !== 'PERLU_PERBAIKAN') {
    const err = new Error('Permohonan pendaftaran ini tidak sedang dalam status perlu perbaikan.');
    err.statusCode = 400;
    err.code = 'REGISTRATION_NOT_IN_REVISION';
    throw err;
  }

  return {
    kode_pendaftaran: reg.registration_code,
    nama_penerbit: reg.name,
    jenis_penerbit: reg.publisher_type,
    kontak_disembunyikan: byCode,
    alamat_lengkap: byCode ? '' : reg.address,
    nama_penanggung_jawab: byCode ? '' : reg.pic_name,
    telepon_penanggung_jawab: byCode ? '' : reg.pic_phone,
    email: byCode ? reg.email.replace(/(.)[^@]*(@.*)/, '$1***$2') : reg.email,
    alasan_perbaikan: reg.reason,
    dokumen_perlu_diperbaiki: Array.isArray(reg.documents_to_revise) ? reg.documents_to_revise : null,
    dokumen_terunggah: reg.documents.map(d => ({
      id: d.id,
      tipe: d.document_type,
      nama_file: d.original_filename,
      ukuran_bytes: d.file_size,
      status: Array.isArray(reg.documents_to_revise)
        ? (reg.documents_to_revise.includes(d.document_type) ? 'PERLU_DIGANTI' : 'TIDAK_PERLU_DIGANTI')
        : 'CEK_CATATAN',
    })),
  };
}

export async function submitPublisherRegistrationRevision(rawToken, body = {}, files = {}) {
  // divalidasi sebelum berkas diproses, agar titik yang tidak valid tidak menyisakan unggahan setengah jalan
  const coordinates = coordinatesSchema.parse(body);
  const identity = revisionIdentitySchema.parse(body);
  if (!rawToken || typeof rawToken !== 'string') {
    const err = new Error('Token perbaikan tidak valid.');
    err.statusCode = 400;
    err.code = 'TOKEN_INVALID_OR_EXPIRED';
    throw err;
  }

  const trimmed = rawToken.trim();
  let reg = null;
  let tokenRecord = null;

  if (trimmed.toUpperCase().startsWith('REG-PUB-')) {
    // Mode fallback kode pendaftaran
    reg = await prisma.publisherRegistration.findUnique({
      where: { registration_code: trimmed.toUpperCase() },
    });

    if (!reg) {
      const err = new Error('Kode pendaftaran perbaikan tidak ditemukan.');
      err.statusCode = 404;
      err.code = 'REGISTRATION_NOT_FOUND';
      throw err;
    }
  } else {
    const tokenHash = crypto.createHash('sha256').update(trimmed).digest('hex');
    tokenRecord = await prisma.publisherRevisionToken.findUnique({
      where: { token_hash: tokenHash },
      include: { registration: true },
    });

    if (!tokenRecord || tokenRecord.used_at || tokenRecord.expires_at < new Date()) {
      const err = new Error('Tautan perbaikan sudah tidak berlaku atau pernah digunakan. Hubungi Sekretariat LPMQ jika Anda memerlukan bantuan.');
      err.statusCode = 410;
      err.code = 'TOKEN_INVALID_OR_EXPIRED';
      throw err;
    }

    reg = tokenRecord.registration;
  }

  if (reg.status !== 'PERLU_PERBAIKAN') {
    const err = new Error('Permohonan pendaftaran ini tidak sedang dalam status perlu perbaikan.');
    err.statusCode = 400;
    err.code = 'REGISTRATION_NOT_IN_REVISION';
    throw err;
  }

  // Simpan berkas-berkas pengganti jika diunggah
  const newProcessedDocs = [];
  const docMapping = [
    { field: 'dokumen_surat_pendaftaran', type: 'SURAT_PENDAFTARAN' },
    { field: 'dokumen_akta_notaris', type: 'AKTA_NOTARIS' },
    { field: 'dokumen_profil', type: 'PROFIL' },
    { field: 'dokumen_npwp', type: 'NPWP' },
    { field: 'dokumen_nib', type: 'NIB' },
    { field: 'dokumen_ktp', type: 'KTP_PENANGGUNG_JAWAB' },
  ];

  const documentTypesToRevise = Array.isArray(reg.documents_to_revise)
    ? reg.documents_to_revise
    : null;
  const getUploadedFile = (field) => {
    const raw = files[field];
    return Array.isArray(raw) ? raw[0] : raw;
  };

  if (documentTypesToRevise) {
    const missingTypes = documentTypesToRevise.filter((type) => {
      const mapping = docMapping.find((item) => item.type === type);
      const file = mapping ? getUploadedFile(mapping.field) : null;
      return !file?.buffer;
    });
    if (missingTypes.length) {
      const missingLabels = missingTypes.map((type) => REVISION_DOCUMENT_LABELS[type] || type);
      const err = new Error(`Unggah semua dokumen yang ditandai perlu revisi: ${missingLabels.join(', ')}.`);
      err.statusCode = 400;
      err.code = 'REVISION_DOCUMENT_REQUIRED';
      throw err;
    }

    const unexpectedTypes = docMapping
      .filter((item) => getUploadedFile(item.field)?.buffer && !documentTypesToRevise.includes(item.type))
      .map((item) => REVISION_DOCUMENT_LABELS[item.type]);
    if (unexpectedTypes.length) {
      const err = new Error(`Berkas ${unexpectedTypes.join(', ')} tidak ditandai untuk direvisi.`);
      err.statusCode = 400;
      err.code = 'REVISION_DOCUMENT_NOT_REQUESTED';
      throw err;
    }
  }

  for (const item of docMapping) {
    const file = getUploadedFile(item.field);
    if (file && file.buffer) {
      const savedDoc = await saveSecurePublisherDocument(
        file.buffer,
        file.originalname,
        item.type
      );
      newProcessedDocs.push({
        document_type: item.type,
        ...savedDoc,
      });
    }
  }

  const updatedReg = await prisma.$transaction(async tx => {
    // 1. Hanguskan token perbaikan jika ada atau seluruh token aktif pendaftaran ini
    if (tokenRecord) {
      await tx.publisherRevisionToken.update({
        where: { id: tokenRecord.id },
        data: { used_at: new Date() },
      });
    } else {
      await tx.publisherRevisionToken.updateMany({
        where: { registration_id: reg.id, used_at: null },
        data: { used_at: new Date() },
      });
    }

    // 2. Tandai dokumen lama yang diperbarui dengan is_replaced = true
    for (const newDoc of newProcessedDocs) {
      await tx.publisherRegistrationDocument.updateMany({
        where: {
          registration_id: reg.id,
          document_type: newDoc.document_type,
          is_replaced: false,
        },
        data: { is_replaced: true },
      });

      // Tambahkan dokumen baru
      await tx.publisherRegistrationDocument.create({
        data: {
          registration_id: reg.id,
          document_type: newDoc.document_type,
          storage_path: newDoc.storage_path,
          original_filename: newDoc.original_filename,
          file_size: newDoc.file_size,
          file_hash: newDoc.file_hash,
          mime_type: newDoc.mime_type,
          has_links: newDoc.has_links,
          detected_links: newDoc.detected_links || [],
          is_replaced: false,
        },
      });
    }

    // 3. Perbarui field teks jika disediakan
    const updateData = {
      status: 'DIAJUKAN',
      version: { increment: 1 },
      documents_to_revise: [],
    };
    if (identity.nama_penerbit) updateData.name = identity.nama_penerbit;
    if (identity.alamat_lengkap) updateData.address = identity.alamat_lengkap;
    if (coordinates.latitude !== undefined) Object.assign(updateData, coordinates);
    if (identity.nama_penanggung_jawab) updateData.pic_name = identity.nama_penanggung_jawab;
    if (identity.telepon_penanggung_jawab) updateData.pic_phone = identity.telepon_penanggung_jawab;

    const updated = await tx.publisherRegistration.update({
      where: { id: reg.id },
      data: updateData,
    });
    // Titik mulai putaran SLA verifikasi akun berikutnya (pengaju publik, tanpa aktor).
    await tx.auditLog.create({ data: {
      actor_id: null, action: 'SUBMIT_PUBLISHER_REVISION', subject_type: 'PublisherRegistration', subject_id: reg.id,
      after_json: { version: updated.version },
    } });
    return updated;
  });

  return {
    kode_pendaftaran: updatedReg.registration_code,
    status: updatedReg.status,
    updated_at: updatedReg.updated_at,
  };
}

// ---------------------------------------------------------------------------
// 4. ADMIN: DAFTAR, DETAIL, UNDUH DOKUMEN, & KEPUTUSAN
// ---------------------------------------------------------------------------

export async function listAdminPublisherRegistrations({ page = 1, limit = 10, status, search }) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));
  const skip = (p - 1) * l;
  const where = buildAdminPublisherRegistrationWhere({ status, search });

  const [totalRecords, records] = await Promise.all([
    prisma.publisherRegistration.count({ where }),
    prisma.publisherRegistration.findMany({
      where,
      skip,
      take: l,
      orderBy: { created_at: 'desc' },
      include: {
        documents: {
          select: { has_links: true },
        },
      },
    }),
  ]);

  const totalPages = Math.ceil(totalRecords / l);

  const formatted = await Promise.all(records.map(async r => ({
    id: r.id,
    kode_pendaftaran: r.registration_code,
    nama_penerbit: r.name,
    jenis_penerbit: r.publisher_type,
    email: r.email,
    status: r.status,
    tautan_terdeteksi: r.documents.some(d => d.has_links),
    versi: r.version,
    created_at: r.created_at,
    sla: await computeAccountSla(prisma, r),
  })));

  return {
    data: formatted,
    pagination: {
      page: p,
      limit: l,
      total_records: totalRecords,
      total_pages: totalPages,
    },
  };
}

export async function getAdminPublisherRegistrationDetail(id) {
  const reg = await prisma.publisherRegistration.findUnique({
    where: { id },
    include: {
      decided_by: {
        select: { id: true, name: true, email: true },
      },
      documents: {
        where: { is_replaced: false },
        orderBy: { created_at: 'asc' },
      },
      revision_tokens: {
        orderBy: { created_at: 'desc' },
        take: 1,
      },
    },
  });

  if (!reg) {
    fail(404, 'Data pendaftaran penerbit tidak ditemukan.');
  }

  const latestRevisionToken = reg.revision_tokens?.[0] || null;
  const consent = await prisma.auditLog.findFirst({
    where: { subject_type: 'PublisherRegistration', subject_id: reg.id, action: CONSENT_ACTION },
  });

  return {
    id: reg.id,
    persetujuan_kebijakan: consent ? { versi: consent.after_json.version, waktu: consent.created_at } : null,
    kode_pendaftaran: reg.registration_code,
    nama_penerbit: reg.name,
    jenis_penerbit: reg.publisher_type,
    alamat_lengkap: reg.address,
    nama_penanggung_jawab: reg.pic_name,
    telepon_penanggung_jawab: reg.pic_phone,
    email: reg.email,
    npwp: reg.npwp,
    nib: reg.nib,
    status: reg.status,
    alasan: reg.reason,
    dokumen_perlu_diperbaiki: Array.isArray(reg.documents_to_revise)
      ? reg.documents_to_revise
      : null,
    versi: reg.version,
    revision_token_info: latestRevisionToken
      ? {
          expires_at: latestRevisionToken.expires_at,
          used_at: latestRevisionToken.used_at,
          is_active: !latestRevisionToken.used_at && latestRevisionToken.expires_at > new Date(),
        }
      : null,
    dokumen: reg.documents.map(d => ({
      id: d.id,
      tipe: d.document_type,
      nama_asli: d.original_filename,
      ukuran_bytes: d.file_size,
      mime_type: d.mime_type,
      tautan_terdeteksi: d.has_links,
      daftar_tautan: Array.isArray(d.detected_links) ? d.detected_links : [],
      created_at: d.created_at,
    })),
    created_at: reg.created_at,
    decided_at: reg.decided_at,
    sla: await computeAccountSla(prisma, reg),
    decided_by: reg.decided_by ? reg.decided_by.name : null,
  };
}

export async function getAdminPublisherRegistrationDocument(id, documentId, currentUser, req) {
  const doc = await prisma.publisherRegistrationDocument.findFirst({
    where: {
      id: documentId,
      registration_id: id,
    },
  });

  if (!doc) {
    fail(404, 'Dokumen pendaftaran tidak ditemukan.');
  }

  // Jika dokumen bertipe KTP, catat akses sensitif di audit log
  if (doc.document_type === 'KTP_PENANGGUNG_JAWAB') {
    await audit(
      prisma,
      currentUser,
      'VIEW_SENSITIVE_KTP',
      'PublisherRegistrationDocument',
      doc.id,
      { registration_id: id, document_type: doc.document_type },
      req
    );
  }

  const { content } = await readSecurePublisherDocument(doc.storage_path);
  return {
    content,
    filename: doc.original_filename,
    mime_type: doc.mime_type,
  };
}

export async function decidePublisherRegistration(id, {
  keputusan,
  alasan,
  dokumen_perlu_diperbaiki = [],
  versi,
}, currentUser, req) {
  const reg = await prisma.publisherRegistration.findUnique({
    where: { id },
    include: {
      documents: {
        where: { is_replaced: false },
        select: { document_type: true },
      },
    },
  });

  if (!reg) {
    fail(404, 'Data pendaftaran penerbit tidak ditemukan.');
  }

  // Konkurensi Optimistik
  if (reg.version !== versi) {
    const err = new Error('Data pendaftaran telah diperbarui oleh petugas lain. Muat ulang halaman untuk melihat status terbaru.');
    err.statusCode = 409;
    err.code = 'VERSION_CONFLICT';
    throw err;
  }

  // DISETUJUI & DITOLAK final (NPWP/NIB yang ditolak sudah dibebaskan); PERLU_PERBAIKAN menunggu kiriman ulang penerbit.
  if (reg.status !== 'DIAJUKAN') {
    const label = { PERLU_PERBAIKAN: 'Perlu Perbaikan', DISETUJUI: 'Disetujui', DITOLAK: 'Ditolak' }[reg.status] || reg.status;
    fail(409, `Pendaftaran berstatus "${label}" sehingga putusan tidak dapat diambil. Putusan hanya untuk pendaftaran yang menunggu verifikasi.`);
  }

  let revisionTokenRaw = null;

  const result = await prisma.$transaction(async tx => {
    let newStatus;
    const updateData = {
      decided_at: new Date(),
      decided_by_id: currentUser.id,
      version: { increment: 1 },
    };

    if (keputusan === 'SETUJUI') {
      newStatus = 'DISETUJUI';
      updateData.status = newStatus;
      updateData.reason = null;
      updateData.documents_to_revise = [];

      // 1. Aktifkan akun User
      if (reg.user_id) {
        await tx.user.update({
          where: { id: reg.user_id },
          data: { status: 'ACTIVE' },
        });

        // 2. Tentukan Nomor Induk Penerbit (NIP) resmi (U-06)
        const nipNumber = reg.nomor_induk_penerbit || await getNextDocumentNumber(tx, 'SERTIFIKAT_PENERBIT', new Date());
        updateData.nomor_induk_penerbit = nipNumber;

        // 3. Buat atau sinkronkan profil Publisher dari data pendaftaran yang disetujui.
        // Upsert juga memulihkan kasus lama ketika profil terlanjur dibuat lewat
        // Identitas & Akses sebelum permohonan ini disetujui.
        const publisherData = {
          ...publisherProfileOf(reg),
          verification_status: 'VERIFIED',
          latitude: reg.latitude,
          longitude: reg.longitude,
          nomor_induk_penerbit: nipNumber,
        };
        const pub = await tx.publisher.upsert({
          where: { user_id: reg.user_id },
          update: publisherData,
          create: { user_id: reg.user_id, ...publisherData },
        });

        updateData.publisher_id = pub.id;
      }
    } else if (keputusan === 'PERLU_PERBAIKAN') {
      const availableTypes = new Set(reg.documents.map((doc) => doc.document_type));
      const selectedTypes = [...new Set(dokumen_perlu_diperbaiki)];
      const invalidTypes = selectedTypes.filter((type) => !availableTypes.has(type));
      if (invalidTypes.length) {
        const err = new Error('Dokumen yang dipilih untuk revisi tidak ditemukan pada pendaftaran ini.');
        err.statusCode = 400;
        err.code = 'REVISION_DOCUMENT_NOT_FOUND';
        throw err;
      }

      newStatus = 'PERLU_PERBAIKAN';
      updateData.status = newStatus;
      updateData.reason = alasan;
      updateData.documents_to_revise = selectedTypes;

      // Buat token perbaikan sekali pakai (14 hari masa berlaku)
      revisionTokenRaw = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto.createHash('sha256').update(revisionTokenRaw).digest('hex');
      const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

      await tx.publisherRevisionToken.create({
        data: {
          registration_id: reg.id,
          token_hash: tokenHash,
          expires_at: expiresAt,
        },
      });
    } else if (keputusan === 'TOLAK') {
      newStatus = 'DITOLAK';
      updateData.status = newStatus;
      updateData.reason = alasan;
      updateData.documents_to_revise = [];
      // Bebaskan kolom pembantu NPWP & NIB agar dapat didaftarkan kembali di masa depan
      updateData.active_npwp = null;
      updateData.active_nib = null;
    }

    const updated = await tx.publisherRegistration.update({
      where: { id: reg.id },
      data: updateData,
    });

    await audit(
      tx,
      currentUser,
      'DECIDE_PUBLISHER_REGISTRATION',
      'PublisherRegistration',
      id,
      {
        keputusan,
        alasan,
        dokumen_perlu_diperbaiki: keputusan === 'PERLU_PERBAIKAN' ? updateData.documents_to_revise : [],
        previous_status: reg.status,
        new_status: newStatus,
      },
      req
    );

    return updated;
  });

  // Kirim email notifikasi
  const emailEventMap = {
    SETUJUI: 'PUBLISHER_REGISTRATION_APPROVED',
    PERLU_PERBAIKAN: 'PUBLISHER_REGISTRATION_NEEDS_REVISION',
    TOLAK: 'PUBLISHER_REGISTRATION_REJECTED',
  };

  const emailDelivery = await sendPublisherRegistrationEmail(emailEventMap[keputusan], {
    email: reg.email,
    name: reg.name,
    code: reg.registration_code,
    reason: alasan,
    revisionToken: revisionTokenRaw,
    documentsToRevise: keputusan === 'PERLU_PERBAIKAN' ? dokumen_perlu_diperbaiki : [],
  });

  const frontendUrl = (ENV.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');

  return {
    id: result.id,
    kode_pendaftaran: result.registration_code,
    status: result.status,
    versi: result.version,
    decided_at: result.decided_at,
    revision_token: revisionTokenRaw,
    revision_url: revisionTokenRaw ? `${frontendUrl}/pendaftaran-penerbit/perbaikan?token=${revisionTokenRaw}` : null,
    email_status: emailDelivery.email_status,
    email_recipient: reg.email,
  };
}

/**
 * Menerbitkan ulang (regenerate) token perbaikan pendaftaran penerbit oleh admin
 * @param {string} id ID pendaftaran penerbit
 * @param {object} currentUser Akun admin yang bertindak
 * @param {object} req Express request
 */
export async function resendPublisherRegistrationRevisionToken(id, currentUser, req) {
  const reg = await prisma.publisherRegistration.findUnique({
    where: { id },
  });

  if (!reg) {
    fail(404, 'Data pendaftaran penerbit tidak ditemukan.');
  }

  if (reg.status !== 'PERLU_PERBAIKAN') {
    const err = new Error('Penerbitan ulang token perbaikan hanya dapat dilakukan untuk permohonan yang berstatus Perlu Perbaikan.');
    err.statusCode = 400;
    throw err;
  }

  const frontendUrl = (ENV.PUBLIC_APP_URL || 'http://localhost:3000').replace(/\/$/, '');
  const revisionTokenRaw = crypto.randomBytes(32).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(revisionTokenRaw).digest('hex');
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);

  await prisma.$transaction(async tx => {
    // Hanguskan token aktif sebelumnya yang belum digunakan
    await tx.publisherRevisionToken.updateMany({
      where: {
        registration_id: reg.id,
        used_at: null,
      },
      data: {
        used_at: new Date(),
      },
    });

    // Buat entri token perbaikan baru dengan masa berlaku 14 hari
    await tx.publisherRevisionToken.create({
      data: {
        registration_id: reg.id,
        token_hash: tokenHash,
        expires_at: expiresAt,
      },
    });

    await audit(
      tx,
      currentUser,
      'RESEND_PUBLISHER_REVISION_TOKEN',
      'PublisherRegistration',
      id,
      { registration_code: reg.registration_code },
      req
    );
  });

  // Kirim email notifikasi perbaikan dengan token baru
  const emailDelivery = await sendPublisherRegistrationEmail('PUBLISHER_REGISTRATION_NEEDS_REVISION', {
    email: reg.email,
    name: reg.name,
    code: reg.registration_code,
    reason: reg.reason,
    revisionToken: revisionTokenRaw,
    documentsToRevise: Array.isArray(reg.documents_to_revise) ? reg.documents_to_revise : [],
  });

  return {
    id: reg.id,
    kode_pendaftaran: reg.registration_code,
    revision_token: revisionTokenRaw,
    revision_url: `${frontendUrl}/pendaftaran-penerbit/perbaikan?token=${revisionTokenRaw}`,
    expires_at: expiresAt,
    email_status: emailDelivery.email_status,
    email_recipient: reg.email,
  };
}

/**
 * Mengambil dan merender PDF Sertifikat Penerbit Al-Qur'an (U-06)
 * @param {string} idOrCode ID pendaftaran atau kode registrasi
 * @param {object|null} user User yang mengakses
 * @returns {Promise<{ filename: string, content: Buffer, mime_type: string }>}
 */
export async function getPublisherCertificatePdf(idOrCode, user = null) {
  let reg = await prisma.publisherRegistration.findUnique({
    where: { id: idOrCode },
    include: { publisher: true },
  });

  if (!reg) {
    reg = await prisma.publisherRegistration.findUnique({
      where: { registration_code: idOrCode },
      include: { publisher: true },
    });
    // Kode hasil migrasi berurutan dan mudah ditebak, sedangkan sertifikat memuat NPWP/NIB. Diperiksa dari data, bukan dari input,
    // karena MySQL menyamakan huruf besar dan kecil.
    if (reg?.registration_code.startsWith('REG-PUB-LAMA-')) reg = null;
  }

  if (!reg) {
    const error = new Error('Pendaftaran penerbit tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  if (reg.status !== 'DISETUJUI') {
    const error = new Error('Sertifikat Penerbit hanya dapat diunduh untuk pendaftaran yang berstatus DISETUJUI.');
    error.statusCode = 400;
    throw error;
  }

  const nipNumber = reg.nomor_induk_penerbit || reg.publisher?.nomor_induk_penerbit;
  if (!nipNumber) fail(409, 'Nomor Induk Penerbit belum diterbitkan, jadi sertifikat belum dapat dibuat. Hubungi Sekretariat LPMQ.');

  const pdfBytes = await renderPublisherCertificatePdf({
    id: reg.id,
    name: reg.name,
    address: reg.address,
    pic_phone: reg.pic_phone,
    email: reg.email,
    pic_name: reg.pic_name,
    npwp: reg.npwp,
    nib: reg.nib,
    nomor_induk_penerbit: nipNumber,
    decided_at: reg.decided_at || reg.updated_at,
  });

  const safeName = (reg.name || 'Penerbit').replace(/[^a-zA-Z0-9.-]/g, '_');
  return {
    filename: `Sertifikat-Penerbit-${safeName}.pdf`,
    content: Buffer.from(pdfBytes),
    mime_type: 'application/pdf',
  };
}

/**
 * Verifikasi keaslian sertifikat penerbit berdasarkan nomor_induk_penerbit
 * Digunakan oleh endpoint publik QR Code sertifikat penerbit
 * @param {string} nomorInduk - Format: 31.74.YY.MM.DD.SEQ (contoh: 31.74.26.10.19.001)
 * @returns {Promise<{ valid: boolean, status: 'SAH'|'TIDAK_TERDAFTAR'|'TIDAK_VALID', data?: object }>}
 */
// Halaman verifikasi publik tanpa login: NPWP/NIB tidak boleh tampil utuh.
export const maskIdentifier = (value) => {
  const v = String(value || '').trim();
  if (!v) return null;
  if (v.length <= 8) return '*'.repeat(v.length);
  return v.slice(0, 4) + '*'.repeat(v.length - 8) + v.slice(-4);
};

// Sertifikat hanya SAH bila pendaftaran disetujui dan akun penerbit masih aktif.
export const isCertificateActive = ({ registrationStatus, userStatus }) =>
  (registrationStatus === undefined || registrationStatus === 'DISETUJUI') && userStatus === 'ACTIVE';

// Peta persebaran landing page: hanya penerbit yang disetujui admin, akunnya aktif, dan punya titik kantor.
// Data yang keluar sebatas yang memang tercetak di sertifikat publik (nama & alamat), tanpa NPWP/NIB/kontak.
export const PUBLISHER_MAP_LIMIT = 2000; // shortcut: tanpa paginasi/klaster, ganti ke bounding-box query bila penerbit > ribuan
export async function listPublisherMapPoints() {
  const publishers = await prisma.publisher.findMany({
    where: {
      verification_status: 'VERIFIED',
      latitude: { not: null },
      longitude: { not: null },
      user: { status: 'ACTIVE' },
    },
    select: { id: true, legal_name: true, address: true, latitude: true, longitude: true },
    orderBy: { legal_name: 'asc' },
    take: PUBLISHER_MAP_LIMIT,
  });
  return publishers.map((publisher) => ({
    id: publisher.id,
    name: publisher.legal_name,
    address: publisher.address || '',
    latitude: publisher.latitude,
    longitude: publisher.longitude,
  }));
}

export async function verifyPublisherCertificate(nomorInduk) {
  // Validasi format dasar: harus ada segmen angka dipisahkan titik (minimal 4 segmen)
  const formatRegex = /^\d{2,}\.\d{2,}\.\d{2,}\.\d{2,}(\.\d{2,})*(\.\d{3,})?$/;
  const cleanNomor = (nomorInduk || '').trim();

  if (!cleanNomor || !formatRegex.test(cleanNomor)) {
    return { valid: false, status: 'TIDAK_VALID' };
  }

  // Cari di PublisherRegistration, lalu fallback ke tabel Publisher langsung.
  const reg = await prisma.publisherRegistration.findFirst({
    where: { nomor_induk_penerbit: cleanNomor },
    include: { publisher: { include: { user: { select: { status: true } } } }, user: { select: { status: true } } },
  });
  const publisher = reg?.publisher || (reg ? null : await prisma.publisher.findFirst({
    where: { nomor_induk_penerbit: cleanNomor },
    include: { user: { select: { status: true } } },
  }));
  if (!reg && !publisher) return { valid: false, status: 'TIDAK_TERDAFTAR' };

  const legalName = publisher?.legal_name || reg?.name || "Penerbit Al-Qur'an";
  const userStatus = reg?.user?.status ?? publisher?.user?.status ?? (reg?.user_id || publisher?.user_id ? null : 'ACTIVE');
  if (!isCertificateActive({ registrationStatus: reg?.status, userStatus })) {
    return { valid: false, status: 'TIDAK_AKTIF', data: { nomor_induk_penerbit: cleanNomor, legal_name: legalName } };
  }

  return {
    valid: true,
    status: 'SAH',
    data: {
      nomor_induk_penerbit: cleanNomor,
      legal_name: legalName,
      address: publisher?.address || reg?.address || '-',
      npwp: maskIdentifier(publisher?.npwp || reg?.npwp),
      nib: maskIdentifier(publisher?.nib || reg?.nib),
      decided_at: reg?.decided_at || reg?.updated_at || publisher?.created_at || null,
      signed_by: KEPALA_NAME,
      verification_status: 'VERIFIED',
    },
  };
}

// Surat, STT, dan tagihan membaca profil penerbit, sedangkan sertifikat membaca pendaftarannya.
const publisherProfileOf = ({ name, publisher_type, address, pic_phone, npwp, nib }) => ({
  legal_name: name,
  entity_type: publisher_type === 'PERUSAHAAN' ? 'PT' : publisher_type,
  address,
  phone: pic_phone,
  npwp,
  nib,
});

export async function adminEditPublisherRegistration(registrationId, data, user, req) {
  const existing = await prisma.publisherRegistration.findUnique({
    where: { id: registrationId },
  });

  if (!existing) {
    fail(404, 'Permohonan pendaftaran penerbit tidak ditemukan.');
  }

  const { reason, name, publisher_type, address, pic_name, pic_phone, email, npwp, nib } = data;

  const targetNpwp = npwp !== undefined ? npwp.trim() : existing.npwp;
  const targetNib = nib !== undefined ? (nib ? nib.trim() : null) : existing.nib;

  if (targetNpwp !== existing.npwp && existing.status !== 'DITOLAK') {
    const conflict = await prisma.publisherRegistration.findFirst({
      where: {
        active_npwp: targetNpwp,
        id: { not: registrationId },
      },
    });
    if (conflict) {
      fail(409, 'NPWP ini sudah digunakan oleh permohonan pendaftaran lain yang sedang aktif.');
    }
  }

  if (targetNib && targetNib !== existing.nib && existing.status !== 'DITOLAK') {
    const conflictNib = await prisma.publisherRegistration.findFirst({
      where: {
        active_nib: targetNib,
        id: { not: registrationId },
      },
    });
    if (conflictNib) {
      fail(409, 'NIB ini sudah digunakan oleh permohonan pendaftaran lain yang sedang aktif.');
    }
  }

  const activeIds = computeActiveIdentifiers(existing.status, targetNpwp, targetNib);

  const updateData = {
    version: { increment: 1 },
    active_npwp: activeIds.active_npwp,
    active_nib: activeIds.active_nib,
  };

  if (name !== undefined) updateData.name = name;
  if (publisher_type !== undefined) updateData.publisher_type = publisher_type;
  if (address !== undefined) updateData.address = address;
  if (pic_name !== undefined) updateData.pic_name = pic_name;
  if (pic_phone !== undefined) updateData.pic_phone = pic_phone;
  if (email !== undefined) updateData.email = email.toLowerCase();
  if (npwp !== undefined) updateData.npwp = targetNpwp;
  if (nib !== undefined) updateData.nib = targetNib;

  const changed = Object.fromEntries(Object.entries(updateData).filter(([key, value]) => value !== existing[key]));
  const updated = await prisma.$transaction(async (tx) => {
    // Email pendaftaran juga email login: diubah bersama agar penerbit tidak terkunci di alamat lama.
    if (existing.user_id && changed.email) {
      if (await tx.user.findUnique({ where: { email: changed.email }, select: { id: true } })) {
        fail(409, 'Alamat email ini sudah digunakan oleh akun lain.');
      }
      await tx.user.updateMany({ where: { id: existing.user_id, email: existing.email }, data: { email: changed.email } });
    }
    if (existing.user_id && changed.pic_name) {
      await tx.user.updateMany({ where: { id: existing.user_id, name: existing.pic_name }, data: { name: changed.pic_name } });
    }
    // Isian yang tidak berubah bernilai undefined, sehingga Prisma membiarkannya.
    if (existing.publisher_id) {
      await tx.publisher.update({ where: { id: existing.publisher_id }, data: publisherProfileOf(changed) });
    }
    return tx.publisherRegistration.update({ where: { id: registrationId }, data: updateData });
  });

  await audit(
    prisma,
    user,
    'ADMIN_EDIT_REGISTRATION',
    'PublisherRegistration',
    registrationId,
    { reason, before: existing, after: updated },
    req
  );

  return updated;
}
