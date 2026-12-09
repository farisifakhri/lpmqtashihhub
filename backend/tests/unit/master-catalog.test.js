import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { prisma } from '../../src/config/database.js';
import {
  codeFromName,
  createCatalogItem,
  deleteCatalogItem,
  letterItemsFor,
  listFormChoices,
  resolveFormSelection,
  updateCatalogItem,
} from '../../src/services/master-catalog.service.js';
import {
  catalogItemIdSchema,
  createCatalogItemSchema,
  MASTER_CATALOG_CATEGORIES,
  MASTER_CODE_PATTERN,
  updateCatalogItemSchema,
} from '../../src/validators/master-catalog.validator.js';

/** Ganti delegate Prisma sementara selama `fn` berjalan. */
async function withDelegates(delegates, fn) {
  const originals = Object.fromEntries(Object.keys(delegates).map((key) => [key, Object.getOwnPropertyDescriptor(prisma, key)]));
  try {
    for (const [key, value] of Object.entries(delegates)) Object.defineProperty(prisma, key, { configurable: true, value });
    return await fn();
  } finally {
    for (const [key, original] of Object.entries(originals)) {
      if (original) Object.defineProperty(prisma, key, original);
      else delete prisma[key];
    }
  }
}

const admin = { id: 'admin-1', roles: ['SUPERADMIN'] };

const ROWS = [
  { id: 'id-yasin', code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', category: 'MUSHAF', download_url: 'https://contoh.id/yasin', display_order: 0, is_active: true },
  { id: 'id-braille', code: 'PEDOMAN_BRAILLE', name: 'Pedoman Braille', category: 'BRAILLE', download_url: null, display_order: 1, is_active: false },
];

/** Katalog tiruan yang cukup meniru filter Prisma untuk service ini. */
function fakeCatalogStore(rows = ROWS) {
  const state = { rows: rows.map((row) => ({ ...row })), audits: [] };
  const match = (row, where = {}) => (!where.code?.in || where.code.in.includes(row.code))
    && (where.code?.startsWith === undefined || row.code.startsWith(where.code.startsWith))
    && (where.is_active === undefined || row.is_active === where.is_active)
    && (where.name === undefined || row.name.toLowerCase() === where.name.toLowerCase())
    && (where.NOT?.id === undefined || row.id !== where.NOT.id);
  const pick = (row, select) => (select ? Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])) : row);
  const catalog = {
    findMany: async ({ where, select } = {}) => state.rows.filter((row) => match(row, where)).map((row) => pick(row, select)),
    findFirst: async ({ where, select } = {}) => {
      const row = state.rows.find((item) => match(item, where));
      return row ? pick(row, select) : null;
    },
    findUnique: async ({ where, select }) => {
      const row = state.rows.find((item) => item.id === where.id);
      return row ? pick(row, select) : null;
    },
    aggregate: async () => ({ _max: { display_order: Math.max(-1, ...state.rows.map((row) => row.display_order)) } }),
    create: async ({ data }) => {
      const row = { id: `id-${state.rows.length + 1}`, ...data };
      state.rows.push(row);
      return row;
    },
    update: async ({ where, data }) => {
      const row = state.rows.find((item) => item.id === where.id);
      Object.assign(row, data);
      return { ...row };
    },
    delete: async ({ where }) => { state.rows = state.rows.filter((row) => row.id !== where.id); },
  };
  const tx = { masterMushafCatalogItem: catalog, auditLog: { create: async ({ data }) => state.audits.push(data) } };
  const delegates = { masterMushafCatalogItem: catalog, $transaction: async (fn) => fn(tx) };
  return { state, delegates };
}

test('skema katalog: nama wajib, kategori dikenal, tautan unduh hanya http(s) dan boleh dikosongkan', () => {
  const create = (body) => createCatalogItemSchema.body.safeParse(body);
  assert.deepEqual(create({ name: '  Mushaf Baru ' }).data, { name: 'Mushaf Baru', category: 'LAINNYA', is_active: true });
  assert.equal(create({ name: 'Mushaf Baru', download_url: ' https://drive.google.com/x ' }).data.download_url, 'https://drive.google.com/x');
  assert.equal(create({ name: 'Mushaf Baru', download_url: '' }).data.download_url, null);
  // Non-ASCII di-encode agar tercetak utuh di PDF surat
  assert.equal(create({ name: 'Mushaf Baru', download_url: 'https://contoh.id/mushaf ü.pdf' }).data.download_url, 'https://contoh.id/mushaf%20%C3%BC.pdf');
  for (const download_url of ['javascript:alert(1)', 'data:text/html,x', 'ftp://contoh.id/a', 'drive.google.com/x']) {
    assert.equal(create({ name: 'Mushaf Baru', download_url }).success, false, download_url);
  }
  assert.equal(create({ name: 'ab' }).success, false);
  assert.equal(create({ name: 'Mushaf Baru', category: 'KOMIK' }).success, false);
  // Kode dibuat server dan tidak dapat dikirim klien
  assert.equal(create({ name: 'Mushaf Baru', code: 'KODE_SENDIRI' }).success, false);

  assert.equal(updateCatalogItemSchema.body.safeParse({}).success, false);
  assert.deepEqual(updateCatalogItemSchema.body.parse({ download_url: '' }), { download_url: null });
  assert.equal(updateCatalogItemSchema.body.parse({ is_active: 'false' }).is_active, false);
  assert.equal(catalogItemIdSchema.params.safeParse({ id: 'bukan-uuid' }).success, false);
  assert.deepEqual(MASTER_CATALOG_CATEGORIES, ['MUSHAF', 'ISYARAT', 'BRAILLE', 'LAINNYA']);
});

test('kode master dibuat dari nama: huruf kapital, tanpa tanda baca, maks. 50 karakter', () => {
  assert.equal(codeFromName("Mushaf Al-Qur'an Isyarat 30 Juz"), 'MUSHAF_AL_QUR_AN_ISYARAT_30_JUZ');
  assert.equal(codeFromName('Édisi Ñusantara'), 'EDISI_NUSANTARA');
  assert.equal(codeFromName('!!'), 'MASTER');
  assert.ok(codeFromName('Mushaf '.repeat(20)).length <= 50);
  assert.match(codeFromName('Mushaf '.repeat(20)), MASTER_CODE_PATTERN);
});

test('migrasi mengisi 13 master bawaan dengan kode unik, kategori dikenal, dan tanpa tautan', async () => {
  const sql = await readFile(new URL('../../prisma/migrations/20261209100000_master_mushaf_catalog/migration.sql', import.meta.url), 'utf8');
  const rows = [...sql.matchAll(/\(UUID\(\), '([A-Z0-9_]+)', '((?:[^']|'')+)', '([A-Z]+)', NULL, (\d+), true/g)];
  assert.equal(rows.length, 13);
  assert.equal(new Set(rows.map((row) => row[1])).size, 13);
  assert.ok(rows.every((row) => MASTER_CODE_PATTERN.test(row[1]) && MASTER_CATALOG_CATEGORIES.includes(row[3])));
  assert.ok(rows.some((row) => row[1] === 'YASIN_TAHLIL' && row[2] === 'Yasin dan Tahlil'));
});

test('formulir penerbit hanya menerima master yang tampil, tanpa tautan unduh', async () => {
  const { delegates } = fakeCatalogStore();
  await withDelegates(delegates, async () => {
    assert.deepEqual(await listFormChoices(), [{ kode: 'YASIN_TAHLIL', label: 'Yasin dan Tahlil', kategori: 'MUSHAF' }]);
    assert.deepEqual(await resolveFormSelection(['YASIN_TAHLIL']), [{ code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil' }]);
    for (const codes of [['YASIN_TAHLIL', 'PEDOMAN_BRAILLE'], ['TIDAK_ADA']]) {
      await assert.rejects(resolveFormSelection(codes),
        (err) => err.statusCode === 400 && err.code === 'MASTER_NOT_AVAILABLE' && err.errors[0].field === 'jenis_mushaf');
    }
  });
});

test('surat memakai nama & tautan terbaru katalog (termasuk yang disembunyikan); master terhapus memakai nama saat diajukan', async () => {
  const { delegates } = fakeCatalogStore();
  await withDelegates(delegates, async () => {
    const items = await letterItemsFor({
      mushaf_type: 'YASIN_TAHLIL,PEDOMAN_BRAILLE,MASTER_LAMA',
      mushaf_type_label: 'Yasin dan Tahlil, Pedoman Braille, Master Lama',
    });
    assert.deepEqual(items, [
      { code: 'YASIN_TAHLIL', name: 'Yasin dan Tahlil', download_url: 'https://contoh.id/yasin' },
      { code: 'PEDOMAN_BRAILLE', name: 'Pedoman Braille', download_url: null },
      { code: 'MASTER_LAMA', name: 'Master Lama', download_url: null },
    ]);
  });
});

test('menambah master: kode unik dari nama, urutan paling belakang, tercatat di audit', async () => {
  const { state, delegates } = fakeCatalogStore([
    ...ROWS,
    { id: 'id-baru', code: 'MUSHAF_BARU', name: 'Mushaf Lama', category: 'MUSHAF', download_url: null, display_order: 5, is_active: true },
  ]);
  await withDelegates(delegates, async () => {
    const item = await createCatalogItem({
      data: { name: 'Mushaf Baru', category: 'MUSHAF', download_url: 'https://contoh.id/baru', is_active: true },
      user: admin,
    });
    assert.equal(item.code, 'MUSHAF_BARU_2');
    assert.equal(item.display_order, 6);
    assert.equal(item.download_url, 'https://contoh.id/baru');
    assert.equal(state.audits[0].action, 'MASTER_CATALOG_ITEM_CREATED');

    // Nama kembar (tanpa membedakan huruf besar/kecil) ditolak
    await assert.rejects(createCatalogItem({ data: { name: 'yasin dan tahlil' }, user: admin }), (err) => err.statusCode === 409);
  });
});

test('mengubah master hanya mengirim kolom yang berubah dan mencatat nilai sebelumnya', async () => {
  const { state, delegates } = fakeCatalogStore();
  await withDelegates(delegates, async () => {
    const item = await updateCatalogItem({ id: 'id-braille', data: { download_url: 'https://contoh.id/braille', is_active: true }, user: admin });
    assert.equal(item.download_url, 'https://contoh.id/braille');
    assert.equal(item.is_active, true);
    assert.equal(item.name, 'Pedoman Braille');
    assert.equal(state.audits[0].action, 'MASTER_CATALOG_ITEM_UPDATED');
    assert.equal(state.audits[0].before_json.download_url, null);
    assert.equal(state.audits[0].after_json.download_url, 'https://contoh.id/braille');

    await assert.rejects(updateCatalogItem({ id: 'id-braille', data: { name: 'Yasin dan Tahlil' }, user: admin }), (err) => err.statusCode === 409);
    await assert.rejects(updateCatalogItem({ id: 'tidak-ada', data: { name: 'Apa Saja' }, user: admin }), (err) => err.statusCode === 404);
  });
});

test('master yang dipilih permohonan yang masih diproses tidak dapat dihapus', async () => {
  const { state, delegates } = fakeCatalogStore();
  let requests = [
    { request_code: 'PMQ-1', mushaf_type: 'PEDOMAN_BRAILLE,YASIN_TAHLIL' },
  ];
  const masterMushafRequest = {
    findMany: async ({ where }) => {
      assert.deepEqual(where.status.in, ['DIAJUKAN', 'MENUNGGU_TTE']);
      return requests.filter((request) => request.mushaf_type.includes(where.mushaf_type.contains));
    },
  };
  await withDelegates({ ...delegates, masterMushafRequest }, async () => {
    await assert.rejects(deleteCatalogItem({ id: 'id-yasin', user: admin }),
      (err) => err.statusCode === 409 && /PMQ-1/.test(err.message));
    assert.equal(state.rows.length, 2);

    // Kode lain yang hanya diawali kode ini (YASIN_TAHLIL_BESAR) tidak dihitung sebagai pemakaian
    requests = [{ request_code: 'PMQ-2', mushaf_type: 'YASIN_TAHLIL_BESAR' }];
    await deleteCatalogItem({ id: 'id-yasin', user: admin });
    assert.deepEqual(state.rows.map((row) => row.id), ['id-braille']);
    assert.equal(state.audits.at(-1).action, 'MASTER_CATALOG_ITEM_DELETED');
  });
});
