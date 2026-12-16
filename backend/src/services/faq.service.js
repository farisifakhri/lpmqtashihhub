import { createHash } from 'node:crypto';
import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';
import { normalizeSearch } from '../utils/search.js';

const publicFaqSelect = {
  id: true,
  category: true,
  question: true,
  answer: true,
  created_at: true,
  updated_at: true,
};

const adminFaqSelect = {
  ...publicFaqSelect,
  is_published: true,
  created_by_id: true,
  updated_by_id: true,
};

const faqCategorySelect = {
  code: true,
  name: true,
  created_at: true,
  updated_at: true,
};

function categoryCodeFromName(name) {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 64).replace(/_+$/g, '');
  return slug || `KATEGORI_${createHash('sha256').update(name).digest('hex').slice(0, 16).toUpperCase()}`;
}

function throwCategoryConflict(error) {
  if (error?.code === 'P2002') fail(409, 'Nama atau kode kategori sudah digunakan.');
  if (error?.code === 'P2003') fail(409, 'Kategori masih digunakan oleh FAQ dan tidak dapat dihapus.');
  throw error;
}

async function requireFaqCategory(category, client = prisma) {
  const found = await client.landingPageFaqCategory.findUnique({ where: { code: category }, select: { code: true } });
  if (!found) fail(400, 'Kategori FAQ tidak ditemukan. Muat ulang daftar kategori lalu coba kembali.');
}

function getPagination(page, limit) {
  const pageNumber = Math.max(1, Number.parseInt(page, 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(limit, 10) || 10));
  return { pageNumber, pageSize };
}

function buildFaqWhere({ search = '', category, is_published } = {}, publicOnly = false) {
  const trimmedSearch = normalizeSearch(search);
  return {
    ...(publicOnly ? { is_published: true } : is_published === undefined ? {} : { is_published }),
    ...(category ? { category } : {}),
    ...(trimmedSearch
      ? {
          OR: [
            { question: { contains: trimmedSearch } },
            { answer: { contains: trimmedSearch } },
          ],
        }
      : {}),
  };
}

export async function listPublicFaqs({ page = 1, limit = 10, search = '', category } = {}) {
  const { pageNumber, pageSize } = getPagination(page, limit);
  const where = buildFaqWhere({ search, category }, true);
  const [total, items] = await Promise.all([
    prisma.landingPageFaq.count({ where }),
    prisma.landingPageFaq.findMany({
      where,
      skip: (pageNumber - 1) * pageSize,
      take: pageSize,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: publicFaqSelect,
    }),
  ]);
  return {
    items,
    pagination: { total, page: pageNumber, limit: pageSize, totalPages: Math.ceil(total / pageSize) || 1 },
  };
}

export async function listPublicFaqCategories() {
  return prisma.landingPageFaqCategory.findMany({
    orderBy: [{ created_at: 'asc' }, { name: 'asc' }],
    select: { code: true, name: true },
  });
}

export async function listAdminFaqCategories() {
  const categories = await prisma.landingPageFaqCategory.findMany({
    orderBy: [{ created_at: 'asc' }, { name: 'asc' }],
    select: { ...faqCategorySelect, _count: { select: { faqs: true } } },
  });
  return categories.map(({ _count, ...category }) => ({ ...category, faq_count: _count.faqs }));
}

export async function createFaqCategory({ data, user, req }) {
  const category = { code: categoryCodeFromName(data.name), name: data.name };
  try {
    return await prisma.$transaction(async (tx) => {
      const created = await tx.landingPageFaqCategory.create({ data: category, select: faqCategorySelect });
      await audit(tx, user, 'LANDING_PAGE_FAQ_CATEGORY_CREATED', 'LandingPageFaqCategory', created.code, {
        code: created.code,
        name: created.name,
      }, req);
      return { ...created, faq_count: 0 };
    });
  } catch (error) {
    throwCategoryConflict(error);
  }
}

export async function updateFaqCategory({ code, data, user, req }) {
  const previous = await prisma.landingPageFaqCategory.findUnique({ where: { code }, select: faqCategorySelect });
  if (!previous) fail(404, 'Kategori FAQ tidak ditemukan.');
  try {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.landingPageFaqCategory.update({
        where: { code },
        data: { name: data.name },
        select: { ...faqCategorySelect, _count: { select: { faqs: true } } },
      });
      await audit(tx, user, 'LANDING_PAGE_FAQ_CATEGORY_UPDATED', 'LandingPageFaqCategory', code, {
        code: updated.code,
        name: updated.name,
      }, req, { code: previous.code, name: previous.name });
      return { code: updated.code, name: updated.name, created_at: updated.created_at, updated_at: updated.updated_at, faq_count: updated._count.faqs };
    });
  } catch (error) {
    throwCategoryConflict(error);
  }
}

export async function deleteFaqCategory({ code, user, req }) {
  const category = await prisma.landingPageFaqCategory.findUnique({
    where: { code },
    include: { _count: { select: { faqs: true } } },
  });
  if (!category) fail(404, 'Kategori FAQ tidak ditemukan.');
  if (category._count.faqs > 0) {
    fail(409, `Kategori masih dipakai oleh ${category._count.faqs} FAQ. Pindahkan atau hapus FAQ terlebih dahulu.`);
  }
  try {
    await prisma.$transaction(async (tx) => {
      await tx.landingPageFaqCategory.delete({ where: { code } });
      await audit(tx, user, 'LANDING_PAGE_FAQ_CATEGORY_DELETED', 'LandingPageFaqCategory', code, {
        code: category.code,
        name: category.name,
      }, req);
    });
  } catch (error) {
    throwCategoryConflict(error);
  }
}

export async function listAdminFaqs({ page = 1, limit = 10, search = '', category, is_published } = {}) {
  const { pageNumber, pageSize } = getPagination(page, limit);
  const where = buildFaqWhere({ search, category, is_published });
  const [total, items] = await Promise.all([
    prisma.landingPageFaq.count({ where }),
    prisma.landingPageFaq.findMany({
      where,
      skip: (pageNumber - 1) * pageSize,
      take: pageSize,
      orderBy: [{ created_at: 'desc' }, { id: 'desc' }],
      select: adminFaqSelect,
    }),
  ]);
  return {
    items,
    pagination: { total, page: pageNumber, limit: pageSize, totalPages: Math.ceil(total / pageSize) || 1 },
  };
}

export async function getAdminFaq(id) {
  const faq = await prisma.landingPageFaq.findUnique({ where: { id }, select: adminFaqSelect });
  if (!faq) fail(404, 'FAQ tidak ditemukan.');
  return faq;
}

export async function createFaq({ data, user, req }) {
  await requireFaqCategory(data.category);
  return prisma.$transaction(async (tx) => {
    const faq = await tx.landingPageFaq.create({
      data: {
        category: data.category,
        question: data.question,
        answer: data.answer,
        is_published: data.is_published,
        created_by_id: user.id,
        updated_by_id: user.id,
      },
      select: adminFaqSelect,
    });
    await audit(tx, user, 'LANDING_PAGE_FAQ_CREATED', 'LandingPageFaq', faq.id, {
      category: faq.category,
      question: faq.question,
      is_published: faq.is_published,
    }, req);
    return faq;
  });
}

export async function updateFaq({ id, data, user, req }) {
  const previous = await getAdminFaq(id);
  if (data.category) await requireFaqCategory(data.category);
  return prisma.$transaction(async (tx) => {
    const faq = await tx.landingPageFaq.update({
      where: { id },
      data: {
        ...data,
        updated_by_id: user.id,
      },
      select: adminFaqSelect,
    });
    await audit(tx, user, 'LANDING_PAGE_FAQ_UPDATED', 'LandingPageFaq', faq.id, {
      category: faq.category,
      question: faq.question,
      is_published: faq.is_published,
    }, req, {
      category: previous.category,
      question: previous.question,
      is_published: previous.is_published,
    });
    return faq;
  });
}

export async function deleteFaq({ id, user, req }) {
  const faq = await getAdminFaq(id);
  await prisma.$transaction(async (tx) => {
    await tx.landingPageFaq.delete({ where: { id } });
    await audit(tx, user, 'LANDING_PAGE_FAQ_DELETED', 'LandingPageFaq', id, {
      category: faq.category,
      question: faq.question,
      is_published: faq.is_published,
    }, req);
  });
}
