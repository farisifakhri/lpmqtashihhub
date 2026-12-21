import { randomUUID } from 'node:crypto';
import nodemailer from 'nodemailer';
import { prisma } from '../config/database.js';
import { ENV } from '../config/env.js';
import { fail } from './workflow-utils.js';

/**
 * P0-03: Email Provider Interface & Database Outbox Pattern
 * Provider default saat ini adalah MockEmailProvider (in-memory) untuk keperluan
 * pengujian unit/integrasi dan pengembangan lokal. Seluruh riwayat pengiriman
 * tercatat persisten pada tabel database `email_outbox`.
 * Untuk tahap produksi, adapter SMTP/API gateway eksternal dapat dihubungkan
 * ke interface provider ini tanpa mengubah alur outbox.
 */

export class MockEmailProvider {
  constructor({ verbose } = {}) {
    this.sentMessages = [];
    this.failNext = false;
    this.verbose = verbose;
  }

  setFailNext(shouldFail = true) {
    this.failNext = shouldFail;
  }

  async sendEmail({ to, toName, subject, template, payload, attachments }) {
    if (this.failNext || process.env.SIMULATE_EMAIL_FAILURE === 'true') {
      this.failNext = false;
      throw new Error('Koneksi penyedia layanan email gagal terhubung (Simulated SMTP Timeout).');
    }

    const messageId = `msg_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const record = {
      messageId,
      to,
      toName,
      subject,
      template,
      payload,
      attachments,
      sentAt: new Date(),
    };
    this.sentMessages.push(record);

    const shouldLog = this.verbose !== undefined ? this.verbose : process.env.NODE_ENV !== 'test';
    if (shouldLog) {
      const recipient = toName ? `${toName} <${to}>` : to;
      const linkUrl = payload?.action_url || payload?.resetUrl || payload?.reset_url || payload?.revision_url;
      const otpOrToken = payload?.resetCode || payload?.token;
      console.log('\n┌────────────────────────────────────────────────────────────────────────┐');
      console.log('│ [INTERNAL EMAIL DRIVER] Simulated Email Outbox                          │');
      console.log('├────────────────────────────────────────────────────────────────────────┤');
      console.log(`│ Kepada   : ${recipient}`);
      console.log(`│ Subjek   : ${subject}`);
      console.log(`│ Template : ${template || '-'}`);
      if (linkUrl) {
        console.log(`│ Tautan   : ${linkUrl}`);
      }
      if (otpOrToken) {
        console.log(`│ Kode/OTP : ${otpOrToken}`);
      }
      console.log(`│ MessageId: ${messageId}`);
      console.log('└────────────────────────────────────────────────────────────────────────┘\n');
    }
    return { success: true, messageId };
  }
}

function payloadToText(payload = {}) {
  if (typeof payload === 'string') return payload;
  if (typeof payload.message === 'string') return payload.message;
  return Object.entries(payload)
    .filter(([, value]) => value !== undefined && value !== null && typeof value !== 'object')
    .map(([key, value]) => `${key.replaceAll('_', ' ')}: ${value}`)
    .join('\n');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

// Isi email (teks & HTML) per template, dipisahkan dari pengiriman agar mudah diuji
// dan dipakai ulang bila ada jalur pengiriman lain.
export function renderEmailBody({ toName, template, payload }) {
    const text = payloadToText(payload);
    let html = `<div style="font-family:Arial,sans-serif;white-space:pre-wrap">${escapeHtml(text)}</div>`;
    let messageText = text;

    if (template === 'PUBLISHER_REGISTRATION_NEEDS_REVISION' && payload?.revision_url) {
      const name = toName ? ` ${escapeHtml(toName)}` : '';
      const documents = Array.isArray(payload.revision_documents) ? payload.revision_documents : [];
      const documentsHtml = documents.length
        ? `<ul style="margin:8px 0;padding-left:22px">${documents.map(doc => `<li>${escapeHtml(doc)}</li>`).join('')}</ul>`
        : '<p>Tidak ada berkas tertentu yang ditandai. Perbaiki data identitas atau kontak sesuai catatan petugas.</p>';
      messageText = typeof payload.message === 'string' ? payload.message : text;
      html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937;max-width:640px">
        <p>Halo${name},</p>
        <p>Pendaftaran akun penerbit Anda memerlukan perbaikan.</p>
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;padding:16px;border-radius:10px;margin:16px 0">
          <p style="margin:0 0 4px;color:#4b5563;font-size:13px">Nomor pendaftaran</p>
          <p style="margin:0;font-family:monospace;font-size:18px;font-weight:bold;color:#14532d">${escapeHtml(payload.code || '-')}</p>
        </div>
        <p><strong>Catatan petugas:</strong><br>${escapeHtml(payload.reason || 'Silakan periksa kembali data pendaftaran.')}</p>
        <p><strong>Berkas yang perlu diperbaiki:</strong></p>
        ${documentsHtml}
        <p>Gunakan tautan aman berikut untuk memperbarui pendaftaran. Tautan berlaku 14 hari dan hanya dapat digunakan satu kali.</p>
        <p><a href="${escapeHtml(payload.revision_url)}" style="display:inline-block;background:#166534;color:#fff;padding:11px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Perbaiki Pendaftaran</a></p>
        <p style="font-size:12px;color:#6b7280">Jika tombol tidak dapat dibuka, salin tautan berikut ke browser:<br>${escapeHtml(payload.revision_url)}</p>
        <p>Simpan nomor pendaftaran Anda untuk mengecek status permohonan.</p>
      </div>`;
    } else if (template === 'PASSWORD_RESET' && (payload?.resetCode || payload?.resetUrl)) {
      const name = toName ? ` ${escapeHtml(toName)}` : '';
      const expiresMinutes = Number(payload.expiresMinutes) || 10;
      if (payload.resetCode) {
        // Gaya surat mengikuti email layanan Kemenag lain: salam, poin tebal, penutup terima kasih.
        const greeting = `Assalamualaikum Warahmatullahi Wabarakatuh${toName ? ` ${toName}` : ''},`;
        const steps = 'Klik tombol Atur Ulang Kata Sandi di bawah, atau buka halaman masuk, pilih Lupa Password lalu Sudah memiliki kode verifikasi, dan masukkan kode tersebut.';
        const validity = `Kode dan tautan berlaku ${expiresMinutes} menit dan hanya dapat digunakan satu kali. Jika Anda tidak meminta atur ulang kata sandi, abaikan email ini.`;
        messageText = [
          greeting,
          '',
          `Kode verifikasi: ${payload.resetCode}`,
          '',
          'Permintaan atur ulang kata sandi akun Layanan Tashih LPMQ Anda telah kami terima.',
          '',
          steps,
          ...(payload.resetUrl ? ['', `Tautan atur ulang kata sandi: ${payload.resetUrl}`] : []),
          '',
          validity,
          '',
          'Terima kasih telah menggunakan Layanan Tashih LPMQ.',
        ].join('\n');
        const button = payload.resetUrl
          ? `<p><a href="${escapeHtml(payload.resetUrl)}" style="display:inline-block;background:#166534;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:bold">Atur Ulang Kata Sandi</a></p><p style="font-size:12px;color:#6b7280">Jika tombol tidak dapat dibuka, salin tautan berikut ke browser:<br>${escapeHtml(payload.resetUrl)}</p>`
          : '';
        html = `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.7;color:#1f2937">`
          + `<p>Assalamualaikum Warahmatullahi Wabarakatuh${name},</p>`
          + `<p>Kode verifikasi: <strong>${escapeHtml(payload.resetCode)}</strong></p>`
          + `<p><strong>Permintaan atur ulang kata sandi akun Layanan Tashih LPMQ Anda telah kami terima.</strong></p>`
          + `<p>Klik tombol <strong>Atur Ulang Kata Sandi</strong> di bawah, atau buka halaman masuk, pilih <strong>Lupa Password</strong> lalu <strong>Sudah memiliki kode verifikasi</strong>, dan masukkan kode tersebut.</p>`
          + button
          + `<p>${escapeHtml(validity)}</p>`
          + `<p>Terima kasih telah menggunakan Layanan Tashih LPMQ.</p></div>`;
      } else {
        messageText = `${text}\n\nTautan berlaku selama ${expiresMinutes} menit dan hanya dapat digunakan satu kali.`;
        html = `<div style="font-family:Arial,sans-serif;white-space:pre-wrap;line-height:1.6">${escapeHtml(messageText)}</div>`;
      }
    } else if (template === 'PUBLISHER_STATUS_INFO') {
      const name = toName ? ` ${escapeHtml(toName)}` : '';
      messageText = [
        `Halo${toName ? ` ${toName}` : ''},`,
        '',
        'Berikut adalah ringkasan status permohonan pendaftaran akun penerbit mushaf Al-Qur\'an Anda di Layanan Tashih LPMQ:',
        `Kode Pendaftaran: ${payload?.registration_code || '-'}`,
        `Status Saat Ini: ${payload?.status_label || '-'}`,
        '',
        'Gunakan kode pendaftaran di atas pada menu Cek Status Pendaftaran untuk melihat rincian progres lengkap.',
        'Lajnah Pentashihan Mushaf Al-Qur\'an (LPMQ) Kementerian Agama RI',
      ].join('\n');
      html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937">
        <p>Halo${name},</p>
        <p>Berikut adalah ringkasan status permohonan pendaftaran akun penerbit mushaf Al-Qur'an Anda di Layanan Tashih LPMQ:</p>
        <div style="background:#f0fdf4;border:1px solid #bbf7d0;padding:16px;border-radius:10px;margin:16px 0;">
          <p style="margin:4px 0;font-size:13px;color:#4b5563;">Kode Pendaftaran Resmi:</p>
          <p style="margin:4px 0;font-family:monospace;font-size:18px;font-weight:bold;color:#14532d;">${escapeHtml(payload?.registration_code || '-')}</p>
          <p style="margin:8px 0 4px;font-size:13px;color:#4b5563;">Status Terkini:</p>
          <p style="margin:4px 0;font-weight:bold;color:#1f2937;">${escapeHtml(payload?.status_label || '-')}</p>
        </div>
        <p>Simpan kode pendaftaran Anda dengan baik untuk mengakses portal layanan pentashihan.</p>
        <p>Terima kasih,<br><strong>LPMQ Kementerian Agama RI</strong></p>
      </div>`;
    }

  return { messageText, html };
}

export class SmtpEmailProvider {
  constructor(transporter = null) {
    this.transporter = transporter || nodemailer.createTransport({
      host: ENV.SMTP_HOST,
      port: ENV.SMTP_PORT,
      secure: ENV.SMTP_SECURE,
      requireTLS: ENV.SMTP_REQUIRE_TLS,
      auth: { user: ENV.SMTP_USER, pass: ENV.SMTP_PASS },
      connectionTimeout: ENV.SMTP_TIMEOUT_MS,
      greetingTimeout: ENV.SMTP_TIMEOUT_MS,
      socketTimeout: ENV.SMTP_TIMEOUT_MS,
    });
  }

  async sendEmail({ to, toName, subject, template, payload, attachments }) {
    const { messageText, html } = renderEmailBody({ toName, template, payload });
    const result = await this.transporter.sendMail({
      from: { address: ENV.MAIL_FROM_ADDRESS, name: ENV.MAIL_FROM_NAME },
      to: toName ? { address: to, name: toName } : to,
      subject,
      text: messageText,
      html,
      attachments: Array.isArray(attachments) ? attachments : [],
      headers: template ? { 'X-LPMQ-Template': template } : undefined,
    });
    return { success: true, messageId: result.messageId };
  }
}

// Never send real emails from the test runtime, even if .env selects a live driver.
export const emailProvider = ENV.NODE_ENV === 'test' || ENV.MAIL_DRIVER !== 'smtp'
  ? new MockEmailProvider()
  : new SmtpEmailProvider();

/**
 * Memproses pengiriman email melalui Outbox dengan Idempotency Key
 */
export async function sendOutboxEmail(tx, {
  registrationId,
  documentId,
  idempotencyKey,
  recipientEmail,
  recipientName,
  subject,
  template,
  payload = {},
  attachments = [],
}) {
  if (!recipientEmail || !recipientEmail.includes('@')) {
    fail(400, 'Alamat email penerima pada profil penerbit tidak valid.');
  }

  // 1. Cek apakah outbox record dengan idempotency key ini sudah ada
  let outbox = await tx.emailOutbox.findUnique({
    where: { idempotency_key: idempotencyKey },
  });

  if (outbox && outbox.status === 'SENT') {
    return { outbox, alreadySent: true };
  }

  if (!outbox) {
    outbox = await tx.emailOutbox.create({
      data: {
        registration_id: registrationId,
        document_id: documentId,
        idempotency_key: idempotencyKey,
        recipient_email: recipientEmail,
        recipient_name: recipientName || null,
        subject,
        template,
        payload,
        attachments_json: attachments,
        status: 'QUEUED',
      },
    });
  }

  // 2. Eksekusi pengiriman ke Provider
  try {
    const result = await emailProvider.sendEmail({
      to: recipientEmail,
      toName: recipientName,
      subject,
      template,
      payload,
      attachments,
    });

    const updated = await tx.emailOutbox.update({
      where: { id: outbox.id },
      data: {
        status: 'SENT',
        sent_at: new Date(),
        provider_message_id: result.messageId,
        failure_reason: null,
        last_attempt_at: new Date(),
      },
    });

    return { outbox: updated, alreadySent: false };
  } catch (error) {
    const errorTag = error.code
      ? `[${error.code}${error.responseCode ? ` ${error.responseCode}` : ''}] `
      : '';
    const failureReason = `${errorTag}${error.message || 'Unknown error'}`.slice(0, 1000);

    const failed = await tx.emailOutbox.update({
      where: { id: outbox.id },
      data: {
        status: 'FAILED',
        failure_reason: failureReason,
        retry_count: { increment: 1 },
        last_attempt_at: new Date(),
      },
    });

    // Lempar error sambil mempertahankan metadata error asli dari Nodemailer/jaringan
    const err = new Error(`Pengiriman email gagal: ${error.message}`, { cause: error });
    err.statusCode = 502;
    err.outbox = failed;
    if (error.code) err.code = error.code;
    if (error.responseCode !== undefined) err.responseCode = error.responseCode;
    if (error.command) err.command = error.command;
    if (error.response) err.response = error.response;
    if (error.errno) err.errno = error.errno;
    if (error.syscall) err.syscall = error.syscall;
    throw err;
  }
}

