import { Router } from 'express';
import multer from 'multer';
import * as landingPageSlideController from '../controllers/landing-page-slide.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createLandingPageSlideSchema,
  landingPageSlideIdSchema,
  publicSlideImageSchema,
  updateLandingPageSlideSchema,
} from '../validators/landing-page-slide.validator.js';

const router = Router();
const adminAuth = [authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN')];

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    if (file.originalname.toLowerCase().endsWith('.webp')) {
      callback(null, true);
      return;
    }
    callback(Object.assign(new Error('Hanya format gambar WebP yang dapat diunggah.'), { statusCode: 400 }));
  },
});

router.get('/landing-page-slides', landingPageSlideController.listPublicSlides);
router.get('/landing-page-slides/:id/image', validate(publicSlideImageSchema), landingPageSlideController.getPublicSlideImage);
router.get('/admin/landing-page-slides', ...adminAuth, landingPageSlideController.listAdminSlides);
router.get('/admin/landing-page-slides/:id/image', ...adminAuth, validate(landingPageSlideIdSchema), landingPageSlideController.getAdminSlideImage);
router.post(
  '/admin/landing-page-slides',
  ...adminAuth,
  uploadImage.single('file'),
  validate(createLandingPageSlideSchema),
  landingPageSlideController.createSlide
);
router.put(
  '/admin/landing-page-slides/:id',
  ...adminAuth,
  validate(landingPageSlideIdSchema),
  uploadImage.single('file'),
  validate(updateLandingPageSlideSchema),
  landingPageSlideController.updateSlide
);
router.delete(
  '/admin/landing-page-slides/:id',
  ...adminAuth,
  validate(landingPageSlideIdSchema),
  landingPageSlideController.deleteSlide
);

export default router;
