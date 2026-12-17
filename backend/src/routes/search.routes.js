import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middlewares/auth.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import { toAccessRole } from '../utils/pemaraf.js';
import { quickSearchRegistrations } from '../services/quick-search.service.js';

const router = Router();

const quickSearchSchema = {
  query: z.object({
    q: z.string().trim().max(100).optional().default(''),
    limit: z.coerce.number().int().min(1).max(20).optional().default(8),
    role: z.string().trim().max(50).optional(),
  }),
};

router.get('/search/registrations', authenticate, validate(quickSearchSchema), async (req, res, next) => {
  try {
    const requestedRole = (
      req.headers?.['x-active-role'] ||
      req.query?.role ||
      req.user?.activeRole ||
      req.user?.roles?.[0] ||
      ''
    ).toString().trim();

    const accessRole = toAccessRole(requestedRole, req.user?.isPemaraf);
    if (!requestedRole || !req.user?.roles?.includes(accessRole)) {
      return res.status(403).json({
        success: false,
        message: 'Peran aktif tidak valid atau tidak dimiliki oleh akun Anda.',
      });
    }

    const identityRole = requestedRole === 'PEMARAF' && req.user?.isPemaraf ? 'PEMARAF' : accessRole;
    const items = await quickSearchRegistrations({
      user: req.user,
      activeRole: identityRole,
      query: req.query.q,
      limit: req.query.limit,
    });

    return res.status(200).json({
      success: true,
      data: items,
    });
  } catch (error) {
    return next(error);
  }
});

export default router;
