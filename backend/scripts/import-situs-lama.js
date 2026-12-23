// Memindahkan SOP dan Siaran Pers dari situs lama. Aman diulang: judul yang sudah ada dilewati.
// Pakai: node scripts/import-situs-lama.js
import 'dotenv/config';
import { pathToFileURL } from 'node:url';

const SITE = 'https://tashih.lpmqkemenag.id';
const LISTS = [['SOP', '/sop'], ['SIARAN_PERS', '/list-siaran-pers']];
const IMAGE_TAG = /<img\b[^>]*?\bsrc="([^"]+)"[^>]*>/gi;
const EXTENSIONS = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };

const decode = (text) => text.replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim();

export function parseList(html) {
  return [...html.matchAll(/<td>\s*([^<]+?)\s*<\/td>\s*<td class="text-center">\s*<a href="([^"]+\/read\/[^"]+)"/g)]
    .map((match) => ({ title: decode(match[1]), url: decode(match[2]) }));
}

export function cleanArticle(html) {
  const body = html.match(/<section class="text">([\s\S]*?)<\/section>/)?.[1];
  if (!body) throw new Error('Isi artikel tidak ditemukan.');
  return body
    // Sisa tempelan Word; komentar terakhir kadang tidak ditutup di situs lama.
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '')
    .replace(/<(xml|style)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/â€\u009d/g, '”')
    .replace(/Â(?=\s|&nbsp;)/g, '')
    .replace(/<p\b[^>]*\balign="(left|right|center|justify)"[^>]*>/gi, '<p style="text-align:$1">')
    .replace(/<p\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>|<\/?(?:font|span|b)\b[^>]*>)*<\/p>/gi, '')
    .trim();
}

async function download(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${url} menjawab ${response.status}`);
  return response;
}

async function readList(path) {
  const items = [];
  for (let page = 1; ; page += 1) {
    const rows = parseList(await (await download(`${SITE}${path}?page=${page}`)).text());
    const fresh = rows.filter((row) => !items.some((item) => item.url === row.url));
    if (!fresh.length) break;
    items.push(...fresh);
  }
  if (!items.length) throw new Error(`Daftar ${path} di situs lama kosong atau tampilannya berubah.`);
  return items;
}

async function importArticle({ prisma, service, section, item }) {
  const user = { id: null };
  let html = cleanArticle(await (await download(item.url)).text());
  const images = await Promise.all([...html.matchAll(IMAGE_TAG)].map(async ([tag, src]) => {
    const response = await download(new URL(new URL(decode(src)).pathname, SITE));
    const extension = EXTENSIONS[response.headers.get('content-type')?.split(';')[0]];
    if (!extension) throw new Error(`Jenis gambar tidak dikenal: ${src}`);
    return {
      tag,
      date: new Date(response.headers.get('last-modified') || Date.now()),
      file: { originalname: `gambar${extension}`, buffer: Buffer.from(await response.arrayBuffer()) },
    };
  }));

  const guide = await service.createInformationGuide({ data: { title: item.title, section, content_type: 'EDITOR' }, user });
  try {
    for (const { tag, file } of images) {
      const { url } = await service.addInformationGuideImage({ id: guide.id, section, file, user });
      const alt = file.buffer.length < 5000 ? 'Contoh tulisan Arab' : item.title.replace(/"/g, '&quot;');
      html = html.replace(tag, () => `<img src="${url}" alt="${alt}">`);
    }
    await service.updateInformationGuide({ id: guide.id, data: { section, content_html: html, is_published: true }, user });
    // Tanggal unggah di situs lama, supaya urutan daftar dan tulisan "Diperbarui" tetap benar.
    if (images.length) {
      await prisma.informationGuide.update({
        where: { id: guide.id },
        data: { created_at: images[0].date, updated_at: images[0].date },
      });
    }
  } catch (error) {
    await service.deleteInformationGuide({ id: guide.id, section, user });
    throw error;
  }
  return images.length;
}

async function main() {
  const { prisma } = await import('../src/config/database.js');
  const service = await import('../src/services/information-guide.service.js');
  try {
    for (const [section, path] of LISTS) {
      for (const item of await readList(path)) {
        if (await prisma.informationGuide.findFirst({ where: { section, title: item.title }, select: { id: true } })) {
          console.log(`⏭️  Sudah ada: ${item.title}`);
          continue;
        }
        const count = await importArticle({ prisma, service, section, item });
        console.log(`✅ ${section}: ${item.title} (${count} gambar)`);
      }
    }
  } finally {
    await prisma.$disconnect();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error('❌ Pemindahan berhenti:', error.message);
    process.exitCode = 1;
  });
}
