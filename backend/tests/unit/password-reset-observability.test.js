import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { ENV } from '../../src/config/env.js';
import { forgotPassword } from '../../src/services/auth.service.js';
import {
  MockEmailProvider,
  SmtpEmailProvider,
  emailProvider,
  sendOutboxEmail,
} from '../../src/services/email-provider.service.js';
import { whatsAppProvider } from '../../src/services/whatsapp-provider.service.js';

test('MockEmailProvider mencetak resetCode (OTP 8 digit) dan resetUrl pada log internal driver', async (t) => {
  const loggedLines = [];
  const origLog = console.log;
  console.log = (...args) => loggedLines.push(args.join(' '));
  t.after(() => {
    console.log = origLog;
  });

  const provider = new MockEmailProvider({ verbose: true });
  const result = await provider.sendEmail({
    to: 'penerbit@contoh.id',
    toName: 'Penerbit Contoh',
    subject: 'Petunjuk Pemulihan Kata Sandi - Layanan Tashih LPMQ',
    template: 'PASSWORD_RESET',
    payload: {
      resetCode: '48291037',
      resetUrl: 'https://tashihv2.lpmqkemenag.id/reset-password?token=48291037',
      expiresMinutes: 10,
    },
  });

  assert.equal(result.success, true);
  const fullLog = loggedLines.join('\n');
  assert.match(fullLog, /Tautan\s*:\s*https:\/\/tashihv2\.lpmqkemenag\.id\/reset-password\?token=48291037/);
  assert.match(fullLog, /Kode\/OTP\s*:\s*48291037/);
});

test('sendOutboxEmail & SmtpEmailProvider mempertahankan metadata error Nodemailer (code, responseCode, command, response) di error & outbox FAILED', async (t) => {
  const outboxRows = [];
  const origOutbox = prisma.emailOutbox;
  prisma.emailOutbox = {
    findUnique: async () => null,
    create: async ({ data }) => {
      const rec = { id: 'out-smtp-1', retry_count: 0, ...data };
      outboxRows.push(rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const idx = outboxRows.findIndex((r) => r.id === where.id);
      if (idx !== -1) {
        outboxRows[idx] = { ...outboxRows[idx], ...data, retry_count: 1 };
        return outboxRows[idx];
      }
      return null;
    },
  };
  t.after(() => {
    prisma.emailOutbox = origOutbox;
  });

  const smtpError = new Error('Connection timeout');
  smtpError.code = 'ETIMEDOUT';
  smtpError.command = 'CONN';
  smtpError.responseCode = 421;
  smtpError.response = '421 Service temporarily unavailable';

  const smtpProvider = new SmtpEmailProvider({
    sendMail: async () => {
      throw smtpError;
    },
  });

  const origSendEmail = emailProvider.sendEmail.bind(emailProvider);
  emailProvider.sendEmail = (opts) => smtpProvider.sendEmail(opts);
  t.after(() => {
    emailProvider.sendEmail = origSendEmail;
  });

  await assert.rejects(
    sendOutboxEmail(prisma, {
      registrationId: null,
      documentId: null,
      idempotencyKey: `test_smtp_timeout_${Date.now()}`,
      recipientEmail: 'user@kemenag.go.id',
      recipientName: 'User Uji',
      subject: 'Uji SMTP Timeout',
      template: 'PASSWORD_RESET',
      payload: { resetCode: '12345678', resetUrl: 'http://localhost:3000/reset-password?token=12345678' },
    }),
    (err) => {
      assert.equal(err.statusCode, 502);
      assert.equal(err.code, 'ETIMEDOUT');
      assert.equal(err.responseCode, 421);
      assert.equal(err.command, 'CONN');
      assert.equal(err.response, '421 Service temporarily unavailable');
      assert.equal(err.outbox.status, 'FAILED');
      assert.match(err.outbox.failure_reason, /^\[ETIMEDOUT 421\] Connection timeout/);
      return true;
    }
  );
});

test('forgotPassword mencatat detail error SMTP (EAUTH) tanpa membocorkan SMTP_PASS atau resetCode, menghapus token, dan menjaga respons 200 OK aman', async (t) => {
  const origFindUnique = prisma.user.findUnique;
  const origTokenDeleteMany = prisma.passwordResetToken.deleteMany;
  const origTokenCreate = prisma.passwordResetToken.create;
  const origEmailOutbox = prisma.emailOutbox;
  const origAuditCreate = prisma.auditLog.create;
  const origSendEmail = emailProvider.sendEmail.bind(emailProvider);
  const origConsoleError = console.error;
  const origSmtpHost = ENV.SMTP_HOST;
  const origSmtpPort = ENV.SMTP_PORT;
  const origSmtpPass = ENV.SMTP_PASS;

  ENV.SMTP_HOST = 'smtp.brevo.com';
  ENV.SMTP_PORT = 587;
  ENV.SMTP_PASS = 'super-secret-smtp-pass-999';

  const activeUser = {
    id: 'user-obs-1',
    name: 'User Observabilitas',
    email: 'obs@kemenag.go.id',
    status: 'ACTIVE',
  };
  let storedTokens = [];
  const outboxRows = [];
  const auditEntries = [];
  const errorLogs = [];
  let leakedTokenFromSend = null;

  prisma.user.findUnique = async ({ where }) => (where.email === activeUser.email ? activeUser : null);
  prisma.passwordResetToken.deleteMany = async ({ where }) => {
    storedTokens = storedTokens.filter((tok) => tok.user_id !== where.user_id);
    return { count: 1 };
  };
  prisma.passwordResetToken.create = async ({ data }) => {
    const rec = { id: 'prt-obs-1', ...data };
    storedTokens.push(rec);
    return rec;
  };
  prisma.emailOutbox = {
    findUnique: async () => null,
    create: async ({ data }) => {
      const rec = { id: 'out-obs-1', retry_count: 0, ...data };
      outboxRows.push(rec);
      return rec;
    },
    update: async ({ where, data }) => {
      const idx = outboxRows.findIndex((r) => r.id === where.id);
      if (idx !== -1) {
        outboxRows[idx] = { ...outboxRows[idx], ...data, retry_count: 1 };
        return outboxRows[idx];
      }
      return null;
    },
  };
  prisma.auditLog.create = async ({ data }) => {
    auditEntries.push(data);
    return { id: `audit-${auditEntries.length}`, ...data };
  };

  emailProvider.sendEmail = async ({ payload }) => {
    leakedTokenFromSend = payload.resetCode;
    const authErr = new Error(
      `Invalid login with secret super-secret-smtp-pass-999 and code ${payload.resetCode}`
    );
    authErr.code = 'EAUTH';
    authErr.responseCode = 535;
    authErr.command = 'AUTH LOGIN';
    authErr.response = `535 5.7.8 Authentication credentials invalid (${payload.resetCode})`;
    throw authErr;
  };

  console.error = (...args) => errorLogs.push(args);

  t.after(() => {
    prisma.user.findUnique = origFindUnique;
    prisma.passwordResetToken.deleteMany = origTokenDeleteMany;
    prisma.passwordResetToken.create = origTokenCreate;
    prisma.emailOutbox = origEmailOutbox;
    prisma.auditLog.create = origAuditCreate;
    emailProvider.sendEmail = origSendEmail;
    console.error = origConsoleError;
    ENV.SMTP_HOST = origSmtpHost;
    ENV.SMTP_PORT = origSmtpPort;
    ENV.SMTP_PASS = origSmtpPass;
  });

  const resUnregistered = await forgotPassword({ email: 'tidak-terdaftar@kemenag.go.id', method: 'email' });
  assert.deepEqual(resUnregistered, {
    message: 'Jika email terdaftar, kode verifikasi telah dikirim ke email tersebut.',
  });

  await assert.rejects(
    () => forgotPassword({ email: activeUser.email, method: 'email' }),
    (err) => {
      assert.equal(err.statusCode, 503);
      assert.equal(err.code, 'EMAIL_DELIVERY_FAILED');
      assert.equal(
        err.message,
        'Gagal mengirim kode OTP melalui Email saat ini. Silakan coba beberapa saat lagi atau gunakan metode WhatsApp.'
      );
      assert.equal(err.message.includes('smtp.brevo.com'), false);
      assert.equal(err.message.includes('super-secret-smtp-pass-999'), false);
      return true;
    }
  );

  // 2. Token gagal dikirim wajib terhapus dari database
  assert.equal(storedTokens.length, 0);

  // 3. Outbox tercatat FAILED dengan tag EAUTH 535
  assert.equal(outboxRows[0].status, 'FAILED');
  assert.match(outboxRows[0].failure_reason, /^\[EAUTH 535\]/);

  // 4. Logger error terstruktur terpanggil & meredaksi SMTP_PASS maupun resetCode
  const passwordResetLog = errorLogs.find(
    (entry) => typeof entry[0] === 'string' && entry[0].includes('[PasswordReset] Provider email gagal')
  );
  assert.ok(passwordResetLog, 'console.error terstruktur harus dipanggil');
  const loggedMeta = passwordResetLog[1];
  assert.equal(loggedMeta.channel, 'email');
  assert.equal(loggedMeta.smtpHost, 'smtp.brevo.com');
  assert.equal(loggedMeta.smtpPort, 587);
  assert.equal(loggedMeta.code, 'EAUTH');
  assert.equal(loggedMeta.responseCode, 535);
  assert.equal(loggedMeta.command, 'AUTH LOGIN');

  const serializedLog = JSON.stringify(passwordResetLog);
  assert.equal(serializedLog.includes('super-secret-smtp-pass-999'), false, 'SMTP_PASS tidak boleh bocor ke log');
  assert.ok(leakedTokenFromSend, 'resetCode harus dibuat sebelum kegagalan kirim');
  assert.equal(serializedLog.includes(leakedTokenFromSend), false, 'resetCode/OTP tidak boleh bocor ke log error');
  assert.equal(serializedLog.includes('[REDACTED]'), true);

  // 5. Audit log mencatat kegagalan dengan code & tanpa rahasia
  const failedAudit = auditEntries.find((a) => a.action === 'PASSWORD_RESET_EMAIL_FAILED');
  assert.ok(failedAudit);
});

test('forgotPassword via WhatsApp melempar 503 saat gateway gagal dan tetap 200 OK untuk nomor tidak terdaftar', async (t) => {
  const origFindFirst = prisma.user.findFirst;
  const origTokenDeleteMany = prisma.passwordResetToken.deleteMany;
  const origTokenCreate = prisma.passwordResetToken.create;
  const origAuditCreate = prisma.auditLog.create;
  const origConsoleError = console.error;

  const activeUser = {
    id: 'user-wa-1',
    name: 'User WA',
    whatsapp_number: '+6281234567890',
    status: 'ACTIVE',
  };
  let storedTokens = [];
  const auditEntries = [];
  const errorLogs = [];

  prisma.user.findFirst = async ({ where }) => {
    const allowed = where?.whatsapp_number?.in || [];
    return allowed.includes(activeUser.whatsapp_number) ? activeUser : null;
  };
  prisma.passwordResetToken.deleteMany = async ({ where }) => {
    storedTokens = storedTokens.filter((tok) => tok.user_id !== where.user_id);
    return { count: 1 };
  };
  prisma.passwordResetToken.create = async ({ data }) => {
    const rec = { id: 'prt-wa-1', ...data };
    storedTokens.push(rec);
    return rec;
  };
  prisma.auditLog.create = async ({ data }) => {
    auditEntries.push(data);
    return { id: `audit-wa-${auditEntries.length}`, ...data };
  };
  console.error = (...args) => errorLogs.push(args);

  t.after(() => {
    prisma.user.findFirst = origFindFirst;
    prisma.passwordResetToken.deleteMany = origTokenDeleteMany;
    prisma.passwordResetToken.create = origTokenCreate;
    prisma.auditLog.create = origAuditCreate;
    console.error = origConsoleError;
    whatsAppProvider.setFailNext(false);
  });

  // 1. Nomor tidak terdaftar tetap mengembalikan 200 generik
  const resUnknown = await forgotPassword({ phone: '089999999999', method: 'whatsapp' });
  assert.deepEqual(resUnknown, {
    message: 'Jika nomor WhatsApp terdaftar, kode verifikasi telah dikirim ke WhatsApp tersebut.',
  });

  // 2. Pengiriman WhatsApp gagal -> melempar 503 dan menghapus token
  whatsAppProvider.setFailNext(true);
  await assert.rejects(
    () => forgotPassword({ phone: '081234567890', method: 'whatsapp' }),
    (err) => {
      assert.equal(err.statusCode, 503);
      assert.equal(err.code, 'WHATSAPP_DELIVERY_FAILED');
      assert.equal(
        err.message,
        'Gagal mengirim kode OTP melalui WhatsApp saat ini. Silakan coba beberapa saat lagi atau gunakan metode Email.'
      );
      return true;
    }
  );
  assert.equal(storedTokens.length, 0);
  assert.ok(auditEntries.some((a) => a.action === 'PASSWORD_RESET_WHATSAPP_FAILED'));
  assert.ok(errorLogs.some((entry) => typeof entry[0] === 'string' && entry[0].includes('Provider whatsapp gagal')));
});
