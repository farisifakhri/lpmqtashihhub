import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileCheck,
  Award,
  XCircle,
  ChevronDown,
} from 'lucide-react';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { publisherAction, dateLabel } from './publisher-status';
import { SlaBreakdown } from '@/components/ui/SlaBreakdown';
import { SlaIndicator } from '@/components/ui/SlaIndicator';
import { VerificationSlaPanel } from './VerificationSlaPanel';
import { PentashihanSlaPanel } from './PentashihanSlaPanel';
import { registrationNoLabel } from '@/lib/registration-number';
import { layananLabel } from '@/lib/glossary';

// Tahap yang dihitung SLA verifikasi (2 HK sejak verifikator ditugaskan).
const VERIFICATION_SLA_STATUSES = ['VERIFICATION_ASSIGNED', 'IN_VERIFICATION', 'WAITING_VERIFICATION_APPROVAL'];

// Tahap 3 (pentashihan) dimulai setelah verifikasi lolos: pembayaran PNBP, serah terima naskah, lalu sidang.
const TASHIH_PHASE_TEXT = {
  AWAITING_PAYMENT: 'Menunggu Bayar',
  PAYMENT_VERIFICATION: 'Validasi Bayar',
  WAITING_DISTRIBUTOR_RECEIPT: 'Serah Terima Naskah',
  PHYSICAL_HANDOVER_CORRECTION_REQUIRED: 'Serah Terima Naskah',
  WAITING_DISTRIBUTION: 'Menunggu Sidang',
  TASHIH_IN_PROGRESS: 'Sidang Tashih',
};
const TASHIH_PHASE_STATUSES = Object.keys(TASHIH_PHASE_TEXT);
const STT_DONE_STATUSES = ['STT_ISSUED', 'DOCUMENTATION', 'DOCUMENTATION_IN_PROGRESS', 'COMPLETED'];

// Revisi dari sidang tashih (naskah dikembalikan ke penerbit), bukan revisi berkas verifikasi.
export function isTashihRevision(registration) {
  if (registration.status !== 'REVISION_REQUIRED') return false;
  if (registration.revision_source === 'TASHIH_REVISION') return true;
  if (registration.revision_source === 'PHYSICAL_MASTER' || registration.physical_master_intake?.status === 'RETURNED') return false;
  return Array.isArray(registration.assignments) && registration.assignments.length > 0;
}

export function PublisherRegistrationCard({ registration }) {
  const action = publisherAction(registration);
  const status = registration.status;
  const isRejected = status === 'REJECTED';

  if (status === 'DRAFT') {
    return (
      <article className="rounded-2xl border border-line bg-surface p-5 shadow-2xs flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs font-bold text-brand-900 bg-brand-50 border border-brand-200/80 px-2.5 py-0.5 rounded-lg">
              {registrationNoLabel(registration)}
            </span>
            <StatusBadge registration={registration} status="DRAFT" />
          </div>
          <div>
            <h3 className="font-bold text-ink text-base line-clamp-2">
              <Link to={`/publisher/registrations/${registration.id}`}>{registration.title}</Link>
            </h3>
            <p className="text-xs text-ink-muted mt-1">{registration.foreign_metadata?.nama_mushaf || layananLabel(registration, 'Permohonan Tanda Tashih')}</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-3">
          <span className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Calendar className="h-3.5 w-3.5" />
            Diperbarui {dateLabel(registration.updated_at || registration.created_at)}
          </span>
          <Link to={`/publisher/new-registration?draftId=${registration.id}`} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-900 font-bold text-xs border border-brand-200 transition-colors">
            Lanjutkan Draft <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </article>
    );
  }

  // Pelacak 4 tahap: Permohonan -> Verifikasi Fisik -> Pentashihan Naskah -> STT.
  const tashihRevision = isTashihRevision(registration);
  const verificationRevision = status === 'REVISION_REQUIRED' && !tashihRevision;

  // Tahap 1: Permohonan
  const isPhase1Done = status !== 'DRAFT';

  // Tahap 2: Verifikasi & penerimaan naskah fisik
  const isPhase2Done = [...TASHIH_PHASE_STATUSES, ...STT_DONE_STATUSES, 'READY_FOR_STT'].includes(status) || tashihRevision;
  const isPhase2Active = [
    'READY_FOR_VERIFICATION',
    'VERIFICATION_ASSIGNED',
    'IN_VERIFICATION',
    'WAITING_VERIFICATION_APPROVAL',
    'VERIFICATION_APPROVED',
  ].includes(status) || verificationRevision;

  // Tahap 3: Proses pentashihan naskah; berganti nama selama naskah dikembalikan ke penerbit
  const isPhase3Done = ['READY_FOR_STT', ...STT_DONE_STATUSES].includes(status);
  const isPhase3Active = TASHIH_PHASE_STATUSES.includes(status) || tashihRevision;
  const phase3Title = tashihRevision ? '3. Pengembalian Naskah' : '3. Proses Pentashihan Naskah';
  const phase3Text = isRejected
    ? 'Tidak dilanjutkan'
    : isPhase3Done
    ? 'Selesai'
    : tashihRevision
    ? 'Perlu Perbaikan'
    : TASHIH_PHASE_TEXT[status] || 'Belum Aktif';

  // Tahap 4: STT
  const isPhase4Done = STT_DONE_STATUSES.includes(status);
  const isPhase4Active = status === 'READY_FOR_STT';

  const verificationDueAt = registration.verification_assignments?.[0]?.due_at;
  // Data SLA dari server (terkunci saat TTD Kepala LPMQ) diutamakan; indikator lama hanya cadangan.
  const verificationSla = registration.verification_sla && registration.verification_sla.status !== 'NOT_STARTED'
    ? registration.verification_sla
    : null;
  const showPentashihanSla = Boolean(registration.sla?.started_at)
    && (['WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS', 'READY_FOR_STT', ...STT_DONE_STATUSES].includes(status) || tashihRevision);
  const showVerificationSla = !verificationSla && (status === 'REVISION_REQUIRED' || (VERIFICATION_SLA_STATUSES.includes(status) && verificationDueAt));

  // SLA terkunci + pelacak 4 tahap: dilipat saat STT terbit.
  const renderProgress = () => (
    <>
      {verificationSla && <VerificationSlaPanel sla={verificationSla} />}

      {/* SLA pentashihan mulai saat naskah diterima distributor (sama dengan panel distribusi). */}
      {showPentashihanSla && <PentashihanSlaPanel sla={registration.sla} />}

      {/* Pelacak 4 tahap */}
      <div className="pt-2 border-t border-line/60">
        <ol aria-label="Tahap permohonan" className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 sm:gap-2 text-xs">
          {/* Tahap 1 */}
          <li className={`p-2 rounded-lg border flex flex-col justify-between ${
            isPhase1Done
              ? 'bg-brand-50/70 border-brand-200 text-brand-900'
              : 'bg-surface-subtle border-line text-ink-muted'
          }`}>
            <div className="flex items-start justify-between gap-1">
              <span className="font-bold">1. Permohonan Terdaftar</span>
              {isPhase1Done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
              ) : (
                <Clock className="w-3.5 h-3.5 text-ink-muted shrink-0" />
              )}
            </div>
            <span className="text-xs text-ink-muted mt-0.5 truncate">
              {isPhase1Done ? 'Terdaftar' : 'Draf'}
            </span>
          </li>

          {/* Tahap 2 */}
          <li className={`p-2 rounded-lg border flex flex-col justify-between ${
            isRejected
              ? 'bg-civic-dangerSoft/70 border-civic-dangerLine text-civic-danger font-semibold'
              : isPhase2Done
              ? 'bg-brand-50/70 border-brand-200 text-brand-900'
              : isPhase2Active
              ? 'bg-civic-warningSoft/70 border-civic-warningLine text-civic-warning font-semibold'
              : 'bg-surface-subtle border-line text-ink-muted'
          }`}>
            <div className="flex items-start justify-between gap-1">
              <span className="font-bold">2. Verifikasi Fisik</span>
              {isRejected ? (
                <XCircle className="w-3.5 h-3.5 text-civic-danger shrink-0" />
              ) : isPhase2Done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
              ) : isPhase2Active ? (
                <Clock className="w-3.5 h-3.5 text-civic-warning shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-line shrink-0" />
              )}
            </div>
            <span className="text-xs mt-0.5 truncate">
              {isRejected
                ? 'Ditolak'
                : isPhase2Done
                ? 'Lolos'
                : verificationRevision
                ? 'Perlu Revisi'
                : registration.physical_master_intake?.status === 'RECEIVED'
                ? 'Pemeriksaan'
                : 'Menunggu Fisik'}
            </span>
          </li>

          {/* Tahap 3 */}
          <li className={`p-2 rounded-lg border flex flex-col justify-between ${
            isPhase3Done
              ? 'bg-brand-50/70 border-brand-200 text-brand-900'
              : tashihRevision
              ? 'bg-civic-warningSoft/70 border-civic-warningLine text-civic-warning font-semibold'
              : isPhase3Active
              ? 'bg-civic-infoSoft/70 border-civic-infoLine text-civic-info font-semibold'
              : 'bg-surface-subtle border-line text-ink-muted'
          }`}>
            <div className="flex items-start justify-between gap-1">
              <span className="font-bold">{phase3Title}</span>
              {isPhase3Done ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
              ) : tashihRevision ? (
                <AlertCircle className="w-3.5 h-3.5 text-civic-warning shrink-0" />
              ) : isPhase3Active ? (
                <FileCheck className="w-3.5 h-3.5 text-civic-info shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-line shrink-0" />
              )}
            </div>
            <span className="text-xs mt-0.5 truncate">{phase3Text}</span>
          </li>

          {/* Tahap 4 */}
          <li className={`p-2 rounded-lg border flex flex-col justify-between ${
            isPhase4Done
              ? 'bg-brand-50/70 border-brand-200 text-brand-900'
              : isPhase4Active
              ? 'bg-civic-infoSoft/70 border-civic-infoLine text-civic-info font-semibold'
              : 'bg-surface-subtle border-line text-ink-muted'
          }`}>
            <div className="flex items-start justify-between gap-1">
              <span className="font-bold">4. STT</span>
              {isPhase4Done ? (
                <Award className="w-3.5 h-3.5 text-brand-700 shrink-0" />
              ) : isPhase4Active ? (
                <Clock className="w-3.5 h-3.5 text-civic-info shrink-0" />
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-line shrink-0" />
              )}
            </div>
            <span className="text-xs mt-0.5 truncate">
              {isPhase4Done ? 'Terbit' : isPhase4Active ? 'Penerbitan STT' : 'Belum Aktif'}
            </span>
          </li>
        </ol>
      </div>
    </>
  );

  return (
    <article className="rounded-2xl border border-line bg-surface p-5 shadow-2xs hover:border-brand-700/40 hover:shadow-xs transition-all flex flex-col justify-between space-y-4">
      {/* Top Header: Reg No & Status Badge */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs font-bold text-brand-900 bg-brand-50 border border-brand-200/80 px-2.5 py-0.5 rounded-lg">
            {registrationNoLabel(registration)}
          </span>
          <StatusBadge registration={registration} status={registration.status} />
        </div>

        {/* Title & Service */}
        <div>
          <h3 className="font-bold text-ink text-base line-clamp-2 hover:text-brand-800 transition-colors">
            <Link to={`/publisher/registrations/${registration.id}`}>
              {registration.title}
            </Link>
          </h3>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <span className="text-xs font-medium text-ink-muted">
              {layananLabel(registration, 'Reguler')}
            </span>
            {registration.foreign_metadata?.nama_mushaf && (
              <span className="text-xs text-ink-muted bg-surface-subtle border border-line px-2 py-0.2 rounded-md">
                {registration.foreign_metadata.nama_mushaf}
              </span>
            )}
            {isPhase2Active && !showVerificationSla && !verificationSla && (
              <SlaBreakdown
                snapshot={registration.fee_sla_snapshot}
                status={registration.status}
                compact
              />
            )}
          </div>
        </div>

        {showVerificationSla && (
          <div className="space-y-1">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-ink-muted">SLA Verifikasi</span>
            <SlaIndicator
              dueAt={verificationDueAt}
              targetDuration="2 hari kerja"
              showProgress={false}
              isPaused={status === 'REVISION_REQUIRED'}
            />
          </div>
        )}
      </div>

      {isPhase4Done ? (
        // STT sudah terbit: rincian SLA & tahap dilipat agar daftar ringkas.
        <details className="group border-t border-line/60 pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded-lg text-xs font-semibold text-ink hover:text-brand-800 focus-visible:outline-2 focus-visible:outline-brand-700 [&::-webkit-details-marker]:hidden">
            Rincian SLA & tahap
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <div className="mt-3 space-y-4">{renderProgress()}</div>
        </details>
      ) : renderProgress()}

      {/* Footer: Date & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/60 pt-3">
        <span className="flex items-center gap-1.5 text-xs text-ink-muted">
          <Calendar className="h-3.5 w-3.5" />
          Diajukan {dateLabel(registration.created_at)}
        </span>

        <div className="flex items-center gap-2">
          {action && (
            <Link
              to={action.path}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-900 font-bold text-xs border border-brand-200 transition-colors"
            >
              {action.label}
            </Link>
          )}

          <Link
            to={`/publisher/registrations/${registration.id}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-ink hover:text-brand-800 transition-colors py-1 px-2"
          >
            <span>Detail & progres</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>
    </article>
  );
}

