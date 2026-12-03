import * as service from '../services/landing-page-quick-link.service.js';

export async function listPublicQuickLinks(req, res, next) {
  try {
    res.set('Cache-Control', 'public, max-age=300');
    return res.status(200).json({ success: true, data: await service.listPublicQuickLinks() });
  } catch (error) {
    next(error);
  }
}

export async function listAdminQuickLinks(req, res, next) {
  try {
    return res.status(200).json({ success: true, data: await service.listAdminQuickLinks(req.query) });
  } catch (error) {
    next(error);
  }
}

export async function createQuickLink(req, res, next) {
  try {
    const item = await service.createQuickLink({ data: req.body, user: req.user, req });
    return res.status(201).json({ success: true, message: 'Pintasan berhasil disimpan.', data: item });
  } catch (error) {
    next(error);
  }
}

export async function updateQuickLink(req, res, next) {
  try {
    const item = await service.updateQuickLink({ id: req.params.id, data: req.body, user: req.user, req });
    return res.status(200).json({ success: true, message: 'Pintasan berhasil diperbarui.', data: item });
  } catch (error) {
    next(error);
  }
}

export async function reorderQuickLinks(req, res, next) {
  try {
    const items = await service.reorderQuickLinks({ ids: req.body.ids, user: req.user, req });
    return res.status(200).json({ success: true, message: 'Urutan pintasan berhasil disimpan.', data: items });
  } catch (error) {
    next(error);
  }
}

export async function deleteQuickLink(req, res, next) {
  try {
    await service.deleteQuickLink({ id: req.params.id, user: req.user, req });
    return res.status(200).json({ success: true, message: 'Pintasan berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
}
