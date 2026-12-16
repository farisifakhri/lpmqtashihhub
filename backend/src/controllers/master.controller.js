import masterService from '../services/master.service.js';

// -------------------------------------------------------------
// 1. KATEGORI MUSHAF (MUSHAF CATEGORIES)
// -------------------------------------------------------------

export const listCategories = async (req, res, next) => {
  try {
    const categories = await masterService.getCategories(req.query);
    res.status(200).json({
      success: true,
      data: categories,
    });
  } catch (error) {
    next(error);
  }
};

export const getCategory = async (req, res, next) => {
  try {
    const category = await masterService.getCategoryById(req.params.id);
    res.status(200).json({
      success: true,
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

export const createCategory = async (req, res, next) => {
  try {
    const category = await masterService.createCategory(req.body);
    res.status(201).json({
      success: true,
      message: 'Kategori naskah berhasil ditambahkan.',
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

export const updateCategory = async (req, res, next) => {
  try {
    const category = await masterService.updateCategory(req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Kategori naskah berhasil diperbarui.',
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteCategory = async (req, res, next) => {
  try {
    const category = await masterService.deleteCategory(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Kategori naskah berhasil dinonaktifkan.',
      data: category,
    });
  } catch (error) {
    next(error);
  }
};

// -------------------------------------------------------------
// 2. PROFIL LAYANAN & TARIF (SERVICE TYPES)
// -------------------------------------------------------------

export const listServiceTypes = async (req, res, next) => {
  try {
    const serviceTypes = await masterService.getServiceTypes(req.query);
    res.status(200).json({
      success: true,
      data: serviceTypes,
    });
  } catch (error) {
    next(error);
  }
};

export const getServiceType = async (req, res, next) => {
  try {
    const serviceType = await masterService.getServiceTypeById(req.params.id);
    res.status(200).json({
      success: true,
      data: serviceType,
    });
  } catch (error) {
    next(error);
  }
};

export const createServiceType = async (req, res, next) => {
  try {
    const serviceType = await masterService.createServiceType(req.body);
    res.status(201).json({
      success: true,
      message: 'Jenis layanan pentashihan berhasil ditambahkan.',
      data: serviceType,
    });
  } catch (error) {
    next(error);
  }
};

export const updateServiceType = async (req, res, next) => {
  try {
    const serviceType = await masterService.updateServiceType(req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Jenis layanan pentashihan berhasil diperbarui.',
      data: serviceType,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteServiceType = async (req, res, next) => {
  try {
    const serviceType = await masterService.deleteServiceType(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Jenis layanan pentashihan berhasil dinonaktifkan.',
      data: serviceType,
    });
  } catch (error) {
    next(error);
  }
};

// -------------------------------------------------------------
// 3. LAYANAN TAMBAHAN (SERVICE ADDONS)
// -------------------------------------------------------------

export const listAddons = async (req, res, next) => {
  try {
    const addons = await masterService.getAddons(req.query);
    res.status(200).json({
      success: true,
      data: addons,
    });
  } catch (error) {
    next(error);
  }
};

export const getAddon = async (req, res, next) => {
  try {
    const addon = await masterService.getAddonById(req.params.id);
    res.status(200).json({
      success: true,
      data: addon,
    });
  } catch (error) {
    next(error);
  }
};

export const createAddon = async (req, res, next) => {
  try {
    const addon = await masterService.createAddon(req.body);
    res.status(201).json({
      success: true,
      message: 'Layanan tambahan berhasil ditambahkan.',
      data: addon,
    });
  } catch (error) {
    next(error);
  }
};

export const updateAddon = async (req, res, next) => {
  try {
    const addon = await masterService.updateAddon(req.params.id, req.body);
    res.status(200).json({
      success: true,
      message: 'Layanan tambahan berhasil diperbarui.',
      data: addon,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteAddon = async (req, res, next) => {
  try {
    const addon = await masterService.deleteAddon(req.params.id);
    res.status(200).json({
      success: true,
      message: 'Layanan tambahan berhasil dinonaktifkan.',
      data: addon,
    });
  } catch (error) {
    next(error);
  }
};

// -------------------------------------------------------------
// 4. TIM DISTRIBUSI (DISTRIBUTION TEAMS)
// -------------------------------------------------------------

export const listDistributionTeams = async (req, res, next) => {
  try {
    const teams = await masterService.getDistributionTeams(req.query);
    res.status(200).json({
      success: true,
      data: teams,
    });
  } catch (error) {
    next(error);
  }
};

export const createDistributionTeam = async (req, res, next) => {
  try {
    const team = await masterService.createDistributionTeam(req.body, req.user, req);
    res.status(201).json({ success: true, data: team, message: 'Kelompok tim pentashih berhasil dibuat.' });
  } catch (error) {
    next(error);
  }
};

export const updateDistributionTeam = async (req, res, next) => {
  try {
    const team = await masterService.updateDistributionTeam(req.params.id, req.body, req.user, req);
    res.status(200).json({ success: true, data: team, message: 'Kelompok tim pentashih berhasil diperbarui.' });
  } catch (error) {
    next(error);
  }
};

export const deleteDistributionTeam = async (req, res, next) => {
  try {
    const result = await masterService.deleteDistributionTeam(req.params.id, req.user, req);
    res.status(200).json({ success: true, data: result, message: 'Kelompok tim pentashih berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
};

export const listPentashihCandidates = async (req, res, next) => {
  try {
    const { search, team_id } = req.query;
    const candidates = await masterService.getPentashihCandidates({ search, team_id });
    res.status(200).json({
      success: true,
      data: candidates,
    });
  } catch (error) {
    next(error);
  }
};

export const listJenisNaskahItems = async (req, res, next) => {
  try {
    const items = await masterService.listJenisNaskahItems(req.query);
    res.status(200).json({
      success: true,
      data: items,
    });
  } catch (error) {
    next(error);
  }
};

export const createJenisNaskahItem = async (req, res, next) => {
  try {
    const item = await masterService.createJenisNaskahItem(req.body, req.user, req);
    res.status(201).json({
      success: true,
      data: item,
      message: 'Item jenis naskah berhasil ditambahkan.',
    });
  } catch (error) {
    next(error);
  }
};

export const updateJenisNaskahItem = async (req, res, next) => {
  try {
    const item = await masterService.updateJenisNaskahItem(req.params.id, req.body, req.user, req);
    res.status(200).json({
      success: true,
      data: item,
      message: 'Tarif dan SLA item berhasil diperbarui.',
    });
  } catch (error) {
    next(error);
  }
};

export const deleteJenisNaskahItem = async (req, res, next) => {
  try {
    const item = await masterService.deleteJenisNaskahItem(req.params.id, req.user, req);
    res.status(200).json({
      success: true,
      data: item,
      message: 'Item jenis naskah berhasil dinonaktifkan.',
    });
  } catch (error) {
    next(error);
  }
};

export const removeJenisNaskahItem = async (req, res, next) => {
  try {
    const item = await masterService.removeJenisNaskahItem(req.params.id, req.user, req);
    res.status(200).json({ success: true, data: item, message: 'Item jenis naskah berhasil dihapus.' });
  } catch (error) {
    next(error);
  }
};

export const reorderJenisNaskahItems = async (req, res, next) => {
  try {
    const items = await masterService.reorderJenisNaskahItems(req.body.ordered_ids, req.user, req);
    res.status(200).json({
      success: true,
      data: items,
      message: 'Urutan item jenis naskah berhasil diperbarui.',
    });
  } catch (error) {
    next(error);
  }
};

export default {
  listCategories,
  getCategory,
  createCategory,
  updateCategory,
  deleteCategory,
  listServiceTypes,
  getServiceType,
  createServiceType,
  updateServiceType,
  deleteServiceType,
  listAddons,
  getAddon,
  createAddon,
  updateAddon,
  deleteAddon,
  listDistributionTeams,
  createDistributionTeam,
  updateDistributionTeam,
  deleteDistributionTeam,
  listPentashihCandidates,
  listJenisNaskahItems,
  createJenisNaskahItem,
  updateJenisNaskahItem,
  deleteJenisNaskahItem,
  removeJenisNaskahItem,
  reorderJenisNaskahItems,
};
