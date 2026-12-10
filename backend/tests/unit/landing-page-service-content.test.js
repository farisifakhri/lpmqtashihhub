import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { authorize } from '../../src/middlewares/rbac.middleware.js';
import landingPageServiceContentRoutes from '../../src/routes/landing-page-service-content.routes.js';
import {
  getPublicLandingPageServiceContent,
  updateLandingPageServiceContent,
} from '../../src/services/landing-page-service-content.service.js';
import { updateLandingPageServiceContentSchema } from '../../src/validators/landing-page-service-content.validator.js';

const VALID = {
  title: 'Maklumat Pelayanan',
  statement: 'Pernyataan pelayanan.',
  vision_title: 'Visi',
  vision_content: 'Isi visi.',
  mission_title: 'Misi',
  mission_content: 'Isi misi.',
  motto_title: 'Motto',
  motto_content: 'Isi motto.',
};

test('validasi konten mewajibkan teks penting dan menolak perubahan kosong', () => {
  const validate = updateLandingPageServiceContentSchema.body;
  assert.equal(validate.safeParse({ statement: 'Pernyataan baru.' }).success, true);
  assert.equal(validate.safeParse({ statement: '   ' }).success, false);
  assert.equal(validate.safeParse({ statement: 'a'.repeat(10001) }).success, false);
  assert.equal(validate.safeParse({ is_published: false }).success, true);
  assert.equal(validate.safeParse({}).success, false);
  assert.equal(validate.safeParse({ unexpected: 'field' }).success, false);
});

test('hanya ADMIN_INTERNAL dan SUPERADMIN dapat melewati guard admin', () => {
  const guard = authorize('ADMIN_INTERNAL', 'SUPERADMIN');
  for (const role of ['ADMIN_INTERNAL', 'SUPERADMIN']) {
    let allowed = false;
    guard({ user: { roles: [role] } }, {}, () => { allowed = true; });
    assert.equal(allowed, true);
  }

  for (const role of ['PENERBIT', 'PENTASHIH', 'DISTRIBUTOR']) {
    let allowed = false;
    let status;
    guard(
      { user: { roles: [role] } },
      { status(code) { status = code; return this; }, json() {} },
      () => { allowed = true; },
    );
    assert.equal(allowed, false);
    assert.equal(status, 403);
  }
});

test('endpoint publik tidak memuat metadata admin dan menghormati status publikasi', async () => {
  const originalModel = prisma.landingPageServiceContent;
  const content = { ...VALID, is_published: true };
  let select;
  prisma.landingPageServiceContent = {
    findUnique: async (args) => {
      select = args.select;
      return content;
    },
  };

  try {
    const result = await getPublicLandingPageServiceContent();
    assert.equal(result.statement, VALID.statement);
    assert.equal('is_published' in result, false);
    assert.equal(select.updated_by_id, undefined);
    assert.equal(select.updated_at, undefined);

    prisma.landingPageServiceContent.findUnique = async () => ({ ...content, is_published: false });
    assert.equal(await getPublicLandingPageServiceContent(), null);
  } finally {
    prisma.landingPageServiceContent = originalModel;
  }
});

test('route pembaruan konten memasang autentikasi dan otorisasi sebelum validasi', async () => {
  const route = landingPageServiceContentRoutes.stack
    .map((layer) => layer.route)
    .find((candidate) => candidate?.path === '/admin/landing-page-service-content' && candidate.methods.patch);
  assert.ok(route);
  const handlers = route.stack.map((layer) => layer.handle);
  assert.equal(handlers[0].name, 'authenticate');

  let status;
  await handlers[0](
    { headers: {} },
    { status(code) { status = code; return this; }, json() {} },
    () => assert.fail('Permintaan tanpa autentikasi tidak boleh diteruskan'),
  );
  assert.equal(status, 401);

  let roleStatus;
  let allowed = false;
  handlers[1](
    { user: { roles: ['PENERBIT'] } },
    { status(code) { roleStatus = code; return this; }, json() {} },
    () => { allowed = true; },
  );
  assert.equal(roleStatus, 403);
  assert.equal(allowed, false);
});

test('pembaruan menyimpan perubahan dan mencatat audit sebelum dan sesudah', async () => {
  const originalTransaction = prisma.$transaction;
  const originalModel = prisma.landingPageServiceContent;
  const previous = { id: 'maklumat-pelayanan', ...VALID, is_published: true };
  let updatedData;
  let auditData;

  prisma.$transaction = async (callback) => callback({
    landingPageServiceContent: {
      findUnique: async () => previous,
      update: async ({ data }) => {
        updatedData = data;
        return { ...previous, ...data };
      },
    },
    auditLog: {
      create: async ({ data }) => { auditData = data; return data; },
    },
  });

  try {
    const result = await updateLandingPageServiceContent({
      data: { statement: 'Pernyataan baru.' },
      user: { id: 'admin-1' },
      req: { ip: '127.0.0.1', headers: {} },
    });
    assert.equal(updatedData.statement, 'Pernyataan baru.');
    assert.equal(updatedData.updated_by_id, 'admin-1');
    assert.equal(result.statement, 'Pernyataan baru.');
    assert.equal(auditData.action, 'LANDING_PAGE_SERVICE_CONTENT_UPDATED');
    assert.equal(auditData.before_json.statement, VALID.statement);
    assert.equal(auditData.after_json.statement, 'Pernyataan baru.');
  } finally {
    prisma.$transaction = originalTransaction;
    prisma.landingPageServiceContent = originalModel;
  }
});
