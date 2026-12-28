// Verifikasi dua langkah memakai TOTP (RFC 6238): 6 angka, SHA-1, 30 detik, cocok dengan aplikasi autentikator umum.
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import QRCode from 'qrcode';
import { prisma } from '../config/database.js';
import { logAudit } from './audit.service.js';
import { sealIdentity, openIdentity } from './complaint-identity.service.js';
import { fail } from './workflow-utils.js';

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

export const toBase32 = (buffer) => {
  const bits = [...buffer].map((byte) => byte.toString(2).padStart(8, '0')).join('');
  return bits.match(/.{1,5}/g).map((chunk) => BASE32[parseInt(chunk.padEnd(5, '0'), 2)]).join('');
};

export const totpCode = (secret, step) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = crypto.createHmac('sha1', secret).update(counter).digest();
  const offset = digest.at(-1) & 0xf;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, '0');
};

/** Langkah waktu yang cocok (toleransi satu langkah untuk jam ponsel yang meleset), atau null. */
export const matchTotpStep = (secret, code, lastStep = 0, now = Date.now()) => {
  const current = Math.floor(now / 1000 / STEP_SECONDS);
  return [current, current - 1, current + 1].find((step) => step > lastStep && totpCode(secret, step) === code) ?? null;
};

/** Cocokkan kode lalu tandai terpakai. updateMany bersyarat membuat satu kode hanya berhasil sekali walau dikirim bersamaan. */
export const consumeTwoFactorCode = async (record, code, data = {}) => {
  const { secret } = openIdentity(record.secret);
  const step = secret ? matchTotpStep(Buffer.from(secret, 'base64'), code, record.last_step) : null;
  if (step === null) return false;
  const { count } = await prisma.userTwoFactor.updateMany({
    where: { user_id: record.user_id, last_step: { lt: step } },
    data: { last_step: step, ...data },
  });
  return count === 1;
};

const findRecord = (user) => prisma.userTwoFactor.findUnique({ where: { user_id: user.id } });

export const getTwoFactorStatus = async (user) => ({ enabled: Boolean((await findRecord(user))?.enabled_at) });

export const setupTwoFactor = async (user) => {
  if ((await findRecord(user))?.enabled_at) fail(409, 'Verifikasi dua langkah sudah aktif.');
  const secret = crypto.randomBytes(20);
  const data = { secret: sealIdentity({ secret: secret.toString('base64') }), enabled_at: null, last_step: 0 };
  await prisma.userTwoFactor.upsert({ where: { user_id: user.id }, create: { user_id: user.id, ...data }, update: data });
  const key = toBase32(secret);
  const uri = `otpauth://totp/${encodeURIComponent(`Tashih Online:${user.email}`)}?secret=${key}&issuer=${encodeURIComponent('Tashih Online')}`;
  return { key, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
};

export const enableTwoFactor = async (user, code, req) => {
  const record = await findRecord(user);
  if (!record || record.enabled_at) fail(409, 'Mulai ulang pengaturan verifikasi dua langkah.');
  if (!(await consumeTwoFactorCode(record, code, { enabled_at: new Date() }))) {
    fail(400, 'Kode belum cocok. Pastikan jam ponsel otomatis, lalu masukkan kode terbaru.');
  }
  await logAudit({ actorId: user.id, action: 'ENABLE_2FA', subjectType: 'User', subjectId: user.id, req });
  return { enabled: true };
};

export const disableTwoFactor = async (user, { password, code }, req) => {
  const record = await findRecord(user);
  if (!record?.enabled_at) fail(409, 'Verifikasi dua langkah belum aktif.');
  const { password_hash: hash } = await prisma.user.findUnique({ where: { id: user.id }, select: { password_hash: true } });
  if (!hash || !(await bcrypt.compare(password, hash)) || !(await consumeTwoFactorCode(record, code))) {
    fail(400, 'Kata sandi atau kode verifikasi tidak sesuai.');
  }
  await prisma.userTwoFactor.delete({ where: { user_id: user.id } });
  await logAudit({ actorId: user.id, action: 'DISABLE_2FA', subjectType: 'User', subjectId: user.id, req });
  return { enabled: false };
};
