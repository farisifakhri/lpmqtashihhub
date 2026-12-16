import React from 'react';
import { AlertTriangle, CheckCircle2, Clock, Lock, MinusCircle, Timer } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { SlaIndicator } from '@/components/ui/SlaIndicator';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import { dateTimeLabel } from './publisher-status';

// Badge status SLA verifikasi (token semantik design system lewat varian Badge).
const STATUS_STYLE = {
  ON_TIME: { variant: 'success', icon: CheckCircle2 },
  IN_PROGRESS: { variant: 'info', icon: Timer },
  NEAR_DUE: { variant: 'warning', icon: Clock },
  OVERDUE: { variant: 'danger', icon: AlertTriangle },
  NOT_STARTED: { variant: 'default', icon: Clock },
};

const STEP_STYLE = {
  DONE: { icon: CheckCircle2, className: 'text-brand-800', label: 'selesai' },
  CURRENT: { icon: Clock, className: 'text-civic-info font-semibold', label: 'sedang berjalan' },
  PENDING: { icon: null, className: 'text-ink-muted', label: 'belum' },
  SKIPPED: { icon: MinusCircle, className: 'text-ink-muted', label: 'dilewati' },
};

/**
 * Ringkasan SLA verifikasi untuk penerbit: status ketepatan waktu (terkunci saat pengesahan
 * Kepala LPMQ) dan posisi berkas sampai Serah Terima ke Distributor.
 */
export function VerificationSlaPanel({ sla, compact = false }) {
  if (!sla || sla.status === 'NOT_STARTED') return null;
  const style = STATUS_STYLE[sla.status] || STATUS_STYLE.IN_PROGRESS;
  const steps = sla.progress?.steps || [];

  return (
    <section aria-label="SLA Verifikasi" className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">SLA Verifikasi</span>
        {sla.started_at && sla.target_minutes ? (
          <SlaPercentBadge
            data-testid="verification-sla-badge"
            startAt={sla.started_at}
            endAt={sla.locked ? sla.cutoff_at : null}
            targetMinutes={sla.target_minutes}
            holidays={sla.holidays}
            workdays={sla.workdays}
          />
        ) : (
          <Badge variant={style.variant} icon={style.icon} data-testid="verification-sla-badge">
            {sla.status_label}
          </Badge>
        )}
      </div>

      <p className="text-xs text-ink">{sla.summary}</p>

      <p className="flex items-start gap-1.5 text-xs text-ink-muted">
        {sla.locked ? (
          <>
            <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Terkunci saat disahkan Kepala LPMQ ({dateTimeLabel(sla.cutoff_at)}). Waktu tunggu pembayaran PNBP dan serah terima tidak dihitung.
            </span>
          </>
        ) : (
          <>
            <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              Batas waktu {dateTimeLabel(sla.due_at)} ({sla.target_working_days} hari kerja = {sla.target_minutes ?? sla.target_working_days * 450} menit kerja). Hitungan berhenti saat disahkan Kepala LPMQ.
            </span>
          </>
        )}
      </p>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
        {sla.started_at && (
          <div><dt className="inline text-ink-muted">Mulai: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.started_at)}</dd></div>
        )}
        {sla.due_at && (
          <div><dt className="inline text-ink-muted">Batas: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.due_at)}</dd></div>
        )}
      </dl>

      {sla.due_at && (
        <div data-testid="sla-countdown">
          <SlaIndicator
            dueAt={sla.due_at}
            startAt={sla.started_at}
            completedAt={sla.locked ? sla.cutoff_at : null}
            targetMinutes={sla.target_minutes}
            outcome={sla.outcome}
            holidays={sla.holidays}
            workdays={sla.workdays}
            targetDuration={`${sla.target_working_days} hari kerja`}
          />
        </div>
      )}

      {sla.progress?.current_label && (
        <p className="text-xs text-ink">
          <span className="font-semibold">Posisi berkas:</span> {sla.progress.current_label}
        </p>
      )}

      {!compact && steps.length > 0 && (
        <ol className="flex flex-wrap gap-x-3 gap-y-1 border-t border-line pt-2 text-[11px]" aria-label="Progres pasca-verifikasi">
          {steps.map((step) => {
            const s = STEP_STYLE[step.state] || STEP_STYLE.PENDING;
            const Icon = s.icon;
            return (
              <li key={step.key} className={`inline-flex items-center gap-1 ${s.className}`}>
                {Icon ? <Icon className="h-3 w-3 shrink-0" aria-hidden="true" /> : <span className="h-2.5 w-2.5 shrink-0 rounded-full border border-line-strong" aria-hidden="true" />}
                <span>{step.label}</span>
                {step.at && <span className="font-mono text-ink-muted">· {dateTimeLabel(step.at)}</span>}
                <span className="sr-only">({s.label})</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
