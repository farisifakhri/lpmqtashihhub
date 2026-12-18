import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, useLocation } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { handoverApi } from '@/api/handover.api';
import { invalidateQueueCounts } from '@/api/queue.api';
import { useDistributionQueues } from './hooks/useDistributionQueues';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { ManualTeamAssignmentDialog } from './ManualTeamAssignmentDialog';
import { DistributorReviewDialog } from './DistributorReviewDialog';
import { RevokePentashihAssignmentDialog } from './RevokePentashihAssignmentDialog';
import { AssignmentStageDialog } from './components/AssignmentStageDialog';
import { ReviewProgressPanel } from './components/ReviewProgressPanel';
import { SttWorkflowPanel } from './components/SttWorkflowPanel';
import { HandoverPanel } from './components/HandoverPanel';
import { AssignmentHistoryPanel } from './components/AssignmentHistoryPanel';
import { RevisionInPublisherPanel } from './components/RevisionInPublisherPanel';
import { HandoverDialogs } from './components/HandoverDialogs';
import {
  PackageCheck,
  RefreshCw,
  Clock,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Users,
  FileCheck2,
  History,
} from 'lucide-react';
import { clsx } from 'clsx';

export const TAB_HEADER_CONFIG = {
  HANDOVER: {
    breadcrumbLabel: 'Serah-Terima Master Fisik',
    title: 'Antrean Serah-Terima Master Fisik',
    description: 'Pemeriksaan dan penerimaan master mushaf cetak A4 (per juz) dari Verifikator di ruang penerimaan pentashihan (Langkah 7 & 8 SOP)',
    sopBadge: 'SOP Pentashihan LPMQ • Langkah 8',
  },
  MONITORING: {
    breadcrumbLabel: 'Penugasan dan Review Hasil Pentashihan',
    title: 'Penugasan dan Review Hasil Pentashihan',
    description: 'Penetapan tim pentashih, pemantauan progres sidang tashih, serta reviu hasil telaah dan perbaikan naskah mushaf.',
    sopBadge: 'SOP Pentashihan LPMQ • Penugasan & Sidang',
  },
  STT_LIFECYCLE: {
    breadcrumbLabel: 'Pengajuan STT & TU',
    title: 'Pengajuan STT & Tata Usaha',
    description: 'Pengajuan naskah yang telah selesai ditashih ke bagian Tata Usaha untuk proses pengesahan dan penerbitan Surat Tanda Tashih (STT).',
    sopBadge: 'SOP Pentashihan LPMQ • Pengajuan STT & TU',
  },
  ASSIGNMENT_HISTORY: {
    breadcrumbLabel: 'Riwayat Penugasan',
    title: 'Riwayat Penugasan Tim Sidang',
    description: 'Arsip dan daftar riwayat penugasan pentashih serta seluruh naskah yang telah selesai diproses pada tahap distribusi sidang.',
    sopBadge: 'SOP Pentashihan LPMQ • Riwayat Distribusi',
  },
};

// Tab aktif dari ?tab= / ?stage= (tautan notifikasi memakai alias lama).
// Riwayat terbuka untuk semua peran halaman ini; backend sudah menyaring naskah per peran
// (distributor hanya melihat naskah yang ia tangani) lewat buildRegistrationScopeWhere.
const resolveHubStage = (urlTab) => {
  if (urlTab === 'STT' || urlTab === 'STT_LIFECYCLE') return 'STT_LIFECYCLE';
  if (['MONITORING_SIDANG', 'MONITORING', 'PENUGASAN_TIM', 'ASSIGNMENT'].includes(urlTab)) return 'MONITORING';
  if (['ASSIGNMENT_HISTORY', 'RIWAYAT_PENUGASAN'].includes(urlTab)) return 'ASSIGNMENT_HISTORY';
  return 'HANDOVER';
};

export const DistributorHandoverInboxPage = ({ initialStage }) => {
  const { currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTab = searchParams.get('tab') || searchParams.get('stage') || initialStage;
  const userRoles = Array.isArray(currentUser?.roles)
    ? currentUser.roles
    : currentUser?.role
    ? [currentUser.role]
    : [];
  const requestedHandoverId = searchParams.get('handover_id');
  const requestedRegistrationId = searchParams.get('registration_id');

  const [hubStage, setHubStage] = useState(() => resolveHubStage(urlTab));
  useEffect(() => {
    setHubStage(resolveHubStage(urlTab));
  }, [urlTab]);

  const {
    waitingDistRegistrations,
    inProgressRegistrations,
    readyForSttRegistrations,
    distLoading,
    fetchDistributionData,
  } = useDistributionQueues(hubStage);

  const [assignmentModalId, setAssignmentModalId] = useState(null);
  const [stageChoiceReg, setStageChoiceReg] = useState(null); // pop-up "Mulai Penugasan"
  const [assignmentStage, setAssignmentStage] = useState(null); // jenis penugasan yang dipilih di pop-up
  const [assignmentReason, setAssignmentReason] = useState(null); // TASHIH_ULANG saat menambah pekan dari dialog reviu
  // ?review=<id> (tautan notifikasi pemaraf) langsung membuka dialog reviu
  const [reviewDialogRegId, setReviewDialogRegId] = useState(searchParams.get('review'));
  const [revokeTarget, setRevokeTarget] = useState(null);

  const [handovers, setHandovers] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [activeTab, setActiveTab] = useState('PENDING'); // 'PENDING' | 'RECEIVED' | 'RETURNED' | 'ALL'
  const urlSearch = searchParams.get('search') || '';
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [copiedReceipt, setCopiedReceipt] = useState(null);
  const [submittedSearch, setSubmittedSearch] = useState(urlSearch);

  useEffect(() => {
    const nextSearch = searchParams.get('search') || '';
    if (nextSearch !== submittedSearch) {
      setSearchQuery(nextSearch);
      setSubmittedSearch(nextSearch);
      setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
    }
  }, [searchParams]);
  const [historyRefreshToken, setHistoryRefreshToken] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const requestId = useRef(0);
  const directHandoverOpenedRef = useRef(null);

  // Modal Konfirmasi Penerimaan Fisik
  const [receiveModalOpen, setReceiveModalOpen] = useState(false);
  const [selectedHandover, setSelectedHandover] = useState(null);
  const [receiveCondition, setReceiveCondition] = useState('BAIK');
  const [receiveVolumeCount, setReceiveVolumeCount] = useState(30);
  const [receiveNotes, setReceiveNotes] = useState('');
  const [receiveModalError, setReceiveModalError] = useState(null);

  // Modal Pengembalian / Penolakan Fisik Cacat
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnModalError, setReturnModalError] = useState(null);

  // Modal Detail Handover
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailHandover, setDetailHandover] = useState(null);

  const isDistributor = userRoles.includes('DISTRIBUTOR') || currentUser?.role === 'DISTRIBUTOR';
  const isSuperAdmin = userRoles.includes('SUPERADMIN') || currentUser?.role === 'SUPERADMIN';
  const isAdmin = isSuperAdmin || userRoles.includes('ADMIN_INTERNAL');
  const canConfirm = isDistributor;

  useEffect(() => {
    if (!requestedHandoverId || !isDistributor) return undefined;
    let active = true;
    handoverApi.getHandoverDetail(requestedHandoverId)
      .then((response) => {
        if (!active) return;
        const handover = response?.data?.handover || response?.data;
        if (!handover?.id || handover.status !== 'PENDING') return;
        setSelectedHandover(handover);
        setReceiveCondition(handover.condition || 'BAIK');
        setReceiveVolumeCount(handover.volume_count || 30);
        setReceiveNotes('');
        setReceiveModalError(null);
        setReceiveModalOpen(true);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Detail serah-terima tidak dapat dimuat.');
      });
    return () => { active = false; };
  }, [requestedHandoverId, isDistributor]);

  const fetchHandovers = async () => {
    const request = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const params = {
        page: pagination.page,
        limit: pagination.limit,
      };
      if (requestedRegistrationId) params.registration_id = requestedRegistrationId;
      if (activeTab !== 'ALL') {
        params.status = activeTab;
      }
      if (submittedSearch) {
        params.search = submittedSearch;
      }

      const res = await handoverApi.listHandovers(params);
      if (request !== requestId.current) return;
      if (res?.data) {
        const items = res.data.items || [];
        setHandovers(items);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        }
        const directHandover = requestedRegistrationId
          ? items.find((item) => item.registration_id === requestedRegistrationId && item.status === 'PENDING')
          : null;
        if (directHandover && directHandoverOpenedRef.current !== directHandover.id) {
          directHandoverOpenedRef.current = directHandover.id;
          setSelectedHandover(directHandover);
          setReceiveCondition(directHandover.condition || 'BAIK');
          setReceiveVolumeCount(directHandover.volume_count || 30);
          setReceiveNotes('');
          setReceiveModalError(null);
          setReceiveModalOpen(true);
        }
      }
    } catch (err) {
      if (request === requestId.current) setError(err.message || 'Gagal memuat antrean serah-terima fisik master mushaf.');
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    fetchHandovers();
    return () => { requestId.current += 1; };
  }, [activeTab, pagination.page, submittedSearch, requestedRegistrationId]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const nextSearch = searchQuery.trim().replace(/\s+/g, ' ');
    if (pagination.page === 1 && submittedSearch === nextSearch) fetchHandovers();
    setSubmittedSearch(nextSearch);
    setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
  };

  const handleCopyText = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedReceipt(key);
    setTimeout(() => setCopiedReceipt(null), 2000);
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const formatDateOnly = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const openReceiveModal = (item) => {
    setSelectedHandover(item);
    setReceiveCondition(item.condition || 'BAIK');
    setReceiveVolumeCount(item.volume_count || 30);
    setReceiveNotes('');
    setReceiveModalError(null);
    setReceiveModalOpen(true);
  };

  const handleReceiveSubmit = async (e) => {
    e.preventDefault();
    if (!selectedHandover) return;

    setActionLoading(true);
    setReceiveModalError(null);
    try {
      const payload = {
        condition: receiveCondition.trim() || 'BAIK',
        volume_count: Number(receiveVolumeCount) || 30,
        notes: receiveNotes.trim() || undefined,
      };

      await handoverApi.receiveHandover(selectedHandover.id, payload);
      invalidateQueueCounts();
      setSuccessMessage(
        `Master fisik ${selectedHandover.receipt_no} resmi diterima. Naskah berpindah status ke 'Menunggu Distribusi' (WAITING_DISTRIBUTION).`
      );
      setReceiveModalOpen(false);
      setActiveTab('RECEIVED');
      setPagination(prev => ({ ...prev, page: 1 }));
    } catch (err) {
      setReceiveModalError(err.message || 'Gagal mengonfirmasi penerimaan master fisik.');
    } finally {
      setActionLoading(false);
    }
  };

  const openReturnModal = (item) => {
    setSelectedHandover(item);
    setReturnReason('');
    setReturnModalError(null);
    setReturnModalOpen(true);
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!selectedHandover) return;

    if (returnReason.trim().length < 5 || returnReason.trim().length > 1000) {
      setReturnModalError('Alasan pengembalian / penolakan master fisik harus 5–1000 karakter.');
      return;
    }

    setActionLoading(true);
    setReturnModalError(null);
    try {
      await handoverApi.returnHandover(selectedHandover.id, {
        reason: returnReason.trim(),
      });
      invalidateQueueCounts();
      setSuccessMessage(
        `Master fisik ${selectedHandover.receipt_no} dikembalikan ke Verifikator untuk perbaikan fisik.`
      );
      setReturnModalOpen(false);
      setActiveTab('RETURNED');
      setPagination(prev => ({ ...prev, page: 1 }));
    } catch (err) {
      setReturnModalError(err.message || 'Gagal mengembalikan master fisik.');
    } finally {
      setActionLoading(false);
    }
  };

  const openDetailModal = (item) => {
    setDetailHandover(item);
    setDetailModalOpen(true);
  };

  const handleDownloadHandoverPdf = async item => {
    setError(null);
    try { await handoverApi.downloadHandoverPdf(item.id, item.receipt_no); }
    catch (err) { setError(err.message || 'Gagal mengunduh PDF BAST.'); }
  };

  // Helper Badge status Handover
  const renderHandoverBadge = (status) => {
    switch (status) {
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-civic-warningSoft text-civic-warning border border-civic-warningLine">
            <Clock className="w-3.5 h-3.5 text-civic-warning" />
            Menunggu Konfirmasi
          </span>
        );
      case 'RECEIVED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-brand-50 text-brand-800 border border-brand-100">
            <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
            Diterima di Meja Pentashihan
          </span>
        );
      case 'RETURNED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">
            <AlertTriangle className="w-3.5 h-3.5 text-civic-danger" />
            Dikembalikan (Cacat Fisik)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-surface-subtle text-ink border border-line">
            {status}
          </span>
        );
    }
  };

  // Stats Counters
  const pendingCount = useMemo(() => {
    return handovers.filter((h) => h.status === 'PENDING').length;
  }, [handovers]);

  const activeHeader = TAB_HEADER_CONFIG[hubStage] || TAB_HEADER_CONFIG.HANDOVER;
  const isHeaderRefreshing = hubStage === 'HANDOVER'
    ? loading
    : (hubStage === 'ASSIGNMENT_HISTORY' ? historyLoading : distLoading);

  const handleRefreshActiveTab = () => {
    if (hubStage === 'HANDOVER') {
      fetchHandovers();
    } else if (hubStage === 'ASSIGNMENT_HISTORY') {
      setHistoryRefreshToken((value) => value + 1);
    } else {
      fetchDistributionData();
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20">
      {/* Top Header & Breadcrumb */}
      <PageHeader
        title={activeHeader.title}
        subtitle={activeHeader.description}
        breadcrumbs={[
          { label: 'Portal Petugas', href: '/internal' },
          { label: 'Distribusi Sidang' },
          { label: activeHeader.breadcrumbLabel },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold bg-brand-50 text-brand-800 border border-brand-100">
              <ShieldCheck className="w-3.5 h-3.5 text-brand-700" />
              {activeHeader.sopBadge}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={handleRefreshActiveTab}
              disabled={isHeaderRefreshing}
              className="text-xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${isHeaderRefreshing ? 'animate-spin' : ''}`} />
              Segarkan
            </Button>
          </div>
        }
      />

      {/* Alert Notices */}
      {successMessage && (
        <div className="p-4 bg-brand-50 border border-brand-100 rounded-xl flex items-center justify-between text-brand-800 text-sm shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-brand-700 flex-shrink-0" />
            <span className="font-medium">{successMessage}</span>
          </div>
          <button
            onClick={() => setSuccessMessage(null)}
            className="text-xs text-brand-700 hover:underline font-bold px-2 py-1"
          >
            Tutup
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl flex items-center justify-between text-civic-danger text-sm shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-civic-danger flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-xs text-civic-danger hover:underline font-bold px-2 py-1"
          >
            Tutup
          </button>
        </div>
      )}

      {/* 3-Stage Workflow Hub Navigation */}
      <div className="flex items-center gap-2 p-1.5 bg-surface-subtle/90 rounded-2xl border border-line overflow-x-auto">
        <button
          type="button"
          onClick={() => {
            setHubStage('HANDOVER');
            setSearchParams({ stage: 'HANDOVER' });
          }}
          className={clsx(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            hubStage === 'HANDOVER'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-muted hover:text-ink'
          )}
        >
          <PackageCheck className="w-4 h-4" />
          <span>1. Serah-Terima Fisik dari Verifikator</span>
          <span className="px-2 py-0.5 rounded-full bg-surface-strong text-ink text-xs">
            {pendingCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setHubStage('MONITORING');
            setSearchParams({ stage: 'MONITORING' });
          }}
          className={clsx(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            hubStage === 'MONITORING'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-muted hover:text-ink'
          )}
        >
          <ShieldCheck className="w-4 h-4" />
          <span>2. Penugasan dan Review Hasil Pentashihan</span>
          <span className="px-2 py-0.5 rounded-full bg-surface-strong text-ink text-xs">
            {waitingDistRegistrations.length + inProgressRegistrations.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setHubStage('STT_LIFECYCLE');
            setSearchParams({ stage: 'STT_LIFECYCLE' });
          }}
          className={clsx(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            hubStage === 'STT_LIFECYCLE'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-muted hover:text-ink'
          )}
        >
          <FileCheck2 className="w-4 h-4" />
          <span>3. Pengajuan STT & TU</span>
          <span className="px-2 py-0.5 rounded-full bg-surface-strong text-ink text-xs">
            {readyForSttRegistrations.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setHubStage('ASSIGNMENT_HISTORY');
            setSearchParams({ stage: 'ASSIGNMENT_HISTORY' });
          }}
          className={clsx(
            'flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer',
            hubStage === 'ASSIGNMENT_HISTORY'
              ? 'bg-white text-brand-800 shadow-xs'
              : 'text-ink-muted hover:text-ink'
          )}
        >
          <History className="w-4 h-4" />
          <span>4. Riwayat Penugasan</span>
        </button>
      </div>

      {hubStage === 'HANDOVER' && (
        <HandoverPanel
          pendingCount={pendingCount}
          handovers={handovers}
          error={error}
          pagination={pagination}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          loading={loading}
          setPagination={setPagination}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          submittedSearch={submittedSearch}
          setSubmittedSearch={setSubmittedSearch}
          handleSearchSubmit={handleSearchSubmit}
          handleCopyText={handleCopyText}
          copiedReceipt={copiedReceipt}
          formatDate={formatDate}
          formatDateOnly={formatDateOnly}
          renderHandoverBadge={renderHandoverBadge}
          openDetailModal={openDetailModal}
          handleDownloadHandoverPdf={handleDownloadHandoverPdf}
          canConfirm={canConfirm}
          openReturnModal={openReturnModal}
          openReceiveModal={openReceiveModal}
          isSuperAdmin={isSuperAdmin}
          currentUser={currentUser}
          actionLoading={actionLoading}
        />
      )}


      {hubStage === 'MONITORING' && (
        <div className="space-y-4">
        <ReviewProgressPanel
          distLoading={distLoading}
          waitingDistRegistrations={waitingDistRegistrations}
          inProgressRegistrations={inProgressRegistrations}
          fetchDistributionData={fetchDistributionData}
          setReviewDialogRegId={setReviewDialogRegId}
          canAssign={(reg) => (reg.core_team_number ? isDistributor && reg.core_distributor_id === currentUser?.id : userRoles.includes('ADMIN_INTERNAL'))}
          onStartAssignment={setStageChoiceReg}
          // Sama dengan createDocument STT di backend: hanya distributor tim inti pengajuan.
          canDraftStt={(reg) => isDistributor && (!reg.core_team_number || reg.core_distributor_id === currentUser?.id)}
          onRevokePentashih={(assignment, reg) => setRevokeTarget({ assignment, registration: reg })}
          // Sama dengan distribution.revokeAssignment: Distributor (tim inti: hanya distributornya) atau Super Admin.
          canRevoke={(reg) => isSuperAdmin || (isDistributor && (!reg.core_team_number || reg.core_distributor_id === currentUser?.id))}
          // Menambah anggota di tengah sidang: penugasan baru masuk ke iterasi & tahap yang sedang berjalan.
          canAddMember={(reg) => (reg?.core_team_number ? isDistributor && reg.core_distributor_id === currentUser?.id : isDistributor || isAdmin)}
          onAddMember={(reg) => {
            const latest = [...(reg.assignments || [])].sort((a, b) => (b.iteration || 1) - (a.iteration || 1))[0];
            setAssignmentStage(latest?.stage || null);
            setAssignmentReason(null);
            setAssignmentModalId(reg.id);
          }}
        />
        <RevisionInPublisherPanel />
        </div>
      )}

      {hubStage === 'STT_LIFECYCLE' && (
        <SttWorkflowPanel
          distLoading={distLoading}
          readyRegistrations={readyForSttRegistrations}
          fetchDistributionData={fetchDistributionData}
          canAct={isDistributor}
        />
      )}

      {hubStage === 'ASSIGNMENT_HISTORY' && (
        <AssignmentHistoryPanel
          externalRefreshToken={historyRefreshToken}
          onLoadingChange={setHistoryLoading}
        />
      )}


      {stageChoiceReg && (
        <AssignmentStageDialog
          registration={stageChoiceReg}
          onClose={() => setStageChoiceReg(null)}
          onChoose={(stage) => {
            setAssignmentStage(stage);
            setAssignmentReason(null);
            setAssignmentModalId(stageChoiceReg.id);
            setStageChoiceReg(null);
          }}
        />
      )}

      {assignmentModalId && (
        <ManualTeamAssignmentDialog
          id={assignmentModalId}
          stage={assignmentStage}
          initialReason={assignmentReason}
          onClose={() => setAssignmentModalId(null)}
          onAssigned={() => {
            setAssignmentModalId(null);
            fetchDistributionData();
          }}
        />
      )}

      {reviewDialogRegId && (
        <DistributorReviewDialog
          registrationId={reviewDialogRegId}
          onClose={() => setReviewDialogRegId(null)}
          onSuccess={() => {
            setReviewDialogRegId(null);
            fetchDistributionData();
          }}
          // Sama dengan createAssignments: tim inti hanya distributornya; tanpa tim inti, Distributor atau Admin saat sidang berjalan.
          canAddWeek={(reg) => (reg?.core_team_number ? isDistributor && reg.core_distributor_id === currentUser?.id : isDistributor || isAdmin)}
          onAddWeek={(reg) => {
            // Pekan tambahan memakai tahap sidang yang sedang berjalan (iterasi terakhir).
            const latest = [...(reg.assignments || [])].sort((a, b) => (b.iteration || 1) - (a.iteration || 1))[0];
            setAssignmentStage(latest?.stage || null);
            setAssignmentReason('TASHIH_ULANG');
            setReviewDialogRegId(null);
            setAssignmentModalId(reg.id);
          }}
        />
      )}

      {revokeTarget && (
        <RevokePentashihAssignmentDialog
          assignment={revokeTarget.assignment}
          registration={revokeTarget.registration}
          onClose={() => setRevokeTarget(null)}
          onSuccess={() => {
            setRevokeTarget(null);
            fetchDistributionData();
          }}
        />
      )}

      <HandoverDialogs
        receiveModalOpen={receiveModalOpen}
        selectedHandover={selectedHandover}
        setReceiveModalOpen={setReceiveModalOpen}
        receiveModalError={receiveModalError}
        handleReceiveSubmit={handleReceiveSubmit}
        receiveCondition={receiveCondition}
        setReceiveCondition={setReceiveCondition}
        receiveVolumeCount={receiveVolumeCount}
        setReceiveVolumeCount={setReceiveVolumeCount}
        receiveNotes={receiveNotes}
        setReceiveNotes={setReceiveNotes}
        actionLoading={actionLoading}
        returnModalOpen={returnModalOpen}
        setReturnModalOpen={setReturnModalOpen}
        returnModalError={returnModalError}
        handleReturnSubmit={handleReturnSubmit}
        returnReason={returnReason}
        setReturnReason={setReturnReason}
        detailModalOpen={detailModalOpen}
        detailHandover={detailHandover}
        setDetailModalOpen={setDetailModalOpen}
        formatDate={formatDate}
        formatDateOnly={formatDateOnly}
        renderHandoverBadge={renderHandoverBadge}
      />
    </div>
  );
};

export default DistributorHandoverInboxPage;
