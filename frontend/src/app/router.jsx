import React, { Suspense, lazy, useEffect, useState } from 'react';
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router-dom';
import { HomeRedirect } from '@/features/home/HomeRedirect';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { LandingPage } from '@/features/landing-page/LandingPage';
import { TashihLoader } from '@/components/ui/TashihLoader';
import { ErrorFallback } from '@/components/common/ErrorBoundary';
import { AnalyticsConsent } from '@/components/public/AnalyticsConsent';
import { trackPage } from '@/lib/analytics';
import { applyPageMeta, findPageMeta } from '@/lib/page-meta';

// Fallback spinner saat modul rute diunduh secara asynchronous (P2-02)
const PageFallback = () => (
  <TashihLoader label="Memuat halaman..." delayMs={150} className="min-h-[400px]" />
);

const withSuspense = (Component) => (props) => (
  <Suspense fallback={<PageFallback />}>
    <Component {...props} />
  </Suspense>
);

// Code-split heavy feature routes (P2-02)
const AppLayout = withSuspense(lazy(() => import('@/components/layout/AppLayout').then(m => ({ default: m.AppLayout }))));
const LoginPage = withSuspense(lazy(() => import('@/features/auth/LoginPage').then(m => ({ default: m.LoginPage }))));
const ResetPasswordPage = withSuspense(lazy(() => import('@/features/auth/ResetPasswordPage').then(m => ({ default: m.ResetPasswordPage }))));
const RegisterPublisherPage = withSuspense(lazy(() => import('@/features/auth/RegisterPublisherPage').then(m => ({ default: m.RegisterPublisherPage }))));
const PublisherDashboard = withSuspense(lazy(() => import('@/features/registrations/PublisherDashboard').then(m => ({ default: m.PublisherDashboard }))));
const PublisherRegistrationsPage = withSuspense(lazy(() => import('@/features/registrations/PublisherRegistrationsPage').then(m => ({ default: m.PublisherRegistrationsPage }))));
const PublisherRegistrationDetailPage = withSuspense(lazy(() => import('@/features/registrations/PublisherRegistrationDetailPage').then(m => ({ default: m.PublisherRegistrationDetailPage }))));
const NewRegistrationPage = withSuspense(lazy(() => import('@/features/registrations/NewRegistrationPage').then(m => ({ default: m.NewRegistrationPage }))));
const PublisherBillingPage = withSuspense(lazy(() => import('@/features/billing/PublisherBillingPage').then(m => ({ default: m.PublisherBillingPage }))));
const InternalDashboard = withSuspense(lazy(() => import('@/features/internal/InternalDashboard').then(m => ({ default: m.InternalDashboard }))));
const VerifikatorInboxPage = withSuspense(lazy(() => import('@/features/verification/VerifikatorInboxPage').then(m => ({ default: m.VerifikatorInboxPage }))));
const VerificationInspectionPage = withSuspense(lazy(() => import('@/features/verification/VerificationInspectionPage').then(m => ({ default: m.VerificationInspectionPage }))));
const InternalPaymentQueuePage = withSuspense(lazy(() => import('@/features/verification/InternalPaymentQueuePage').then(m => ({ default: m.InternalPaymentQueuePage }))));
const DistributorArchivePage = withSuspense(lazy(() => import('@/features/distribution/DistributorArchivePage').then(m => ({ default: m.DistributorArchivePage }))));
const DistributorHandoverInboxPage = withSuspense(lazy(() => import('@/features/distribution/DistributorHandoverInboxPage').then(m => ({ default: m.DistributorHandoverInboxPage }))));
const ParafQueuePage = withSuspense(lazy(() => import('@/features/paraf/ParafQueuePage').then(m => ({ default: m.ParafQueuePage }))));
const SignatureCenterPage = withSuspense(lazy(() => import('@/features/signatures/SignatureCenterPage').then(m => ({ default: m.SignatureCenterPage }))));
const AdminMasterIntakePage = withSuspense(lazy(() => import('@/features/intake/AdminMasterIntakePage').then(m => ({ default: m.AdminMasterIntakePage }))));
const DocumentArchivePage = withSuspense(lazy(() => import('@/features/internal/DocumentArchivePage').then(m => ({ default: m.DocumentArchivePage }))));
const UserManagementPage = withSuspense(lazy(() => import('@/features/internal/users/UserManagementPage').then(m => ({ default: m.UserManagementPage }))));
const PublisherVerificationPage = withSuspense(lazy(() => import('@/features/internal/publishers/PublisherVerificationPage').then(m => ({ default: m.PublisherVerificationPage }))));
const ContentConfiguration = withSuspense(lazy(() => import('@/features/internal/settings/ContentConfiguration').then(m => ({ default: m.ContentConfiguration }))));
const CoreTeamPage = withSuspense(lazy(() => import('@/features/internal/settings/CoreTeamPage')));
const PentashihTeamPage = withSuspense(lazy(() => import('@/features/internal/settings/PentashihTeamPage')));
const PentashihWorkspacePage = withSuspense(lazy(() => import('@/features/tashih/PentashihWorkspacePage').then(m => ({ default: m.PentashihWorkspacePage }))));
const AssignedComplaintsPage = withSuspense(lazy(() => import('@/features/complaints/AssignedComplaintsPage').then(m => ({ default: m.AssignedComplaintsPage }))));
const DokumentatorArchivePage = withSuspense(lazy(() => import('@/features/internal/DokumentatorArchivePage').then(m => ({ default: m.DokumentatorArchivePage }))));
const RevisionProcessPage = withSuspense(lazy(() => import('@/features/internal/RevisionProcessPage').then(m => ({ default: m.RevisionProcessPage }))));
const PublicDocumentVerification = withSuspense(lazy(() => import('@/features/verification/PublicDocumentVerification').then(m => ({ default: m.PublicDocumentVerification }))));
const SttAuthenticityCheck = withSuspense(lazy(() => import('@/features/verification/SttAuthenticityCheck').then(m => ({ default: m.SttAuthenticityCheck }))));
const PublicTashihSearchPage = withSuspense(lazy(() => import('@/features/landing-page/PublicTashihSearchPage')));
const PublicCertificateVerification = withSuspense(lazy(() => import('@/features/verification/PublicCertificateVerification').then(m => ({ default: m.PublicCertificateVerification }))));
const ForbiddenPage = withSuspense(lazy(() => import('@/features/errors/ForbiddenPage').then(m => ({ default: m.ForbiddenPage }))));
const NotFoundPage = withSuspense(lazy(() => import('@/features/errors/NotFoundPage').then(m => ({ default: m.NotFoundPage }))));
const InternalDocumentVerification = withSuspense(lazy(() => import('@/features/verification/InternalDocumentVerification')));
const PublicLetterPage = withSuspense(lazy(() => import('@/features/verification/PublicLetterPage')));
const CheckRegistrationStatusPage = withSuspense(lazy(() => import('@/features/public/CheckRegistrationStatusPage').then(m => ({ default: m.CheckRegistrationStatusPage }))));
const PublisherRevisionPage = withSuspense(lazy(() => import('@/features/public/PublisherRevisionPage').then(m => ({ default: m.PublisherRevisionPage }))));
const RegulationInfoPage = withSuspense(lazy(() => import('@/features/information/RegulationInfoPage').then(m => ({ default: m.RegulationInfoPage }))));
const InformationGuidePage = withSuspense(lazy(() => import('@/features/information/InformationGuidePage').then(m => ({ default: m.InformationGuidePage }))));
const InformationPlaceholderPage = withSuspense(lazy(() => import('@/features/information/InformationPlaceholderPage').then(m => ({ default: m.InformationPlaceholderPage }))));
const DownloadDocumentsPage = withSuspense(lazy(() => import('@/features/information/DownloadDocumentsPage').then(m => ({ default: m.DownloadDocumentsPage }))));
const SurveyResultsInfoPage = withSuspense(lazy(() => import('@/features/information/SurveyResultsInfoPage').then(m => ({ default: m.SurveyResultsInfoPage }))));
const PublisherDirectoryInfoPage = withSuspense(lazy(() => import('@/features/information/PublisherDirectoryInfoPage').then(m => ({ default: m.PublisherDirectoryInfoPage }))));
const FaqPage = withSuspense(lazy(() => import('@/features/information/FaqPage').then(m => ({ default: m.FaqPage }))));
const PrivacyPolicyPage = withSuspense(lazy(() => import('@/features/public/PrivacyPolicyPage').then(m => ({ default: m.PrivacyPolicyPage }))));
const TermsPage = withSuspense(lazy(() => import('@/features/public/TermsPage').then(m => ({ default: m.TermsPage }))));
const PublisherDirectoryPage = withSuspense(lazy(() => import('@/features/internal/publishers/PublisherDirectoryPage').then(m => ({ default: m.PublisherDirectoryPage }))));
const LandingPageManagementPage = withSuspense(lazy(() => import('@/features/internal/landing-page/LandingPageManagementPage').then(m => ({ default: m.LandingPageManagementPage }))));
const PublisherMasterRequestsPage = withSuspense(lazy(() => import('@/features/master-requests/PublisherMasterRequestsPage').then(m => ({ default: m.PublisherMasterRequestsPage }))));
const PublisherNewMasterRequestPage = withSuspense(lazy(() => import('@/features/master-requests/PublisherNewMasterRequestPage').then(m => ({ default: m.PublisherNewMasterRequestPage }))));
const AdminMasterRequestsPage = withSuspense(lazy(() => import('@/features/master-requests/AdminMasterRequestsPage').then(m => ({ default: m.AdminMasterRequestsPage }))));
const PrintErrorComplaintPage = withSuspense(lazy(() => import('@/features/complaints/PrintErrorComplaintPage').then(m => ({ default: m.PrintErrorComplaintPage }))));
const ServiceComplaintPage = withSuspense(lazy(() => import('@/features/complaints/ServiceComplaintPage').then(m => ({ default: m.ServiceComplaintPage }))));
const TrackComplaintPage = withSuspense(lazy(() => import('@/features/complaints/TrackComplaintPage').then(m => ({ default: m.TrackComplaintPage }))));
const SurveyManagementPage = withSuspense(lazy(() => import('@/features/internal/survey/SurveyManagementPage').then(m => ({ default: m.SurveyManagementPage }))));
const ReportDashboardPage = withSuspense(lazy(() => import('@/features/internal/reports/ReportDashboardPage').then(m => ({ default: m.ReportDashboardPage }))));
const SlaReportDashboardPage = withSuspense(lazy(() => import('@/features/internal/reports/SlaReportDashboardPage').then(m => ({ default: m.SlaReportDashboardPage }))));
const CoachingReportDashboardPage = withSuspense(lazy(() => import('@/features/internal/reports/CoachingReportDashboardPage').then(m => ({ default: m.CoachingReportDashboardPage }))));
const SupervisionReportDashboardPage = withSuspense(lazy(() => import('@/features/internal/reports/SupervisionReportDashboardPage').then(m => ({ default: m.SupervisionReportDashboardPage }))));
const TashihRecapPage = withSuspense(lazy(() => import('@/features/tashih/TashihRecapPage').then(m => ({ default: m.TashihRecapPage }))));
const ActivityHomePage = withSuspense(lazy(() => import('@/features/supervision/ActivityHomePage').then(m => ({ default: m.ActivityHomePage }))));
const ActivityDetailPage = withSuspense(lazy(() => import('@/features/supervision/ActivityDetailPage').then(m => ({ default: m.ActivityDetailPage }))));
const InspectionPage = withSuspense(lazy(() => import('@/features/supervision/InspectionPage').then(m => ({ default: m.InspectionPage }))));
const FindingsPage = withSuspense(lazy(() => import('@/features/supervision/FindingsPage').then(m => ({ default: m.FindingsPage }))));
const FindingDetailPage = withSuspense(lazy(() => import('@/features/supervision/FindingDetailPage').then(m => ({ default: m.FindingDetailPage }))));
const MaterialsPage = withSuspense(lazy(() => import('@/features/supervision/ReferencePages').then(m => ({ default: m.MaterialsPage }))));
const InstrumentsPage = withSuspense(lazy(() => import('@/features/supervision/ReferencePages').then(m => ({ default: m.InstrumentsPage }))));
const InventoryPage = withSuspense(lazy(() => import('@/features/supervision/ReferencePages').then(m => ({ default: m.InventoryPage }))));
const SupervisionMapPage = withSuspense(lazy(() => import('@/features/supervision/SupervisionMapPage').then(m => ({ default: m.SupervisionMapPage }))));
const CompliancePage = withSuspense(lazy(() => import('@/features/supervision/CompliancePages').then(m => ({ default: m.CompliancePage }))));
const ComplianceDetailPage = withSuspense(lazy(() => import('@/features/supervision/CompliancePages').then(m => ({ default: m.ComplianceDetailPage }))));
const CoachingHistoryPage = withSuspense(lazy(() => import('@/features/supervision/CompliancePages').then(m => ({ default: m.CoachingHistoryPage }))));
const ApprovalsPage = withSuspense(lazy(() => import('@/features/supervision/ApprovalsPage').then(m => ({ default: m.ApprovalsPage }))));
const PublisherCoachingPage = withSuspense(lazy(() => import('@/features/supervision/PublisherPages').then(m => ({ default: m.PublisherCoachingPage }))));
const PublisherFindingsPage = withSuspense(lazy(() => import('@/features/supervision/PublisherPages').then(m => ({ default: m.PublisherFindingsPage }))));
const SUPERVISION_ROLES = ['PENTASHIH', 'KEPALA_LPMQ', 'ADMIN_INTERNAL', 'SUPERADMIN'];
const supervisionRoute = (path, element, allowedRoles = SUPERVISION_ROLES) => ({ path, element: <ProtectedRoute portalType="internal" allowedRoles={allowedRoles}>{element}</ProtectedRoute> });

// Rute induk tanpa path: satu errorElement untuk semua halaman (mis. chunk gagal diunduh).
const router = createBrowserRouter([{ errorElement: <ErrorFallback />, children: [
  // Rute Publik (Landing Page)
  {
    path: '/',
    element: <LandingPage />,
  },
  {
    path: '/landing',
    element: <LandingPage />,
  },
  {
    path: '/informasi/regulasi-penerbit-mushaf',
    element: <RegulationInfoPage />,
  },
  {
    path: '/informasi/panduan-permohonan-surat-tanda-tashih',
    element: <InformationGuidePage tableLayout />,
  },
  {
    path: '/informasi/panduan-permohonan-surat-tanda-tashih/:id',
    element: <InformationGuidePage tableLayout />,
  },
  {
    path: '/informasi/sop-pelayanan-surat-tanda-tashih',
    element: <InformationGuidePage section="SOP" basePath="/informasi/sop-pelayanan-surat-tanda-tashih" title="SOP Pelayanan Surat Tanda Tashih Izin Edar" description="Daftar SOP Pelayanan Surat Tanda Tashih Izin Edar" tableLayout />,
  },
  {
    path: '/informasi/sop-pelayanan-surat-tanda-tashih/:id',
    element: <InformationGuidePage section="SOP" basePath="/informasi/sop-pelayanan-surat-tanda-tashih" title="SOP Pelayanan Surat Tanda Tashih Izin Edar" description="Daftar SOP Pelayanan Surat Tanda Tashih Izin Edar" tableLayout />,
  },
  {
    path: '/informasi/direktori-penerbit-mushaf',
    element: <PublisherDirectoryInfoPage />,
  },
  {
    path: '/informasi/survei-ikm-ipak-pelayanan-surat-tanda-tashih',
    element: <SurveyResultsInfoPage />,
  },
  {
    path: '/informasi/siaran-pers',
    element: <InformationGuidePage section="SIARAN_PERS" basePath="/informasi/siaran-pers" title="Siaran Pers" description="Daftar siaran pers LPMQ." tableLayout />,
  },
  {
    path: '/informasi/siaran-pers/:id',
    element: <InformationGuidePage section="SIARAN_PERS" basePath="/informasi/siaran-pers" title="Siaran Pers" description="Daftar siaran pers LPMQ." tableLayout />,
  },
  {
    path: '/informasi/unduh-dokumen-pelayanan-surat-tanda-tashih',
    element: <DownloadDocumentsPage />,
  },
  // Pengaduan masyarakat (publik, tanpa login)
   {
    path: '/pengaduan/kesalahan-cetak-mushaf',
    element: <PrintErrorComplaintPage />,
  },
  {
    path: '/pengaduan/pelayanan-surat-tanda-tashih',
    element: <ServiceComplaintPage />,
  },
  {
    path: '/pengaduan/lacak',
    element: <TrackComplaintPage />,
  },
  // FAQ & Kebijakan Privasi
  {
    path: '/faq',
    element: <FaqPage />,
  },
  {
    path: '/kebijakan-privasi',
    element: <PrivacyPolicyPage />,
  },
  {
    path: '/syarat-ketentuan',
    element: <TermsPage />,
  },
  {
    path: '/privacy-policy',
    element: <Navigate to="/kebijakan-privasi" replace />,
  },
  // Rute Autentikasi Mandiri
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/reset-password',
    element: <ResetPasswordPage />,
  },
  {
    path: '/register',
    element: <RegisterPublisherPage />,
  },
  {
    path: '/cek-status',
    element: <CheckRegistrationStatusPage />,
  },
  {
    path: '/pendaftaran-penerbit/cek-status',
    element: <CheckRegistrationStatusPage />,
  },
  {
    path: '/pendaftaran-penerbit/perbaikan',
    element: <PublisherRevisionPage />,
  },
  {
    path: '/pendaftaran-penerbit/perbaikan/:token',
    element: <PublisherRevisionPage />,
  },
  {
    path: '/perbaikan/:token',
    element: <PublisherRevisionPage />,
  },
  {
    element: <AppLayout />,
    children: [
      {
        path: 'home',
        element: <HomeRedirect />,
      },
      // Rute Portal Penerbit
      {
        path: 'publisher',
        element: (
          <ProtectedRoute portalType="publisher">
            <PublisherDashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: 'publisher/new-registration',
        element: (
          <ProtectedRoute portalType="publisher">
            <NewRegistrationPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'publisher/registrations',
        element: (
          <ProtectedRoute portalType="publisher">
            <PublisherRegistrationsPage key="history" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'publisher/progress',
        element: <Navigate to="/publisher/registrations?view=processing" replace />,
      },
      {
        path: 'publisher/revisions',
        element: <Navigate to="/publisher/registrations?view=REVISION_REQUIRED" replace />,
      },
      {
        path: 'publisher/registrations/:id',
        element: <ProtectedRoute portalType="publisher"><PublisherRegistrationDetailPage /></ProtectedRoute>,
      },
      {
        path: 'publisher/billing',
        element: (
          <ProtectedRoute portalType="publisher">
            <PublisherBillingPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'publisher/master-requests',
        element: <ProtectedRoute portalType="publisher"><PublisherMasterRequestsPage /></ProtectedRoute>,
      },
      {
        path: 'publisher/master-requests/new',
        element: <ProtectedRoute portalType="publisher"><PublisherNewMasterRequestPage /></ProtectedRoute>,
      },
      {
        path: 'publisher/documents',
        element: (
          <ProtectedRoute portalType="publisher">
            <PublisherRegistrationsPage key="documents" documents />
          </ProtectedRoute>
        ),
      },
      {
        path: 'publisher/pembinaan',
        element: <ProtectedRoute portalType="publisher"><PublisherCoachingPage /></ProtectedRoute>,
      },
      {
        path: 'publisher/temuan',
        element: <ProtectedRoute portalType="publisher"><PublisherFindingsPage /></ProtectedRoute>,
      },

      // Rute Aplikasi Internal LPMQ
      {
        path: 'internal/archive',
        element: <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'VERIFIKATOR', 'DISTRIBUTOR', 'PENTASHIH', 'DOKUMENTATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}><DocumentArchivePage /></ProtectedRoute>,
      },
      {
        path: 'internal',
        element: (
          <ProtectedRoute portalType="internal">
            <InternalDashboard />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/verifications',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <VerifikatorInboxPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/verifications/:id',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <VerificationInspectionPage />
          </ProtectedRoute>
        ),
      },
      {
        // Antrean gabungan keempat alur: Pemaraf memaraf, Kepala LPMQ mengesahkan yang parafnya sudah lengkap
        // (akses Pemaraf dipetakan ke KEPALA_LPMQ; isi daftar ditentukan peran di listMyParafQueue)
        path: 'internal/paraf',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['KEPALA_LPMQ']}>
            <ParafQueuePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/signatures',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['KEPALA_LPMQ', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'SUPERADMIN']}>
            <SignatureCenterPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/payments',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <InternalPaymentQueuePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DISTRIBUTOR', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorHandoverInboxPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions/handover',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DISTRIBUTOR', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorHandoverInboxPage initialStage="HANDOVER" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions/assignment',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DISTRIBUTOR', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorHandoverInboxPage initialStage="ASSIGNMENT" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions/monitoring',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DISTRIBUTOR', 'ADMIN_INTERNAL', 'VERIFIKATOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorHandoverInboxPage initialStage="MONITORING" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions/history',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorHandoverInboxPage initialStage="ASSIGNMENT_HISTORY" />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/distributions/archive',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DistributorArchivePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/master-intake',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'SUPERADMIN']}>
            <AdminMasterIntakePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/tashih',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['PENTASHIH', 'SUPERADMIN']}>
            <PentashihWorkspacePage />
          </ProtectedRoute>
        ),
      },
      supervisionRoute('internal/rekap-pelaporan', <TashihRecapPage />, ['PENTASHIH']),
      supervisionRoute('internal/pembinaan', <ActivityHomePage key="pembinaan" kind="PEMBINAAN" />),
      supervisionRoute('internal/pembinaan/:id', <ActivityDetailPage key="pembinaan" kind="PEMBINAAN" />),
      supervisionRoute('internal/materi-pembinaan', <MaterialsPage />),
      supervisionRoute('internal/pengawasan', <ActivityHomePage key="pengawasan" kind="PENGAWASAN" />),
      supervisionRoute('internal/pengawasan/:id', <ActivityDetailPage key="pengawasan" kind="PENGAWASAN" />),
      supervisionRoute('internal/pengawasan/:id/periksa', <InspectionPage />, ['PENTASHIH']),
      supervisionRoute('internal/instrumen-pengawasan', <InstrumentsPage />),
      supervisionRoute('internal/inventaris-mushaf', <InventoryPage />),
      supervisionRoute('internal/peta-pengawasan', <SupervisionMapPage />),
      supervisionRoute('internal/kepatuhan-penerbit', <CompliancePage />),
      supervisionRoute('internal/kepatuhan-penerbit/:id', <ComplianceDetailPage />),
      supervisionRoute('internal/riwayat-binaan', <CoachingHistoryPage />),
      supervisionRoute('internal/temuan', <FindingsPage />),
      supervisionRoute('internal/temuan/:id', <FindingDetailPage />),
      supervisionRoute('internal/persetujuan-pengawasan', <ApprovalsPage />, ['KEPALA_LPMQ']),
      {
        path: 'internal/complaints',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['VERIFIKATOR', 'DISTRIBUTOR', 'DOKUMENTATOR', 'PENTASHIH']}>
            <AssignedComplaintsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/revision-process',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <RevisionProcessPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/documents',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['DOKUMENTATOR', 'ADMIN_INTERNAL', 'DISTRIBUTOR', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <DokumentatorArchivePage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/users',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}>
            <UserManagementPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/publishers',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN', 'ADMIN_INTERNAL']}>
            <PublisherVerificationPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/settings',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}>
            <ContentConfiguration />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/core-teams',
        element: <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}><CoreTeamPage /></ProtectedRoute>,
      },
      {
        path: 'internal/pentashih-teams',
        element: <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}><PentashihTeamPage /></ProtectedRoute>,
      },
      {
        path: 'internal/settings/content',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}>
            <ContentConfiguration />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/publisher-directory',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}>
            <PublisherDirectoryPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/landing-page',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN', 'ADMIN_INTERNAL']}>
            <LandingPageManagementPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/master-requests',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN', 'ADMIN_INTERNAL']}>
            <AdminMasterRequestsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/surveys',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['SUPERADMIN']}>
            <SurveyManagementPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/reports',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <ReportDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/reports/sla',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <SlaReportDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/reports/pembinaan',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <CoachingReportDashboardPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'internal/reports/pengawasan',
        element: (
          <ProtectedRoute portalType="internal" allowedRoles={['ADMIN_INTERNAL', 'KEPALA_LPMQ', 'SUPERADMIN']}>
            <SupervisionReportDashboardPage />
          </ProtectedRoute>
        ),
      },
    ],
  },
  // Rute Verifikasi QR Publik (Tanpa otentikasi/Layout internal)
  {
    path: '/verify-documents/:token',
    element: <PublicDocumentVerification />,
  },
  {
    path: '/cek-dokumen',
    element: <SttAuthenticityCheck />,
  },
  {
    path: '/pencarian-tanda-tashih',
    element: <PublicTashihSearchPage />,
  },
  {
    path: '/cek-tanda-tashih',
    element: <PublicTashihSearchPage />,
  },
  {
    path: '/verifikasi/sertifikat',
    element: <PublicCertificateVerification />,
  },
  {
    path: '/verifikasi/sertifikat/:nomorInduk',
    element: <PublicCertificateVerification />,
  },
  {
    path: '/403',
    element: <ForbiddenPage />,
  },
  {
    path: '/404',
    element: <NotFoundPage />,
  },
  {
    path: '/verify-internal/:token',
    element: <InternalDocumentVerification />,
  },
  {
    path: '/surat/:token',
    element: <PublicLetterPage />,
  },
  {
    path: '*',
    element: <NotFoundPage />,
  },
] }], {
  future: {
    v7_relativeSplatPath: true,
  },
});

export function AppRouter() {
  const [pathname, setPathname] = useState(router.state.location.pathname);
  const isPublic = Boolean(findPageMeta(pathname));

  useEffect(() => router.subscribe((state) => setPathname(state.location.pathname)), []);
  useEffect(() => {
    applyPageMeta(pathname);
    trackPage(pathname, isPublic);
  }, [pathname, isPublic]);

  return (
    <>
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
      {isPublic && <AnalyticsConsent pathname={pathname} />}
    </>
  );
}

export default AppRouter;
