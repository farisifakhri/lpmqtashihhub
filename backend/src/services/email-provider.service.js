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
  constructor() {
    this.sentMessages = [];
    this.failNext = false;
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

    if (process.env.NODE_ENV !== 'test') {
      const recipient = toName ? `${toName} <${to}>` : to;
      console.log('\n┌────────────────────────────────────────────────────────────────────────┐');
      console.log('│ [INTERNAL EMAIL DRIVER] Simulated Email Outbox                          │');
      console.log('├────────────────────────────────────────────────────────────────────────┤');
      console.log(`│ Kepada   : ${recipient}`);
      console.log(`│ Subjek   : ${subject}`);
      console.log(`│ Template : ${template || '-'}`);
      if (payload?.action_url || payload?.reset_url || payload?.revision_url) {
        console.log(`│ Tautan   : ${payload.action_url || payload.reset_url || payload.revision_url}`);
      }
      if (payload?.token) {
        console.log(`│ Token    : ${payload.token}`);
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

// Isi email (teks & HTML) per template; dipakai bersama oleh pengirim SMTP dan API Brevo
// agar tampilan email tidak berbeda antar jalur pengiriman.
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
        const instructions = 'Kembali ke halaman login, pilih “Lupa kata sandi?” lalu “Sudah memiliki token reset?” dan masukkan kode ini.';
        messageText = [
          `Halo${toName ? ` ${toName}` : ''},`,
          '',
          'Kami menerima permintaan untuk mengatur ulang kata sandi akun LPMQ Anda.',
          `Kode pemulihan: ${payload.resetCode}`,
          '',
          instructions,
          `Kode berlaku selama ${expiresMinutes} menit dan hanya dapat digunakan satu kali.`,
          'Jika Anda tidak meminta pengaturan ulang ini, abaikan email ini.',
        ].join('\n');
        html = `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#1f2937"><p>Halo${name},</p><p>Kami menerima permintaan untuk mengatur ulang kata sandi akun LPMQ Anda.</p><p>Kode pemulihan:</p><p style="font-size:28px;font-weight:bold;letter-spacing:6px;color:#14532d">${escapeHtml(payload.resetCode)}</p><p>${escapeHtml(instructions)}</p><p>Kode berlaku selama ${expiresMinutes} menit dan hanya dapat digunakan satu kali.</p><p>Jika Anda tidak meminta pengaturan ulang ini, abaikan email ini.</p></div>`;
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
  constructor() {
    this.transporter = nodemailer.createTransport({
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

// Pengiriman lewat API HTTP Brevo, untuk server yang memblokir port SMTP keluar.
export class BrevoEmailProvider {
  constructor() {
    if (!ENV.BREVO_API_KEY) fail(500, 'Pengiriman email Brevo belum dapat digunakan karena BREVO_API_KEY belum diisi pada konfigurasi server.');
  }

  async sendEmail({ to, toName, subject, template, payload, attachments }) {
    const { messageText, html } = renderEmailBody({ toName, template, payload });
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), ENV.SMTP_TIMEOUT_MS);
    let response;
    let body;
    try {
      response = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': ENV.BREVO_API_KEY, 'content-type': 'application/json', accept: 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          sender: { email: ENV.MAIL_FROM_ADDRESS, name: ENV.MAIL_FROM_NAME },
          to: [toName ? { email: to, name: toName } : { email: to }],
          subject,
          textContent: messageText,
          htmlContent: html,
          ...(template ? { headers: { 'X-LPMQ-Template': template } } : {}),
          ...(Array.isArray(attachments) && attachments.length
            ? { attachment: attachments.map((a) => ({ name: a.filename, content: Buffer.from(a.content).toString('base64') })) }
            : {}),
        }),
      });
      body = await response.json().catch(() => ({}));
    } catch (err) {
      throw new Error(err.name === 'AbortError'
        ? `Pengiriman email via Brevo melebihi batas waktu ${ENV.SMTP_TIMEOUT_MS} ms.`
        : `Koneksi ke layanan email Brevo gagal: ${err.message}`);
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      throw new Error(`Layanan email Brevo menolak pengiriman (HTTP ${response.status}): ${body?.message || 'tanpa keterangan'}`);
    }
    return { success: true, messageId: body?.messageId || `brevo_${randomUUID().slice(0, 8)}` };
  }
}

// Never send real emails from the test runtime, even if .env selects a live driver.
const liveProviders = { smtp: SmtpEmailProvider, brevo: BrevoEmailProvider };
const LiveProvider = ENV.NODE_ENV === 'test' ? null : liveProviders[ENV.MAIL_DRIVER];
export const emailProvider = LiveProvider ? new LiveProvider() : new MockEmailProvider();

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
    const failed = await tx.emailOutbox.update({
      where: { id: outbox.id },
      data: {
        status: 'FAILED',
        failure_reason: error.message,
        retry_count: { increment: 1 },
        last_attempt_at: new Date(),
      },
    });

    // Lempar error agar pemanggil tahu pengiriman gagal
    const err = new Error(`Pengiriman email gagal: ${error.message}`);
    err.statusCode = 502;
    err.outbox = failed;
    throw err;
  }
}

