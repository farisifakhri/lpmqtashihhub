import { Router } from 'express';
import systemController from '../controllers/system.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import * as sessionPolicy from '../services/session-policy.service.js';
import { idlePolicyRoleSchema, setIdlePolicySchema } from '../validators/session-policy.validator.js';

const router = Router();

// Health check sistem & koneksi database MySQL (publik / load-balancer monitoring)
router.get('/health', systemController.getHealth);

// Statistik jumlah baris tabel database (khusus SUPERADMIN)
router.get('/tables', authenticate, authorize('SUPERADMIN'), systemController.getTableCounts);

// Diagnostik modul spesifik dan sampel data (khusus SUPERADMIN untuk mencegah data leak)
router.get('/diagnostics/:module', authenticate, authorize('SUPERADMIN'), systemController.getModuleDiagnostics);

// Batas diam (idle) sebelum logout otomatis — hanya SUPERADMIN yang boleh mengubahnya.
const superadmin = [authenticate, authorize('SUPERADMIN')];
router.get('/session-idle-policies', ...superadmin, async (req, res, next) => {
  try { res.json({ success: true, data: await sessionPolicy.listIdlePolicies() }); }
  catch (error) { next(error); }
});
router.put('/session-idle-policies', ...superadmin, validate(setIdlePolicySchema), async (req, res, next) => {
  try {
    const saved = await sessionPolicy.setIdlePolicy({
      role: req.body.role ?? null, idleMinutes: req.body.idle_minutes, user: req.user, req,
    });
    res.json({ success: true, message: 'Batas waktu sesi tersimpan.', data: saved });
  } catch (error) { next(error); }
});
router.delete('/session-idle-policies/:role', ...superadmin, validate(idlePolicyRoleSchema), async (req, res, next) => {
  try {
    await sessionPolicy.deleteIdlePolicy({ role: req.params.role, user: req.user, req });
    res.json({ success: true, message: 'Aturan peran dihapus, peran itu kembali memakai batas umum.' });
  } catch (error) { next(error); }
});

export default router;
