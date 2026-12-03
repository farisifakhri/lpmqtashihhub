import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  createQuickLink,
  listPublicQuickLinks,
  reorderQuickLinks,
} from '../../src/services/landing-page-quick-link.service.js';
import {
  createQuickLinkSchema,
  updateQuickLinkSchema,
  QUICK_LINK_ICONS,
} from '../../src/validators/landing-page-quick-link.validator.js';

const VALID = {
  title: 'Cek Keaslian STT',
  description: 'Unggah PDF STT untuk dicocokkan dengan arsip resmi LPMQ',
  href: '/cek-tanda-tashih',
  icon: 'FileSearch',
};

test('skema pintasan menolak tautan berbahaya dan ikon di luar daftar', () => {
  assert.equal(createQuickLinkSchema.body.safeParse(VALID).success, true);
  assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, href: '#informasi-pelayanan' }).success, true);
  assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, href: 'https://kemenag.go.id' }).success, true);

  // javascript:/data: akan dieksekusi browser bila dipasang di href kartu publik.
  for (const href of ['javascript:alert(1)', 'data:text/html,<script>', 'JaVaScRiPt:alert(1)', 'mailto:a@b.c']) {
    assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, href }).success, false, href);
  }

  assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, icon: 'Skull' }).success, false);
  assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, title: 'ab' }).success, false);
  assert.equal(createQuickLinkSchema.body.safeParse({ ...VALID, description: '' }).success, false);
  assert.equal(updateQuickLinkSchema.body.safeParse({}).success, false);
  assert.ok(QUICK_LINK_ICONS.includes('LinkIcon'));
});

test('daftar publik hanya pintasan terbit, urut sesuai display_order', async () => {
  const original = prisma.landingPageQuickLink;
  try {
    let captured = null;
    prisma.landingPageQuickLink = {
      findMany: async (args) => {
        captured = args;
        return [{ id: 'a', title: 'Login', display_order: 0 }];
      },
    };
    const items = await listPublicQuickLinks();
    assert.equal(captured.where.is_published, true);
    assert.deepEqual(captured.orderBy, [{ display_order: 'asc' }, { created_at: 'asc' }]);
    assert.equal(captured.select.is_published, undefined, 'status terbit bukan urusan halaman publik');
    assert.equal(items.length, 1);
  } finally {
    prisma.landingPageQuickLink = original;
  }
});

test('pintasan baru tanpa urutan eksplisit diletakkan paling belakang', async () => {
  const original = prisma.landingPageQuickLink;
  const originalTx = prisma.$transaction;
  try {
    let createdOrder = null;
    prisma.landingPageQuickLink = {
      aggregate: async () => ({ _max: { display_order: 4 } }),
    };
    prisma.$transaction = async (fn) => fn({
      landingPageQuickLink: {
        create: async ({ data }) => {
          createdOrder = data.display_order;
          return { id: 'new', ...data };
        },
      },
      auditLog: { create: async () => ({}) },
    });
    await createQuickLink({ data: { ...VALID, open_new_tab: false, is_published: true }, user: { id: 'u1' }, req: {} });
    assert.equal(createdOrder, 5);
  } finally {
    prisma.landingPageQuickLink = original;
    prisma.$transaction = originalTx;
  }
});

test('urutan menolak id yang tidak ada, agar display_order tidak kacau sebagian', async () => {
  const original = prisma.landingPageQuickLink;
  try {
    prisma.landingPageQuickLink = { findMany: async () => [{ id: 'a' }] };
    await assert.rejects(
      () => reorderQuickLinks({ ids: ['a', 'hilang'], user: { id: 'u1' }, req: {} }),
      (error) => error.statusCode === 422,
    );
  } finally {
    prisma.landingPageQuickLink = original;
  }
});
