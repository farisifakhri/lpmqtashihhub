import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';

const publicSelect = {
  id: true,
  title: true,
  description: true,
  href: true,
  icon: true,
  open_new_tab: true,
  display_order: true,
};

const adminSelect = {
  ...publicSelect,
  is_published: true,
  created_by_id: true,
  updated_by_id: true,
  created_at: true,
  updated_at: true,
};

// Urutan tampil ditentukan admin; created_at menjadi pemecah seri agar stabil.
const orderBy = [{ display_order: 'asc' }, { created_at: 'asc' }];

const auditPayload = (item) => ({
  title: item.title,
  href: item.href,
  icon: item.icon,
  display_order: item.display_order,
  is_published: item.is_published,
});

export async function listPublicQuickLinks() {
  return prisma.landingPageQuickLink.findMany({ where: { is_published: true }, orderBy, select: publicSelect });
}

export async function listAdminQuickLinks({ is_published } = {}) {
  return prisma.landingPageQuickLink.findMany({
    where: is_published === undefined ? {} : { is_published },
    orderBy,
    select: adminSelect,
  });
}

export async function getAdminQuickLink(id) {
  const item = await prisma.landingPageQuickLink.findUnique({ where: { id }, select: adminSelect });
  if (!item) fail(404, 'Pintasan tidak ditemukan.');
  return item;
}

export async function createQuickLink({ data, user, req }) {
  // Tanpa urutan eksplisit, pintasan baru ditaruh paling belakang.
  const order = data.display_order ?? (
    ((await prisma.landingPageQuickLink.aggregate({ _max: { display_order: true } }))._max.display_order ?? -1) + 1
  );
  return prisma.$transaction(async (tx) => {
    const item = await tx.landingPageQuickLink.create({
      data: {
        title: data.title,
        description: data.description,
        href: data.href,
        icon: data.icon,
        open_new_tab: data.open_new_tab,
        display_order: order,
        is_published: data.is_published,
        created_by_id: user.id,
        updated_by_id: user.id,
      },
      select: adminSelect,
    });
    await audit(tx, user, 'LANDING_PAGE_QUICK_LINK_CREATED', 'LandingPageQuickLink', item.id, auditPayload(item), req);
    return item;
  });
}

export async function updateQuickLink({ id, data, user, req }) {
  const previous = await getAdminQuickLink(id);
  return prisma.$transaction(async (tx) => {
    const item = await tx.landingPageQuickLink.update({
      where: { id },
      data: { ...data, updated_by_id: user.id },
      select: adminSelect,
    });
    await audit(tx, user, 'LANDING_PAGE_QUICK_LINK_UPDATED', 'LandingPageQuickLink', item.id,
      auditPayload(item), req, auditPayload(previous));
    return item;
  });
}

export async function reorderQuickLinks({ ids, user, req }) {
  const existing = await prisma.landingPageQuickLink.findMany({ where: { id: { in: ids } }, select: { id: true } });
  if (existing.length !== ids.length) fail(422, 'Daftar urutan memuat pintasan yang tidak ada.');
  return prisma.$transaction(async (tx) => {
    for (const [index, id] of ids.entries()) {
      await tx.landingPageQuickLink.update({ where: { id }, data: { display_order: index, updated_by_id: user.id } });
    }
    await audit(tx, user, 'LANDING_PAGE_QUICK_LINK_REORDERED', 'LandingPageQuickLink', ids[0], { ids }, req);
    return tx.landingPageQuickLink.findMany({ orderBy, select: adminSelect });
  });
}

export async function deleteQuickLink({ id, user, req }) {
  const item = await getAdminQuickLink(id);
  await prisma.$transaction(async (tx) => {
    await tx.landingPageQuickLink.delete({ where: { id } });
    await audit(tx, user, 'LANDING_PAGE_QUICK_LINK_DELETED', 'LandingPageQuickLink', id, auditPayload(item), req);
  });
}
