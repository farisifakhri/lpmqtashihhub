import { Router } from 'express';
import authController from '../controllers/auth.controller.js';
import { validate } from '../middlewares/validate.middleware.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import {
  loginSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  changePasswordSchema,
  profileImageSchema,
  enableTwoFactorSchema,
  disableTwoFactorSchema,
} from '../validators/auth.validator.js';
import {
  authRateLimiter,
  authIpRateLimiter,
  authAccountRateLimiter,
  forgotPasswordRateLimiter,
  resetPasswordIpRateLimiter,
  resetPasswordGlobalRateLimiter,
} from '../middlewares/rateLimiter.middleware.js';

const router = Router();

router.post('/login', authIpRateLimiter, authRateLimiter, authAccountRateLimiter, validate(loginSchema), authController.login);
router.post('/forgot-password', forgotPasswordRateLimiter, validate(forgotPasswordSchema), authController.forgotPassword);
router.post('/reset-password', resetPasswordIpRateLimiter, resetPasswordGlobalRateLimiter, validate(resetPasswordSchema), authController.resetPassword);
router.post('/change-password', authenticate, validate(changePasswordSchema), authController.changePassword);
router.get('/2fa', authenticate, authController.getTwoFactor);
router.post('/2fa/setup', authenticate, authController.setupTwoFactor);
router.post('/2fa/enable', authenticate, authRateLimiter, validate(enableTwoFactorSchema), authController.enableTwoFactor);
router.post('/2fa/disable', authenticate, authRateLimiter, validate(disableTwoFactorSchema), authController.disableTwoFactor);
router.get('/me', authenticate, authController.getMe);
// Memperpanjang sesi selama pengguna masih aktif (logout otomatis saat diam).
router.post('/refresh', authenticate, authController.refreshSession);
router.put('/me/profile-image', authenticate, validate(profileImageSchema), authController.updateProfileImage);

export default router;
