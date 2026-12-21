import { randomUUID } from 'node:crypto';
import { ENV } from '../config/env.js';

/**
 * WhatsApp Notification Provider Interface
 * Mengikuti arsitektur provider modular yang siap dihubungkan dengan
 * WhatsApp Gateway resmi (Kemenag WA Gateway, Fonnte, Twilio, Wablas, dll).
 * Menggunakan MockWhatsAppProvider untuk local development & test suite.
 */
export class MockWhatsAppProvider {
  constructor() {
    this.sentMessages = [];
    this.failNext = false;
  }

  setFailNext(shouldFail = true) {
    this.failNext = shouldFail;
  }

  async sendWhatsApp({ to, message, template, payload }) {
    if (this.failNext || process.env.SIMULATE_WA_FAILURE === 'true') {
      this.failNext = false;
      throw new Error('Koneksi penyedia layanan WhatsApp gagal terhubung (Simulated WA Gateway Timeout).');
    }

    const messageId = `wa_${Date.now()}_${randomUUID().slice(0, 8)}`;
    const record = {
      messageId,
      to,
      message,
      template,
      payload,
      sentAt: new Date(),
    };
    this.sentMessages.push(record);
    return { success: true, messageId };
  }
}

export const whatsAppProvider = new MockWhatsAppProvider();

// Kirim template WhatsApp lewat Qontak Open API (Bearer token, service-chat.qontak.com).
// shortcut: access token statis tanpa refresh otomatis, tambah alur refresh_token bila token Qontak mulai kedaluwarsa.
async function sendQontakTemplate({ to, recipientName, templateId, parameters, label }) {
  if (!ENV.QONTAK_ACCESS_TOKEN || !ENV.QONTAK_CHANNEL_INTEGRATION_ID || !templateId) {
    throw new Error(`Konfigurasi WhatsApp Qontak untuk ${label} belum lengkap.`);
  }
  let response;
  try {
    response = await fetch(`${ENV.QONTAK_CHAT_API_BASE_URL}/broadcasts/whatsapp/direct`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${ENV.QONTAK_ACCESS_TOKEN}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      signal: AbortSignal.timeout(ENV.QONTAK_TIMEOUT_MS),
      body: JSON.stringify({
        to_name: recipientName || 'Pengguna LPMQ',
        to_number: normalizeWhatsAppPhone(to),
        message_template_id: templateId,
        channel_integration_id: ENV.QONTAK_CHANNEL_INTEGRATION_ID,
        language: { code: 'id' },
        parameters,
      }),
    });
  } catch (error) {
    if (error.name === 'TimeoutError' || error.name === 'AbortError') {
      const timeoutError = new Error(`Waktu tunggu pengiriman ${label} WhatsApp Qontak habis.`);
      timeoutError.statusCode = 502;
      throw timeoutError;
    }
    throw error;
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(`Qontak menolak pengiriman ${label} (HTTP ${response.status}).`);
    error.statusCode = 502;
    error.providerStatus = response.status;
    throw error;
  }
  return { success: true, messageId: result?.data?.id || `qontak_${randomUUID()}` };
}

function normalizeWhatsAppPhone(value) {
  let phone = String(value || '').trim().replace(/[\s()-]/g, '');
  if (phone.startsWith('+')) phone = phone.slice(1);
  if (phone.startsWith('08')) phone = `62${phone.slice(1)}`;
  if (!/^62\d{8,15}$/.test(phone)) {
    throw new Error('Nomor WhatsApp akun belum menggunakan format nomor Indonesia yang valid.');
  }
  return phone;
}

export async function sendWhatsAppOtp({ to, recipientName, code }) {
  if (ENV.WHATSAPP_DRIVER === 'qontak') {
    return sendQontakTemplate({
      to,
      recipientName,
      templateId: ENV.QONTAK_TEMPLATE_UUID,
      label: 'OTP',
      parameters: {
        body: [{ key: '1', value_text: code, value: 'otp' }],
        buttons: [{ index: '0', type: 'url', value: code }],
      },
    });
  }
  const result = await whatsAppProvider.sendWhatsApp({
    to: String(to || '').trim(),
    message: `Kode pemulihan kata sandi LPMQ Anda: ${code}. Kode berlaku 10 menit.`,
    template: ENV.QONTAK_TEMPLATE_NAME || 'PASSWORD_RESET',
    payload: { recipientName, resetCode: code, expiresMinutes: 10 },
  });
  return result;
}

export function isTaskWhatsAppReady() {
  return ENV.WHATSAPP_DRIVER !== 'qontak'
    || Boolean(ENV.QONTAK_ACCESS_TOKEN && ENV.QONTAK_CHANNEL_INTEGRATION_ID && ENV.QONTAK_TASK_TEMPLATE_UUID);
}

/**
 * Mengirim pesan tugas baru ke WhatsApp penerima notifikasi.
 * Template UTILITY: body {{1}} nama, {{2}} tugas, {{3}} naskah; tombol URL https://<app>/{{1}} = link tugas.
 */
export async function sendWhatsAppTaskNotification({ to, recipientName, title, manuscript, link }) {
  const phone = normalizeWhatsAppPhone(to);
  const name = recipientName || 'Pengguna LPMQ';
  const task = String(title || 'Tugas baru').slice(0, 200);
  const naskah = String(manuscript || '-').slice(0, 200);
  // Tombol template berawalan https://<domain>/, jadi path dikirim tanpa domain dan garis miring depan.
  const path = String(link || '').trim().replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '') || 'login';
  if (ENV.WHATSAPP_DRIVER !== 'qontak') {
    return whatsAppProvider.sendWhatsApp({
      to: phone,
      message: `Tugas baru di Layanan Tashih LPMQ: ${task} (Naskah: ${naskah})`,
      template: 'TASK_NOTIFICATION',
      payload: { recipientName: name, title: task, manuscript: naskah, path },
    });
  }
  return sendQontakTemplate({
    to: phone,
    recipientName: name,
    templateId: ENV.QONTAK_TASK_TEMPLATE_UUID,
    label: 'notifikasi tugas',
    parameters: {
      body: [
        { key: '1', value_text: name, value: 'nama' },
        { key: '2', value_text: task, value: 'tugas' },
        { key: '3', value_text: naskah, value: 'naskah' },
      ],
      buttons: [{ index: '0', type: 'url', value: path }],
    },
  });
}

/**
 * Mengirim notifikasi WhatsApp terkait progres pengajuan tanda tashih
 */
export async function sendWhatsAppNotification({
  registrationId,
  recipientPhone,
  recipientName,
  message,
  payload = {},
}) {
  if (!recipientPhone || typeof recipientPhone !== 'string' || !recipientPhone.trim()) {
    return null;
  }

  // Normalisasi format nomor WhatsApp
  let formattedPhone = recipientPhone.trim();
  if (formattedPhone.startsWith('08')) {
    formattedPhone = '+62' + formattedPhone.slice(1);
  }

  try {
    const result = await whatsAppProvider.sendWhatsApp({
      to: formattedPhone,
      message,
      template: payload?.template || 'REGISTRATION_NOTIFICATION',
      payload: {
        registrationId,
        recipientName,
        ...payload,
      },
    });
    return { success: true, messageId: result.messageId, phone: formattedPhone };
  } catch (error) {
    console.error(`[WhatsAppProvider] Gagal mengirim pesan ke ${formattedPhone}:`, error.message);
    return { success: false, error: error.message, phone: formattedPhone };
  }
}
