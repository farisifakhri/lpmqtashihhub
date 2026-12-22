import { Router } from 'express';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import * as activity from '../services/supervision-activity.service.js';
import * as finding from '../services/supervision-finding.service.js';
import * as reference from '../services/supervision-reference.service.js';
import { VIEW_ROLES } from '../services/supervision-shared.js';
import * as schema from '../validators/supervision.validator.js';

const router = Router();
const action = (fn, status = 200) => async (req, res, next) => {
  try {
    res.status(status).json({ success: true, data: await fn(req) });
  } catch (error) {
    next(error);
  }
};
const pdf = fn => async (req, res, next) => {
  try {
    const { bytes, filename } = await fn(req);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${filename}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(bytes));
  } catch (error) {
    next(error);
  }
};
// Kewenangan rinci (tim, pembuat, kepemilikan) diperiksa di service; di sini hanya batas peran.
const internal = [authenticate, authorize(...VIEW_ROLES)];
const publisher = [authenticate, authorize('PENERBIT')];

// Kegiatan pembinaan & pengawasan
router.get('/kegiatan', internal, validate(schema.activityListSchema), action(req => activity.listActivities(req.query, req.user)));
router.post('/kegiatan', internal, validate(schema.createActivitySchema), action(req => activity.createActivity(req.body, req.user, req), 201));
router.get('/kegiatan/pilihan', internal, action(req => activity.activityOptions(req.user)));
router.get('/kegiatan/ringkasan', internal, validate(schema.summarySchema), action(req => reference.supervisionSummary(req.query, req.user)));
router.get('/kegiatan/persetujuan', internal, action(req => activity.listApprovals(req.user)));
router.get('/kegiatan/saran-sasaran', internal, action(req => reference.suggestPublishers(req.user)));
router.get('/kegiatan/:id', internal, validate(schema.idSchema), action(req => activity.getActivity(req.params.id, req.user)));
router.patch('/kegiatan/:id', internal, validate(schema.updateActivitySchema), action(req => activity.updateActivity(req.params.id, req.body, req.user, req)));
router.post('/kegiatan/:id/aksi/:aksi', internal, validate(schema.actionSchema), action(req => activity.runActivityAction(req.params.id, req.params.aksi, req.body, req.user, req)));
router.post('/kegiatan/:id/peserta', internal, validate(schema.participantsSchema), action(req => activity.addParticipants(req.params.id, req.body, req.user, req)));
router.patch('/kegiatan/:id/peserta', internal, validate(schema.attendanceSchema), action(req => activity.recordAttendance(req.params.id, req.body, req.user, req)));
router.delete('/kegiatan/:id/peserta/:pesertaId', internal, action(req => activity.removeParticipant(req.params.id, req.params.pesertaId, req.user, req)));
router.put('/kegiatan/:id/materi', internal, validate(schema.setMaterialsSchema), action(req => activity.setMaterials(req.params.id, req.body, req.user, req)));
router.post('/kegiatan/:id/dokumentasi', internal, validate(schema.filesSchema), action(req => activity.addDocumentation(req.params.id, req.body, req.user, req)));
router.delete('/kegiatan/:id/dokumentasi/:dokumentasiId', internal, action(req => activity.removeDocumentation(req.params.id, req.params.dokumentasiId, req.user, req)));
router.put('/kegiatan/:id/laporan', internal, validate(schema.reportSchema), action(req => activity.saveReport(req.params.id, req.body, req.user, req)));
router.get('/kegiatan/:id/laporan.pdf', internal, pdf(req => activity.getReportPdf(req.params.id, { draft: true })));
router.get('/kegiatan/:id/surat-tugas.pdf', internal, pdf(req => activity.getAssignmentLetterPdf(req.params.id)));
router.post('/kegiatan/:id/undangan', authenticate, authorize('PENERBIT', 'PENTASHIH'), validate(schema.invitationSchema), action(req => activity.respondInvitation(req.params.id, req.body, req.user, req)));
router.post('/pengawasan/:id/pemeriksaan', internal, validate(schema.inspectionSchema), action(req => finding.createInspection(req.params.id, req.body, req.user, req), 201));
router.get('/pengawasan/peringatan', internal, action(req => reference.supervisionAlerts(req.user)));
router.get('/pengawasan/peta', internal, action(req => reference.supervisionMap(req.user)));
router.get('/kepatuhan-penerbit', internal, validate(schema.complianceListSchema), action(req => reference.listCompliance(req.query, req.user)));
router.get('/kepatuhan-penerbit/:id', internal, validate(schema.idSchema), action(req => reference.getCompliance(req.params.id, req.user)));
router.get('/riwayat-binaan', internal, validate(schema.coachingHistorySchema), action(req => reference.listCoachingHistory(req.query, req.user)));

// Data acuan
router.get('/materi', internal, validate(schema.materialListSchema), action(req => reference.listMaterials(req.query, req.user)));
router.post('/materi', internal, validate(schema.materialSchema), action(req => reference.createMaterial(req.body, req.user, req), 201));
router.post('/materi/:id/tarik', internal, validate(schema.idSchema), action(req => reference.withdrawMaterial(req.params.id, req.user, req)));
router.get('/instrumen', internal, action(req => reference.listInstruments(req.user)));
router.post('/instrumen', internal, validate(schema.instrumentSchema), action(req => reference.createInstrument(req.body, req.user, req), 201));
router.post('/instrumen/:id/keputusan', internal, validate(schema.instrumentDecisionSchema), action(req => reference.decideInstrument(req.params.id, req.body, req.user, req)));
router.get('/inventaris-mushaf', internal, validate(schema.inventoryListSchema), action(req => reference.listInventory(req.query, req.user)));
router.get('/stt', internal, validate(schema.sttLookupSchema), action(req => reference.lookupStt(req.query.nomor, req.user)));

// Temuan
router.get('/temuan', internal, validate(schema.findingListSchema), action(req => finding.listFindings(req.query, req.user)));
router.post('/temuan', internal, validate(schema.createFindingSchema), action(req => finding.createFinding(req.body, req.user, req), 201));
router.get('/temuan/:id', internal, validate(schema.idSchema), action(req => finding.getFinding(req.params.id, req.user)));
router.post('/temuan/:id/aksi/:aksi', internal, validate(schema.findingActionSchema), action(req => finding.runFindingAction(req.params.id, req.params.aksi, req.body, req.user, req)));
router.post('/temuan/:id/bukti', internal, validate(schema.filesSchema), action(req => finding.addEvidence(req.params.id, req.body, req.user, req)));
router.post('/temuan/:id/verifikator', internal, validate(schema.appointVerifierSchema), action(req => finding.appointVerifier(req.params.id, req.body, req.user, req)));
router.post('/temuan/:id/pembinaan', internal, validate(schema.attachCoachingSchema), action(req => finding.attachCoaching(req.params.id, req.body, req.user, req)));
router.post('/temuan/:id/sanksi', internal, validate(schema.sanctionSchema), action(req => finding.proposeSanction(req.params.id, req.body, req.user, req)));
router.post('/temuan/:id/sanksi/:sanksiId/keputusan', internal, validate(schema.sanctionDecisionSchema), action(req => finding.decideSanction(req.params.id, req.params.sanksiId, req.body, req.user, req)));
router.get('/assigned-complaints/:id/temuan', internal, validate(schema.idSchema), action(req => finding.complaintFindingContext(req.params.id, req.user)));
router.post('/assigned-complaints/:id/temuan', internal, validate(schema.convertComplaintSchema), action(req => finding.convertComplaint(req.params.id, null, req.body, req.user, req), 201));
router.post('/assigned-complaints/:id/temuan/:temuanId/gabung', internal, validate(schema.mergeComplaintSchema), action(req => finding.convertComplaint(req.params.id, req.params.temuanId, {}, req.user, req)));

// Penerbit
router.get('/publisher/pembinaan', publisher, validate(schema.pagingSchema), action(req => activity.listMyInvitations(req.query, req.user)));
router.get('/publisher/temuan', publisher, validate(schema.publisherFindingListSchema), action(req => finding.listPublisherFindings(req.query, req.user)));
router.get('/publisher/temuan/:id', publisher, validate(schema.idSchema), action(req => finding.getPublisherFinding(req.params.id, req.user)));
router.post('/publisher/temuan/:id/tanggapan', publisher, validate(schema.findingResponseSchema), action(req => finding.respondFinding(req.params.id, req.body, req.user, req)));

export default router;
