import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, readFile, unlink, lstat, realpath } from 'node:fs/promises';
import path from 'node:path';
import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';
import { executeAntivirusScan } from './clamav.service.js';

export const MAX_LANDING_PAGE_SLIDE_SIZE = 5 * 1024 * 1024;
const STORAGE_PATH_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.webp$/i;

export function getLandingPageSlideStorageDirectory() {
  return process.env.LANDING_PAGE_SLIDES_STORAGE_DIR
    ? path.resolve(process.env.LANDING_PAGE_SLIDES_STORAGE_DIR)
    : path.resolve('storage/private/landing-page-slides');
}

function imageUrl(id) {
  return `/api/v1/landing-page-slides/${id}/image`;
}

function publicSlide(slide) {
  const { storage_path, file_name, file_size, mime_type, ...data } = slide;
  return { ...data, image_url: imageUrl(slide.id) };
}

export async function listLandingPageSlides(publicOnly = false) {
  const slides = await prisma.landingPageSlide.findMany({
    where: publicOnly ? { is_published: true } : undefined,
    orderBy: [{ display_order: 'asc' }, { created_at: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      title: true,
      description: true,
      alt_text: true,
      display_order: true,
      is_published: publicOnly ? undefined : true,
      created_at: true,
      updated_at: true,
      ...(publicOnly ? {} : { file_name: true, file_size: true, mime_type: true }),
    },
  });
  return slides.map(publicSlide);
}

export function validateLandingPageSlideImage(file) {
  const extension = path.extname(file?.originalname || '').toLowerCase();
  const bytes = file?.buffer;
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) fail(400, 'Berkas gambar tidak boleh kosong.');
  if (bytes.length > MAX_LANDING_PAGE_SLIDE_SIZE) fail(413, 'Ukuran gambar maksimal 5 MB.');
  if (
    extension !== '.webp' ||
    bytes.length < 12 ||
    bytes.subarray(0, 4).toString('ascii') !== 'RIFF' ||
    bytes.subarray(8, 12).toString('ascii') !== 'WEBP'
  ) {
    fail(400, 'Format gambar tidak valid. Unggah gambar WebP.');
  }
  const fileName = path.basename(file.originalname).replace(/[\r\n"]/g, '_');
  if (fileName.length === 0 || fileName.length > 255) fail(400, 'Nama gambar tidak valid.');
  return { fileName };
}

async function saveSlideImage(file, details) {
  const fileName = `${randomUUID()}.webp`;
  const root = getLandingPageSlideStorageDirectory();
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, fileName), file.buffer, { flag: 'wx', mode: 0o600 });
  return { fileName, storagePath: fileName, fileSize: file.buffer.length, originalName: details.fileName };
}

async function removeSlideImage(storagePath) {
  if (!STORAGE_PATH_PATTERN.test(storagePath || '')) {
    console.error('[LandingPageSlideService] Rejected an unexpected stored image path.');
    fail(500, 'Gambar slide tidak dapat dihapus dengan aman.');
  }
  const root = getLandingPageSlideStorageDirectory();
  const rootRealPath = await realpath(root).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!rootRealPath) return;
  const target = path.join(root, storagePath);
  const stat = await lstat(target).catch((error) => {
    if (error.code === 'ENOENT') return null;
    throw error;
  });
  if (!stat) return;
  if (stat.isSymbolicLink() || !stat.isFile()) fail(500, 'Gambar slide tidak dapat dihapus dengan aman.');
  const targetRealPath = await realpath(target);
  if (!targetRealPath.startsWith(`${rootRealPath}${path.sep}`)) fail(500, 'Gambar slide tidak dapat dihapus dengan aman.');
  await unlink(targetRealPath);
}

async function resolveSlideImage(storagePath) {
  if (!STORAGE_PATH_PATTERN.test(storagePath || '')) fail(404, 'Gambar slide tidak ditemukan.');
  const root = getLandingPageSlideStorageDirectory();
  const rootRealPath = await realpath(root).catch((error) => {
    if (error.code === 'ENOENT') fail(404, 'Gambar slide tidak ditemukan.');
    throw error;
  });
  const target = path.join(root, storagePath);
  const stat = await lstat(target).catch((error) => {
    if (error.code === 'ENOENT') fail(404, 'Gambar slide tidak ditemukan.');
    throw error;
  });
  if (!stat.isFile() || stat.isSymbolicLink()) fail(404, 'Gambar slide tidak ditemukan.');
  const targetRealPath = await realpath(target);
  if (!targetRealPath.startsWith(`${rootRealPath}${path.sep}`)) fail(404, 'Gambar slide tidak ditemukan.');
  return targetRealPath;
}

// shortcut: hasil disimpan di memori proses (di bawah 1 MB per slide), pindahkan ke berkas bila slide mencapai ratusan.
const resizedImages = new Map();

async function resizeSlideImage(original, width) {
  // Dimuat saat dibutuhkan: bila sharp tidak didukung prosesor server, backend tetap menyala dan gambar asli yang dikirim.
  const { default: sharp } = await import('sharp');
  const image = sharp(original);
  if ((await image.metadata()).pages > 1) return null; // WebP animasi akan menjadi gambar diam.
  const bytes = await image
    .resize({ width, withoutEnlargement: true })
    .webp({ quality: 85, smartSubsample: true })
    .toBuffer();
  return bytes.length < original.length ? bytes : null;
}

// storage_path selalu baru setiap gambar diganti, jadi hasil lama tidak pernah terpakai untuk gambar baru.
function resizedSlideImage(storagePath, original, width) {
  const key = `${storagePath}:${width}`;
  if (!resizedImages.has(key)) {
    resizedImages.set(key, resizeSlideImage(original, width).catch((error) => {
      console.error('[LandingPageSlideService] Gambar slide tidak dapat dikecilkan, gambar asli dikirim:', error.message);
      return null;
    }));
  }
  return resizedImages.get(key);
}

export async function getLandingPageSlideImage(id, publishedOnly = false, width = undefined) {
  const slide = await prisma.landingPageSlide.findFirst({
    where: { id, ...(publishedOnly ? { is_published: true } : {}) },
    select: { storage_path: true, file_size: true, mime_type: true },
  });
  if (!slide) fail(404, 'Gambar slide tidak ditemukan atau belum dipublikasikan.');
  const bytes = await readFile(await resolveSlideImage(slide.storage_path));
  const resized = width ? await resizedSlideImage(slide.storage_path, bytes, width) : null;
  if (resized) return { bytes: resized, mime_type: 'image/webp', file_size: resized.length };
  return { bytes, mime_type: slide.mime_type, file_size: slide.file_size || bytes.length };
}

export async function createLandingPageSlide({ data, file, user, req }) {
  if (!file) fail(400, 'Gambar WebP wajib diunggah.');
  const details = validateLandingPageSlideImage(file);
  const scan = await executeAntivirusScan(file.buffer);
  if (!scan.clean) fail(400, 'Berkas gambar terdeteksi mengandung ancaman malware dan ditolak.');
  const saved = await saveSlideImage(file, details);
  try {
    return await prisma.$transaction(async (tx) => {
      const slide = await tx.landingPageSlide.create({
        data: {
          ...data,
          storage_path: saved.storagePath,
          file_name: saved.originalName,
          file_size: saved.fileSize,
          mime_type: 'image/webp',
          created_by_id: user.id,
          updated_by_id: user.id,
        },
      });
      await audit(tx, user, 'LANDING_PAGE_SLIDE_CREATED', 'LandingPageSlide', slide.id, {
        title: slide.title, display_order: slide.display_order, is_published: slide.is_published,
      }, req);
      return { ...publicSlide(slide), file_name: slide.file_name, file_size: slide.file_size, mime_type: slide.mime_type };
    });
  } catch (error) {
    await removeSlideImage(saved.storagePath);
    throw error;
  }
}

async function getAdminSlide(id) {
  const slide = await prisma.landingPageSlide.findUnique({ where: { id } });
  if (!slide) fail(404, 'Slide beranda tidak ditemukan.');
  return slide;
}

export async function updateLandingPageSlide({ id, data, file, user, req }) {
  const previous = await getAdminSlide(id);
  let saved = null;
  if (file) {
    const details = validateLandingPageSlideImage(file);
    const scan = await executeAntivirusScan(file.buffer);
    if (!scan.clean) fail(400, 'Berkas gambar terdeteksi mengandung ancaman malware dan ditolak.');
    saved = await saveSlideImage(file, details);
  }

  let slide;
  try {
    slide = await prisma.$transaction(async (tx) => {
      const updated = await tx.landingPageSlide.update({
        where: { id },
        data: {
          ...data,
          ...(saved ? {
            storage_path: saved.storagePath,
            file_name: saved.originalName,
            file_size: saved.fileSize,
            mime_type: 'image/webp',
          } : {}),
          updated_by_id: user.id,
        },
      });
      await audit(tx, user, 'LANDING_PAGE_SLIDE_UPDATED', 'LandingPageSlide', updated.id, {
        title: updated.title, display_order: updated.display_order, is_published: updated.is_published,
      }, req, {
        title: previous.title, display_order: previous.display_order, is_published: previous.is_published,
      });
      return { ...publicSlide(updated), file_name: updated.file_name, file_size: updated.file_size, mime_type: updated.mime_type };
    });
  } catch (error) {
    if (saved) await removeSlideImage(saved.storagePath);
    throw error;
  }
  if (saved && previous.storage_path !== saved.storagePath) await removeSlideImage(previous.storage_path);
  return slide;
}

export async function deleteLandingPageSlide({ id, user, req }) {
  const slide = await getAdminSlide(id);
  await prisma.$transaction(async (tx) => {
    await tx.landingPageSlide.delete({ where: { id } });
    await audit(tx, user, 'LANDING_PAGE_SLIDE_DELETED', 'LandingPageSlide', id, {
      title: slide.title, display_order: slide.display_order, is_published: slide.is_published,
    }, req);
  });
  await removeSlideImage(slide.storage_path);
}
