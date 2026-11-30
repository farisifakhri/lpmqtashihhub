import React, { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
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
  Download,
  ExternalLink,
  BookOpen,
  MapPin,
  ClipboardList,
  Sparkles,
  PenTool,
  History,
  Send,
  X,
  FileCheck2,
  Info,
} from 'lucide-react';
import { useAuth } from '@/features/auth/AuthContext';
import { registrationApi } from '@/api/registration.api';
import { documentationApi } from '@/api/documentation.api';
import { sttParafProgress } from '@/lib/stt-paraf';
import { fileApi } from '@/api/file.api';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/toast';
import { TashihLoader } from '@/components/ui/TashihLoader';
import { formatDocumentType, formatDocumentStatus } from '@/lib/glossary';
import { PemarafSubmitDialog } from '@/components/common/PemarafPicker';
import { latestManuscriptFiles } from '@/lib/manuscript-files';

const QUALITY_OPTIONS = [
  { value: 'SANGAT_BAIK', label: 'Sangat Baik' },
  { value: 'BAIK', label: 'Baik' },
  { value: 'CUKUP', label: 'Cukup' },
  { value: 'KURANG', label: 'Kurang / Perlu Perhatian' },
];

// Sama dengan authorize POST /registrations/:id/documentation di backend
const ARCHIVE_RECORDER_ROLES = ['DOKUMENTATOR', 'ADMIN_INTERNAL', 'SUPERADMIN'];

const getSttDoc = (reg) => reg.official_documents?.find((d) => d.document_type === 'SURAT_TANDA_TASHIH');
const getArchiveCode = (reg) => reg.foreign_metadata?.documentation_archive?.storage_location?.archive_code;

const TABS = [
  { key: 'ALL', label: 'Semua' },
  { key: 'READY_FOR_STT', label: 'Siap Draf STT' },
  { key: 'WAITING_TU', label: 'Proses Paraf/Kepala' },
  { key: 'STT_ISSUED', label: 'STT Terbit' },
  { key: 'PENDING', label: 'Belum Arsip' },
  { key: 'ARCHIVED', label: 'Arsip Rapi' },
];

const matchesTab = (reg, tab) => {
  const sttDoc = getSttDoc(reg);
  const isArchived = Boolean(getArchiveCode(reg));
  if (tab === 'READY_FOR_STT') return reg.status === 'READY_FOR_STT' && !sttDoc;
  if (tab === 'WAITING_TU') return Boolean(sttDoc) && sttDoc.status !== 'ISSUED' && reg.status !== 'STT_ISSUED';
  if (tab === 'STT_ISSUED') return reg.status === 'STT_ISSUED' || reg.status === 'DOCUMENTATION_IN_PROGRESS';
  if (tab === 'COMPLETED') return reg.status === 'COMPLETED';
  if (tab === 'ARCHIVED') return isArchived;
  if (tab === 'PENDING') return !isArchived;
  return true;
};

const FILTER_SELECT = 'w-full h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none';

const CARD_BUTTON = 'min-h-0 h-8 px-2.5 text-xs gap-1.5';

const STEP_DOT = {
  done: 'bg-civic-success border-civic-success text-white',
  active: 'bg-civic-warningSoft border-civic-warningLine text-civic-warning',
  todo: 'bg-surface border-line-strong text-ink-muted',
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
                'absolute top-2.5 right-1/2 w-full h-0.5 -translate-y-1/2',
                step.state === 'todo' ? 'bg-line' : 'bg-civic-success/60'
              )}
            />
          )}
          <span
            className={clsx(
              'relative z-10 flex items-center justify-center w-5 h-5 rounded-full border text-[10px] font-bold',
              STEP_DOT[step.state]
            )}
          >
            {step.state === 'done' ? <Check className="w-3 h-3" /> : index + 1}
          </span>
          <span
            className={clsx(
              'mt-1 text-[10.5px] leading-tight truncate max-w-full px-0.5',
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
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedParamId = searchParams.get('id');

  const [registrations, setRegistrations] = useState([]);
  const [selectedId, setSelectedId] = useState(selectedParamId || null);
  const [detail, setDetail] = useState(null);
  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState(null);
  const [sttSubmitTarget, setSttSubmitTarget] = useState(null);
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [tabFilter, setTabFilter] = useState('ALL'); // ALL, READY_FOR_STT, WAITING_TU, STT_ISSUED, COMPLETED, PENDING, ARCHIVED

  // Quick Filters (Paket B-11)
  const [yearFilter, setYearFilter] = useState('ALL');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [standardFilter, setStandardFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Modals state
  const [createDraftModalReg, setCreateDraftModalReg] = useState(null);
  const [historyModalReg, setHistoryModalReg] = useState(null);

  // Form State
  const [hasMasterDoc, setHasMasterDoc] = useState(null); // true / false / null
  const [has5Exemplars, setHas5Exemplars] = useState(null); // true / false / null
  const [cabinet, setCabinet] = useState('');
  const [shelf, setShelf] = useState('');
  const [archiveCode, setArchiveCode] = useState('');
  const [storageNotes, setStorageNotes] = useState('');

  // Survey State (Tashih.go.id)
  const [survey, setSurvey] = useState({
    print_quality: 'BAIK',
    paper_quality: 'BAIK',
    binding_quality: 'BAIK',
    font_clarity: 'BAIK',
    cover_finishing: 'BAIK',
    notes: '',
  });

  const fetchRegistrations = async () => {
    setLoadingList(true);
    try {
      const res = await registrationApi.listRegistrations({
        search: searchQuery,
        limit: 50,
      });
      const items = Array.isArray(res?.data) ? res.data : (res?.data?.items || []);
      setRegistrations(items);
      if (!selectedId && items.length > 0) {
        setSelectedId(items[0].id);
      }
    } catch (err) {
      showToast('Gagal memuat daftar naskah untuk dokumentasi.', 'error');
    } finally {
      setLoadingList(false);
    }
  };

  useEffect(() => {
    fetchRegistrations();
  }, [searchQuery]);

  const loadDetail = async (id) => {
    if (!id) return;
    setLoadingDetail(true);
    setDetailError(null);
    try {
      const res = await documentationApi.getDocumentationDetail(id);
      const data = res.data;
      setDetail(data);

      const existingArchive = data.documentation_archive;
      if (existingArchive) {
        setHasMasterDoc(Boolean(existingArchive.has_master_documentation));
        setHas5Exemplars(Boolean(existingArchive.has_received_5_exemplars));
        setCabinet(existingArchive.storage_location?.cabinet || '');
        setShelf(existingArchive.storage_location?.shelf || '');
        setArchiveCode(existingArchive.storage_location?.archive_code || '');
        setStorageNotes(existingArchive.storage_location?.notes || '');
        if (existingArchive.survey) {
          setSurvey({
            print_quality: existingArchive.survey.print_quality || 'BAIK',
            paper_quality: existingArchive.survey.paper_quality || 'BAIK',
            binding_quality: existingArchive.survey.binding_quality || 'BAIK',
            font_clarity: existingArchive.survey.font_clarity || 'BAIK',
            cover_finishing: existingArchive.survey.cover_finishing || 'BAIK',
            notes: existingArchive.survey.overall_notes || existingArchive.survey.notes || '',
          });
        }
      } else {
        // Default form state for fresh registration
        setHasMasterDoc(null);
        setHas5Exemplars(null);
        setCabinet('');
        setShelf('');
        setArchiveCode('');
        setStorageNotes('');
        setSurvey({
          print_quality: 'BAIK',
          paper_quality: 'BAIK',
          binding_quality: 'BAIK',
          font_clarity: 'BAIK',
          cover_finishing: 'BAIK',
          notes: '',
        });
      }
    } catch (err) {
      // Jangan biarkan detail naskah sebelumnya tampil seolah milik naskah yang baru dipilih
      setDetail(null);
      setDetailError(err.message || 'Gagal memuat data detail arsip naskah.');
    } finally {
      setLoadingDetail(false);
    }
  };

  useEffect(() => {
    if (selectedId) {
      loadDetail(selectedId);
      setSearchParams({ id: selectedId });
    }
  }, [selectedId]);

  // Pencarian + filter dropdown; filter tab diterapkan terpisah agar jumlah per tab ikut filter dropdown
  const baseFilteredRegistrations = useMemo(() => {
    return registrations.filter((reg) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchNo = reg.registration_no?.toLowerCase().includes(q);
        const matchTitle = reg.title?.toLowerCase().includes(q);
        const matchPub = reg.publisher?.legal_name?.toLowerCase().includes(q);
        if (!matchNo && !matchTitle && !matchPub) return false;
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
  }, [registrations, searchQuery, yearFilter, monthFilter, standardFilter, categoryFilter]);

  const tabCounts = useMemo(
    () => Object.fromEntries(TABS.map((tab) => [tab.key, baseFilteredRegistrations.filter((reg) => matchesTab(reg, tab.key)).length])),
    [baseFilteredRegistrations]
  );

  const filteredRegistrations = useMemo(
    () => baseFilteredRegistrations.filter((reg) => matchesTab(reg, tabFilter)),
    [baseFilteredRegistrations, tabFilter]
  );

  const hasActiveFilter = [yearFilter, monthFilter, standardFilter, categoryFilter].some((value) => value !== 'ALL');
  const resetFilters = () => {
    setYearFilter('ALL');
    setMonthFilter('ALL');
    setStandardFilter('ALL');
    setCategoryFilter('ALL');
  };

  const isBothYes = hasMasterDoc === true && has5Exemplars === true;

  const handleCreateDraftStt = async (regId) => {
    setSaving(true);
    try {
      await documentationApi.createOfficialDocument(regId, { document_type: 'SURAT_TANDA_TASHIH' });
      showToast('Draf Surat Tanda Tashih (STT) berhasil dibuat.', 'success');
      setCreateDraftModalReg(null);
      await fetchRegistrations();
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
      await fetchRegistrations();
      if (selectedId) await loadDetail(selectedId);
    } catch (err) {
      showToast(err.message || 'Gagal mengirim draf STT ke Pemaraf.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveArchive = async (e) => {
    e.preventDefault();
    if (hasMasterDoc === null || has5Exemplars === null) {
      showToast('Harap jawab kedua pertanyaan konfirmasi dokumentasi dan 5 eksemplar.', 'warning');
      return;
    }

    if (isBothYes && (!cabinet.trim() || !shelf.trim() || !archiveCode.trim())) {
      showToast('Karena kedua syarat terpenuhi, lokasi arsip (Lemari, Rak, Kode Berkas) wajib diisi.', 'warning');
      return;
    }

    setSaving(true);
    try {
      await documentationApi.saveDocumentationArchive(selectedId, {
        has_master_documentation: hasMasterDoc,
        has_received_5_exemplars: has5Exemplars,
        storage_cabinet: cabinet.trim(),
        storage_shelf: shelf.trim(),
        archive_code: archiveCode.trim(),
        storage_notes: storageNotes.trim(),
        survey,
      });

      showToast('Dokumentasi arsip dan survei mutu mushaf berhasil disimpan!', 'success');
      await loadDetail(selectedId);
      await fetchRegistrations();
    } catch (err) {
      showToast(err.message || 'Gagal menyimpan arsip dokumentasi.', 'error');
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
        description="Tunjuk 2 Pemaraf yang akan memaraf draf STT ini. Setelah keduanya memaraf, STT diteruskan ke Kepala LPMQ untuk disahkan."
        objectName={sttSubmitTarget?.label}
        loading={saving}
      />
      {/* Page Header */}
      <div className="bg-surface border-b border-line -mt-6 -mx-6 px-6 py-5 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-4">
            <div className="hidden sm:flex w-12 h-12 shrink-0 items-center justify-center rounded-2xl bg-brand-50 border border-brand-100 text-brand-700">
              <FolderArchive className="w-6 h-6" />
            </div>
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-brand-fg">
                Modul Pengarsipan & Verifikasi Fisik
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-ink tracking-tight mt-0.5">
                Dokumentator: Pengarsipan Naskah & Deposit Mushaf
              </h1>
              <p className="text-sm text-ink-muted mt-1 max-w-3xl">
                Pencatatan berkas arsip naskah master, verifikasi tanda terima deposit 5 eksemplar, dan evaluasi mutu fisik sesuai standar Tashih.go.id.
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              fetchRegistrations();
              if (selectedId) loadDetail(selectedId);
            }}
            disabled={loadingList}
            className="self-start md:self-center"
          >
            <RefreshCw className={clsx('w-4 h-4', loadingList && 'animate-spin')} />
            Segarkan
          </Button>
        </div>
      </div>

      {/* Main Grid: Master List (Left) and Workspace (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Registration List / Cards per Mushaf (Paket B-11) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-surface rounded-2xl shadow-sm border border-line overflow-hidden">
           <div className="p-4 border-b border-line bg-surface-subtle/60">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Cari nomor registrasi atau judul..."
                aria-label="Cari naskah"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-10 pl-9 pr-3 text-sm bg-surface border border-line-strong rounded-xl focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
              />
            </div>

            {/* Quick Filter Bar: Tahun, Bulan, Standar, Kategori (B-11) */}
            <div className="mt-2.5 grid grid-cols-2 gap-2 text-xs">
              <div>
                <select
                  aria-label="Tahun"
                  value={yearFilter}
                  onChange={(e) => setYearFilter(e.target.value)}
                  className={FILTER_SELECT}
                >
                  <option value="ALL">Semua Tahun</option>
                  <option value="2026">2026</option>
                  <option value="2025">2025</option>
                  <option value="2024">2024</option>
                </select>
              </div>
              <div>
                <select
                  aria-label="Bulan"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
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
                  onChange={(e) => setStandardFilter(e.target.value)}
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
                  onChange={(e) => setCategoryFilter(e.target.value)}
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
              <span className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">Tahap</span>
              {hasActiveFilter && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-[11px] font-semibold text-brand-fg hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                >
                  Reset filter
                </button>
              )}
            </div>
            <div className="mt-1.5 -mx-1 overflow-x-auto">
              <div role="tablist" aria-label="Tahap naskah" className="flex gap-1.5 px-1 pb-0.5 min-w-max">
                {TABS.map((tab) => {
                  const active = tabFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTabFilter(tab.key)}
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
                          'min-w-[1.25rem] rounded-full px-1.5 text-[10px] leading-4 tabular-nums',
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
            {loadingList ? (
              <div className="py-12 flex justify-center">
                <TashihLoader text="Memuat naskah..." />
              </div>
            ) : filteredRegistrations.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="w-12 h-12 mx-auto mb-3 flex items-center justify-center rounded-2xl bg-surface-subtle border border-line">
                  <Archive className="w-6 h-6 text-ink-muted" />
                </div>
                <p className="text-sm font-semibold text-ink">Tidak ada pengajuan ditemukan.</p>
                <p className="text-xs text-ink-muted mt-1">Coba ubah kata kunci, filter, atau tab tahap.</p>
              </div>
            ) : (
              <div className="space-y-3 p-3 max-h-[calc(100vh-300px)] overflow-y-auto">
                {filteredRegistrations.map((item) => {
                  const isSelected = item.id === selectedId;
                  const archiveCode = getArchiveCode(item);
                  const sttDoc = getSttDoc(item);
                  // submitted_at tetap ada setelah diparaf; dokumen lama mencatat paraf di paraf_1
                  const isTuSubmitted = Boolean(sttDoc?.content_snapshot?.tu_workflow?.submitted_at);

                  return (
                    <div
                      key={item.id}
                      onClick={() => setSelectedId(item.id)}
                      className={clsx(
                        'relative rounded-xl border bg-surface p-4 transition-all cursor-pointer',
                        isSelected
                          ? 'border-brand-700 ring-1 ring-brand-700 shadow-sm'
                          : 'border-line hover:border-line-strong hover:shadow-sm'
                      )}
                    >
                      {isSelected && <span aria-hidden="true" className="absolute left-0 top-4 bottom-4 w-1 rounded-r-full bg-brand-700" />}

                      {/* Card Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-[11px] font-mono text-ink-muted">
                            <span className="font-semibold text-brand-800">{item.registration_no}</span>
                            <span aria-hidden="true">·</span>
                            <span>{new Date(item.created_at).toLocaleDateString('id-ID')}</span>
                          </div>
                          {/* Tombol agar kartu bisa dipilih lewat keyboard; klik diteruskan ke kartu */}
                          <button
                            type="button"
                            aria-pressed={isSelected}
                            className="mt-1 block max-w-full text-left text-[15px] font-bold leading-snug text-ink line-clamp-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                          >
                            {item.title}
                          </button>
                          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted min-w-0">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">
                              {item.publisher?.legal_name || 'Penerbit'} · {item.service_type?.name || 'Tashih Standar'}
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
                          <div className="mt-2 pt-2 border-t border-line flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-1 text-[11px] font-mono text-ink-muted">
                            {sttDoc && <span className="truncate">STT: <span className="text-brand-800">{sttDoc.document_no}</span></span>}
                            {archiveCode && <span className="truncate text-civic-success">Arsip: {archiveCode}</span>}
                          </div>
                        )}
                      </div>

                      {/* Card Action Buttons */}
                      <div className="mt-3 flex flex-wrap items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                        {item.status === 'READY_FOR_STT' && !sttDoc && (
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
                        {sttDoc && !isTuSubmitted && sttDoc.status !== 'ISSUED' && (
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
                            onClick={() => setSelectedId(item.id)}
                            className={clsx(CARD_BUTTON, 'text-brand-fg hover:bg-brand-50')}
                          >
                            {canRecordArchive ? <MapPin className="w-3.5 h-3.5" /> : <FileText className="w-3.5 h-3.5" />}
                            {canRecordArchive ? 'Catat Arsip' : 'Lihat Detail'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Detailed Workspace */}
        <div className="lg:col-span-7 space-y-6">
          {loadingDetail ? (
            <div className="bg-surface rounded-2xl shadow-sm border border-line p-12 flex justify-center">
              <TashihLoader text="Menyiapkan berkas dan lembar arsip dokumentator..." />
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
                Pilih salah satu pengajuan dari daftar di sebelah kiri untuk memeriksa berkas dan mengisi arsip dokumentasi.
              </p>
            </div>
          ) : (
            <>
              {/* Registration Header Banner */}
              <div className="bg-surface rounded-xl shadow-sm border border-line p-5">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-line pb-4">
                  <div>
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
                        {detail.service_type?.name || 'Layanan Tashih'}
                      </span>
                    </div>
                  </div>
                  <div>
                    <StatusBadge status={detail.registration.status} size="md" />
                  </div>
                </div>

                {/* Archive Status Notification */}
                {detail.documentation_archive?.storage_location ? (
                  <div className="mt-4 p-3.5 bg-civic-successSoft border border-civic-successLine rounded-lg flex items-start gap-3 text-civic-success text-sm">
                    <CheckCircle2 className="w-5 h-5 text-civic-success shrink-0 mt-0.5" />
                    <div>
                      <div className="font-semibold text-civic-success">
                        Naskah Master & Eksemplar Telah Diarsipkan
                      </div>
                      <div className="text-xs text-civic-success mt-1">
                        Kode Berkas: <strong>{detail.documentation_archive.storage_location.archive_code}</strong> | Lokasi: <strong>{detail.documentation_archive.storage_location.cabinet} / {detail.documentation_archive.storage_location.shelf}</strong>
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
                        Pastikan berkas master dan deposit 5 eksemplar telah diterima lengkap sebelum menetapkan lokasi penyimpanan fisik.
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* SECTION 1: Kumpulan Berkas Pengajuan & Hasil Tashih */}
              <div className="bg-surface rounded-xl shadow-sm border border-line overflow-hidden">
                <div className="bg-surface-subtle/75 px-5 py-3.5 border-b border-line flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <FolderArchive className="w-4 h-4 text-brand-fg" />
                    <h3 className="font-bold text-sm text-ink">
                      Kumpulan Berkas Pengajuan & Dokumen Hasil Tashih (Berkas Siap Arsip)
                    </h3>
                  </div>
                  <span className="text-xs text-ink-muted font-medium">
                    Total Berkas: {latestManuscriptFiles(detail.manuscript_files).length + (detail.official_documents?.length || 0)}
                  </span>
                </div>

                <div className="p-5 space-y-4">
                  {/* Master Fisik Intake Info */}
                  {detail.physical_intake && (
                    <div className="p-3 bg-surface-subtle border border-line rounded-lg text-xs space-y-1">
                      <div className="font-semibold text-ink flex items-center justify-between">
                        <span>Penerimaan Master Fisik:</span>
                        <span className="font-mono text-ink-muted">{detail.physical_intake.receipt_no}</span>
                      </div>
                      <div className="text-ink-muted flex flex-wrap gap-4">
                        <span>Kondisi: <strong>{detail.physical_intake.condition || 'BAIK'}</strong></span>
                        <span>Jumlah Jilid: <strong>{detail.physical_intake.volume_count}</strong></span>
                        <span>Diterima: <strong>{new Date(detail.physical_intake.received_at).toLocaleDateString('id-ID')}</strong></span>
                      </div>
                    </div>
                  )}

                  {/* Official Documents List */}
                  <div>
                    <h4 className="text-xs font-semibold text-ink uppercase tracking-wider mb-2">
                      Dokumen Resmi & Surat Keputusan
                    </h4>
                    {detail.official_documents && detail.official_documents.length > 0 ? (
                      <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                        {detail.official_documents.map((doc) => (
                          <div key={doc.id} className="p-3 flex items-center justify-between hover:bg-surface-subtle text-xs">
                            <div className="flex items-center gap-2.5">
                              <FileText className="w-4 h-4 text-brand-fg shrink-0" />
                              <div>
                                <div className="font-medium text-ink">
                                  {formatDocumentType(doc.document_type)}
                                </div>
                                <div className="text-ink-muted font-mono text-[11px]">
                                  {doc.document_no} (v{doc.version}) • Status: {formatDocumentStatus(doc.status)}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <a
                                href={`/api/v1/official-documents/${doc.id}/pdf`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-brand-fg bg-brand-50 rounded hover:bg-brand-100 transition-colors"
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                                Lihat PDF
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-lg border border-dashed border-line">
                        Belum ada dokumen resmi yang diterbitkan untuk naskah ini.
                      </div>
                    )}
                  </div>

                  {/* Manuscript Files */}
                  <div>
                    <h4 className="text-xs font-semibold text-ink uppercase tracking-wider mb-2">
                      Berkas Naskah Digital Pemohon
                    </h4>
                    {latestManuscriptFiles(detail.manuscript_files).length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {latestManuscriptFiles(detail.manuscript_files).map((file) => (
                          <div key={file.id} className="p-2.5 border border-line rounded-lg flex items-center justify-between hover:bg-surface-subtle text-xs">
                            <div className="truncate pr-2">
                              <div className="font-medium text-ink truncate">
                                {`Berkas ${file.type}`}
                              </div>
                              <div className="text-ink-muted text-[11px]">
                                Tipe: {file.type} • {(file.file_size ? `${Math.round(file.file_size / 1024)} KB` : 'PDF')}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => fileApi.downloadPrivateFile(file.file_id, `${detail.registration_no}-${file.type}-v${file.version || 1}.pdf`)
                                .catch((err) => showToast(err.message || 'Gagal mengunduh berkas.', 'error'))}
                              className="text-ink-muted hover:text-brand-fg p-1 rounded cursor-pointer"
                              title="Unduh Berkas"
                              aria-label={`Unduh berkas ${file.type}`}
                            >
                              <Download className="w-4 h-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-lg border border-dashed border-line">
                        Tidak ada berkas digital terlampir.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* SECTION 2 & 3: Formulir Dokumentasi, Lokasi Arsip, dan Survei */}
              {!canRecordArchive ? (
                <div className="bg-surface rounded-xl shadow-sm border border-line p-5 flex items-start gap-3">
                  <Info className="w-5 h-5 text-civic-info shrink-0 mt-0.5" />
                  <div className="text-sm">
                    <div className="font-semibold text-ink">Pencatatan arsip dilakukan oleh Dokumentator</div>
                    <p className="text-ink-muted mt-0.5">
                      Formulir verifikasi deposit 5 eksemplar, lokasi arsip, dan survei mutu hanya dapat diisi akun Dokumentator atau Admin. Status arsip naskah ini tetap dapat dipantau pada ringkasan di atas.
                    </p>
                  </div>
                </div>
              ) : (
              <form onSubmit={handleSaveArchive} className="bg-surface rounded-xl shadow-sm border border-line p-5 space-y-6">
                <div className="border-b border-line pb-3 flex items-center gap-2">
                  <ClipboardList className="w-5 h-5 text-brand-fg" />
                  <h3 className="font-bold text-base text-ink">
                    Formulir Verifikasi Dokumentasi & Evaluasi Mutu
                  </h3>
                </div>

                {/* Dua Pertanyaan Wajib Dokumentator */}
                <div className="space-y-4 bg-surface-subtle p-4 rounded-xl border border-line">
                  {/* Pertanyaan 1 */}
                  <div className="space-y-2">
                    <label className="block text-sm font-semibold text-ink">
                      1. Apakah dokumentasi terhadap mushaf master ini sudah ada? <span className="text-civic-danger">*</span>
                    </label>
                    <div className="flex items-center gap-6">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
                        <input
                          type="radio"
                          name="has_master_doc"
                          checked={hasMasterDoc === true}
                          onChange={() => setHasMasterDoc(true)}
                          className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
                        />
                        <span>Ya, sudah ada</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
                        <input
                          type="radio"
                          name="has_master_doc"
                          checked={hasMasterDoc === false}
                          onChange={() => setHasMasterDoc(false)}
                          className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
                        />
                        <span>Tidak / Belum ada</span>
                      </label>
                    </div>
                  </div>

                  {/* Pertanyaan 2 */}
                  <div className="space-y-2 pt-2 border-t border-line">
                    <label className="block text-sm font-semibold text-ink">
                      2. Apakah sudah menerima 5 eksemplar dari penerbit? <span className="text-civic-danger">*</span>
                    </label>
                    <div className="flex items-center gap-6">
                      <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
                        <input
                          type="radio"
                          name="has_5_exemplars"
                          checked={has5Exemplars === true}
                          onChange={() => setHas5Exemplars(true)}
                          className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
                        />
                        <span>Ya, sudah menerima 5 eksemplar</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer text-sm text-ink">
                        <input
                          type="radio"
                          name="has_5_exemplars"
                          checked={has5Exemplars === false}
                          onChange={() => setHas5Exemplars(false)}
                          className="w-4 h-4 text-brand-fill focus:ring-brand-700/20"
                        />
                        <span>Tidak / Belum diterima</span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Lokasi Penyimpanan Arsip (Muncul HANYA jika KEDUA pertanyaan YA) */}
                {isBothYes ? (
                  <div className="p-4 bg-civic-successSoft border border-civic-successLine rounded-xl space-y-4 animate-in fade-in duration-200">
                    <div className="flex items-center gap-2 text-civic-success font-semibold text-sm">
                      <MapPin className="w-4 h-4 text-civic-success" />
                      <span>Alokasi Lokasi Tempat Penyimpanan Berkas & Deposit Mushaf Fisik</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Tempat Lemari <span className="text-civic-danger">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: Lemari A, Lemari 02"
                          value={cabinet}
                          onChange={(e) => setCabinet(e.target.value)}
                          required={isBothYes}
                          className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Nomor / Baris Rak <span className="text-civic-danger">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: Rak 3, Tingkat 1"
                          value={shelf}
                          onChange={(e) => setShelf(e.target.value)}
                          required={isBothYes}
                          className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-ink mb-1">
                          Nomor / Kode Berkas <span className="text-civic-danger">*</span>
                        </label>
                        <input
                          type="text"
                          placeholder="Misal: ARSIP-2026-M042"
                          value={archiveCode}
                          onChange={(e) => setArchiveCode(e.target.value)}
                          required={isBothYes}
                          className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        Catatan Khusus Tempat Penyimpanan (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Disimpan dalam boks arsip nomor 12 bersama mushaf master"
                        value={storageNotes}
                        onChange={(e) => setStorageNotes(e.target.value)}
                        className="w-full px-3 py-2 text-sm bg-surface border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div className="p-3.5 bg-surface-subtle border border-dashed border-line rounded-lg text-xs text-ink-muted flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-ink-muted shrink-0" />
                    <span>Formulir lemari dan rak penyimpanan arsip akan terbuka otomatis apabila kedua pertanyaan di atas dijawab <strong>"Ya"</strong>.</span>
                  </div>
                )}

                {/* Survei Mutu Mushaf Sesuai Standar Tashih.go.id */}
                <div className="space-y-4 pt-2 border-t border-line">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-brand-fg" />
                    <h4 className="font-bold text-sm text-ink">
                      Survei Mutu Mushaf Fisik (Format Resmi Tashih.go.id)
                    </h4>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* 1. Cetak Huruf & Tinta */}
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        1. Mutu Cetak Huruf & Kepekatan Tinta
                      </label>
                      <select
                        value={survey.print_quality}
                        onChange={(e) => setSurvey({ ...survey, print_quality: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* 2. Mutu Kertas */}
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        2. Mutu Kertas Mushaf (Ketebalan & Warna)
                      </label>
                      <select
                        value={survey.paper_quality}
                        onChange={(e) => setSurvey({ ...survey, paper_quality: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* 3. Mutu Jilid & Jahitan */}
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        3. Mutu Jilid & Jahitan Punggung Mushaf
                      </label>
                      <select
                        value={survey.binding_quality}
                        onChange={(e) => setSurvey({ ...survey, binding_quality: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* 4. Kejelasan Tanda Baca */}
                    <div>
                      <label className="block text-xs font-semibold text-ink mb-1">
                        4. Kejelasan Tanda Baca & Rasm Standar
                      </label>
                      <select
                        value={survey.font_clarity}
                        onChange={(e) => setSurvey({ ...survey, font_clarity: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>

                    {/* 5. Finishing Cover */}
                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-ink mb-1">
                        5. Penyelesaian Cover / Hardcover Finishing
                      </label>
                      <select
                        value={survey.cover_finishing}
                        onChange={(e) => setSurvey({ ...survey, cover_finishing: e.target.value })}
                        className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none bg-surface"
                      >
                        {QUALITY_OPTIONS.map((opt) => (
                          <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ink mb-1">
                      Catatan Evaluasi / Rekomendasi Mutu Dokumentator
                    </label>
                    <textarea
                      rows={3}
                      placeholder="Tuliskan catatan teknis hasil pemeriksaan fisik dan deposit 5 eksemplar..."
                      value={survey.notes}
                      onChange={(e) => setSurvey({ ...survey, notes: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
                    />
                  </div>
                </div>

                {/* Tombol Simpan */}
                <div className="pt-4 border-t border-line flex items-center justify-end gap-3">
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={saving}
                    className="flex items-center gap-2"
                  >
                    <Check className="w-4 h-4" />
                    {saving ? 'Menyimpan...' : 'Simpan Dokumentasi & Arsip'}
                  </Button>
                </div>
              </form>
              )}
            </>
          )}
        </div>
      </div>

      {/* Modal: Buat Draf STT (Paket B-11) */}
      {createDraftModalReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 shadow-xl border border-line">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand-950 font-bold text-sm">
                <FileCheck2 className="w-5 h-5 text-brand-700" />
                Buat Draf Surat Tanda Tashih (STT)
              </div>
              <button
                onClick={() => setCreateDraftModalReg(null)}
                className="text-ink-muted hover:text-ink p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-ink-muted">
              Naskah ini telah menyelesaikan sidang pentashihan dan dinyatakan lolos. Anda akan membuat berkas draf STT atomik dengan penomoran draf resmi yang nantinya diteruskan ke Pemaraf untuk diparaf, lalu ditandatangani Kepala LPMQ.
            </p>

            <div className="p-3 bg-canvas border border-line rounded-lg text-xs space-y-1.5">
              <div className="flex justify-between">
                <span className="text-ink-muted">Nomor Registrasi:</span>
                <strong className="font-mono text-ink">{createDraftModalReg.registration_no}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Judul Naskah:</span>
                <strong className="text-ink text-right">{createDraftModalReg.title}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Penerbit:</span>
                <strong className="text-ink">{createDraftModalReg.publisher?.legal_name}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-ink-muted">Layanan / Standar:</span>
                <strong className="text-ink">{createDraftModalReg.service_type?.name}</strong>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-line">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setCreateDraftModalReg(null)}
                disabled={saving}
              >
                Batal
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleCreateDraftStt(createDraftModalReg.id)}
                disabled={saving}
                className="font-bold"
              >
                {saving ? 'Memproses...' : 'Buat Draf STT Sekarang'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Riwayat Dokumen Lengkap (Paket B-11) */}
      {historyModalReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-xl max-w-xl w-full p-6 space-y-4 shadow-xl border border-line max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand-950 font-bold text-sm">
                <History className="w-5 h-5 text-brand-700" />
                Riwayat Dokumen Resmi & Arsip Naskah
              </div>
              <button
                onClick={() => setHistoryModalReg(null)}
                className="text-ink-muted hover:text-ink p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 bg-canvas border border-line rounded-lg text-xs space-y-1">
              <p>Nomor Registrasi: <strong className="font-mono text-ink">{historyModalReg.registration_no}</strong></p>
              <p>Judul: <strong className="text-ink">{historyModalReg.title}</strong></p>
            </div>

            <div className="overflow-y-auto space-y-2 flex-1 pr-1 text-xs">
              <h5 className="font-bold text-ink uppercase tracking-wider text-[11px]">Daftar Dokumen Resmi:</h5>
              {historyModalReg.official_documents && historyModalReg.official_documents.length > 0 ? (
                <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                  {historyModalReg.official_documents.map((doc) => (
                    <div key={doc.id} className="p-2.5 flex items-center justify-between hover:bg-canvas">
                      <div className="flex items-center gap-2">
                        <FileText className="w-4 h-4 text-brand-700 shrink-0" />
                        <div>
                          <div className="font-bold text-ink">{doc.document_no || `DOC-${doc.id.slice(0, 6)}`}</div>
                          <div className="text-[11px] text-ink-muted">
                            {formatDocumentType(doc.document_type)} · Versi {doc.version} · {formatDocumentStatus(doc.status)}
                          </div>
                        </div>
                      </div>
                      <a
                        href={`/api/v1/official-documents/${doc.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-line text-brand-800 font-semibold hover:bg-brand-50"
                      >
                        <ExternalLink className="w-3 h-3" />
                        Lihat PDF
                      </a>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-ink-muted italic p-3 bg-canvas rounded-lg">Belum ada dokumen resmi yang diterbitkan untuk naskah ini.</p>
              )}
            </div>

            <div className="flex justify-end pt-2 border-t border-line">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setHistoryModalReg(null)}
              >
                Tutup
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DokumentatorArchivePage;

