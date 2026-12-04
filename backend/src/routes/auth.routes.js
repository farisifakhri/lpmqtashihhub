import { Router } from 'express';
import authController from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import {
  loginSchema,
  googleLoginSchema,
  registerPublisherSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  profileImageSchema,
} from '../validators/auth.validator.js';
import { authRateLimiter, authIpRateLimiter, registrationRateLimiter, forgotPasswordRateLimiter } from '../middlewares/rateLimiter.middleware.js';

const router = Router();

router.post('/login', authIpRateLimiter, authRateLimiter, validate(loginSchema), authController.login);
router.post('/google', authIpRateLimiter, validate(googleLoginSchema), authController.loginWithGoogle);
router.post(
  '/register-publisher',
  registrationRateLimiter,
  validate(registerPublisherSchema),
  authController.registerPublisher
);
router.post('/forgot-password', forgotPasswordRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);
router.get('/me', authenticate, authController.getMe);
// Memperpanjang sesi selama pengguna masih aktif (logout otomatis saat diam).
router.post('/refresh', authenticate, authController.refreshSession);
router.put('/me/profile-image', authenticate, validate(profileImageSchema), authController.updateProfileImage);

export default router;
