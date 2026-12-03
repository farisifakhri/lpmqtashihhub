import { Router } from 'express';
import * as controller from '../controllers/landing-page-quick-link.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createQuickLinkSchema,
  listQuickLinksSchema,
  quickLinkIdSchema,
  reorderQuickLinksSchema,
  updateQuickLinkSchema,
} from '../validators/landing-page-quick-link.validator.js';

const router = Router();
const adminAuth = [authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN')];

router.get('/landing-page-quick-links', controller.listPublicQuickLinks);
router.get('/admin/landing-page-quick-links', ...adminAuth, validate(listQuickLinksSchema), controller.listAdminQuickLinks);
router.post('/admin/landing-page-quick-links', ...adminAuth, validate(createQuickLinkSchema), controller.createQuickLink);
router.put('/admin/landing-page-quick-links/reorder', ...adminAuth, validate(reorderQuickLinksSchema), controller.reorderQuickLinks);
router.patch('/admin/landing-page-quick-links/:id', ...adminAuth, validate(quickLinkIdSchema), validate(updateQuickLinkSchema), controller.updateQuickLink);
router.delete('/admin/landing-page-quick-links/:id', ...adminAuth, validate(quickLinkIdSchema), controller.deleteQuickLink);

export default router;
