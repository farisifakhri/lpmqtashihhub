import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import * as dashboardReportService from '../services/dashboard-report.service.js';
import * as supervisionReportService from '../services/supervision-report.service.js';
import { exportDashboardReport, exportMyTashihRecap, exportSlaDashboardReport } from '../services/dashboard-report-export.service.js';
import { getMyTashihRecap, listMyActivityRows } from '../services/tashih-recap.service.js';
import * as reportService from '../services/verification-report.service.js';
import {
  assignmentReportQuerySchema,
  coachingActivityReportQuerySchema,
  coachingMaterialReportQuerySchema,
  coachingParticipantReportQuerySchema,
  dashboardReportExportSchema,
  dashboardSummaryQuerySchema,
  exemplarReportQuerySchema,
  myRecapExportSchema,
  myRecapQuerySchema,
  officialDocumentReportQuerySchema,
  sttRecapReportQuerySchema,
  paymentReportQuerySchema,
  publisherRegistrationReportQuerySchema,
  registrationReportQuerySchema,
  slaReportExportSchema,
  slaSummaryQuerySchema,
  supervisionActivityReportQuerySchema,
  supervisionFindingReportQuerySchema,
  supervisionInspectionReportQuerySchema,
  supervisionInventoryReportQuerySchema,
  supervisionSanctionReportQuerySchema,
  verificationReportQuerySchema,
} from '../validators/dashboard-report.validator.js';
import {
  userActivityUsersQuerySchema,
  userActivitySummaryQuerySchema,
  userActivityDetailsQuerySchema,
  userActivityExportSchema,
} from '../validators/user-activity-report.validator.js';
import {
  getUserActivityRoles,
  listUserActivityUsers,
  getUserActivitySummary,
  listUserActivityDetails,
} from '../services/user-activity-report.service.js';
import { prisma } from '../config/database.js';
import { exportUserActivityReport } from '../services/user-activity-report-export.service.js';

const router = Router();
const reportAccess = authorize('ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN');

const action = (fn, status = 200) => async (req, res, next) => {
  try {
    const data = await fn(req);
    res.status(status).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

// 1. Laporan Kinerja & SLA Verifikasi (Epic I: VER-I06)
router.get(
  '/reports/verification-performance',
  authenticate,
  authorize('SUPERADMIN', 'ADMIN_INTERNAL', 'KEPALA_LPMQ', 'VERIFIKATOR'),
  action((req) => reportService.getVerificationPerformanceReport(req.query, req.user))
);

// Rekap pelaporan milik pentashih sendiri
router.get('/my-tashih-recap', authenticate, authorize('PENTASHIH'), validate(myRecapQuerySchema), action((req) => getMyTashihRecap(req.query, req.user)));
router.get('/my-tashih-recap/activities', authenticate, authorize('PENTASHIH'), validate(myRecapQuerySchema), action((req) => listMyActivityRows(req.query, req.user)));
router.get('/my-tashih-recap/export', authenticate, authorize('PENTASHIH'), validate(myRecapExportSchema), async (req, res, next) => {
  try {
    await exportMyTashihRecap(req.query, req.user, res);
  } catch (error) {
    if (!res.headersSent) return next(error);
    console.error('[Rekap pentashih export stream failed]:', error);
    res.destroy(error);
  }
});

router.get('/reports/dashboard-summary', authenticate, reportAccess, validate(dashboardSummaryQuerySchema),
  action((req) => dashboardReportService.getDashboardSummary(req.query, req.user)));
router.get('/reports/sla-summary', authenticate, reportAccess, validate(slaSummaryQuerySchema),
  action((req) => dashboardReportService.getSlaDashboardSummary(req.query, req.user)));
router.get('/reports/sla-summary/export', authenticate, reportAccess, validate(slaReportExportSchema),
  async (req, res, next) => {
    try {
      await exportSlaDashboardReport(req.query, req.user, res);
    } catch (error) {
      if (res.headersSent) {
        console.error('[SLA dashboard export stream failed]:', error);
        res.destroy(error);
        return;
      }
      next(error);
    }
  });
router.get('/reports/publisher-registrations', authenticate, reportAccess, validate(publisherRegistrationReportQuerySchema),
  action((req) => dashboardReportService.listPublisherRegistrations(req.query, req.user)));
router.get('/reports/registrations', authenticate, reportAccess, validate(registrationReportQuerySchema),
  action((req) => dashboardReportService.listRegistrations(req.query, req.user)));
router.get('/reports/verification-assignments', authenticate, reportAccess, validate(verificationReportQuerySchema),
  action((req) => dashboardReportService.listVerificationAssignments(req.query, req.user)));
router.get('/reports/payments', authenticate, reportAccess, validate(paymentReportQuerySchema),
  action((req) => dashboardReportService.listPaymentRecords(req.query, req.user)));
router.get('/reports/assignments/initial', authenticate, reportAccess, validate(assignmentReportQuerySchema),
  action((req) => dashboardReportService.listInitialAssignments(req.query, req.user)));
router.get('/reports/assignments/revision', authenticate, reportAccess, validate(assignmentReportQuerySchema),
  action((req) => dashboardReportService.listRevisionAssignments(req.query, req.user)));
router.get('/reports/assignments/dummy', authenticate, reportAccess, validate(assignmentReportQuerySchema),
  action((req) => dashboardReportService.listDummyAssignments(req.query, req.user)));
router.get('/reports/pentashih-performance', authenticate, reportAccess, validate(assignmentReportQuerySchema),
  action((req) => dashboardReportService.listPentashihPerformance(req.query, req.user)));
router.get('/reports/pentashih-assignments', authenticate, reportAccess, validate(assignmentReportQuerySchema),
  action((req) => dashboardReportService.listPentashihAssignments(req.query, req.user)));
router.get('/reports/official-documents', authenticate, reportAccess, validate(officialDocumentReportQuerySchema),
  action((req) => dashboardReportService.listOfficialDocuments(req.query, req.user)));
router.get('/reports/stt-recap', authenticate, reportAccess, validate(sttRecapReportQuerySchema),
  action((req) => dashboardReportService.listSttRecap(req.query, req.user)));
router.get('/reports/physical-exemplar-receipts', authenticate, reportAccess, validate(exemplarReportQuerySchema),
  action((req) => dashboardReportService.listPhysicalExemplarReceipts(req.query, req.user)));
router.get('/reports/coaching-summary', authenticate, reportAccess, validate(dashboardSummaryQuerySchema),
  action((req) => supervisionReportService.getCoachingReportSummary(req.query, req.user)));
router.get('/reports/coaching-activities', authenticate, reportAccess, validate(coachingActivityReportQuerySchema),
  action((req) => supervisionReportService.listCoachingActivities(req.query, req.user)));
router.get('/reports/coaching-participants', authenticate, reportAccess, validate(coachingParticipantReportQuerySchema),
  action((req) => supervisionReportService.listCoachingParticipants(req.query, req.user)));
router.get('/reports/coaching-materials', authenticate, reportAccess, validate(coachingMaterialReportQuerySchema),
  action((req) => supervisionReportService.listCoachingMaterials(req.query, req.user)));
router.get('/reports/supervision-summary', authenticate, reportAccess, validate(dashboardSummaryQuerySchema),
  action((req) => supervisionReportService.getSupervisionReportSummary(req.query, req.user)));
router.get('/reports/supervision-activities', authenticate, reportAccess, validate(supervisionActivityReportQuerySchema),
  action((req) => supervisionReportService.listSupervisionActivities(req.query, req.user)));
router.get('/reports/supervision-inspections', authenticate, reportAccess, validate(supervisionInspectionReportQuerySchema),
  action((req) => supervisionReportService.listSupervisionInspections(req.query, req.user)));
router.get('/reports/supervision-findings', authenticate, reportAccess, validate(supervisionFindingReportQuerySchema),
  action((req) => supervisionReportService.listSupervisionFindings(req.query, req.user)));
router.get('/reports/supervision-sanctions', authenticate, reportAccess, validate(supervisionSanctionReportQuerySchema),
  action((req) => supervisionReportService.listSupervisionSanctions(req.query, req.user)));
router.get('/reports/supervision-inventory', authenticate, reportAccess, validate(supervisionInventoryReportQuerySchema),
  action((req) => supervisionReportService.listSupervisionInventory(req.query, req.user)));
router.get('/reports/user-activity/roles', authenticate, reportAccess,
  action((req) => getUserActivityRoles(req.user)));
router.get('/reports/user-activity/users', authenticate, reportAccess, validate(userActivityUsersQuerySchema),
  action((req) => listUserActivityUsers(req.query, req.user, prisma)));
router.get('/reports/user-activity/summary', authenticate, reportAccess, validate(userActivitySummaryQuerySchema),
  action((req) => getUserActivitySummary(req.query, req.user, prisma)));
router.get('/reports/user-activity/details', authenticate, reportAccess, validate(userActivityDetailsQuerySchema),
  action((req) => listUserActivityDetails(req.query, req.user, prisma)));
router.get('/reports/user-activity/export', authenticate, reportAccess, validate(userActivityExportSchema),
  async (req, res, next) => {
    try {
      await exportUserActivityReport(req.query, req.user, res);
    } catch (error) {
      if (res.headersSent) {
        res.destroy(error);
        return;
      }
      next(error);
    }
  });
router.get(
  '/reports/:reportId/export',
  authenticate,
  reportAccess,
  validate(dashboardReportExportSchema),
  async (req, res, next) => {
    try {
      await exportDashboardReport(req.params.reportId, req.query, req.user, res);
    } catch (error) {
      if (res.headersSent) {
        console.error('[Dashboard report export stream failed]:', error);
        res.destroy(error);
        return;
      }
      next(error);
    }
  }
);

// 2. Timeline Status Lintas Peran dengan Sanitasi Otomatis (Epic I: VER-I05)
router.get(
  '/registrations/:id/timeline',
  authenticate,
  authorize('PENERBIT', 'SUPERADMIN', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ'),
  action((req) => reportService.getRegistrationTimeline(req.params.id, req.user))
);

export default router;

