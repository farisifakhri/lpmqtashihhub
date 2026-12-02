import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail } from './workflow-utils.js';
import { ENV } from '../config/env.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CURATED_VERSES_PATH = path.resolve(__dirname, '../assets/quran/curated-verses.json');
const CURATED_VERSES = JSON.parse(readFileSync(CURATED_VERSES_PATH, 'utf8'));

export const DEFAULT_LPMQ_QURAN_API_BASE = 'https://quran-api.lpmqkemenag.id/api-alquran';

export const SURAH_AYAH_COUNTS = [
  7, 286, 200, 176, 120, 165, 206, 75, 129, 109, 123, 111, 43, 52, 99, 128,
  111, 110, 98, 135, 112, 78, 118, 64, 77, 227, 93, 88, 69, 60, 34, 30,
  73, 54, 45, 83, 182, 88, 75, 85, 54, 53, 89, 59, 37, 35, 38, 29,
  18, 45, 60, 49, 62, 55, 78, 96, 29, 22, 24, 13, 14, 11, 11, 18,
  12, 12, 30, 52, 52, 44, 28, 28, 20, 56, 40, 31, 50, 40, 46, 42,
  29, 19, 36, 25, 22, 17, 19, 26, 30, 20, 15, 21, 11, 8, 8, 19,
  5, 8, 8, 11, 11, 8, 3, 9, 5, 4, 7, 3, 6, 3, 5, 4, 5, 6,
];

const firstText = (...values) => values.find(value => typeof value === 'string' && value.trim())?.trim() || null;

const surahMemoryCache = new Map();
let upstreamBlockedUntil = 0;

/** Membersihkan cache memori & cooldown upstream (berguna untuk pengujian unit). */
export function resetQuranServiceState() {
  surahMemoryCache.clear();
  upstreamBlockedUntil = 0;
}

export function isValidSurahAyah(surahNumber, ayahNumber) {
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > SURAH_AYAH_COUNTS.length) {
    return false;
  }
  const maxAyah = SURAH_AYAH_COUNTS[surahNumber - 1];
  return Number.isInteger(ayahNumber) && ayahNumber >= 1 && ayahNumber <= maxAyah;
}

export function normalizeOfficialVerse(payload, surahNumber, ayahNumber, surahName = null) {
  const body = payload?.data ?? payload?.result ?? payload;
  const verses = Array.isArray(body) ? body : Array.isArray(body?.ayat) ? body.ayat : [body];
  const verse = verses.find(item => Number(item?.ayat ?? item?.no_ayat ?? item?.nomor_ayat) === ayahNumber);
  if (!verse) fail(404, 'Ayat yang diminta tidak ditemukan pada respons API Qur’an LPMQ.');
  const arabic = firstText(verse?.teks_msi_usmani, verse?.arab, verse?.arabic, verse?.teks_arab, verse?.teksArab, verse?.text?.arab);
  const translation = firstText(verse?.terjemah, verse?.terjemahan, verse?.teks_terjemah, verse?.translation?.id, verse?.translation);
  const resolvedSurahName = firstText(surahName, verse?.nama_surah, verse?.nama_surat, verse?.surah?.nama, verse?.surah?.name);
  if (!arabic) fail(502, 'Respons ayat API Qur’an LPMQ belum sesuai format yang didukung.');
  return {
    arabic,
    translation,
    footnote: firstText(verse?.teks_foot),
    source: `QS. ${resolvedSurahName || `Surah ${surahNumber}`}: ${ayahNumber}`,
    provider: 'LPMQ',
  };
}

function resolveRuntimeConfig(options = {}) {
  const rawMode = options.mode ?? ENV.LPMQ_QURAN_MODE ?? process.env.LPMQ_QURAN_MODE ?? 'hybrid';
  const mode = String(rawMode).toLowerCase();
  const rawBaseUrl =
    options.apiBaseUrl
    ?? ENV.LPMQ_QURAN_API_BASE_URL
    ?? process.env.LPMQ_QURAN_API_BASE_URL
    ?? DEFAULT_LPMQ_QURAN_API_BASE;
  const apiBaseUrl = String(rawBaseUrl).replace(/\/+$/, '');
  const username = options.username ?? ENV.LPMQ_QURAN_USERNAME ?? process.env.LPMQ_QURAN_USERNAME ?? null;
  const token = options.token ?? ENV.LPMQ_QURAN_TOKEN ?? process.env.LPMQ_QURAN_TOKEN ?? null;
  const timeoutMsRaw = Number(options.timeoutMs ?? ENV.LPMQ_QURAN_TIMEOUT_MS ?? 8000);
  const timeoutMs = Number.isFinite(timeoutMsRaw) && timeoutMsRaw > 0 ? timeoutMsRaw : 8000;
  const cooldownMsRaw = Number(options.cooldownMs ?? ENV.LPMQ_QURAN_RETRY_COOLDOWN_MS ?? 300000);
  const cooldownMs = Number.isFinite(cooldownMsRaw) && cooldownMsRaw >= 0 ? cooldownMsRaw : 300000;
  const cacheDirRaw = options.cacheDir ?? ENV.LPMQ_QURAN_CACHE_DIR ?? './storage/quran-cache';
  const cacheDir = path.resolve(String(cacheDirRaw));
  const fetchImpl = options.fetchImpl ?? fetch;

  return { mode, apiBaseUrl, username, token, timeoutMs, cooldownMs, cacheDir, fetchImpl };
}

function buildCachePath(cacheDir, surahNumber) {
  return path.join(cacheDir, `surah-${String(surahNumber).padStart(3, '0')}.json`);
}

async function readSurahCache(cacheDir, surahNumber) {
  const memoryKey = `${cacheDir}:${surahNumber}`;
  if (surahMemoryCache.has(memoryKey)) {
    return surahMemoryCache.get(memoryKey);
  }
  const filePath = buildCachePath(cacheDir, surahNumber);
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && parsed.payload) {
      surahMemoryCache.set(memoryKey, parsed);
      return parsed;
    }
  } catch {
    // Cache belum ada atau korup — lanjutkan ke sumber berikutnya.
  }
  return null;
}

async function writeSurahCache(cacheDir, surahNumber, entry) {
  const memoryKey = `${cacheDir}:${surahNumber}`;
  surahMemoryCache.set(memoryKey, entry);
  const filePath = buildCachePath(cacheDir, surahNumber);
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  try {
    await fs.mkdir(cacheDir, { recursive: true });
    await fs.writeFile(tmpPath, JSON.stringify(entry), 'utf8');
    await fs.rename(tmpPath, filePath);
  } catch {
    // Abaikan kegagalan penulisan disk (mis. container read-only) agar layanan tetap berjalan.
    await fs.rm(tmpPath, { force: true }).catch(() => {});
  }
}

async function requestOfficial(apiBaseUrl, endpointPath, username, token, timeoutMs, fetchImpl) {
  let response;
  try {
    response = await fetchImpl(`${apiBaseUrl}${endpointPath}`, {
      headers: { user: username, Authorization: token, Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    fail(502, 'API Qur’an LPMQ belum dapat dihubungi.');
  }
  if (!response.ok) fail(502, 'API Qur’an LPMQ menolak permintaan ayat.');
  let payload;
  try {
    payload = await response.json();
  } catch {
    fail(502, 'Respons API Qur’an LPMQ bukan JSON yang valid.');
  }
  if (payload?.error || payload?.res === false || payload?.code === 401) {
    fail(502, 'Autentikasi API Qur’an LPMQ gagal.');
  }
  return payload;
}

/** Mengambil satu surah penuh dari API resmi LPMQ lalu menyimpannya ke cache persisten. */
export async function syncSurahToCache(surahNumber, options = {}) {
  if (!Number.isInteger(surahNumber) || surahNumber < 1 || surahNumber > SURAH_AYAH_COUNTS.length) {
    fail(400, 'Nomor surah tidak valid.');
  }
  const { apiBaseUrl, username, token, timeoutMs, cacheDir, fetchImpl } = resolveRuntimeConfig(options);
  if (!username || !token) {
    fail(503, 'Akses API Qur’an LPMQ belum dikonfigurasi pada server.');
  }

  const payload = await requestOfficial(apiBaseUrl, `/ayat/local/${surahNumber}`, username, token, timeoutMs, fetchImpl);
  let surahName = null;
  try {
    const metadata = await requestOfficial(apiBaseUrl, `/surah/local/${surahNumber}/1`, username, token, timeoutMs, fetchImpl);
    surahName = firstText(metadata?.data?.[0]?.nama, metadata?.data?.nama);
  } catch {
    // Nomor surah tetap memadai bila metadata nama surah gagal diambil.
  }

  const entry = {
    surahNumber,
    surahName,
    payload,
    cachedAt: new Date().toISOString(),
  };
  await writeSurahCache(cacheDir, surahNumber, entry);
  upstreamBlockedUntil = 0;
  return entry;
}

/** Memilih ayat fallback resmi dari koleksi kurasi lokal agar tombol "Ayat lain" tetap variatif saat offline/kena firewall. */
export function resolveLocalFallbackVerse(surahNumber, ayahNumber) {
  const exact = CURATED_VERSES.find(item => item.surah === surahNumber && item.ayah === ayahNumber);
  const index = Math.abs((surahNumber * 31 + ayahNumber) % CURATED_VERSES.length);
  const picked = exact || CURATED_VERSES[index];
  return {
    arabic: picked.arabic,
    translation: picked.translation,
    footnote: picked.footnote || null,
    source: picked.source,
    provider: 'LPMQ_LOCAL_FALLBACK',
    isFallback: true,
  };
}

export async function getOfficialVerse(surahNumber, ayahNumber, options = {}) {
  if (!isValidSurahAyah(surahNumber, ayahNumber)) {
    fail(400, 'Nomor surah atau ayat tidak valid.');
  }

  const config = resolveRuntimeConfig(options);
  const { mode, username, token, cooldownMs, cacheDir } = config;

  // 1. Selalu utamakan cache surah persisten bila sudah tersimpan di memori/disk
  const cachedEntry = await readSurahCache(cacheDir, surahNumber);
  if (cachedEntry) {
    return {
      ...normalizeOfficialVerse(cachedEntry.payload, surahNumber, ayahNumber, cachedEntry.surahName),
      cached: true,
    };
  }

  // 2. Mode local-only langsung melayani dari koleksi lokal tanpa koneksi keluar
  if (mode === 'local') {
    return resolveLocalFallbackVerse(surahNumber, ayahNumber);
  }

  // 3. Cek ketersediaan kredensial dan cooldown firewall/jaringan
  const hasCredentials = Boolean(username && token);
  const isCoolingDown = Date.now() < upstreamBlockedUntil;

  if (!hasCredentials || isCoolingDown) {
    if (mode === 'remote') {
      if (!hasCredentials) fail(503, 'Akses API Qur’an LPMQ belum dikonfigurasi pada server.');
      fail(502, 'API Qur’an LPMQ sedang dalam jeda pemulihan koneksi.');
    }
    return resolveLocalFallbackVerse(surahNumber, ayahNumber);
  }

  // 4. Coba ambil dari API resmi (atau proxy URL) lalu simpan seluruh surah ke cache
  try {
    const synced = await syncSurahToCache(surahNumber, config);
    return normalizeOfficialVerse(synced.payload, surahNumber, ayahNumber, synced.surahName);
  } catch (error) {
    const statusCode = error?.statusCode ?? error?.status;
    if (statusCode === 502 && cooldownMs > 0) {
      upstreamBlockedUntil = Date.now() + cooldownMs;
    }
    if (mode === 'remote' || statusCode === 404) {
      throw error;
    }
    return resolveLocalFallbackVerse(surahNumber, ayahNumber);
  }
}

export async function syncAllSurahsToCache(options = {}) {
  const results = { total: SURAH_AYAH_COUNTS.length, synced: 0, failed: [] };
  for (let surah = 1; surah <= SURAH_AYAH_COUNTS.length; surah += 1) {
    try {
      await syncSurahToCache(surah, options);
      results.synced += 1;
    } catch (error) {
      results.failed.push({ surah, message: error?.message || 'Gagal sinkronisasi' });
    }
  }
  return results;
}
