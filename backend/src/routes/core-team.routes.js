import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  activateCoreTeamPeriod, configureCoreTeams, createCoreTeamPeriod, deactivateCoreTeamPeriod, getCoreTeamConfig,
  listLegacyCoreTeamCases, setCoreTeamMemberLeave, setNextCoreTeam, suggestNextCoreTeam,
} from '../services/core-team.service.js';

const router = Router();
const uuid = z.string().uuid();
const year = z.coerce.number().int().min(2000).max(2100);
const team = z.object({
  team_number: z.number().int().min(1).max(100),
  verifier_id: uuid,
  distributor_id: uuid,
  documenter_id: uuid,
}).strict();
const rosterSchema = { body: z.object({
  teams: z.array(team).min(1).max(100).refine(items => {
    const numbers = items.map(item => item.team_number).sort((a, b) => a - b);
    return numbers.every((number, index) => number === index + 1);
  }, 'Nomor tim harus berurutan mulai dari 1.'),
  reason: z.string().trim().min(5).max(1000),
  year: year.optional(),
}).strict() };
const configQuerySchema = { query: z.object({ year: year.optional() }).strict() };
const periodSchema = { params: z.object({ year }).strict() };
const createPeriodSchema = { body: z.object({ year }).strict() };
const leaveSchema = { params: z.object({ userId: uuid }).strict(), body: z.object({ on_leave: z.boolean() }).strict() };
const pointerSchema = { body: z.object({
  next_team_number: z.number().int().min(1).max(100),
  reason: z.string().trim().min(5).max(1000),
}).strict() };
const legacyQuerySchema = { query: z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
}).strict() };

function action(handler, status = 200) {
  return async (req, res, next) => {
    try { res.status(status).json({ success: true, data: await handler(req) }); }
    catch (error) { next(error); }
  };
}

router.get('/', authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN'), validate(configQuerySchema), action(req => getCoreTeamConfig(req.user, req.query.year)));
// Usulan verifikator berikutnya sesuai urutan rotasi, untuk dialog penugasan verifikasi.
router.get('/next-suggestion', authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN'), action(() => suggestNextCoreTeam()));
router.get('/legacy', authenticate, authorize('SUPERADMIN'), validate(legacyQuerySchema), action(req => listLegacyCoreTeamCases(req.user, req.query)));
router.put('/roster', authenticate, authorize('SUPERADMIN'), validate(rosterSchema),
  action(req => configureCoreTeams(req.body.teams, req.body.reason, req.user, req, req.body.year)));
router.post('/periods', authenticate, authorize('SUPERADMIN'), validate(createPeriodSchema),
  action(req => createCoreTeamPeriod(req.body.year, req.user, req), 201));
router.post('/periods/:year/activate', authenticate, authorize('SUPERADMIN'), validate(periodSchema),
  action(req => activateCoreTeamPeriod(req.params.year, req.user, req)));
router.post('/periods/:year/deactivate', authenticate, authorize('SUPERADMIN'), validate(periodSchema),
  action(req => deactivateCoreTeamPeriod(req.params.year, req.user, req)));
router.put('/members/:userId/leave', authenticate, authorize('SUPERADMIN'), validate(leaveSchema),
  action(req => setCoreTeamMemberLeave(req.params.userId, req.body.on_leave, req.user, req)));
router.put('/next', authenticate, authorize('SUPERADMIN'), validate(pointerSchema),
  action(req => setNextCoreTeam(req.body.next_team_number, req.body.reason, req.user, req)));

export default router;
