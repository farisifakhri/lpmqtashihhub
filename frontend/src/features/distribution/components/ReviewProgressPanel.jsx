import React, { useMemo, useState } from 'react';
import { formatWorkMinutes, slaPercent } from '@/lib/work-minutes';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import {
  ShieldCheck,
  RefreshCw,
  BookOpen,
  CheckCircle2,
  Clock,
  Check,
  AlertTriangle,
  UserX,
  UserPlus,
  Users,
  ChevronRight,
  ChevronDown,
  FileText,
  RotateCcw,
  User,
  Calendar,
  X,
  Search,
  PenTool,
  Send,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Button } from '@/components/ui/Button';
import { getAssignmentHistory, getReviewProgress, groupAssignmentsByPeriod, sortByNewestAssignment } from '../distribution-view-model';
import { showToast } from '@/components/ui/toast';
import { formatJuzCoverage } from '@/features/tashih/utils/formatJuzCoverage';
import { documentationApi } from '@/api/documentation.api';
import { PemarafSubmitDialog } from '@/components/common/PemarafPicker';
import { SttDraftDialog } from '@/features/internal/components/SttDraftDialog';
import { layananLabel } from '@/lib/glossary';

const formatDueDate = (dateString) => {
  if (!dateString) return '-';
  try {
    const d = new Date(dateString);
    if (isNaN(d.getTime())) return '-';
    return d.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return '-';
  }
};

const renderSlaBadge = (slaStatus, slaStatusLabel) => {
  switch (slaStatus) {
    case 'WARNING':
      return (
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-civic-warningSoft text-civic-warning border border-civic-warningLine shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-civic-warning inline-block shrink-0" />
          {slaStatusLabel || 'Mendekati Tenggat'}
        </span>
      );
    case 'OVERDUE':
      return (
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-civic-danger inline-block shrink-0" />
          {slaStatusLabel || 'Terlambat'}
        </span>
      );
    case 'PAUSED':
      return (
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-surface-subtle text-ink-muted border border-line shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-ink-muted inline-block shrink-0" />
          {slaStatusLabel || 'Jeda SLA'}
        </span>
      );
    case 'ON_TIME':
    default:
      return (
        <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-civic-successSoft text-civic-success border border-civic-successLine shrink-0">
          <span className="w-2.5 h-2.5 rounded-full bg-civic-success inline-block shrink-0" />
          {slaStatusLabel || 'Tepat Waktu'}
        </span>
      );
  }
};

const STAGE_LABELS = {
  INITIAL: 'Pentashihan Awal',
  REVISION: 'Revisi Naskah',
  DUMMY: 'Naskah Dummy',
};

const formatShortDate = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
};

// Status satu pentashih: warna, ikon, dan label yang tampil di barisnya.
const memberState = (a) => {
  const rev = a.reviews?.[0];
  if (a.status === 'REVOKED') return { key: 'revoked', label: 'Dicabut', icon: X };
  if (a.status === 'COMPLETED' && rev) {
    return rev.result === 'PASSED'
      ? { key: 'passed', label: 'Selesai', icon: CheckCircle2 }
      : { key: 'revision', label: 'Perlu Perbaikan', icon: AlertTriangle };
  }
  return { key: 'running', label: 'Belum Selesai', icon: Clock };
};
const MEMBER_STYLE = {
  passed: { row: 'border-civic-successLine bg-civic-successSoft/40', icon: 'text-civic-success', pill: 'bg-civic-successSoft text-civic-success' },
  revision: { row: 'border-civic-warningLine bg-civic-warningSoft/40', icon: 'text-civic-warning', pill: 'bg-civic-warningSoft text-civic-warning' },
  running: { row: 'border-line bg-white', icon: 'text-ink-muted', pill: 'bg-surface-strong text-ink-muted' },
  revoked: { row: 'border-civic-dangerLine bg-civic-dangerSoft/30', icon: 'text-civic-danger', pill: 'bg-civic-dangerSoft text-civic-danger' },
};

// Baris satu pentashih: nama, cakupan juz, dan status; Cabut hanya untuk iterasi yang sedang berjalan.
const renderMemberRow = (a, reg, onRevokePentashih, canRevokeThis) => {
  const state = memberState(a);
  const style = MEMBER_STYLE[state.key];
  const Icon = state.icon;
  const juz = formatJuzCoverage({ juzItems: a.juz_items, juzFrom: a.juz_from, juzTo: a.juz_to });
  return (
    <li key={a.id} className={clsx('flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2', style.row)}>
      <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-ink">
        <Icon className={clsx('h-4 w-4 shrink-0', style.icon)} aria-hidden="true" />
        <span className="truncate">{a.assignee?.name || 'Pentashih'}</span>
      </span>
      <span className="inline-flex items-center gap-2">
        <span className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold', style.pill)}>
          {juz ? `${juz} · ` : ''}{state.label}
        </span>
        {canRevokeThis && state.key === 'running' && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onRevokePentashih(a, reg);
            }}
            title={`Cabut penugasan ${a.assignee?.name || 'pentashih'}`}
            aria-label={`Cabut penugasan ${a.assignee?.name || 'pentashih'}`}
            className="inline-flex items-center gap-0.5 rounded-full border border-civic-dangerLine bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-civic-danger hover:bg-civic-dangerSoft focus:outline-none focus-visible:ring-2 focus-visible:ring-civic-danger transition-colors"
          >
            <UserX className="w-3 h-3" aria-hidden="true" />
            Cabut
          </button>
        )}
      </span>
    </li>
  );
};

// Anggota sidang per iterasi (terbaru di atas), dikelompokkan per pekan rotasi. Tiap pekan berupa kartu
// yang dapat dibuka/ditutup untuk melihat pentashihnya; pekan pada iterasi berjalan terbuka sejak awal.
const renderAnggotaSidang = (reg, onRevokePentashih, onAddMember) => {
  const history = getAssignmentHistory(reg);
  if (history.length === 0) return null;
  const currentIteration = history[0].iteration;

  return (
    <div className="rounded-xl border border-line bg-surface-subtle/80 p-3 sm:p-3.5 transition-all">
      <div className="flex items-center gap-2.5 font-bold text-sm text-ink">
        <Users className="w-5 h-5 text-ink" />
        <span>Anggota Sidang</span>
        <span className="px-2 py-0.5 rounded-full bg-surface-strong text-ink-muted text-xs font-semibold">
          {history.length} iterasi
        </span>
      </div>

      <ol className="mt-3 pt-2.5 space-y-2.5 border-t border-line">
        {history.map((entry) => {
          const periods = groupAssignmentsByPeriod(entry.items);
          const isCurrent = entry.iteration === currentIteration;
          return (
            <li
              key={entry.iteration}
              aria-label={`Iterasi #${entry.iteration}`}
              className="rounded-lg border border-line bg-white px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg text-xs font-semibold bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                    <RotateCcw className="w-3 h-3 text-civic-info" />
                    Iterasi #{entry.iteration}
                  </span>
                  <span className="text-xs font-semibold text-ink">
                    {STAGE_LABELS[entry.stage] || entry.stage || 'Penugasan'}
                  </span>
                  <span className="text-xs text-ink-muted">
                    {entry.completedMembers}/{entry.totalMembers} pentashih selesai
                  </span>
                  {entry.revokedMembers > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-civic-danger">
                      <UserX className="w-3 h-3" aria-hidden="true" />
                      {entry.revokedMembers} dicabut
                    </span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-1 text-xs text-ink-muted">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  Ditugaskan: {formatShortDate(entry.startedAt)}
                  {entry.finishedAt && entry.completedMembers === entry.totalMembers && (
                    <>
                      <span className="mx-1">•</span>
                      Selesai: {formatShortDate(entry.finishedAt)}
                    </>
                  )}
                </div>
              </div>

              <div className="mt-2.5 grid gap-2.5 md:grid-cols-2">
                {periods.map((period) => {
                  const active = period.assignments.filter((a) => a.status !== 'REVOKED');
                  const allDone = active.length > 0 && active.every((a) => a.status === 'COMPLETED' && a.reviews?.[0]);
                  return (
                    <details
                      key={period.key}
                      open={isCurrent}
                      className="group rounded-lg border border-line bg-surface-subtle/60"
                    >
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded-lg [&::-webkit-details-marker]:hidden">
                        <span className="inline-flex items-center gap-2 text-sm font-bold text-ink">
                          <Calendar className="h-4 w-4 text-ink-muted" aria-hidden="true" />
                          {period.label}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className={clsx('rounded-full px-2.5 py-0.5 text-xs font-semibold', allDone ? 'bg-civic-successSoft text-civic-success' : 'bg-civic-warningSoft text-civic-warning')}>
                            {period.assignments.length} Penugasan{allDone ? ' • Selesai' : ''}
                          </span>
                          <ChevronDown className="h-4 w-4 text-ink-muted transition-transform group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                        </span>
                      </summary>
                      <ul className="space-y-2 px-3 pb-3">
                        {period.assignments.map((a) => renderMemberRow(a, reg, onRevokePentashih, Boolean(onRevokePentashih) && isCurrent))}
                      </ul>
                    </details>
                  );
                })}
              </div>
            </li>
          );
        })}
      </ol>

      {/* Distributor bisa lupa memasukkan seorang pentashih; anggota baru masuk ke sidang yang sedang berjalan. */}
      {onAddMember && (
        <button
          type="button"
          onClick={() => onAddMember(reg)}
          title="Tambahkan pentashih ke sidang yang sedang berjalan"
          className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-brand-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-brand-800 hover:border-brand-700 hover:bg-brand-50 transition-colors cursor-pointer"
        >
          <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
          Tambah Anggota
        </button>
      )}
    </div>
  );
};

const renderCardFooter = (reg) => {
  const distributorName =
    reg.assigned_distributor?.name ||
    reg.distributor?.name ||
    reg.core_distributor?.name ||
    'Belum ditentukan';

  const distributorRole =
    reg.assigned_distributor?.role_label ||
    reg.distributor?.role_label ||
    'Distributor';

  const sla = reg.sla || {};
  const elapsedDays = sla.elapsed_working_days ?? reg.elapsed_working_days ?? 0;
  const targetDays = sla.target_working_days ?? reg.target_working_days ?? (reg.fee_sla_snapshot?.working_days || 5);
  // Batas SLA = mulai tahap + HK × 450 menit kerja (sama dengan badge SLA), bukan tenggat pilihan distributor.
  const dueAt = sla.sla_due_at || sla.due_at || reg.due_at || reg.tashih_due_at;
  const hasMinutes = Number.isFinite(sla.used_minutes) && Number.isFinite(sla.target_minutes);
  const formattedDueDate = formatDueDate(dueAt);
  const slaStatus = sla.sla_status || reg.sla_status || 'ON_TIME';
  const slaStatusLabel = sla.sla_status_label || reg.sla_status_label || (
    slaStatus === 'OVERDUE' ? 'Terlambat' :
    slaStatus === 'WARNING' ? 'Mendekati Tenggat' :
    slaStatus === 'PAUSED' ? 'Jeda SLA' : 'Tepat Waktu'
  );

  return (
    <div className="border-t border-line pt-4 mt-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
      <div className="flex flex-col sm:flex-row sm:items-center gap-6 sm:gap-8">
        {/* Distributor Column */}
        <div>
          <div className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
            <User className="w-3.5 h-3.5 text-ink-muted" />
            <span>Distributor</span>
          </div>
          <div className="flex items-center gap-3 mt-1.5">
            <div className="w-9 h-9 rounded-full bg-surface-strong flex items-center justify-center text-ink-muted shrink-0">
              <User className="w-5 h-5 text-ink-muted" />
            </div>
            <div>
              <div className="text-sm font-bold text-ink leading-tight">
                {distributorName}
              </div>
              <div className="text-xs text-ink-muted font-normal leading-tight mt-0.5">
                {distributorRole}
              </div>
            </div>
          </div>
        </div>

        {/* SLA Column */}
        <div className="sm:border-l sm:border-line sm:pl-8">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
            <Clock className="w-3.5 h-3.5 text-ink-muted" />
            <span>SLA</span>
          </div>
          <div className="flex items-center gap-2 mt-1.5">
            <Calendar className="w-4 h-4 text-ink-muted shrink-0" />
            <span className="text-xs sm:text-sm font-medium text-ink">
              {hasMinutes
                ? `Target ${formatWorkMinutes(sla.target_minutes)} · Berjalan ${formatWorkMinutes(sla.used_minutes)}`
                : `${elapsedDays} dari ${targetDays} hari`}
              <span className="text-ink-muted mx-1">•</span> Batas SLA: {formattedDueDate}
            </span>
          </div>
          {sla.total && (
            <p className="mt-1 text-[11px] text-ink-muted" data-testid="sla-total-pentashihan">
              SLA total pentashihan ({sla.total.stages.length} tahap): Target {formatWorkMinutes(sla.total.target_minutes)} · Berjalan {formatWorkMinutes(sla.total.used_minutes)} · {slaPercent(sla.total.used_minutes, sla.total.target_minutes).label}
            </p>
          )}
        </div>
      </div>

      {/* SLA Status Badge */}
      <div className="md:ml-auto">
        {slaStatus !== 'PAUSED' && sla.started_at && sla.target_minutes ? (
          <SlaPercentBadge
            className="px-3.5 py-1.5 font-bold"
            startAt={sla.started_at}
            endAt={sla.completed_at}
            targetMinutes={sla.target_minutes}
            holidays={sla.holidays}
            workdays={sla.workdays}
          />
        ) : renderSlaBadge(slaStatus, slaStatusLabel)}
      </div>
    </div>
  );
};

export const ReviewProgressPanel = ({
  distLoading,
  waitingDistRegistrations = [],
  inProgressRegistrations = [],
  fetchDistributionData,
  setReviewDialogRegId,
  onRevokePentashih,
  canAssign = () => false,
  canRevoke = () => false,
  canAddMember = () => false,
  onAddMember,
  onStartAssignment,
  // Distributor tim inti boleh menyusun draf STT begitu keputusan "dumi lolos" dikirim ke Pemaraf.
  canDraftStt = () => false,
}) => {
  const [sttDraftReg, setSttDraftReg] = useState(null);
  const [sttSubmitTarget, setSttSubmitTarget] = useState(null);
  const [sttSaving, setSttSaving] = useState(false);

  const runStt = async (action, success, after) => {
    setSttSaving(true);
    try {
      await action();
      showToast(success, 'success');
      after();
      await fetchDistributionData?.();
    } catch (err) {
      showToast(err.message || 'Gagal memproses draf STT.', 'error');
    } finally {
      setSttSaving(false);
    }
  };
  const [searchQuery, setSearchQuery] = useState('');

  const normalizedSearch = searchQuery.trim().replace(/\s+/g, ' ').toLocaleLowerCase('id-ID');
  const [filteredWaitingRegistrations, filteredInProgressRegistrations] = useMemo(() => {
    const filterRegistrations = (registrations) => registrations.filter((reg) => {
      if (!normalizedSearch) return true;
      const { currentAssignments } = getReviewProgress(reg);
      const searchableValues = [
        reg.registration_no,
        reg.title,
        reg.publisher?.legal_name,
        reg.publisher?.brand_name,
        reg.service_type?.name,
        reg.fee_sla_snapshot?.service_name,
        reg.fee_sla_snapshot?.layanan_display,
        ...(reg.manuscripts || []).map((item) => item.title),
        ...(reg.physical_handovers || []).map((handover) => handover.receipt_no),
        ...(reg.official_documents || []).map((doc) => doc.document_no),
        ...currentAssignments.flatMap((assignment) => [
          assignment.assignee?.name,
          assignment.assignee?.nip,
          assignment.assignee?.email,
          assignment.team?.name,
        ]),
      ];
      return searchableValues.some((value) =>
        String(value || '').toLocaleLowerCase('id-ID').includes(normalizedSearch)
      );
    });

    return [
      sortByNewestAssignment(filterRegistrations(waitingDistRegistrations)),
      sortByNewestAssignment(filterRegistrations(inProgressRegistrations)),
    ];
  }, [waitingDistRegistrations, inProgressRegistrations, normalizedSearch]);

  const totalRegistrations = waitingDistRegistrations.length + inProgressRegistrations.length;
  const visibleRegistrations = filteredWaitingRegistrations.length + filteredInProgressRegistrations.length;

  return (
    <div className="bg-white rounded-2xl border border-line/90 shadow-xs overflow-hidden">
      {sttDraftReg && (
        <SttDraftDialog
          registration={sttDraftReg}
          saving={sttSaving}
          onClose={() => setSttDraftReg(null)}
          onSubmit={(rows) => runStt(
            () => documentationApi.createOfficialDocument(sttDraftReg.id, { document_type: 'SURAT_TANDA_TASHIH', stt_volumes: rows }),
            'Draf Surat Tanda Tashih (STT) berhasil dibuat.',
            () => setSttDraftReg(null),
          )}
        />
      )}
      <PemarafSubmitDialog
        isOpen={Boolean(sttSubmitTarget)}
        onClose={() => setSttSubmitTarget(null)}
        onConfirm={(ids) => runStt(
          () => documentationApi.submitToTu(sttSubmitTarget.id, ids.length ? { pemaraf_ids: ids } : {}),
          'Draf STT diajukan. Pemaraf & Kepala LPMQ dapat memproses kartu sidang dan kartu STT sekaligus.',
          () => setSttSubmitTarget(null),
        )}
        title="Ajukan Draf STT ke Pemaraf"
        description="Tunjuk Pemaraf untuk draf STT ini (boleh sama dengan Pemaraf keputusan sidang). Di antrean, keputusan sidang dan STT tampil sebagai dua kartu terpisah yang bisa diparaf lalu disahkan Kepala LPMQ sekaligus."
        objectName={sttSubmitTarget?.label}
        loading={sttSaving}
      />
      <div className="p-5 sm:p-6 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-brand-700" />
            Penugasan dan Review Hasil Pentashihan
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Mulai penugasan naskah yang siap, pantau progres telaah anggota sidang, lalu reviu hasil pentashihan untuk penetapan STT atau revisi naskah.
          </p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari distribusi sidang pentashih"
              placeholder="Cari nomor, BAST, STT, judul, penerbit, atau pentashih..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian sidang"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDistributionData}
            disabled={distLoading}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${distLoading ? 'animate-spin' : ''}`} />}
          >
            Segarkan
          </Button>
        </div>
      </div>

      {distLoading ? (
        <div className="py-16 text-center text-ink-muted">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" />
          <p className="text-xs font-semibold">Memuat progres sidang pentashihan...</p>
        </div>
      ) : totalRegistrations === 0 ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <BookOpen className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-ink">Tidak ada naskah yang menunggu penugasan maupun sidang aktif</p>
          <p className="text-xs text-ink-muted mt-1">
            Naskah yang siap ditugaskan dan sidang yang sedang berjalan akan tampil di sini.
          </p>
        </div>
      ) : visibleRegistrations === 0 ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <Search className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-ink">Tidak ada sidang yang cocok dengan pencarian</p>
          <p className="text-xs text-ink-muted mt-1">Coba kata kunci nomor registrasi, judul, penerbit, atau nama pentashih lainnya.</p>
        </div>
      ) : (
        <div className="p-4 sm:p-6 space-y-4 bg-canvas">
          {filteredWaitingRegistrations.map((reg) => {
            const publisherName = reg.publisher?.legal_name || reg.publisher?.brand_name || 'Penerbit';
            const serviceTypeName = layananLabel(reg, "Mushaf Al-Qur'an");

            return (
              <div
                key={`assign-${reg.id}`}
                className="bg-white rounded-2xl border border-line p-5 sm:p-6 shadow-xs hover:border-line-strong transition-all space-y-4"
              >
                {/* Top Row: Badges & Action Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Reg No Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-brand-50 text-brand-900 border border-brand-200">
                      <FileText className="w-3.5 h-3.5 text-brand-700" />
                      {reg.registration_no}
                    </span>

                    {/* Status Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                      <Clock className="w-3.5 h-3.5 text-civic-info" />
                      Menunggu Penugasan
                    </span>
                  </div>

                  {/* Action Button */}
                  <div className="flex items-center justify-end gap-2 shrink-0">
                    {canAssign(reg) ? (
                      <button
                        type="button"
                        onClick={() => onStartAssignment(reg)}
                        className="px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold bg-brand-700 hover:bg-brand-800 text-white inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                      >
                        <Users className="w-4 h-4" />
                        <span>Mulai Penugasan</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted font-medium bg-surface-subtle px-3 py-1.5 rounded-lg border border-line">
                        <Clock className="w-3.5 h-3.5" />
                        {/* Naskah tim inti ditugaskan oleh distributor timnya, selain itu oleh Admin. */}
                        {reg.core_team_number
                          ? `Menunggu penugasan oleh Distributor ${reg.core_distributor?.name || reg.assigned_distributor?.name || reg.distributor?.name || `Tim ${reg.core_team_number}`}`
                          : 'Menunggu penetapan oleh Admin'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Title & Subtitle */}
                <div>
                  <h4 className="text-xl font-bold text-ink tracking-tight leading-snug">
                    {reg.title}
                  </h4>
                  <p className="text-sm text-ink-muted mt-1 font-normal">
                    <span className="font-semibold text-ink">{publisherName}</span>
                    {' • '}
                    <span>{serviceTypeName}</span>
                  </p>
                </div>

                {/* Anggota Sidang per iterasi & pekan (if any) */}
                {renderAnggotaSidang(reg, canRevoke(reg) ? onRevokePentashih : null)}

                {/* Footer: Distributor & SLA */}
                {renderCardFooter(reg)}
              </div>
            );
          })}

          {filteredInProgressRegistrations.map((reg) => {
            const { iteration: maxIter, currentAssignments, totalMembers, completedMembers, hasRevoked, isReadyToReview } = getReviewProgress(reg);
            const waitingParaf = Boolean(reg.distribution_paraf_pending);
            // Paraf lengkap: keputusan tinggal menunggu pengesahan Kepala LPMQ.
            const awaitingHead = waitingParaf && Boolean(reg.distribution_paraf_awaiting_head);
            const earlyStt = waitingParaf && reg.distribution_paraf_result === 'PASSED'
              && currentAssignments[0]?.stage === 'DUMMY' && canDraftStt(reg);
            const sttDoc = earlyStt ? reg.official_documents?.find((d) => d.document_type === 'SURAT_TANDA_TASHIH') : null;
            const sttSubmitted = Boolean(sttDoc?.content_snapshot?.tu_workflow?.submitted_at);
            const publisherName = reg.publisher?.legal_name || reg.publisher?.brand_name || 'Penerbit';
            const serviceTypeName = layananLabel(reg, "Mushaf Al-Qur'an");

            return (
              <div
                key={reg.id}
                className="bg-white rounded-2xl border border-line p-5 sm:p-6 shadow-xs hover:border-line-strong transition-all space-y-4"
              >
                {/* Top Row: Badges & Action Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Reg No Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-mono font-bold bg-brand-50 text-brand-900 border border-brand-200">
                      <FileText className="w-3.5 h-3.5 text-brand-700" />
                      {reg.registration_no}
                    </span>

                    {/* Iteration Badge */}
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                      <RotateCcw className="w-3.5 h-3.5 text-civic-info" />
                      Iterasi #{maxIter}
                    </span>

                    {/* Status Badge */}
                    {waitingParaf ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-infoSoft text-civic-info border border-civic-infoLine">
                        <Clock className="w-3.5 h-3.5 text-civic-info" />
                        {awaitingHead ? 'Paraf Sidang Tashih Lengkap · Menunggu Pengesahan Kepala LPMQ' : 'Paraf Sidang Tashih · Menunggu Pemaraf'}
                      </span>
                    ) : isReadyToReview ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-civic-successSoft text-civic-success border border-civic-successLine">
                        <CheckCircle2 className="w-3.5 h-3.5 text-civic-success" />
                        Seluruh Pentashih Selesai ({completedMembers}/{totalMembers})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-warningSoft text-civic-warning border border-civic-warningLine">
                        <Clock className="w-3.5 h-3.5 text-civic-warning" />
                        Sidang Berjalan: {completedMembers} dari {totalMembers} Selesai
                      </span>
                    )}

                    {hasRevoked && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">
                        <UserX className="w-3.5 h-3.5 text-civic-danger" />
                        Penugasan Dicabut
                      </span>
                    )}
                  </div>

                  {/* Action Button */}
                  <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                    {earlyStt && !sttDoc && (
                      <Button size="sm" variant="primary" onClick={() => setSttDraftReg(reg)} icon={<PenTool className="w-3.5 h-3.5" />}>
                        Buat Draf STT
                      </Button>
                    )}
                    {earlyStt && sttDoc?.status === 'DRAFT' && !sttSubmitted && (
                      <Button size="sm" variant="primary" onClick={() => setSttSubmitTarget({ id: sttDoc.id, label: reg.registration_no || reg.title })} icon={<Send className="w-3.5 h-3.5" />}>
                        Ajukan Draf STT ke Pemaraf
                      </Button>
                    )}
                    {earlyStt && sttSubmitted && (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-civic-successSoft text-civic-success border border-civic-successLine">
                        <Check className="w-3.5 h-3.5" />
                        Draf STT di Pemaraf · diparaf bersama keputusan sidang
                      </span>
                    )}
                    {waitingParaf ? (
                      <button
                        type="button"
                        onClick={() => setReviewDialogRegId(reg.id)}
                        className="px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold bg-white hover:bg-surface-subtle text-ink border border-line-strong inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer"
                      >
                        <Clock className="w-4 h-4 text-ink-muted" />
                        <span>{awaitingHead ? 'Menunggu Pengesahan · Lihat Keputusan Sidang' : 'Paraf Sidang Tashih · Lihat Keputusan'}</span>
                        <ChevronRight className="w-4 h-4 text-ink-muted" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setReviewDialogRegId(reg.id)}
                        className={clsx(
                          'px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer',
                          isReadyToReview
                            ? 'bg-brand-700 hover:bg-brand-800 text-white'
                            : 'bg-ink hover:bg-ink/90 text-white'
                        )}
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{isReadyToReview ? 'Reviu Hasil Sidang (Langkah 3)' : 'Lihat Hasil Anggota'}</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Title & Subtitle */}
                <div>
                  <h4 className="text-xl font-bold text-ink tracking-tight leading-snug">
                    {reg.title}
                  </h4>
                  <p className="text-sm text-ink-muted mt-1 font-normal">
                    <span className="font-semibold text-ink">{publisherName}</span>
                    {' • '}
                    <span>{serviceTypeName}</span>
                  </p>
                </div>

                {/* Anggota Sidang per iterasi & pekan */}
                {renderAnggotaSidang(
                  reg,
                  canRevoke(reg) ? onRevokePentashih : null,
                  canAddMember(reg) && onAddMember ? onAddMember : null
                )}

                {/* Footer: Distributor & SLA */}
                {renderCardFooter(reg)}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
