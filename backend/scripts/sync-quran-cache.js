import { ENV } from '../src/config/env.js';
import { syncAllSurahsToCache, syncSurahToCache } from '../src/services/lpmq-quran.service.js';

const args = process.argv.slice(2);
const surahArg = args.find(arg => arg.startsWith('--surah='));

async function main() {
  if (!ENV.LPMQ_QURAN_USERNAME || !ENV.LPMQ_QURAN_TOKEN) {
    console.error('LPMQ_QURAN_USERNAME dan LPMQ_QURAN_TOKEN wajib diisi di .env sebelum sinkronisasi cache.');
    process.exit(1);
  }

  console.log(`Menyinkronkan cache Al-Qur'an LPMQ dari ${ENV.LPMQ_QURAN_API_BASE_URL} ke ${ENV.LPMQ_QURAN_CACHE_DIR}...`);

  if (surahArg) {
    const surahNumber = Number(surahArg.split('=')[1]);
    const entry = await syncSurahToCache(surahNumber);
    console.log(`Surah ${entry.surahNumber} (${entry.surahName || 'tanpa nama'}) berhasil disimpan ke cache.`);
    return;
  }

  const summary = await syncAllSurahsToCache();
  console.log(`Selesai: ${summary.synced}/${summary.total} surah tersimpan ke cache.`);
  if (summary.failed.length > 0) {
    console.warn(`Gagal (${summary.failed.length}):`, summary.failed.slice(0, 10));
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error('Sinkronisasi cache Al-Qur\'an gagal:', error?.message || error);
  process.exit(1);
});
