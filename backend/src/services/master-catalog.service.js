// Katalog master mushaf yang dapat dimohon penerbit, dikelola admin pada tab "Kelola Master"
// (menu Permohonan Master). Nama master tampil di formulir permohonan; nama dan tautan unduh
// dicantumkan pada surat persetujuan untuk setiap master yang dimohon.
import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';

// Status permohonan yang suratnya masih dapat disusun ulang (daftar master di surat belum final).
const IN_PROCESS_STATUSES = ['DIAJUKAN', 'MENUNGGU_TTE'];

const orderBy = [{ display_order: 'asc' }, { name: 'asc' }];

const adminSelect = {
  id: true,
  code: true,
  name: true,
  category: true,
  download_url: true,
  display_order: true,
  is_active: true,
  created_at: true,
  updated_at: true,
};

const auditPayload = (item) => ({
  code: item.code,
  name: item.name,
  category: item.category,
  download_url: item.download_url,
  display_order: item.display_order,
  is_active: item.is_active,
});

/** Kode permohonan (kolom mushaf_type) disimpan dipisah koma. */
export const requestCodes = (mushafType) =>
  String(mushafType || '').split(',').map((code) => code.trim()).filter(Boolean);

/** "Mushaf 30 Juz Khat Usman Toha" -> "MUSHAF_30_JUZ_KHAT_USMAN_TOHA" (maks. 50 karakter). */
export function codeFromName(name) {
  const base = String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+/, '')
    .slice(0, 50)
    .replace(/_+$/, '');
  return base.length >= 2 ? base : 'MASTER';
}

async function uniqueCode(name) {
  const base = codeFromName(name);
  const taken = new Set((await prisma.masterMushafCatalogItem.findMany({
    where: { code: { startsWith: base } },
    select: { code: true },
  })).map((item) => item.code));
  if (!taken.has(base)) return base;
  let suffix = 2;
  while (taken.has(`${base}_${suffix}`)) suffix += 1;
  return `${base}_${suffix}`;
}

/** Collation basis data tidak membedakan huruf besar/kecil, jadi "yasin" dianggap sama dengan "Yasin". */
async function assertNameAvailable(name, exceptId) {
  const duplicate = await prisma.masterMushafCatalogItem.findFirst({
    where: { name, ...(exceptId ? { NOT: { id: exceptId } } : {}) },
    select: { id: true },
  });
  if (duplicate) fail(409, `Master dengan nama "${name}" sudah ada. Gunakan nama lain atau ubah data yang sudah ada.`);
}

// ---------------------------------------------------------------------------
// Formulir penerbit & surat persetujuan
// ---------------------------------------------------------------------------

/**
 * Pilihan master untuk formulir permohonan: hanya yang ditampilkan. Tautan unduh sengaja tidak
 * disertakan; penerbit baru menerimanya melalui surat persetujuan bertanda tangan.
 */
export async function listFormChoices() {
  const items = await prisma.masterMushafCatalogItem.findMany({
    where: { is_active: true },
    orderBy,
    select: { code: true, name: true, category: true },
  });
  return items.map((item) => ({ kode: item.code, label: item.name, kategori: item.category }));
}

/** Cocokkan kode pilihan penerbit dengan master yang masih ditampilkan; urutan mengikuti pilihan. */
export async function resolveFormSelection(codes) {
  const items = await prisma.masterMushafCatalogItem.findMany({
    where: { code: { in: codes }, is_active: true },
    select: { code: true, name: true },
  });
  const byCode = new Map(items.map((item) => [item.code, item]));
  if (codes.some((code) => !byCode.has(code))) {
    const message = 'Sebagian jenis master yang dipilih sudah tidak tersedia. Muat ulang halaman lalu pilih kembali.';
    throw Object.assign(new Error(message), {
      statusCode: 400,
      code: 'MASTER_NOT_AVAILABLE',
      errors: [{ field: 'jenis_mushaf', message }],
    });
  }
  return codes.map((code) => byCode.get(code));
}

/**
 * Daftar master untuk surat persetujuan: nama dan tautan unduh terbaru dari katalog, termasuk
 * master yang sudah disembunyikan dari formulir. Master yang telah dihapus memakai nama yang
 * tersalin saat permohonan diajukan, tanpa tautan.
 */
export async function letterItemsFor(request, db = prisma) {
  const codes = requestCodes(request.mushaf_type);
  const items = await db.masterMushafCatalogItem.findMany({
    where: { code: { in: codes } },
    select: { code: true, name: true, download_url: true },
  });
  const byCode = new Map(items.map((item) => [item.code, item]));
  const labels = String(request.mushaf_type_label || '').split(', ');
  const fallbackNames = labels.length === codes.length ? labels : codes;
  return codes.map((code, index) => {
    const item = byCode.get(code);
    return { code, name: item?.name || fallbackNames[index], download_url: item?.download_url || null };
  });
}

// ---------------------------------------------------------------------------
// Admin (tab "Kelola Master")
// ---------------------------------------------------------------------------

export async function listCatalogItems() {
  return prisma.masterMushafCatalogItem.findMany({ orderBy, select: adminSelect });
}

async function getCatalogItem(id) {
  const item = await prisma.masterMushafCatalogItem.findUnique({ where: { id }, select: adminSelect });
  if (!item) fail(404, 'Master tidak ditemukan.');
  return item;
}

export async function createCatalogItem({ data, user, req }) {
  await assertNameAvailable(data.name);
  // Tanpa urutan eksplisit, master baru ditaruh paling belakang.
  const order = data.display_order ?? (
    ((await prisma.masterMushafCatalogItem.aggregate({ _max: { display_order: true } }))._max.display_order ?? -1) + 1
  );
  const code = await uniqueCode(data.name);
  try {
    return await prisma.$transaction(async (tx) => {
      const item = await tx.masterMushafCatalogItem.create({
        data: {
          code,
          name: data.name,
          category: data.category ?? 'LAINNYA',
          download_url: data.download_url ?? null,
          display_order: order,
          is_active: data.is_active ?? true,
        },
        select: adminSelect,
      });
      await audit(tx, user, 'MASTER_CATALOG_ITEM_CREATED', 'MasterMushafCatalogItem', item.id, auditPayload(item), req);
      return item;
    });
  } catch (error) {
    // Dua admin menambah master bernama mirip pada saat yang sama
    if (error?.code === 'P2002') fail(409, 'Kode master bentrok dengan data yang baru saja disimpan. Coba simpan sekali lagi.');
    throw error;
  }
}

export async function updateCatalogItem({ id, data, user, req }) {
  const previous = await getCatalogItem(id);
  if (data.name !== undefined && data.name !== previous.name) await assertNameAvailable(data.name, id);
  const changes = Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));
  return prisma.$transaction(async (tx) => {
    const item = await tx.masterMushafCatalogItem.update({ where: { id }, data: changes, select: adminSelect });
    await audit(tx, user, 'MASTER_CATALOG_ITEM_UPDATED', 'MasterMushafCatalogItem', id,
      auditPayload(item), req, auditPayload(previous));
    return item;
  });
}

export async function deleteCatalogItem({ id, user, req }) {
  const item = await getCatalogItem(id);
  // Surat untuk permohonan yang masih diproses akan menyalin nama & tautan master ini.
  const candidates = await prisma.masterMushafRequest.findMany({
    where: { status: { in: IN_PROCESS_STATUSES }, mushaf_type: { contains: item.code } },
    select: { request_code: true, mushaf_type: true },
  });
  const inUse = candidates.filter((request) => requestCodes(request.mushaf_type).includes(item.code));
  if (inUse.length > 0) {
    const sample = inUse.slice(0, 3).map((request) => request.request_code).join(', ');
    fail(409, `Master "${item.name}" masih dipilih pada ${inUse.length} permohonan yang sedang diproses (${sample}${inUse.length > 3 ? ', ...' : ''}). `
      + 'Sembunyikan dari formulir agar tidak dipilih lagi, lalu hapus setelah permohonan tersebut selesai.');
  }
  await prisma.$transaction(async (tx) => {
    await tx.masterMushafCatalogItem.delete({ where: { id } });
    await audit(tx, user, 'MASTER_CATALOG_ITEM_DELETED', 'MasterMushafCatalogItem', id, auditPayload(item), req);
  });
}
