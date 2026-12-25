import * as documentationService from '../services/documentation.service.js';
import registrationService from '../services/registration.service.js';
import { statusLabel } from '../utils/user-messages.js';

export const createDraft = async (req, res, next) => {
  try {
    const result = await registrationService.createDraft(req.body, req.user, req);
    res.status(201).json({
      success: true,
      message: 'Draf pengajuan pentashihan berhasil dibuat.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const updateDraft = async (req, res, next) => {
  try {
    const result = await registrationService.createDraft(req.body, req.user, req, req.params.id);
    res.json({ success: true, message: 'Draf permohonan berhasil diperbarui.', data: result });
  } catch (error) {
    next(error);
  }
};

export const submitRegistration = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.submitRegistration(id, req.user, req);
    res.status(200).json({
      success: true,
      message: 'Pengajuan pentashihan berhasil disubmit.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const transitionStatus = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { to_status, notes } = req.body;
    const result = await registrationService.transitionStatus(id, to_status, notes, req.user, req, req.body.from_status);
    res.status(200).json({
      success: true,
      message: `Status berhasil diubah menjadi "${statusLabel(to_status)}".`,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listRegistrations = async (req, res, next) => {
  try {
    const {
      my_tasks,
      status,
      search,
      page,
      limit,
      segment,
      queue_only,
      stage,
      archive_stage,
      sort,
      year,
      month,
      standard,
      category,
      jenis,
      date_from,
      date_to,
      include_stage_counts,
    } = req.query;
    const result = await registrationService.listRegistrations({
      user: req.user,
      myTasks: my_tasks,
      status,
      search,
      page,
      limit,
      segment,
      queueOnly: queue_only,
      stage,
      archiveStage: archive_stage,
      sort,
      year,
      month,
      standard,
      category,
      jenis,
      dateFrom: date_from,
      dateTo: date_to,
      includeStageCounts: include_stage_counts,
    });

    res.status(200).json({
      success: true,
      data: result.items,
      pagination: result.pagination,
      summary: result.summary,
      ...(result.stage_counts ? { stage_counts: result.stage_counts } : {}),
      ...(result.archive_counts ? { archive_counts: result.archive_counts } : {}),
      ...(result.available_years ? { available_years: result.available_years } : {}),
    });
  } catch (error) {
    next(error);
  }
};

export const getDetail = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.getDetail(id, req.user);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const addManuscriptFile = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.addManuscriptFile(id, req.body, req.user, req);
    res.status(201).json({
      success: true,
      message: 'Berkas naskah mushaf berhasil diunggah/ditambahkan.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const listManuscriptFiles = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.listManuscriptFiles(id, req.user);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const dispatchPhysical = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.dispatchPhysical(id, req.body, req.user, req);
    res.status(200).json({
      success: true,
      message: 'Konfirmasi pengiriman berkas ke LPMQ berhasil dicatat.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const deleteRegistration = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.deleteRegistration(id, req.user, req);
    res.status(200).json({
      success: true,
      message: result.message,
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export const downloadReceiptPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { buffer, filename } = await registrationService.generateReceiptPdf(id, req.user);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};

export const downloadShippingLabelPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { variant, publisher_address: publisherAddress } = req.query;
    const { buffer, filename } = await registrationService.generateShippingLabelPdf(id, req.user, { variant, publisherAddress });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Content-Length', buffer.length);
    res.send(buffer);
  } catch (error) {
    next(error);
  }
};


export const getPrintingReports = async (req, res, next) => {
  try {
    const data = await documentationService.getPrintingReports(req.params.id, req.user);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const createPrintingReport = async (req, res, next) => {
  try {
    const data = await documentationService.createPrintingReport(req.params.id, req.body, req.user, req);
    res.status(201).json({ success: true, data });
  } catch (error) {
    next(error);
  }
};

export const uploadPublisherRevisionRecap = async (req, res, next) => {
  try {
    const { id } = req.params;
    const result = await registrationService.uploadPublisherRevisionRecap(id, req.body, req.user, req);
    res.status(200).json({
      success: true,
      message: 'Berkas rekapitulasi perbaikan naskah berhasil diunggah.',
      data: result,
    });
  } catch (error) {
    next(error);
  }
};

export default {
  createDraft,
  updateDraft,
  submitRegistration,
  dispatchPhysical,
  uploadPublisherRevisionRecap,
  transitionStatus,
  listRegistrations,
  getDetail,
  addManuscriptFile,
  listManuscriptFiles,
  deleteRegistration,
  downloadReceiptPdf,
  downloadShippingLabelPdf,
  getPrintingReports,
  createPrintingReport,
};

