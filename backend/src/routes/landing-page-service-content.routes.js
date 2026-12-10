import { Router } from 'express';
import * as controller from '../controllers/landing-page-service-content.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { updateLandingPageServiceContentSchema } from '../validators/landing-page-service-content.validator.js';

const router = Router();
const adminAuth = [authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN')];

router.get('/landing-page-service-content', controller.getPublicContent);
router.get('/admin/landing-page-service-content', ...adminAuth, controller.getAdminContent);
router.patch(
  '/admin/landing-page-service-content',
  ...adminAuth,
  validate(updateLandingPageServiceContentSchema),
  controller.updateAdminContent,
);

export default router;
