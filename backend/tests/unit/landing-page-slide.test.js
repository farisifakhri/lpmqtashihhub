import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import {
  listLandingPageSlides,
  MAX_LANDING_PAGE_SLIDE_SIZE,
  validateLandingPageSlideImage,
} from '../../src/services/landing-page-slide.service.js';
import {
  createLandingPageSlideSchema,
  landingPageSlideIdSchema,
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
