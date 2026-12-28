import { Router } from 'express';
import multer from 'multer';
import * as controller from '../controllers/service-document.controller.js';
import { authenticate } from '../middlewares/auth.middleware.js';
import { authorize } from '../middlewares/rbac.middleware.js';
import { validate } from '../middlewares/validate.middleware.js';
import {
  createServiceDocumentSchema,
  listServiceDocumentsSchema,
  serviceDocumentIdSchema,
  updateServiceDocumentSchema,
} from '../validators/service-document.validator.js';

const router = Router();
const adminAuth = [authenticate, authorize('ADMIN_INTERNAL', 'SUPERADMIN')];
const ALLOWED_EXTENSIONS = ['.pdf', '.docx'];
export const SERVICE_DOCUMENT_MAX_BYTES = 2 * 1024 * 1024;
const uploadDocument = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: SERVICE_DOCUMENT_MAX_BYTES },
  fileFilter: (req, file, callback) => {
    const lowerName = String(file.originalname || '').toLowerCase();
    if (ALLOWED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
      callback(null, true);
      return;
    }
    callback(Object.assign(new Error('Hanya dokumen PDF atau DOCX yang dapat diunggah.'), { statusCode: 400 }));
  },
});

export function handleServiceDocumentUpload(req, res, next) {
  uploadDocument.single('file')(req, res, (err) => {
    if (err?.name === 'MulterError' && err.code === 'LIMIT_FILE_SIZE') {
      return next(Object.assign(new Error('Ukuran berkas melebihi batas maksimum 2 MB.'), {
        statusCode: 413,
        code: 'FILE_TOO_LARGE',
      }));
    }
    return next(err);
  });
}

router.get('/service-documents', validate(listServiceDocumentsSchema), controller.listPublicServiceDocuments);
router.get(
  '/service-documents/:id/download',
  validate(serviceDocumentIdSchema),
  controller.downloadPublicServiceDocument
);
router.get(
  '/admin/service-documents',
  ...adminAuth,
  validate(listServiceDocumentsSchema),
  controller.listAdminServiceDocuments
);
router.get(
  '/admin/service-documents/:id/download',
  ...adminAuth,
  validate(serviceDocumentIdSchema),
  controller.downloadAdminServiceDocument
);
router.post(
  '/admin/service-documents',
  ...adminAuth,
  handleServiceDocumentUpload,
  validate(createServiceDocumentSchema),
  controller.createServiceDocument
);
router.put(
  '/admin/service-documents/:id',
  ...adminAuth,
  validate(serviceDocumentIdSchema),
  handleServiceDocumentUpload,
  validate(updateServiceDocumentSchema),
  controller.updateServiceDocument
);
router.delete(
  '/admin/service-documents/:id',
  ...adminAuth,
  validate(serviceDocumentIdSchema),
  controller.deleteServiceDocument
);

export default router;
