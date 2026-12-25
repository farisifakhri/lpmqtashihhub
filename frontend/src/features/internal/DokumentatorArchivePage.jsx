import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { clsx } from 'clsx';
import {
  Archive,
  Search,
  RefreshCw,
  FileText,
  Building2,
  CheckCircle2,
  AlertCircle,
  FolderArchive,
  Check,
  BookOpen,
  MapPin,
  PenTool,
  History,
  Send,
  SlidersHorizontal,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { documentationApi } from '@/api/documentation.api';
import { invalidateQueueCounts } from '@/api/queue.api';
import { sttParafProgress } from '@/lib/stt-paraf';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/toast';
import { TashihLoader } from '@/components/ui/TashihLoader';
import { PemarafSubmitDialog } from '@/components/common/PemarafPicker';
import { DokumentatorHistoryModal } from './components/DokumentatorHistoryModal';
import { SttDraftDialog } from './components/SttDraftDialog';
import { ExemplarReceiptCard } from './components/ExemplarReceiptCard';
import { layananLabel } from '@/lib/glossary';
import { PageHeader } from '@/components/ui/PageHeader';

const archiveHref = (id) => `/internal/archive?id=${encodeURIComponent(id)}`;

// Sama dengan authorize POST /registrations/:id/documentation di backend
const ARCHIVE_RECORDER_ROLES = ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'];

const getSttDoc = (reg) => reg.official_documents?.find((d) => d.document_type === 'SURAT_TANDA_TASHIH');
const getArchiveCode = (reg) => reg.foreign_metadata?.documentation_archive?.storage_location?.archive_code;
// Pekerjaan dokumentator (terima eksemplar & arsip) baru dimulai setelah STT terbit.
const POST_STT_STATUSES = ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'];

const TABS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'READY_FOR_STT', label: 'Siap Draf STT' },
  { key: 'WAITING_TU', label: 'Proses Paraf/Kepala' },
  { key: 'STT_ISSUED', label: 'STT Terbit' },
  { key: 'PENDING', label: 'Belum Arsip' },
  { key: 'ARCHIVED', label: 'Arsip Rapi' },
  { key: 'COMPLETED', label: 'Selesai' },
];

const matchesTab = (reg, tab) => {
  const sttDoc = getSttDoc(reg);
  const isArchived = Boolean(getArchiveCode(reg));
  if (tab === 'READY_FOR_STT') return reg.status === 'READY_FOR_STT' && !sttDoc;
  if (tab === 'WAITING_TU') {
    return Boolean(sttDoc) && sttDoc.status !== 'ISSUED'
      && !['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'].includes(reg.status);
  }
  if (tab === 'STT_ISSUED') return reg.status === 'STT_ISSUED' || reg.status === 'DOCUMENTATION_IN_PROGRESS';
  if (tab === 'COMPLETED') return reg.status === 'COMPLETED';
  if (tab === 'ARCHIVED') return isArchived;
  if (tab === 'PENDING') return ['STT_ISSUED', 'DOCUMENTATION_IN_PROGRESS'].includes(reg.status) && !isArchived;
  return true;
};

const FILTER_SELECT = 'w-full h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none';

const CARD_BUTTON = 'min-h-0 h-8 px-2.5 text-xs gap-1.5';

const STEP_DOT = {
  done: 'bg-civic-success border-civic-success text-white',
  active: 'bg-civic-warningSoft border-civic-warningLine text-civic-warning',
  todo: 'bg-surface border-line-strong text-ink-muted',
};

// Keterangan panel kanan untuk Distributor: apa yang harus dikerjakan pada tahap STT naskah ini.
const distributorSttInfo = (status, sttDoc) => {
  if (sttDoc) {
    return sttDoc.content_snapshot?.tu_workflow?.submitted_at
      ? ['Draf STT Sedang Diproses', 'Draf STT sudah dikirim dan menunggu paraf Pemaraf serta tanda tangan Kepala LPMQ.']
      : ['Draf STT Belum Dikirim', 'Klik "Kirim ke Pemaraf" pada kartu naskah agar draf STT diparaf lalu ditandatangani Kepala LPMQ.'];
  }
  return status === 'READY_FOR_STT'
    ? ['Draf STT Siap Disusun', 'Naskah sudah lolos pentashihan. Klik "Buat Draf STT" pada kartu naskah untuk menyusun drafnya.']
    : ['Naskah Belum Sampai Tahap STT', 'Draf STT bisa disusun setelah naskah selesai ditashih dan dinyatakan siap terbit STT.'];
};

// Progres STT per naskah: Draf → Paraf → TTD Kepala → Arsip
const SttProgress = ({ reg }) => {
  const sttDoc = getSttDoc(reg);
  const tuWorkflow = sttDoc?.content_snapshot?.tu_workflow;
  const paraf = sttParafProgress(tuWorkflow);
  const issued = sttDoc?.status === 'ISSUED' || reg.status === 'STT_ISSUED';
  const archived = Boolean(getArchiveCode(reg));

  const steps = [
    { label: 'Draf STT', state: sttDoc ? 'done' : reg.status === 'READY_FOR_STT' ? 'active' : 'todo' },
    {
      label: sttDoc ? `Paraf ${paraf.done}/${paraf.required}` : 'Paraf',
      state: issued || paraf.complete ? 'done' : sttDoc ? 'active' : 'todo',
    },
    { label: 'TTD Kepala', state: issued ? 'done' : paraf.complete ? 'active' : 'todo' },
    { label: 'Arsip', state: archived ? 'done' : issued ? 'active' : 'todo' },
  ];

  return (
    <ol className="flex items-start" aria-label="Progres Surat Tanda Tashih">
      {steps.map((step, index) => (
        <li key={step.label} className="flex-1 flex flex-col items-center text-center relative min-w-0">
          {index > 0 && (
            <span
              aria-hidden="true"
              className={clsx(
                'absolute top-3 right-1/2 w-full h-0.5 -translate-y-1/2',
                step.state === 'todo' ? 'bg-line' : 'bg-civic-success/60'
              )}
            />
          )}
          <span
            className={clsx(
              'relative z-10 flex items-center justify-center w-6 h-6 rounded-full border-2 text-2xs font-bold',
              STEP_DOT[step.state]
            )}
          >
            {step.state === 'done' ? <Check className="w-3.5 h-3.5" /> : index + 1}
          </span>
          <span
            className={clsx(
              'mt-1.5 text-2xs leading-tight truncate max-w-full px-0.5',
              step.state === 'todo' ? 'text-ink-muted' : 'text-ink font-semibold'
            )}
          >
            {step.label}
            <span className="sr-only">{step.state === 'done' ? ' (selesai)' : step.state === 'active' ? ' (berjalan)' : ' (belum)'}</span>
          </span>
        </li>
      ))}
    </ol>
  );
};

export const DokumentatorArchivePage = () => {
  const { currentUser } = useAuth();
  const userRoles = currentUser?.roles || (currentUser?.role ? [currentUser.role] : []);
  const canRecordArchive = userRoles.some((role) => ARCHIVE_RECORDER_ROLES.includes(role));
  // Sama dengan createDocument STT di backend: draf STT disusun distributor
  // Super Admin / Admin hanya memantau alur STT.
  const canDraftStt = userRoles.includes('DISTRIBUTOR');
  // Halaman ini dipakai bersama; Distributor (tanpa tugas arsip) melihatnya sebagai halaman kerja STT.
  const isDistributorView = canDraftStt && !canRecordArchive;
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedParamId = searchParams.get('id');
  const urlTab = searchParams.get('tab');
  const urlSearch = searchParams.get('search') || '';
  const VALID_DOC_TABS = ['ALL', 'READY_FOR_STT', 'WAITING_TU', 'STT_ISSUED', 'COMPLETED', 'PENDING', 'ARCHIVED'];

  // Tautan ke satu naskah (?id=) dibuka di "Semua" agar naskahnya ada di daftar pada tahap apa pun.
  const defaultTabFor = (id) => (isDistributorView && !id && !urlSearch ? 'READY_FOR_STT' : 'ALL');

  const [registrations, setRegistrations] = useState([]);
  const [selectedId, setSelectedId] = useState(selectedParamId || null);
  const [detail, setDetail] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [sttSubmitTarget, setSttSubmitTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState(urlSearch);
  const [debouncedSearch, setDebouncedSearch] = useState(urlSearch);
  const [tabFilter, setTabFilter] = useState(VALID_DOC_TABS.includes(urlTab) ? urlTab : defaultTabFor(selectedParamId)); // ALL, READY_FOR_STT, WAITING_TU, STT_ISSUED, COMPLETED, PENDING, ARCHIVED
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [serverStageCounts, setServerStageCounts] = useState(null);
  const [serverYears, setServerYears] = useState(null);
  const listRequestId = useRef(0);
  const filterTouchedRef = useRef(false);
  const prevDebouncedSearchRef = useRef(urlSearch);

  useEffect(() => {
    const nextTab = searchParams.get('tab');
    const nextSearch = searchParams.get('search');
    if (nextTab && VALID_DOC_TABS.includes(nextTab) && nextTab !== tabFilter) {
      setTabFilter(nextTab);
      setPage(1);
    } else if (nextTab === null && tabFilter !== defaultTabFor(searchParams.get('id')) && !filterTouchedRef.current) {
      setTabFilter(defaultTabFor(searchParams.get('id')));
      setPage(1);
    }
    if (nextSearch !== null && nextSearch !== searchQuery) {
      setSearchQuery(nextSearch);
      setDebouncedSearch(nextSearch.trim());
      setPage(1);
    }
  }, [searchParams]);

  // Quick Filters (Paket B-11)
  const [yearFilter, setYearFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [standardFilter, setStandardFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Modals state
  const [createDraftModalReg, setCreateDraftModalReg] = useState(null);
  const [historyModalReg, setHistoryModalReg] = useState(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = searchQuery.trim();
      setDebouncedSearch(next);
      if (prevDebouncedSearchRef.current !== next) {
        prevDebouncedSearchRef.current = next;
        filterTouchedRef.current = true;
        setPage(1);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchRegistrations = async ({ targetPage = page, syncSelection = false } = {}) => {
    const req = ++listRequestId.current;
    setLoadingList(true);
    try {
      const res = await registrationApi.listRegistrations({
        page: targetPage,
        limit: 20,
        sort: 'latest',
        stage: tabFilter,
        include_stage_counts: 'true',
        search: debouncedSearch || undefined,
        year: yearFilter !== 'ALL' ? yearFilter : undefined,
        month: monthFilter !== 'ALL' ? monthFilter : undefined,
        standard: standardFilter !== 'ALL' ? standardFilter : undefined,
        category: categoryFilter !== 'ALL' ? categoryFilter : undefined,
      });
      if (req !== listRequestId.current) return;
      const items = Array.isArray(res?.data) ? res.data : (res?.data?.items || []);
      const respPagination = res?.pagination || res?.data?.pagination || null;
      const nextStageCounts = res?.stage_counts || res?.data?.stage_counts || null;
      const nextYears = res?.available_years || res?.data?.available_years || null;

      setRegistrations(items);
      setServerStageCounts(nextStageCounts);
      setServerYears(nextYears);
      if (respPagination) {
        const limitVal = Number(respPagination.limit) || 20;
        const totalVal = Number(respPagination.total ?? items.length);
        setPagination({
          total: totalVal,
          page: Number(respPagination.page) || targetPage,
          limit: limitVal,
          totalPages: Math.max(1, Number(respPagination.totalPages) || Math.ceil(totalVal / limitVal) || 1),
        });
      } else {
        setPagination({ total: items.length, page: targetPage, limit: 20, totalPages: 1 });
      }
      if (syncSelection) {
        filterTouchedRef.current = true;
      }
    } catch (err) {
      if (req === listRequestId.current) {
        showToast('Gagal memuat daftar naskah untuk dokumentasi.', 'error');
      }
    } finally {
      if (req === listRequestId.current) setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchRegistrations({ targetPage: page });
    return () => { listRequestId.current += 1; };
  }, [page, tabFilter, debouncedSearch, yearFilter, monthFilter, standardFilter, categoryFilter]);

  const loadDetail = async (id) => {
    if (!id) return;
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await documentationApi.getDocumentationDetail(id);
      const data = res.data;
      setDetail(data);
    } catch (err) {
      // Jangan biarkan detail naskah sebelumnya tampil seolah milik naskah yang baru dipilih
      setDetail(null);
      setDetailError(err.message || 'Gagal memuat data detail arsip naskah.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedParamId && selectedParamId !== selectedId) {
      setSelectedId(selectedParamId);
    }
  }, [selectedParamId]);

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
      if (selectedParamId !== selectedId) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set('id', selectedId);
        if (isDistributorView) nextParams.set('tab', tabFilter); // naskah terpilih otomatis: tab tetap saat dimuat ulang
        setSearchParams(nextParams, { replace: true });
      }
    } else {
      setDetail(null);
      setDetailError(null);
      if (selectedParamId) {
        const nextParams = new URLSearchParams(searchParams);
        nextParams.delete('id');
        setSearchParams(nextParams, { replace: true });
      }
    }
  }, [selectedId]);

  const availableYears = useMemo(() => {
    if (Array.isArray(serverYears) && serverYears.length > 0) {
      return serverYears;
    }
    const years = new Set([new Date().getFullYear().toString()]);
    for (const reg of registrations) {
      const yr = reg.created_at ? new Date(reg.created_at).getFullYear() : NaN;
      if (Number.isFinite(yr)) years.add(String(yr));
    }
    return [...years].sort((a, b) => Number(b) - Number(a));
  }, [serverYears, registrations]);

  // Fallback klien hanya aktif bila respons mock lama belum menyertakan stage_counts dari server.
  const baseFilteredRegistrations = useMemo(() => {
    if (serverStageCounts) return registrations;
    return registrations.filter((reg) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.trim().replace(/\s+/g, ' ').toLowerCase();
        const searchable = [
          reg.registration_no,
          reg.title,
          reg.publisher?.legal_name,
          reg.publisher?.user?.name,
          reg.service_type?.name,
          reg.physical_master_intake?.receipt_no,
          ...(reg.manuscripts || []).map((m) => m.title),
          ...(reg.official_documents || []).map((doc) => doc?.document_no),
          ...(reg.verification_documents || []).map((doc) => doc?.document_no),
          ...(reg.physical_handovers || []).map((handover) => handover?.receipt_no),
          ...(reg.payment_records || []).map((payment) => payment?.billing_no),
        ];
        if (!searchable.some((val) => String(val || '').toLowerCase().includes(q))) return false;
      }

      // Year Filter
      if (yearFilter !== 'ALL') {
        const regYear = new Date(reg.created_at).getFullYear().toString();
        if (regYear !== yearFilter) return false;
      }

      // Month Filter
      if (monthFilter !== 'ALL') {
        const regMonth = String(new Date(reg.created_at).getMonth() + 1).padStart(2, '0');
        if (regMonth !== monthFilter) return false;
      }

      // Standard Mushaf Filter
      if (standardFilter !== 'ALL') {
        const serviceName = (reg.service_type?.name || '').toLowerCase();
        const title = (reg.title || '').toLowerCase();
        const std = standardFilter.toLowerCase();
        if (!serviceName.includes(std) && !title.includes(std)) return false;
      }

      // Category Filter
      if (categoryFilter !== 'ALL') {
        const kind = reg.service_type?.service_kind || '';
        const name = (reg.service_type?.name || '').toLowerCase();
        if (categoryFilter === 'BARU' && !name.includes('baru') && kind !== 'REGULAR') return false;
        if (categoryFilter === 'PERPANJANGAN' && !name.includes('perpanjangan') && kind !== 'PERPANJANGAN') return false;
        if (categoryFilter === 'LUAR_NEGERI' && !name.includes('luar negeri') && kind !== 'LUAR_NEGERI') return false;
      }

      return true;
    });
  }, [serverStageCounts, registrations, searchQuery, yearFilter, monthFilter, standardFilter, categoryFilter]);

  const tabCounts = useMemo(() => {
    if (serverStageCounts) {
      return Object.fromEntries(TABS.map((tab) => [tab.key, Number(serverStageCounts[tab.key] ?? 0)]));
    }
    return Object.fromEntries(TABS.map((tab) => [tab.key, baseFilteredRegistrations.filter((reg) => matchesTab(reg, tab.key)).length]));
  }, [serverStageCounts, baseFilteredRegistrations]);

  const filteredRegistrations = useMemo(() => {
    if (serverStageCounts) return registrations;
    return baseFilteredRegistrations.filter((reg) => matchesTab(reg, tabFilter));
  }, [serverStageCounts, registrations, baseFilteredRegistrations, tabFilter]);

  // Sinkronkan panel detail kanan dengan daftar hasil filter aktif.
  useEffect(() => {
    if (loadingList) return;
    if (filteredRegistrations.length === 0) {
      if (!selectedParamId || filterTouchedRef.current) {
        if (selectedId !== null) setSelectedId(null);
      }
      return;
    }
    const stillVisible = selectedId && filteredRegistrations.some((item) => item.id === selectedId);
    if (stillVisible) return;
    if (!selectedId || filterTouchedRef.current || !selectedParamId) {
      setSelectedId(filteredRegistrations[0].id);
    }
  }, [loadingList, filteredRegistrations, selectedId, selectedParamId]);

  const totalMatchingCount = serverStageCounts ? pagination.total : filteredRegistrations.length;
  const activeDropdownCount = [yearFilter, monthFilter, standardFilter, categoryFilter]
    .filter((value) => value !== 'ALL').length;
  const hasActiveFilter = activeDropdownCount > 0;

  const handleTabChange = (nextTab) => {
    filterTouchedRef.current = true;
    setTabFilter(nextTab);
    setPage(1);
    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === 'ALL' && !isDistributorView) nextParams.delete('tab');
    else nextParams.set('tab', nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const handleDropdownFilterChange = (setter) => (e) => {
    filterTouchedRef.current = true;
    setter(e.target.value);
    setPage(1);
  };

  const resetFilters = () => {
    filterTouchedRef.current = true;
    setYearFilter('ALL');
    setMonthFilter('ALL');
    setStandardFilter('ALL');
    setCategoryFilter('ALL');
    setPage(1);
  };

  const handleCreateDraftStt = async (regId, sttVolumes) => {
    setSaving(true);
    try {
      await documentationApi.createOfficialDocument(regId, { document_type: 'SURAT_TANDA_TASHIH', stt_volumes: sttVolumes });
      showToast('Draf Surat Tanda Tashih (STT) berhasil dibuat.', 'success');
      setCreateDraftModalReg(null);
      invalidateQueueCounts();
      // Naskah pindah tahap setelah draf dibuat; ikuti ke tahap yang memuat tombol "Kirim ke Pemaraf".
      if (tabFilter === 'READY_FOR_STT') handleTabChange('WAITING_TU');
      else await fetchRegistrations({ targetPage: page, syncSelection: true });
      if (selectedId === regId) await loadDetail(regId);
    } catch (err) {
      showToast(err.message || 'Gagal membuat draf STT.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitToTu = async (documentId, pemarafIds = []) => {
    setSaving(true);
    try {
      await documentationApi.submitToTu(documentId, pemarafIds.length ? { pemaraf_ids: pemarafIds } : {});
      setSttSubmitTarget(null);
      showToast('Draf STT berhasil diteruskan ke Pemaraf untuk dibubuhi paraf.', 'success');
      invalidateQueueCounts();
      await fetchRegistrations({ targetPage: page, syncSelection: true });
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      showToast(err.message || 'Gagal mengirim draf STT ke Pemaraf.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PemarafSubmitDialog
        isOpen={Boolean(sttSubmitTarget)}
        onClose={() => setSttSubmitTarget(null)}
        onConfirm={(ids) => handleSubmitToTu(sttSubmitTarget.documentId, ids)}
        title="Kirim Draf STT ke Pemaraf"
        description="Tunjuk Pemaraf yang akan memaraf draf STT ini. Setelah seluruh Pemaraf yang ditunjuk memaraf, STT diteruskan ke Kepala LPMQ untuk disahkan."
        objectName={sttSubmitTarget?.label}
        loading={saving}
      />
      <PageHeader
        title={isDistributorView ? 'Pengesahan & Dokumen Tashih' : 'Dokumentator: Pengarsipan Naskah & Deposit Mushaf'}
        subtitle={isDistributorView
          ? 'Susun draf Surat Tanda Tashih (STT), kirim ke Pemaraf, dan pantau sampai ditandatangani Kepala LPMQ.'
          : 'Pencatatan berkas arsip naskah master, verifikasi tanda terima deposit 5 eksemplar, dan evaluasi mutu fisik sesuai standar Tashih.go.id.'}
        actions={(
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchRegistrations({ targetPage: page, syncSelection: true });
              if (selectedId) loadDetail(selectedId);
            }}
            disabled={loadingList}
          >
            <RefreshCw className={clsx('w-4 h-4', loadingList && 'animate-spin')} />
            Segarkan
          </Button>
        )}
      />

      {/* Main Grid: Master List (Left) and Workspace (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Registration List / Cards per Mushaf (Paket B-11) */}
        <div className="lg:col-span-6 space-y-4">
          <div className="bg-surface rounded-2xl shadow-sm border border-line overflow-hidden">
           <div className="p-4 border-b border-line bg-surface-subtle/60">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-base font-bold text-ink">
                <FileText className="w-5 h-5 text-brand-700" />
                Daftar Naskah
              </h2>
              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-fg tabular-nums">
                {totalMatchingCount} naskah
              </span>
            </div>

            {/* Search Input + toggle filter lanjutan */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Cari no. registrasi, STT, BAST, judul, atau penerbit..."
                  aria-label="Cari naskah"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full h-10 pl-9 pr-3 text-sm bg-surface border border-line-strong rounded-xl focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                />
              </div>
              <button
                type="button"
                onClick={() => setFiltersOpen((v) => !v)}
                aria-expanded={filtersOpen}
                aria-controls="arsip-filter-lanjutan"
                className={clsx(
                  'inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                  filtersOpen || activeDropdownCount > 0
                    ? 'bg-brand-50 border-brand-700 text-brand-fg'
                    : 'bg-surface border-line-strong text-ink-muted hover:text-ink'
                )}
              >
                <SlidersHorizontal className="w-4 h-4" />
                <span className="hidden sm:inline">Filter</span>
                {activeDropdownCount > 0 && (
                  <span className="rounded-full bg-brand-700 px-1.5 text-2xs leading-4 text-white tabular-nums">
                    {activeDropdownCount}
                  </span>
                )}
              </button>
            </div>

            {/* Quick Filter Bar: Tahun, Bulan, Standar, Kategori (B-11) */}
            <div
              id="arsip-filter-lanjutan"
              hidden={!filtersOpen}
              className="mt-2.5 grid grid-cols-2 gap-2 text-xs"
            >
              <div>
                <select
                  aria-label="Tahun"
                  value={yearFilter}
                  onChange={handleDropdownFilterChange(setYearFilter)}
                  className={FILTER_SELECT}
                >
                  <option value="ALL">Semua Tahun</option>
                  {availableYears.map((yr) => (
                    <option key={yr} value={yr}>{yr}</option>
                  ))}
                </select>
              </div>
              <div>
                <select
                  aria-label="Bulan"
                  value={monthFilter}
                  onChange={handleDropdownFilterChange(setMonthFilter)}
                  className={FILTER_SELECT}
                >
                  <option value="ALL">Semua Bulan</option>
                  <option value="01">Januari</option>
                  <option value="02">Februari</option>
                  <option value="03">Maret</option>
                  <option value="04">April</option>
                  <option value="05">Mei</option>
                  <option value="06">Juni</option>
                  <option value="07">Juli</option>
                  <option value="08">Agustus</option>
                  <option value="09">September</option>
                  <option value="10">Oktober</option>
                  <option value="11">November</option>
                  <option value="12">Desember</option>
                </select>
              </div>
              <div>
                <select
                  aria-label="Standar Mushaf"
                  value={standardFilter}
                  onChange={handleDropdownFilterChange(setStandardFilter)}
                  className={FILTER_SELECT}
                >
                  <option value="ALL">Semua Standar</option>
                  <option value="Usmani">Usmani</option>
                  <option value="Bahriyah">Bahriyah</option>
                  <option value="Braille">Braille</option>
                  <option value="Isyarat">Isyarat</option>
                </select>
              </div>
              <div>
                <select
                  aria-label="Kategori"
                  value={categoryFilter}
                  onChange={handleDropdownFilterChange(setCategoryFilter)}
                  className={FILTER_SELECT}
                >
                  <option value="ALL">Semua Kategori</option>
                  <option value="BARU">Mushaf Baru</option>
                  <option value="PERPANJANGAN">Perpanjangan STT</option>
                  <option value="LUAR_NEGERI">Mushaf Luar Negeri</option>
                </select>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <span className="text-2xs font-semibold uppercase tracking-wider text-ink-muted">Tahap</span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-2xs font-semibold text-brand-fg hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  Reset filter
                </button>
              )}
            </div>
            <div className="mt-1.5">
              <div role="tablist" aria-label="Tahap naskah" className="flex flex-wrap gap-1.5">
                {TABS.map((tab) => {
                  const active = tabFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleTabChange(tab.key)}
                      className={clsx(
                        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-1',
                        active
                          ? 'bg-brand-700 border-brand-700 text-white shadow-2xs'
                          : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-line-strong'
                      )}
                    >
                      {tab.label}
                      <span
                        className={clsx(
                          'min-w-[1.25rem] rounded-full px-1.5 text-2xs leading-4 tabular-nums',
                          active ? 'bg-white/20 text-white' : 'bg-surface-subtle text-ink-muted'
                        )}
                      >
                        {tabCounts[tab.key]}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
           </div>

            {/* Registration Cards */}
            {loadingList && registrations.length === 0 ? (
              <div className="py-12 flex justify-center">
                <TashihLoader label="Memuat naskah..." />
              </div>
            ) : filteredRegistrations.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 mx-auto mb-3 flex items-center justify-center rounded-2xl bg-surface-subtle border border-line">
                  <Archive className="w-6 h-6 text-ink-muted" />
                </div>
                <p className="text-sm font-semibold text-ink">
                  {isDistributorView && tabFilter === 'READY_FOR_STT' && !hasActiveFilter && !debouncedSearch
                    ? 'Belum ada naskah yang siap dibuatkan draf STT.'
                    : 'Tidak ada pengajuan ditemukan.'}
                </p>
                <p className="text-xs text-ink-muted mt-1">Coba ubah kata kunci, filter, atau tab tahap.</p>
              </div>
            ) : (
              <div className={clsx('space-y-3 p-3 max-h-[calc(100vh-15rem)] overflow-y-auto transition-opacity', loadingList && 'opacity-60')}>
                {filteredRegistrations.map((item) => {
                  const isSelected = item.id === selectedId;
                  const archiveCode = getArchiveCode(item);
                  const sttDoc = getSttDoc(item);
                  // submitted_at tetap ada setelah diparaf; dokumen lama mencatat paraf di paraf_1
                  const isTuSubmitted = Boolean(sttDoc?.content_snapshot?.tu_workflow?.submitted_at);
                  const canArchive = canRecordArchive && POST_STT_STATUSES.includes(item.status);

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={clsx(
                        'relative rounded-xl border bg-surface p-4 transition-all cursor-pointer',
                        isSelected
                          ? 'border-brand-700 ring-1 ring-brand-700 bg-brand-50/40 shadow-sm'
                          : 'border-line hover:border-line-strong hover:shadow-sm'
                      )}
                    >
                      {isSelected && <span aria-hidden="true" className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full bg-brand-700" />}

                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-2xs font-mono text-ink-muted">
                            <span className="font-semibold text-brand-800">{item.registration_no}</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(item.created_at).toLocaleDateString('id-ID')}</span>
                          </div>
                          {/* Tombol agar kartu bisa dipilih lewat keyboard; klik diteruskan ke kartu */}
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            className="mt-1 block max-w-full text-left text-base font-bold leading-snug text-ink line-clamp-2 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                          >
                            {item.title}
                          </button>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted min-w-0">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {item.publisher?.legal_name || 'Penerbit'} · {layananLabel(item, 'Tashih Standar')}
                            </span>
                          </div>
                        </div>
                        <div className="shrink-0">
                          <StatusBadge status={item.status} size="xs" />
                        </div>
                      </div>

                      {/* Progres STT & Arsip */}
                      <div className="mt-3.5 rounded-lg border border-line bg-surface-subtle/70 px-2 pt-2.5 pb-2">
                        <SttProgress reg={item} />
                        {(sttDoc || archiveCode) && (
                          <div className="mt-2 pt-2 border-t border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-2xs font-mono text-ink-muted">
                            {sttDoc && <span className="truncate">STT: <span className="text-brand-800">{sttDoc.document_no}</span></span>}
                            {archiveCode && <span className="truncate text-civic-success">Arsip: {archiveCode}</span>}
                          </div>
                        )}
                      </div>

                      {/* Card Action Buttons */}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {canDraftStt && item.status === 'READY_FOR_STT' && !sttDoc && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => setCreateDraftModalReg(item)}
                            className={CARD_BUTTON}
                          >
                            <PenTool className="w-3.5 h-3.5" />
                            Buat Draf STT
                          </Button>
                        )}
                        {canDraftStt && sttDoc && !isTuSubmitted && sttDoc.status !== 'ISSUED' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setSttSubmitTarget({ documentId: sttDoc.id, label: sttDoc.document_no })}
                            className={clsx(CARD_BUTTON, 'text-civic-warning border-civic-warningLine hover:bg-civic-warningSoft')}
                          >
                            <Send className="w-3.5 h-3.5" />
                            Kirim ke Pemaraf
                          </Button>
                        )}
                        <div className="ml-auto flex items-center gap-1">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setHistoryModalReg(item)}
                            className={clsx(CARD_BUTTON, 'text-ink-muted')}
                          >
                            <History className="w-3.5 h-3.5" />
                            Riwayat
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => (canArchive ? navigate(archiveHref(item.id)) : setSelectedId(item.id))}
                            className={clsx(CARD_BUTTON, 'text-brand-fg hover:bg-brand-50')}
                          >
                            {canArchive ? <MapPin className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                            {canArchive ? 'Catat Arsip' : 'Lihat Detail'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
            {!loadingList && pagination.totalPages > 1 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-line bg-surface-subtle/50 text-xs">
                <span className="text-ink-muted tabular-nums">
                  Halaman {pagination.page} dari {pagination.totalPages} ({totalMatchingCount} naskah)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pagination.page <= 1}
                    onClick={() => {
                      filterTouchedRef.current = true;
                      setPage((prev) => Math.max(1, prev - 1));
                    }}
                    className={CARD_BUTTON}
                  >
                    Sebelumnya
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => {
                      filterTouchedRef.current = true;
                      setPage((prev) => Math.min(pagination.totalPages, prev + 1));
                    }}
                    className={CARD_BUTTON}
                  >
                    Berikutnya
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Detailed Workspace */}
        <div className="lg:col-span-6 space-y-6 lg:sticky lg:top-6 lg:self-start">
          {loadingDetail ? (
            <div className="bg-surface rounded-2xl shadow-sm border border-line p-12 flex justify-center">
              <TashihLoader label={isDistributorView ? 'Memuat detail naskah...' : 'Menyiapkan berkas dan lembar arsip dokumentator...'} />
            </div>
          ) : detailError ? (
            <div role="alert" className="bg-surface rounded-2xl shadow-sm border border-line px-6 py-14 text-center">
              <div className="w-14 h-14 mx-auto mb-4 flex items-center justify-center rounded-2xl bg-civic-warningSoft border border-civic-warningLine">
                <AlertCircle className="w-7 h-7 text-civic-warning" />
              </div>
              <h2 className="text-base font-bold text-ink">Gagal memuat data detail arsip naskah</h2>
              <p className="text-sm text-ink-muted mt-1 max-w-md mx-auto">{detailError}</p>
              <Button variant="outline" size="sm" className="mt-5" onClick={() => loadDetail(selectedId)}>
                <RefreshCw className="w-4 h-4" />
                Coba Lagi
              </Button>
            </div>
          ) : !detail ? (
            <div className="bg-surface rounded-2xl shadow-sm border border-dashed border-line-strong px-6 py-16 text-center">
              <div className="w-14 h-14 mx-auto mb-4 flex items-center justify-center rounded-2xl bg-brand-50 border border-brand-100">
                <FolderArchive className="w-7 h-7 text-brand-700" />
              </div>
              <h2 className="text-base font-bold text-ink">Belum ada naskah dipilih</h2>
              <p className="text-sm text-ink-muted mt-1 max-w-sm mx-auto">
                {isDistributorView
                  ? 'Pilih naskah dari daftar di sebelah kiri untuk melihat progres STT-nya.'
                  : 'Pilih salah satu pengajuan dari daftar di sebelah kiri untuk memeriksa berkas dan mengisi arsip dokumentasi.'}
              </p>
            </div>
          ) : (
            <>
              {/* Registration Header Banner */}
              <div className="bg-surface rounded-xl shadow-sm border border-line p-5">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-line pb-4">
                  <div className="min-w-0">
                    <span className="font-mono text-xs font-bold text-brand-fg bg-brand-50 px-2 py-0.5 rounded">
                      {detail.registration.registration_no}
                    </span>
                    <h2 className="text-xl font-bold text-ink mt-1">
                      {detail.registration.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted mt-1.5">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-ink-muted" />
                        {detail.publisher?.legal_name || 'Penerbit'}
                      </span>
                      <span>•</span>
                      <span className="inline-flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5 text-ink-muted" />
                        {layananLabel(detail, 'Layanan Tashih')}
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-col sm:items-end gap-2 shrink-0">
                    <StatusBadge status={detail.registration.status} size="md" />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setHistoryModalReg(detail.registration)}
                      className={CARD_BUTTON}
                    >
                      <History className="w-3.5 h-3.5" />
                      Riwayat Dokumen
                    </Button>
                  </div>
                </div>

                {!POST_STT_STATUSES.includes(detail.registration.status) ? (
                  <div role="status" className="mt-4 p-3.5 bg-civic-infoSoft border border-civic-infoLine rounded-lg flex items-start gap-3 text-civic-info text-sm">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold">
                        {isDistributorView
                          ? distributorSttInfo(detail.registration.status, getSttDoc(detail))[0]
                          : detail.registration.status === 'READY_FOR_STT' ? 'STT Sedang Disusun Distributor Tim Inti' : 'Naskah Masih dalam Proses Tashih'}
                      </div>
                      <div className="text-xs mt-0.5">
                        {isDistributorView
                          ? distributorSttInfo(detail.registration.status, getSttDoc(detail))[1]
                          : 'Penerimaan 5 eksemplar dan pencatatan lokasi arsip dimulai setelah Surat Tanda Tashih (STT) terbit. Anda akan menerima notifikasi saat STT terbit.'}
                      </div>
                    </div>
                  </div>
                ) : (
                <>
                <ExemplarReceiptCard
                  key={detail.registration.id}
                  registrationId={detail.registration.id}
                  printingReports={detail.printing_reports}
                  printingSummary={detail.printing_summary}
                  canReceive={canRecordArchive}
                  onReceived={async () => {
                    invalidateQueueCounts();
                    await loadDetail(detail.registration.id);
                    await fetchRegistrations({ targetPage: page, syncSelection: true });
                  }}
                />
                {/* Archive Status Notification */}
                {detail.documentation_archive?.storage_location ? (
                  <div className="mt-4 p-3.5 bg-civic-successSoft border border-civic-successLine rounded-lg flex items-start gap-3 text-civic-success text-sm">
                    <CheckCircle2 className="w-5 h-5 text-civic-success shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-civic-success">
                        Naskah Master & Eksemplar Telah Diarsipkan
                      </div>
                      <div className="text-xs text-civic-success mt-1">
                        Kode Berkas: <strong>{detail.documentation_archive.storage_location.archive_code || detail.documentation_archive.storage_location.archive_box}</strong> | Lokasi: <strong>{detail.documentation_archive.storage_location.cabinet} / {detail.documentation_archive.storage_location.shelf || detail.documentation_archive.storage_location.rack}</strong>
                        {detail.documentation_archive.recorded_by && ` • Dicatat oleh: ${detail.documentation_archive.recorded_by.name}`}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 p-3.5 bg-civic-warningSoft border border-civic-warningLine rounded-lg flex items-start gap-3 text-civic-warning text-sm">
                    <AlertCircle className="w-5 h-5 text-civic-warning shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-civic-warning">
                        Menunggu Pencatatan Lokasi Arsip
                      </div>
                      <div className="text-xs text-civic-warning mt-0.5">
                        {isDistributorView
                          ? 'STT sudah terbit. Penerimaan eksemplar dan pencatatan lokasi arsip dikerjakan Dokumentator.'
                          : 'Pastikan berkas master dan deposit 5 eksemplar telah diterima lengkap sebelum menetapkan lokasi penyimpanan fisik.'}
                      </div>
                    </div>
                  </div>
                )}
                </>
                )}

                <div className="mt-4 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-subtle px-3.5 py-3 text-xs text-ink-muted">
                  <span>Kumpulan dokumen dan formulir verifikasi dokumentasi kini berada di menu Arsip Dokumen.</span>
                  <Link to={archiveHref(detail.registration.id)} className="shrink-0 inline-flex items-center gap-1.5 font-semibold text-brand-fg hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700">
                    <FolderArchive className="w-3.5 h-3.5" />
                    Buka Arsip Dokumen
                  </Link>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Modal: Tabel isian draf STT per volume */}
      {createDraftModalReg && (
        <SttDraftDialog
          registration={createDraftModalReg}
          saving={saving}
          onClose={() => setCreateDraftModalReg(null)}
          onSubmit={(rows) => handleCreateDraftStt(createDraftModalReg.id, rows)}
        />
      )}

      {/* Modal: Riwayat Dokumen & Tahapan Proses */}
      <DokumentatorHistoryModal
        registration={historyModalReg}
        initialDetail={detail}
        onClose={() => setHistoryModalReg(null)}
      />
    </div>
  );
};

export default DokumentatorArchivePage;

