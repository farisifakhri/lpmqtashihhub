import * as landingPageSlideService from '../services/landing-page-slide.service.js';

export function sendImage(res, image, { allowCrossOrigin = false } = {}) {
  res.setHeader('Content-Type', image.mime_type);
  res.setHeader('Content-Length', image.file_size);
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (allowCrossOrigin) res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  return res.status(200).send(image.bytes);
}

export async function listPublicSlides(req, res, next) {
  try {
    const slides = await landingPageSlideService.listLandingPageSlides(true);
    return res.status(200).json({ success: true, data: slides });
  } catch (error) {
    next(error);
  }
}

export async function listAdminSlides(req, res, next) {
  try {
    const slides = await landingPageSlideService.listLandingPageSlides(false);
    return res.status(200).json({ success: true, data: slides });
  } catch (error) {
    next(error);
  }
}

export async function getPublicSlideImage(req, res, next) {
  try {
    // URL ber-?v=updated_at berubah saat gambar diganti, jadi aman di-cache lama; tanpa v tetap revalidasi via ETag.
    res.setHeader('Cache-Control', req.query.v ? 'public, max-age=31536000, immutable' : 'no-cache');
    return sendImage(
      res,
      await landingPageSlideService.getLandingPageSlideImage(req.params.id, true, req.query.w),
      { allowCrossOrigin: true }
    );
  } catch (error) {
    next(error);
  }
}

export async function getAdminSlideImage(req, res, next) {
  try {
    return sendImage(res, await landingPageSlideService.getLandingPageSlideImage(req.params.id));
  } catch (error) {
    next(error);
  }
}

export async function createSlide(req, res, next) {
  try {
    const slide = await landingPageSlideService.createLandingPageSlide({
      data: req.body, file: req.file, user: req.user, req,
    });
    return res.status(201).json({ success: true, message: 'Slide beranda berhasil ditambahkan.', data: slide });
  } catch (error) {
    next(error);
  }
}

export async function updateSlide(req, res, next) {
  try {
    const slide = await landingPageSlideService.updateLandingPageSlide({
      id: req.params.id, data: req.body, file: req.file, user: req.user, req,
    });
    return res.status(200).json({ success: true, message: 'Slide beranda berhasil diperbarui.', data: slide });
  } catch (error) {
    next(error);
  }
}

export async function deleteSlide(req, res, next) {
  try {
    await landingPageSlideService.deleteLandingPageSlide({ id: req.params.id, user: req.user, req });
    return res.status(200).json({ success: true, message: 'Slide beranda berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}
