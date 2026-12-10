import { prisma } from '../config/database.js';
import { audit, fail } from './workflow-utils.js';

const CONTENT_ID = 'maklumat-pelayanan';

const publicSelect = {
  title: true,
  statement: true,
  vision_title: true,
  vision_content: true,
  mission_title: true,
  mission_content: true,
  motto_title: true,
  motto_content: true,
};

const adminSelect = {
  ...publicSelect,
  is_published: true,
  updated_by_id: true,
  created_at: true,
  updated_at: true,
};

const auditPayload = (content) => ({
  ...publicSelectValues(content),
  is_published: content.is_published,
});

function publicSelectValues(content) {
  return Object.fromEntries(Object.keys(publicSelect).map((field) => [field, content[field]]));
}

export async function getPublicLandingPageServiceContent() {
  const content = await prisma.landingPageServiceContent.findUnique({
    where: { id: CONTENT_ID },
    select: { ...publicSelect, is_published: true },
  });
  if (!content) fail(503, 'Konten Maklumat Pelayanan belum tersedia. Pastikan migrasi database telah diterapkan.');
  if (!content.is_published) return null;
  const { is_published: _isPublished, ...publicContent } = content;
  return publicContent;
}

export async function getAdminLandingPageServiceContent() {
  const content = await prisma.landingPageServiceContent.findUnique({
    where: { id: CONTENT_ID },
    select: adminSelect,
  });
  if (!content) fail(404, 'Konten Maklumat Pelayanan belum tersedia. Pastikan migrasi database telah diterapkan.');
  return content;
}

export async function updateLandingPageServiceContent({ data, user, req }) {
  return prisma.$transaction(async (tx) => {
    const previous = await tx.landingPageServiceContent.findUnique({
      where: { id: CONTENT_ID },
      select: adminSelect,
    });
    if (!previous) fail(404, 'Konten Maklumat Pelayanan belum tersedia. Pastikan migrasi database telah diterapkan.');

    const content = await tx.landingPageServiceContent.update({
      where: { id: CONTENT_ID },
      data: { ...data, updated_by_id: user.id },
      select: adminSelect,
    });
    await audit(
      tx,
      user,
      'LANDING_PAGE_SERVICE_CONTENT_UPDATED',
      'LandingPageServiceContent',
      CONTENT_ID,
      auditPayload(content),
      req,
      auditPayload(previous),
    );
    return content;
  });
}
