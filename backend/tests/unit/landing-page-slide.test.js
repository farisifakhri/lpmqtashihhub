import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { prisma } from '../../src/config/database.js';
import {
  getLandingPageSlideImage,
  listLandingPageSlides,
  MAX_LANDING_PAGE_SLIDE_SIZE,
  validateLandingPageSlideImage,
} from '../../src/services/landing-page-slide.service.js';
import {
  createLandingPageSlideSchema,
  landingPageSlideIdSchema,
  publicSlideImageSchema,
  updateLandingPageSlideSchema,
} from '../../src/validators/landing-page-slide.validator.js';
import { sendImage } from '../../src/controllers/landing-page-slide.controller.js';

test('public slide image responses allow cross-origin rendering', () => {
  const headers = new Map();
  const bytes = Buffer.from('webp');
  let statusCode;
  let sentBytes;
  const response = {
    setHeader: (name, value) => headers.set(name, value),
    status(code) {
      statusCode = code;
      return this;
    },
    send(value) {
      sentBytes = value;
      return this;
    },
  };

  assert.equal(sendImage(response, {
    mime_type: 'image/webp',
    file_size: bytes.length,
    bytes,
  }, { allowCrossOrigin: true }), response);
  assert.equal(statusCode, 200);
  assert.equal(headers.get('Cross-Origin-Resource-Policy'), 'cross-origin');
  assert.equal(sentBytes, bytes);
});

test('slide schemas require accessible image text and constrain publication and ordering fields', () => {
  assert.equal(landingPageSlideIdSchema.params.safeParse({ id: 'not-an-id' }).success, false);
  assert.equal(createLandingPageSlideSchema.body.safeParse({
    title: 'Banner layanan',
    description: '',
    alt_text: 'Layanan STT',
    display_order: '2',
    is_published: 'true',
  }).success, true);
  assert.equal(createLandingPageSlideSchema.body.safeParse({
    title: '',
    alt_text: '',
    display_order: '1000',
    is_published: 'yes',
  }).success, false);
  assert.equal(updateLandingPageSlideSchema.body.safeParse({}).success, false);
  assert.equal(updateLandingPageSlideSchema.body.safeParse({ display_order: '-1' }).success, false);
});

test('slide image validation accepts only bounded WebP files with a matching signature', () => {
  const bytes = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
  assert.equal(validateLandingPageSlideImage({
    originalname: 'banner.webp',
    buffer: bytes,
  }).fileName, 'banner.webp');

  assert.throws(() => validateLandingPageSlideImage({
    originalname: 'banner.png',
    buffer: bytes,
  }), (error) => error.statusCode === 400);
  assert.throws(() => validateLandingPageSlideImage({
    originalname: 'banner.webp',
    buffer: Buffer.alloc(MAX_LANDING_PAGE_SLIDE_SIZE + 1),
  }), (error) => error.statusCode === 413);
});

test('public slide listing excludes drafts and orders published slides for the homepage', async () => {
  const hadOwnModel = Object.prototype.hasOwnProperty.call(prisma, 'landingPageSlide');
  const originalModel = prisma.landingPageSlide;
  try {
    Object.defineProperty(prisma, 'landingPageSlide', {
      configurable: true,
      value: {
        findMany: async (query) => {
      assert.deepEqual(query.where, { is_published: true });
      assert.deepEqual(query.orderBy, [
        { display_order: 'asc' },
        { created_at: 'asc' },
        { id: 'asc' },
      ]);
      assert.equal(query.select.storage_path, undefined);
      return [{
        id: '123e4567-e89b-42d3-a456-426614174000',
        title: 'Banner layanan',
        description: '',
        alt_text: 'Layanan STT',
        display_order: 0,
      }];
        },
      },
    });

    const slides = await listLandingPageSlides(true);
    assert.equal(slides[0].title, 'Banner layanan');
    assert.equal(slides[0].image_url, '/api/v1/landing-page-slides/123e4567-e89b-42d3-a456-426614174000/image');
    assert.equal(slides[0].storage_path, undefined);
  } finally {
    if (hadOwnModel) Object.defineProperty(prisma, 'landingPageSlide', { configurable: true, value: originalModel });
    else delete prisma.landingPageSlide;
  }
});

test('lebar gambar slide dibatasi pada daftar tertutup dan versi cache tetap terbaca', () => {
  for (const w of ['800', '1400', '2000', '2800']) {
    assert.deepEqual(publicSlideImageSchema.query.parse({ v: 'x', w }), { v: 'x', w: Number(w) });
  }
  assert.deepEqual(publicSlideImageSchema.query.parse({ v: 'x' }), { v: 'x' });
  for (const w of ['801', '99999', '', 'abc', ['800', '1400']]) {
    assert.equal(publicSlideImageSchema.query.safeParse({ w }).success, false);
  }
});

test('gambar slide dikecilkan sesuai lebar yang diminta, dan gambar asli dikirim bila tidak bisa atau tidak perlu', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'lpmq-slide-'));
  const previousDirectory = process.env.LANDING_PAGE_SLIDES_STORAGE_DIR;
  const hadOwnModel = Object.prototype.hasOwnProperty.call(prisma, 'landingPageSlide');
  const originalModel = prisma.landingPageSlide;
  const originalConsoleError = console.error;
  const errors = [];
  const save = async (digit, bytes) => {
    const storagePath = `123e4567-e89b-42d3-a456-42661417400${digit}.webp`;
    await writeFile(path.join(directory, storagePath), bytes);
    return storagePath;
  };
  const noise = (width, height) => sharp({
    create: { width, height, channels: 3, background: '#0f6b3f', noise: { type: 'gaussian', mean: 128, sigma: 20 } },
  });
  let stored;
  try {
    process.env.LANDING_PAGE_SLIDES_STORAGE_DIR = directory;
    console.error = (...args) => errors.push(args.join(' '));
    Object.defineProperty(prisma, 'landingPageSlide', {
      configurable: true,
      value: { findFirst: async () => ({ storage_path: stored.path, file_size: stored.bytes.length, mime_type: 'image/webp' }) },
    });

    const large = await noise(1600, 705).webp({ quality: 95 }).toBuffer();
    stored = { path: await save(1, large), bytes: large };
    const small = await getLandingPageSlideImage('id', true, 800);
    const metadata = await sharp(small.bytes).metadata();
    assert.deepEqual([metadata.format, metadata.width, small.file_size], ['webp', 800, small.bytes.length]);
    assert.ok(small.bytes.length < large.length);
    assert.equal((await getLandingPageSlideImage('id', true, 800)).bytes, small.bytes, 'hasil kedua dari memori');
    assert.deepEqual((await getLandingPageSlideImage('id', true)).bytes, large, 'tanpa lebar: berkas asli');

    const tiny = await noise(400, 176).webp({ quality: 40 }).toBuffer();
    stored = { path: await save(2, tiny), bytes: tiny };
    assert.deepEqual((await getLandingPageSlideImage('id', true, 1400)).bytes, tiny, 'gambar kecil tidak diperbesar');

    const animated = await sharp([await noise(900, 396).png().toBuffer(), await noise(900, 396).png().toBuffer()], { join: { animated: true } })
      .webp({ quality: 95 }).toBuffer();
    assert.equal((await sharp(animated).metadata()).pages, 2);
    stored = { path: await save(3, animated), bytes: animated };
    assert.deepEqual((await getLandingPageSlideImage('id', true, 800)).bytes, animated, 'animasi tidak dibekukan');
    assert.equal(errors.length, 0);

    const broken = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]);
    stored = { path: await save(4, broken), bytes: broken };
    assert.deepEqual((await getLandingPageSlideImage('id', true, 800)).bytes, broken);
    assert.equal(errors.length, 1);
  } finally {
    console.error = originalConsoleError;
    if (previousDirectory === undefined) delete process.env.LANDING_PAGE_SLIDES_STORAGE_DIR;
    else process.env.LANDING_PAGE_SLIDES_STORAGE_DIR = previousDirectory;
    if (hadOwnModel) Object.defineProperty(prisma, 'landingPageSlide', { configurable: true, value: originalModel });
    else delete prisma.landingPageSlide;
    await rm(directory, { recursive: true, force: true });
  }
});
