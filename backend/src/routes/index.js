import { Router } from 'express';
import authRoutes from './auth.routes.js';
import masterRoutes from './master.routes.js';
import publisherRoutes from './publisher.routes.js';
import registrationRoutes from './registration.routes.js';
import publicRoutes from './public.routes.js';
import systemRoutes from './system.routes.js';
import workflowRoutes from './workflow.routes.js';
import verificationRoutes from './verification.routes.js';
import handoverRoutes from './handover.routes.js';
import reportRoutes from './report.routes.js';
import userRoutes from './user.routes.js';
import coreTeamRoutes from './core-team.routes.js';
import lpmqQuranRoutes from './lpmq-quran.routes.js';
import publisherRegistrationRoutes from './publisher-registration.routes.js';
import regulationRoutes from './regulation.routes.js';
import informationGuideRoutes from './information-guide.routes.js';
import queueRoutes from './queue.routes.js';
import searchRoutes from './search.routes.js';
import surveyRoutes from './survey.routes.js';
import serviceDocumentRoutes from './service-document.routes.js';
import masterRequestRoutes from './master-request.routes.js';
import complaintRoutes from './complaint.routes.js';
import faqRoutes from './faq.routes.js';
import landingPageSlideRoutes from './landing-page-slide.routes.js';
import landingPageQuickLinkRoutes from './landing-page-quick-link.routes.js';
import landingPageServiceContentRoutes from './landing-page-service-content.routes.js';
import supervisionRoutes from './supervision.routes.js';
import { getHealth } from '../controllers/system.controller.js';

const router = Router();

// Root API info endpoint
router.get('/', (req, res) => {
  res.status(200).json({
    success: true,
    message: "Selamat datang di API Sistem Manajemen Layanan Pentashihan Mushaf Al-Qur'an (LPMQ)",
    version: '2.2.0',
    endpoints: {
      health: '/api/v1/health',
      system: {
        health: '/api/v1/system/health',
        tables: '/api/v1/system/tables',
        diagnostics: '/api/v1/system/diagnostics/:module',
      },
      master: {
        categories: '/api/v1/master/categories',
        serviceTypes: '/api/v1/master/service-types',
        addons: '/api/v1/master/addons',
        distributionTeams: '/api/v1/master/distribution-teams',
      },
      auth: {
        login: 'POST /api/v1/auth/login',
        registerPublisher: 'POST /api/v1/auth/register-publisher',
        me: 'GET /api/v1/auth/me',
      },
      queueCounts: 'GET /api/v1/me/queue-counts',
      publishers: {
        myProfile: 'GET /api/v1/publishers/me',
        list: 'GET /api/v1/publishers',
      },
      registrations: {
        list: 'GET /api/v1/registrations',
        createDraft: 'POST /api/v1/registrations',
        declarePhysicalMaster: 'PUT /api/v1/registrations/:id/physical-master',
        receivePhysicalMaster: 'POST /api/v1/registrations/:id/physical-master/receive',
        receipt: 'GET /api/v1/registrations/:id/receipt',
        assignVerifier: 'POST /api/v1/registrations/:id/verification-assignments',
      },
      verificationAssignments: 'GET /api/v1/verification-assignments',
      informationGuides: {
        publicList: 'GET /api/v1/information-guides?page=1&limit=10&search=',
        publicDetail: 'GET /api/v1/information-guides/:id',
        adminList: 'GET /api/v1/admin/information-guides',
        adminCreate: 'POST /api/v1/admin/information-guides',
        adminUpdate: 'PUT /api/v1/admin/information-guides/:id',
        adminDelete: 'DELETE /api/v1/admin/information-guides/:id',
      },
      serviceDocuments: {
        publicList: 'GET /api/v1/service-documents?page=1&limit=10&category=',
        publicDownload: 'GET /api/v1/service-documents/:id/download',
        adminList: 'GET /api/v1/admin/service-documents?page=1&limit=10&category=&is_published=',
        adminCreate: 'POST /api/v1/admin/service-documents',
        adminUpdate: 'PUT /api/v1/admin/service-documents/:id',
        adminDelete: 'DELETE /api/v1/admin/service-documents/:id',
      },
      faqs: {
        publicList: 'GET /api/v1/faqs?page=1&limit=10&category=&search=',
        publicCategories: 'GET /api/v1/faqs/categories',
        adminList: 'GET /api/v1/admin/faqs?page=1&limit=10&category=&is_published=&search=',
        adminCreate: 'POST /api/v1/admin/faqs',
        adminDetail: 'GET /api/v1/admin/faqs/:id',
        adminUpdate: 'PATCH /api/v1/admin/faqs/:id',
        adminDelete: 'DELETE /api/v1/admin/faqs/:id',
        adminCategories: 'GET /api/v1/admin/faqs/categories',
        adminCategoryCreate: 'POST /api/v1/admin/faqs/categories',
        adminCategoryUpdate: 'PATCH /api/v1/admin/faqs/categories/:code',
        adminCategoryDelete: 'DELETE /api/v1/admin/faqs/categories/:code',
      },
      landingPageSlides: {
        publicList: 'GET /api/v1/landing-page-slides',
        adminList: 'GET /api/v1/admin/landing-page-slides',
        adminCreate: 'POST /api/v1/admin/landing-page-slides',
        adminUpdate: 'PUT /api/v1/admin/landing-page-slides/:id',
        adminDelete: 'DELETE /api/v1/admin/landing-page-slides/:id',
      },
      landingPageQuickLinks: {
        publicList: 'GET /api/v1/landing-page-quick-links',
        adminList: 'GET /api/v1/admin/landing-page-quick-links?is_published=',
        adminCreate: 'POST /api/v1/admin/landing-page-quick-links',
        adminReorder: 'PUT /api/v1/admin/landing-page-quick-links/reorder',
        adminUpdate: 'PATCH /api/v1/admin/landing-page-quick-links/:id',
        adminDelete: 'DELETE /api/v1/admin/landing-page-quick-links/:id',
      },
      landingPageServiceContent: {
        public: 'GET /api/v1/landing-page-service-content',
        admin: 'GET /api/v1/admin/landing-page-service-content',
        adminUpdate: 'PATCH /api/v1/admin/landing-page-service-content',
      },
      public: {
        verifyDocument: 'GET /api/v1/public/verify-document/:token',
        publisherMap: 'GET /api/v1/public/publisher-map',
        publisherDirectory: 'GET /api/v1/public/publisher-directory?letter=&province=&search=&page=1&limit=20',
        surveys: 'GET /api/v1/public/surveys',
        surveyReport: 'GET /api/v1/public/surveys/:id/report?from=YYYY-MM-DD&to=YYYY-MM-DD',
        statistics: 'GET /api/v1/public/statistics',
      },
    },
  });
});

// Health check endpoint dengan live ping ke MySQL database
router.get('/health', getHealth);

// Domain Routes
router.use('/auth', authRoutes);
router.use(workflowRoutes);
router.use(verificationRoutes);
router.use(handoverRoutes);
router.use(reportRoutes);
router.use(supervisionRoutes);
router.use('/master', masterRoutes);
router.use('/publishers', publisherRoutes);
router.use('/registrations', registrationRoutes);
router.use('/users', userRoutes);
router.use('/core-teams', coreTeamRoutes);
router.use(lpmqQuranRoutes);
router.use(publisherRegistrationRoutes);
router.use(regulationRoutes);
router.use(informationGuideRoutes);
router.use(queueRoutes);
router.use(searchRoutes);
router.use(surveyRoutes);
router.use(serviceDocumentRoutes);
router.use(masterRequestRoutes);
router.use(complaintRoutes);
router.use(faqRoutes);
router.use(landingPageSlideRoutes);
router.use(landingPageQuickLinkRoutes);
router.use(landingPageServiceContentRoutes);
router.use('/public', publicRoutes);
router.use('/system', systemRoutes);

export default router;
