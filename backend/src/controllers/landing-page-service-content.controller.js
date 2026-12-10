import * as service from '../services/landing-page-service-content.service.js';

export async function getPublicContent(req, res, next) {
  try {
    res.set('Cache-Control', 'no-store');
    return res.status(200).json({ success: true, data: await service.getPublicLandingPageServiceContent() });
  } catch (error) {
    next(error);
  }
}

export async function getAdminContent(req, res, next) {
  try {
    return res.status(200).json({ success: true, data: await service.getAdminLandingPageServiceContent() });
  } catch (error) {
    next(error);
  }
}

export async function updateAdminContent(req, res, next) {
  try {
    const content = await service.updateLandingPageServiceContent({ data: req.body, user: req.user, req });
    return res.status(200).json({ success: true, message: 'Maklumat Pelayanan berhasil disimpan.', data: content });
  } catch (error) {
    next(error);
  }
}
