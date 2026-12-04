import crypto from 'crypto';
import { OAuth2Client } from 'google-auth-library';
import { SESSION_IDLE_MINUTES } from '../config/session.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { logAudit } from './audit.service.js';
import { emailProvider, sendOutboxEmail } from './email-provider.service.js';
import { sendWhatsAppOtp } from './whatsapp-provider.service.js';
import { withPemaraf } from '../utils/pemaraf.js';

export const googleOAuthClient = new OAuth2Client();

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

export const loginWithGoogle = async ({ credential, req }) => {
  const clientId = ENV.GOOGLE_CLIENT_ID || process.env.GOOGLE_CLIENT_ID;
  if (!clientId) {
    const error = new Error('Autentikasi Google belum dikonfigurasi pada server.');
    error.statusCode = 503;
    throw error;
  }

  let ticket;
  try {
    ticket = await googleOAuthClient.verifyIdToken({
      idToken: credential,
      audience: clientId,
    });
  } catch {
    const error = new Error('Token Google tidak valid atau telah kedaluwarsa.');
    error.statusCode = 401;
    throw error;
  }

  const payload = ticket?.getPayload?.();
  if (!payload || payload.email_verified !== true || !payload.email || !payload.sub) {
    const error = new Error('Email akun Google belum terverifikasi atau token tidak valid.');
    error.statusCode = 401;
    throw error;
  }

  const normalizedEmail = payload.email.trim().toLowerCase();
  const googleId = String(payload.sub);
  const displayName = (payload.name || normalizedEmail.split('@')[0] || 'Penerbit Mushaf').trim();
  const picture = payload.picture || null;

  let user = await prisma.user.findFirst({
    where: {
      OR: [{ google_id: googleId }, { email: normalizedEmail }],
    },
    include: USER_AUTH_INCLUDE,
  });

  if (user?.google_id && user.google_id !== googleId) {
    const error = new Error('Akun Google tidak cocok dengan akun yang terdaftar.');
    error.statusCode = 401;
    throw error;
  }

  const registration = user?.publisher_registration || (prisma.publisherRegistration?.findFirst
    ? await prisma.publisherRegistration.findFirst({
        where: { email: normalizedEmail },
        orderBy: { created_at: 'desc' },
        select: { registration_code: true, status: true, reason: true },
      })
    : null);

  // Kondisi 2: Email sudah pernah mengajukan pendaftaran penerbit, namun belum DISETUJUI.
  if (registration && registration.status !== 'DISETUJUI' && user?.status !== 'ACTIVE') {
    return {
      status: 'REGISTRATION_STATUS',
      registrationStatus: registration.status,
      registrationCode: registration.registration_code,
      email: normalizedEmail,
      reason: ['PERLU_PERBAIKAN', 'DITOLAK'].includes(registration.status)
        ? (registration.reason || null)
        : null,
    };
  }

  // Kondisi 1: Email sudah memiliki akun User (baik PENERBIT disetujui maupun peran internal).
  if (user) {
    if (user.status !== 'ACTIVE') {
      const error = new Error('Akun Anda sedang dinonaktifkan. Hubungi admin LPMQ.');
      error.statusCode = 403;
      throw error;
    }

    if (!user.google_id) {
      user = await prisma.user.update({
        where: { id: user.id },
        data: { google_id: googleId },
        include: USER_AUTH_INCLUDE,
      });
    }

    return issueAuthSession(user, req, { auth_provider: 'GOOGLE' });
  }

  // Kondisi 3: Email belum pernah terdaftar sama sekali -> wajib melengkapi registrasi penerbit.
  const onboardingToken = jwt.sign(
    {
      email: normalizedEmail,
      googleId,
      name: displayName,
      picture,
      purpose: 'google-publisher-onboarding',
    },
    ENV.JWT_SECRET,
    { expiresIn: '30m' }
  );

  return {
    status: 'NEEDS_REGISTRATION',
    onboardingToken,
    profile: {
      email: normalizedEmail,
      name: displayName,
      picture,
    },
  };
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

  const GENERIC_RESPONSE = {
    message: 'Jika email terdaftar, petunjuk telah dikirim.',
  };

  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const normalizedPhone = normalizeResetPhone(phone);
  const user = method === 'whatsapp'
    ? (normalizedPhone
      ? await prisma.user.findFirst({ where: { whatsapp_number: normalizedPhone } })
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
    console.error(`[PasswordReset] Provider ${method} gagal mengirim instruksi reset sandi:`, {
      code: deliveryError.code || 'UNKNOWN',
      responseCode: deliveryError.providerStatus || deliveryError.responseCode || null,
      message: deliveryError.message,
    });
    await logAudit({
      actorId: user.id,
      action: `PASSWORD_RESET_${method.toUpperCase()}_FAILED`,
      subjectType: 'User',
      subjectId: user.id,
      details: {
        error: (deliveryError.message || '').slice(0, 255),
      },
      req,
    });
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

function normalizeResetPhone(value) {
  if (typeof value !== 'string') return '';
  const digits = value.trim().replace(/\D/g, '');
  if (digits.startsWith('0')) return `+62${digits.slice(1)}`;
  if (digits.startsWith('62')) return `+${digits}`;
  return value.trim().startsWith('+') ? `+${digits}` : '';
}

export const resetPassword = async ({ token, new_password, req }) => {
  if (!token || typeof token !== 'string') {
    const error = new Error('Token pemulihan kata sandi tidak valid atau telah kedaluwarsa.');
    error.statusCode = 400;
    throw error;
  }

  const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

  const resetRecord = await prisma.passwordResetToken.findUnique({
    where: { token_hash: tokenHash },
    include: { user: true },
  });

  if (!resetRecord) {
    const error = new Error('Token pemulihan kata sandi tidak valid atau telah kedaluwarsa.');
    error.statusCode = 400;
    throw error;
  }

  if (resetRecord.used_at) {
    const error = new Error('Token pemulihan kata sandi telah digunakan.');
    error.statusCode = 400;
    throw error;
  }

  if (new Date() > new Date(resetRecord.expires_at)) {
    const error = new Error('Token pemulihan kata sandi telah kedaluwarsa.');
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
    const error = new Error('Akun ini masuk menggunakan Google dan belum memiliki kata sandi lokal.');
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

export default { login, loginWithGoogle, registerPublisher, updateMyProfileImage, forgotPassword, resetPassword, changePassword };
