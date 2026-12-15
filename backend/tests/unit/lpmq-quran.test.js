import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  getOfficialVerse,
  isValidSurahAyah,
  normalizeOfficialVerse,
  resetQuranServiceState,
} from '../../src/services/lpmq-quran.service.js';

async function withTempCacheDir(fn) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lpmq-quran-test-'));
  resetQuranServiceState();
  try {
    await fn(dir);
  } finally {
    resetQuranServiceState();
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test('normalizes an official verse response without exposing API credentials', () => {
  const verse = normalizeOfficialVerse({
    data: [{
      ayat: 1,
      teks_msi_usmani: 'بِسْمِ اللَّهِ',
      terjemah: 'Dengan nama Allah.',
    }],
  }, 1, 1, 'Al-Fatihah');
  assert.deepEqual(verse, {
    arabic: 'بِسْمِ اللَّهِ',
    translation: 'Dengan nama Allah.',
    footnote: null,
    source: 'QS. Al-Fatihah: 1',
    provider: 'LPMQ',
  });
});

test('isValidSurahAyah validates ayah boundaries per surah', () => {
  assert.equal(isValidSurahAyah(1, 7), true);
  assert.equal(isValidSurahAyah(1, 8), false);
  assert.equal(isValidSurahAyah(115, 1), false);
  assert.equal(isValidSurahAyah(15, 9), true);
});

test('hybrid mode caches full surah response to disk and serves subsequent verses from cache', async () => {
  await withTempCacheDir(async (cacheDir) => {
    const calledUrls = [];
    const fetchMock = async (url) => {
      calledUrls.push(url);
      if (url.includes('/ayat/local/1')) {
        return {
          ok: true,
          json: async () => ({
            data: [
              { ayat: 1, teks_msi_usmani: 'بِسْمِ اللَّهِ', terjemah: 'Dengan nama Allah.' },
              { ayat: 2, teks_msi_usmani: 'الْحَمْدُ لِلَّهِ', terjemah: 'Segala puji bagi Allah.' },
            ],
          }),
        };
      }
      return {
        ok: true,
        json: async () => ({ data: [{ nama: 'Al-Fatihah' }] }),
      };
    };

    const first = await getOfficialVerse(1, 1, {
      mode: 'hybrid',
      apiBaseUrl: 'https://proxy.internal.test/api-alquran',
      username: 'tester',
      token: 'secret',
      cacheDir,
      fetchImpl: fetchMock,
    });
    assert.equal(first.source, 'QS. Al-Fatihah: 1');
    assert.equal(first.provider, 'LPMQ');
    assert.equal(calledUrls[0], 'https://proxy.internal.test/api-alquran/ayat/local/1');
    const callsAfterFirst = calledUrls.length;

    // Bersihkan cache memori untuk memastikan pembacaan tetap berhasil dari disk cache
    resetQuranServiceState();

    const second = await getOfficialVerse(1, 2, {
      mode: 'hybrid',
      apiBaseUrl: 'https://proxy.internal.test/api-alquran',
      username: 'tester',
      token: 'secret',
      cacheDir,
      fetchImpl: fetchMock,
    });
    assert.equal(second.source, 'QS. Al-Fatihah: 2');
    assert.equal(second.translation, 'Segala puji bagi Allah.');
    assert.equal(second.cached, true);
    assert.equal(calledUrls.length, callsAfterFirst);
  });
});

test('hybrid mode falls back to curated local verses on firewall timeout and respects cooldown', async () => {
  await withTempCacheDir(async (cacheDir) => {
    let upstreamAttempts = 0;
    const blockedFetch = async () => {
      upstreamAttempts += 1;
      throw new Error('connect ETIMEDOUT 103.x.x.x:443');
    };

    const fallback1 = await getOfficialVerse(15, 9, {
      mode: 'hybrid',
      username: 'tester',
      token: 'secret',
      cacheDir,
      cooldownMs: 60000,
      fetchImpl: blockedFetch,
    });
    assert.equal(fallback1.provider, 'LPMQ_LOCAL_FALLBACK');
    assert.equal(fallback1.isFallback, true);
    assert.equal(fallback1.source, 'QS. Al-Hijr: 9');
    assert.equal(upstreamAttempts, 1);

    // Permintaan berikutnya selama cooldown tidak mencoba ulang koneksi yang terblokir
    const fallback2 = await getOfficialVerse(54, 17, {
      mode: 'hybrid',
      username: 'tester',
      token: 'secret',
      cacheDir,
      cooldownMs: 60000,
      fetchImpl: blockedFetch,
    });
    assert.equal(fallback2.provider, 'LPMQ_LOCAL_FALLBACK');
    assert.equal(fallback2.isFallback, true);
    assert.equal(fallback2.source, 'QS. Al-Qamar: 17');
    assert.equal(upstreamAttempts, 1);
  });
});

test('remote mode rejects with 502 when firewall blocks upstream while hybrid succeeds offline without credentials', async () => {
  await withTempCacheDir(async (cacheDir) => {
    const offline = await getOfficialVerse(1, 1, {
      mode: 'hybrid',
      username: null,
      token: null,
      cacheDir,
      fetchImpl: async () => { throw new Error('ECONNREFUSED'); },
    });
    assert.equal(offline.provider, 'LPMQ_LOCAL_FALLBACK');
    assert.equal(offline.source, 'QS. Al-Fatihah: 1');

    await assert.rejects(
      () => getOfficialVerse(1, 1, {
        mode: 'remote',
        username: 'tester',
        token: 'secret',
        cacheDir,
        fetchImpl: async () => { throw new Error('ECONNREFUSED'); },
      }),
      err => (err?.statusCode ?? err?.status) === 502
    );
  });
});
