import app from './app.js';
import { ENV } from './config/env.js';
import { prisma } from './config/database.js';
import { markOverdue } from './services/sla.service.js';
import { autoSyncGoogleHolidays } from './services/calendar.service.js';
import { retryFailedVerificationEmails } from './services/verification-review.service.js';
import { dispatchPendingWhatsAppNotifications } from './services/notification.service.js';
import { runSupervisionReminders } from './services/supervision-reminder.service.js';

const startServer = async () => {
  app.listen(ENV.PORT, '0.0.0.0', () => {
    console.log(`🚀 LPMQ Backend Server berjalan di http://localhost:${ENV.PORT}`);
    console.log(`📡 API Base URL: http://localhost:${ENV.PORT}/api/v1`);
    console.log(`🩺 Health Check: http://localhost:${ENV.PORT}/api/v1/health`);
  });

  let checkingSla = false;
  const checkSla = async () => {
    if (checkingSla) return;
    checkingSla = true;
    try { await markOverdue(); } catch (error) { console.error('Pemeriksaan SLA gagal:', error.message); }
    finally { checkingSla = false; }
  };

  try {
    // Verifikasi koneksi basis data
    await prisma.$connect();
    console.log('✅ Database berhasil terhubung via Prisma.');
  } catch (error) {
    console.error('❌ Koneksi database gagal saat startup:', error.message);
    console.warn('⚠️ Server tetap dibuka; endpoint health akan mengembalikan 503 sampai database dapat dijangkau.');
    console.log('💡 Pastikan DATABASE_URL benar dan database dapat dijangkau dari server aplikasi.');
  }

  void checkSla();
  setInterval(checkSla, 60_000).unref();

  let dispatchingWa = false;
  const dispatchWa = async () => {
    if (dispatchingWa) return;
    dispatchingWa = true;
    try { await dispatchPendingWhatsAppNotifications(); } catch (error) { console.error('Kirim WhatsApp tugas gagal:', error.message); }
    finally { dispatchingWa = false; }
  };
  setInterval(dispatchWa, 30_000).unref();

  // Libur nasional & cuti bersama dari Google Calendar: saat start lalu tiap 24 jam.
  const syncHolidays = () => autoSyncGoogleHolidays()
    .then(result => console.log('📅 Sinkron libur Google:', JSON.stringify(result)))
    .catch(error => console.error('Sinkron libur Google gagal:', error.message));
  void syncHolidays();
  setInterval(syncHolidays, 24 * 3600_000).unref();

  // Email hasil verifikasi yang gagal (hasil sudah tampil di portal): coba ulang tiap 15 menit.
  const retryResultEmails = () => retryFailedVerificationEmails()
    .then(result => { if (result.checked) console.log('📧 Kirim ulang email hasil verifikasi:', JSON.stringify(result)); })
    .catch(error => console.error('Kirim ulang email hasil verifikasi gagal:', error.message));
  setInterval(retryResultEmails, 15 * 60_000).unref();

  // Tenggat temuan, laporan tertunda, dan masa berlaku STT: tiap jam, masing-masing hanya sekali per hari/ambang.
  const superviseDeadlines = () => runSupervisionReminders()
    .catch(error => console.error('Pengingat pembinaan & pengawasan gagal:', error.message));
  void superviseDeadlines();
  setInterval(superviseDeadlines, 3600_000).unref();
};

startServer();
