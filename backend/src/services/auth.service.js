import crypto from 'crypto';
import { SESSION_IDLE_MINUTES } from '../config/session.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { logAudit } from './audit.service.js';
import { emailProvider, sendOutboxEmail } from './email-provider.service.js';
import { sendWhatsAppOtp } from './whatsapp-provider.service.js';
import { withPemaraf } from '../utils/pemaraf.js';
import { getPhoneSearchVariants } from '../utils/search.js';

const USER_AUTH_INCLUDE = {
  roles: { include: { role: true } },
  publisher: true,
  // Login only needs the review status. Selecting the full relation couples
  // authentication to every registration column and can block all roles
  // while an additive registration migration is still being applied.
  publisher_registration: { select: { registration_code: true, status: true, reason: true } },
};

async function issueAuthSession(user, req, auditAfterJson = undefined) {
  const { roles, isPemaraf, identityRoles } = withPemaraf(user.roles.map((r) => r.role.code));

  // Penghalang Login: Jika kredensial benar tetapi pendaftaran penerbit belum DISETUJUI
  if (user.publisher_registration && user.publisher_registration.status !== 'DISETUJUI') {
    const error = new Error('Akun penerbit Anda belum disetujui atau masih dalam proses verifikasi petugas. Silakan pantau status pendaftaran Anda secara mandiri atau hubungi Sekretariat LPMQ.');
    error.statusCode = 403;
    error.code = 'PUBLISHER_NOT_APPROVED';
    error.data = {
      status_pendaftaran: user.publisher_registration.status,
    };
    throw error;
  }

  // Penerbit hanya dapat masuk jika profilnya secara eksplisit berstatus VERIFIED.
  if (roles.includes('PENERBIT') && user.publisher?.verification_status !== 'VERIFIED') {
    const error = new Error('Akun penerbit Anda belum disetujui atau masih dalam proses verifikasi petugas. Silakan pantau status pendaftaran Anda secara mandiri atau hubungi Sekretariat LPMQ.');
    error.statusCode = 403;
    error.code = 'PUBLISHER_NOT_APPROVED';
    error.data = {
      verification_status: user.publisher?.verification_status ?? null,
    };
    throw error;
  }

  if (user.status !== 'ACTIVE') {
    const error = new Error('Akun Anda sedang dinonaktifkan. Hubungi admin LPMQ.');
    error.statusCode = 403;
    throw error;
  }

  const token = jwt.sign(
    {
      userId: user.id,
      email: user.email,
      roles,
      publisherId: user.publisher ? user.publisher.id : null,
      type: 'access',
    },
    ENV.JWT_SECRET,
    { expiresIn: ENV.JWT_EXPIRES_IN }
  );

  await logAudit({
    actorId: user.id,
    action: 'LOGIN',
    subjectType: 'User',
    subjectId: user.id,
    ...(auditAfterJson ? { afterJson: auditAfterJson } : {}),
    req,
  });

  return {
    token,
    // Batas diam dikirim sejak login agar klien bisa langsung menghitung mundur.
    idle_minutes: SESSION_IDLE_MINUTES,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      nip: user.nip,
      profileImageFileId: user.profile_image_file_id || null,
      roles: identityRoles,
      isPemaraf,
      publisherId: user.publisher ? user.publisher.id : null,
      publisher: user.publisher,
    },
  };
}

export const login = async ({ email, password, req }) => {
  const normalizedEmail = email ? email.trim().toLowerCase() : '';
  const user = await prisma.user.findFirst({
    where: { email: normalizedEmail },
    include: USER_AUTH_INCLUDE,
  });

  // Constant-time comparison untuk mencegah timing attack / enumerasi akun
  const DUMMY_HASH = '$2a$10$7EqJtq98hPqEX7fNZaFWoO.8/lI2/w16/K8L9.lZ63xV1L6o2y72e';
  const passwordMatches = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  const isMatch = Boolean(user?.password_hash) && passwordMatches;

  if (!user || !isMatch) {
    const error = new Error('Email atau password tidak sesuai.');
    error.statusCode = 401;
    throw error;
  }

  return issueAuthSession(user, req);
};

export const updateMyProfileImage = async (fileId, user, req) => {
  let file = null;
  if (fileId) {
    file = await prisma.storedFile.findUnique({ where: { id: fileId } });
    if (!file || file.owner_id !== user.id) {
      const error = new Error('Foto profil tidak ditemukan atau bukan milik akun Anda.');
      error.statusCode = 403;
      throw error;
    }
    if (!['image/jpeg', 'image/webp'].includes(file.mime_type)) {
      const error = new Error('Foto profil hanya mendukung JPG, JPEG, atau WEBP.');
      error.statusCode = 400;
      throw error;
    }
    if (file.file_size > 10 * 1024 * 1024) {
      const error = new Error('Ukuran foto profil maksimal 10 MB.');
      error.statusCode = 400;
      throw error;
    }
  }

  const updatedUser = await prisma.user.update({
    where: { id: user.id },
    data: { profile_image_file_id: fileId || null },
    select: { profile_image_file_id: true },
  });

  await logAudit({
    actorId: user.id,
    action: fileId ? 'UPDATE_PROFILE_IMAGE' : 'REMOVE_PROFILE_IMAGE',
    subjectType: 'User',
    subjectId: user.id,
    afterJson: { profile_image_file_id: updatedUser.profile_image_file_id },
    req,
  });

  return { profile_image_file_id: updatedUser.profile_image_file_id };
};

export const registerPublisher = async (data, req) => {
  const existingUser = await prisma.user.findUnique({
    where: { email: data.email },
  });

  if (existingUser) {
    const error = new Error('Email sudah terdaftar.');
    error.statusCode = 400;
    throw error;
  }

  const role = await prisma.role.findUnique({
    where: { code: 'PENERBIT' },
  });

  if (!role) {
    const error = new Error('Role PENERBIT belum dikonfigurasi pada database.');
    error.statusCode = 500;
    throw error;
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  const result = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        name: data.name,
        email: data.email,
        password_hash: passwordHash,
        status: 'ACTIVE',
      },
    });

    await tx.userRole.create({
      data: {
        user_id: user.id,
        role_id: role.id,
      },
    });

    const publisher = await tx.publisher.create({
      data: {
        user_id: user.id,
        legal_name: data.legal_name,
        entity_type: data.entity_type,
        address: data.address || null,
        phone: data.phone || null,
        verification_status: 'UNVERIFIED',
      },
    });

    return { user, publisher };
  });

  await logAudit({
    actorId: result.user.id,
    action: 'REGISTER_PUBLISHER',
    subjectType: 'Publisher',
    subjectId: result.publisher.id,
    req,
  });

  // Jangan menerbitkan token aktif untuk penerbit yang belum diverifikasi
  if (result.publisher.verification_status !== 'VERIFIED') {
    return {
      token: null,
      message: 'Pendaftaran penerbit berhasil diajukan dan sedang menunggu verifikasi oleh petugas LPMQ. Anda belum dapat masuk sampai pendaftaran disetujui.',
      user: {
        id: result.user.id,
        name: result.user.name,
        email: result.user.email,
        roles: ['PENERBIT'],
        publisher: result.publisher,
      },
    };
  }

  const token = jwt.sign(
    {
      userId: result.user.id,
      email: result.user.email,
      roles: ['PENERBIT'],
      publisherId: result.publisher.id,
      type: 'access',
    },
    ENV.JWT_SECRET,
    { expiresIn: ENV.JWT_EXPIRES_IN }
  );

  return {
    token,
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      roles: ['PENERBIT'],
      publisher: result.publisher,
    },
  };
};

export const forgotPassword = async ({ email, phone, method = 'email', req }) => {
  if (ENV.ENABLE_PASSWORD_RESET === false) {
    const error = new Error('Fitur pemulihan kata sandi mandiri dinonaktifkan sementara. Silakan hubungi administrator LPMQ.');
    error.statusCode = 503;
    throw error;
  }

  // Pesan sama untuk akun ada/tidak ada (anti-enumerasi), hanya berbeda per kanal.
  const GENERIC_RESPONSE = {
    message: method === 'whatsapp'
      ? 'Jika nomor WhatsApp terdaftar, kode verifikasi telah dikirim ke WhatsApp tersebut.'
      : 'Jika email terdaftar, kode verifikasi telah dikirim ke email tersebut.',
  };

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedPhone = normalizeResetPhone(phone);
  const user = method === 'whatsapp'
    ? (normalizedPhone
      // Nomor lama bisa tersimpan sebagai 08…, 62…, atau +62…; cocokkan ketiganya secara persis.
      ? await prisma.user.findFirst({ where: { whatsapp_number: { in: getPhoneSearchVariants(normalizedPhone) } } })
      : null)
    : (normalizedEmail
      ? await prisma.user.findUnique({ where: { email: normalizedEmail } })
      : null);

  // Dummy compare to avoid timing attack / account enumeration
  const DUMMY_HASH = '$2a$10$7EqJtq98hPqEX7fNZaFWoO.8/lI2/w16/K8L9.lZ63xV1L6o2y72e';
  if (!user || user.status !== 'ACTIVE') {
    await bcrypt.compare('dummyPasswordCompare123', DUMMY_HASH);
    console.info('[PasswordReset] Permintaan pemulihan diabaikan: akun tidak ditemukan atau tidak aktif.');
    return GENERIC_RESPONSE;
  }

  // Consistent dummy compare so timing is identical for existing vs non-existing
  await bcrypt.compare('dummyPasswordCompare123', DUMMY_HASH);

  // 8-digit recovery code; the reset endpoint is also rate limited by IP.
  const rawToken = crypto.randomInt(0, 100_000_000).toString().padStart(8, '0');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 menit
  const requestedIp = req?.ip || req?.headers?.['x-forwarded-for'] || null;

  // Hapus token lama yang belum digunakan saat permintaan baru dibuat
  await prisma.passwordResetToken.deleteMany({
    where: { user_id: user.id },
  });

  await prisma.passwordResetToken.create({
    data: {
      user_id: user.id,
      token_hash: tokenHash,
      expires_at: expiresAt,
      requested_ip: typeof requestedIp === 'string' ? requestedIp : null,
    },
  });

  try {
    if (method === 'whatsapp') {
      await sendWhatsAppOtp({ to: user.whatsapp_number, recipientName: user.name, code: rawToken });
    } else {
      const clientUrl = ENV.PUBLIC_APP_URL || 'http://localhost:3000';
      const resetUrl = `${clientUrl}/reset-password?token=${rawToken}`;
      const result = await sendOutboxEmail(prisma, {
        registrationId: null,
        documentId: null,
        idempotencyKey: `pwd_reset_${user.id}_${Date.now()}`,
        recipientEmail: user.email,
        recipientName: user.name,
        subject: 'Petunjuk Pemulihan Kata Sandi - Layanan Tashih LPMQ',
        template: 'PASSWORD_RESET',
        payload: { resetCode: rawToken, resetUrl, expiresMinutes: 10 },
      });
      console.info(`[PasswordReset] Email masuk outbox dan dikirim. Outbox ID: ${result?.outbox?.id || 'tersimpan'}`);
    }
  } catch (deliveryError) {
    await prisma.passwordResetToken.deleteMany({ where: { user_id: user.id } });
    const rawCode = deliveryError?.code || deliveryError?.cause?.code || 'UNKNOWN';
    const rawResponseCode = deliveryError?.providerStatus ?? deliveryError?.responseCode ?? deliveryError?.cause?.responseCode ?? null;
    const rawCommand = deliveryError?.command || deliveryError?.cause?.command || null;
    const rawResponse = deliveryError?.response || deliveryError?.cause?.response || null;
    const sanitizedMessage = redactSensitiveLogText(deliveryError?.message || 'Unknown delivery error', [rawToken]);
    const sanitizedResponse = rawResponse ? redactSensitiveLogText(rawResponse, [rawToken]) : null;
    const logPayload = {
      channel: method,
      driver: method === 'whatsapp' ? ENV.WHATSAPP_DRIVER : ENV.MAIL_DRIVER,
      ...(method === 'email'
        ? { smtpHost: ENV.SMTP_HOST || null, smtpPort: ENV.SMTP_PORT || null }
        : {}),
      code: rawCode,
      responseCode: rawResponseCode,
      command: rawCommand,
      response: sanitizedResponse,
      message: sanitizedMessage,
      ...(ENV.NODE_ENV !== 'production' && deliveryError?.stack
        ? { stack: redactSensitiveLogText(deliveryError.stack, [rawToken]) }
        : {}),
    };

    console.error(`[PasswordReset] Provider ${method} gagal mengirim instruksi reset sandi:`, logPayload);
    await logAudit({
      actorId: user.id,
      action: `PASSWORD_RESET_${method.toUpperCase()}_FAILED`,
      subjectType: 'User',
      subjectId: user.id,
      details: {
        code: rawCode,
        responseCode: rawResponseCode,
        error: sanitizedMessage.slice(0, 255),
      },
      req,
    });

    const deliveryFailureError = new Error(
      method === 'whatsapp'
        ? 'Gagal mengirim kode OTP melalui WhatsApp saat ini. Silakan coba beberapa saat lagi atau gunakan metode Email.'
        : 'Gagal mengirim kode OTP melalui Email saat ini. Silakan coba beberapa saat lagi atau gunakan metode WhatsApp.'
    );
    deliveryFailureError.statusCode = 503;
    deliveryFailureError.code = method === 'whatsapp' ? 'WHATSAPP_DELIVERY_FAILED' : 'EMAIL_DELIVERY_FAILED';
    throw deliveryFailureError;
  }

  await logAudit({
    actorId: user.id,
    action: `FORGOT_PASSWORD_REQUEST_${method.toUpperCase()}`,
    subjectType: 'User',
    subjectId: user.id,
    req,
  });

  return GENERIC_RESPONSE;
};

function redactSensitiveLogText(value, extraSecrets = []) {
  let text = String(value || '');
  const secrets = [
    ENV.SMTP_PASS,
    ENV.JWT_SECRET,
    ENV.QONTAK_CLIENT_SECRET,
    ENV.QONTAK_ACCESS_TOKEN,
    ENV.QONTAK_REFRESH_TOKEN,
    ...extraSecrets,
  ].filter((secret) => typeof secret === 'string' && secret.length >= 4);

  for (const secret of secrets) {
    text = text.split(secret).join('[REDACTED]');
  }
  return text;
}

function normalizeResetPhone(value) {
  if (typeof value !== 'string') return '';
  const digits = value.trim().replace(/\D/g, '');
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('62')) return `+${digits}`;
  return value.trim().startsWith('+') ? `+${digits}` : '';
}

export const resetPassword = async ({ token, new_password, req }) => {
  if (!token || typeof token !== 'string') {
    const error = new Error('Kode verifikasi tidak valid atau telah kedaluwarsa.');
    error.statusCode = 400;
    throw error;
  }

  const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { token_hash: tokenHash },
    include: { user: true },
  });

  if (!resetRecord) {
    const error = new Error('Kode verifikasi tidak valid atau telah kedaluwarsa.');
    error.statusCode = 400;
    throw error;
  }

  if (resetRecord.used_at) {
    const error = new Error('Kode verifikasi telah digunakan.');
    error.statusCode = 400;
    throw error;
  }

  if (new Date() > new Date(resetRecord.expires_at)) {
    const error = new Error('Kode verifikasi telah kedaluwarsa.');
    error.statusCode = 400;
    throw error;
  }

  const user = resetRecord.user;
  if (!user || user.status !== 'ACTIVE') {
    const error = new Error('Pengguna tidak ditemukan atau berstatus tidak aktif.');
    error.statusCode = 400;
    throw error;
  }

  if (user.password_hash) {
    const isSameAsOld = await bcrypt.compare(new_password, user.password_hash);
    if (isSameAsOld) {
      const error = new Error('Kata sandi baru tidak boleh sama dengan kata sandi lama.');
      error.statusCode = 400;
      throw error;
    }
  }

  const passwordHash = await bcrypt.hash(new_password, 10);
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        password_hash: passwordHash,
        password_changed_at: now,
      },
    });

    await tx.passwordResetToken.update({
      where: { id: resetRecord.id },
      data: {
        used_at: now,
      },
    });
  });

  await logAudit({
    actorId: user.id,
    action: 'RESET_PASSWORD',
    subjectType: 'User',
    subjectId: user.id,
    req,
  });

  return { message: 'Kata sandi berhasil diperbarui. Silakan masuk menggunakan kata sandi baru Anda.' };
};

export const changePassword = async ({ user, current_password, new_password, req }) => {
  const dbUser = await prisma.user.findUnique({ where: { id: user.id } });
  if (!dbUser) {
    const error = new Error('Pengguna tidak ditemukan.');
    error.statusCode = 404;
    throw error;
  }

  if (!dbUser.password_hash) {
    const error = new Error('Akun ini belum memiliki kata sandi. Gunakan fitur Lupa Kata Sandi untuk membuatnya.');
    error.statusCode = 400;
    throw error;
  }

  const isMatch = await bcrypt.compare(current_password, dbUser.password_hash);
  if (!isMatch) {
    const error = new Error('Kata sandi saat ini tidak sesuai.');
    error.statusCode = 400;
    throw error;
  }

  const isSameAsOld = await bcrypt.compare(new_password, dbUser.password_hash);
  if (isSameAsOld) {
    const error = new Error('Kata sandi baru tidak boleh sama dengan kata sandi lama.');
    error.statusCode = 400;
    throw error;
  }

  const passwordHash = await bcrypt.hash(new_password, 10);
  const now = new Date();
  await prisma.user.update({
    where: { id: dbUser.id },
    data: {
      password_hash: passwordHash,
      password_changed_at: now,
    },
  });

  await logAudit({
    actorId: dbUser.id,
    action: 'CHANGE_PASSWORD',
    subjectType: 'User',
    subjectId: dbUser.id,
    req,
  });

  return { message: 'Kata sandi berhasil diubah.' };
};

export default { login, registerPublisher, updateMyProfileImage, forgotPassword, resetPassword, changePassword };
