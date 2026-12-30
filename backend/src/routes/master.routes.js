import { Router } from 'express';
import masterController from '../controllers/master.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  idParamSchema,
  masterListQuerySchema,
  createCategorySchema,
  updateCategorySchema,
  createServiceTypeSchema,
  updateServiceTypeSchema,
  createAddonSchema,
  updateAddonSchema,
  createJenisNaskahItemSchema,
  updateJenisNaskahItemSchema,
  reorderJenisNaskahItemsSchema,
  createDistributionTeamSchema,
  updateDistributionTeamSchema,
} from '../validators/master.validator.js';

const router = Router();

// -------------------------------------------------------------
// 1. KATEGORI MUSHAF (MUSHAF CATEGORIES)
// -------------------------------------------------------------
router.get('/categories', validate(masterListQuerySchema), masterController.listCategories);
router.get('/categories/:id', validate(idParamSchema), masterController.getCategory);
router.post('/categories', authenticate, authorize('SUPERADMIN'), validate(createCategorySchema), masterController.createCategory);
router.put('/categories/:id', authenticate, authorize('SUPERADMIN'), validate(updateCategorySchema), masterController.updateCategory);
router.delete('/categories/:id', authenticate, authorize('SUPERADMIN'), validate(idParamSchema), masterController.deleteCategory);

// -------------------------------------------------------------
// 2. PROFIL LAYANAN & TARIF (SERVICE TYPES)
// -------------------------------------------------------------
router.get('/service-types', validate(masterListQuerySchema), masterController.listServiceTypes);
router.get('/service-types/:id', validate(idParamSchema), masterController.getServiceType);
router.post('/service-types', authenticate, authorize('SUPERADMIN'), validate(createServiceTypeSchema), masterController.createServiceType);
router.put('/service-types/:id', authenticate, authorize('SUPERADMIN'), validate(updateServiceTypeSchema), masterController.updateServiceType);
router.delete('/service-types/:id', authenticate, authorize('SUPERADMIN'), validate(idParamSchema), masterController.deleteServiceType);

// -------------------------------------------------------------
// 3. LAYANAN TAMBAHAN (SERVICE ADDONS)
// -------------------------------------------------------------
router.get('/addons', validate(masterListQuerySchema), masterController.listAddons);
router.get('/addons/:id', validate(idParamSchema), masterController.getAddon);
router.post('/addons', authenticate, authorize('SUPERADMIN'), validate(createAddonSchema), masterController.createAddon);
router.put('/addons/:id', authenticate, authorize('SUPERADMIN'), validate(updateAddonSchema), masterController.updateAddon);
router.delete('/addons/:id', authenticate, authorize('SUPERADMIN'), validate(idParamSchema), masterController.deleteAddon);

// -------------------------------------------------------------
// 4. TIM DISTRIBUSI (DISTRIBUTION TEAMS)
// -------------------------------------------------------------
router.get('/distribution-teams', authenticate, validate(masterListQuerySchema), masterController.listDistributionTeams);
router.post('/distribution-teams', authenticate, authorize('SUPERADMIN'), validate(createDistributionTeamSchema), masterController.createDistributionTeam);
router.put('/distribution-teams/:id', authenticate, authorize('SUPERADMIN'), validate(updateDistributionTeamSchema), masterController.updateDistributionTeam);
router.delete('/distribution-teams/:id', authenticate, authorize('SUPERADMIN'), masterController.deleteDistributionTeam);
router.get('/pentashih-candidates', authenticate, authorize('ADMIN_INTERNAL', 'DISTRIBUTOR', 'SUPERADMIN'), validate(masterListQuerySchema), masterController.listPentashihCandidates);


// 5. MASTER ITEM JENIS NASKAH (B-01 §4)
router.get('/jenis-naskah-items', validate(masterListQuerySchema), masterController.listJenisNaskahItems);
router.post('/jenis-naskah-items', authenticate, authorize('SUPERADMIN'), validate(createJenisNaskahItemSchema), masterController.createJenisNaskahItem);
router.put('/jenis-naskah-items/reorder', authenticate, authorize('SUPERADMIN'), validate(reorderJenisNaskahItemsSchema), masterController.reorderJenisNaskahItems);
router.put('/jenis-naskah-items/:id', authenticate, authorize('SUPERADMIN'), validate(updateJenisNaskahItemSchema), masterController.updateJenisNaskahItem);
router.delete('/jenis-naskah-items/:id', authenticate, authorize('SUPERADMIN'), validate(idParamSchema), masterController.deleteJenisNaskahItem);
router.delete('/jenis-naskah-items/:id/permanent', authenticate, authorize('SUPERADMIN'), validate(idParamSchema), masterController.removeJenisNaskahItem);

export default router;
