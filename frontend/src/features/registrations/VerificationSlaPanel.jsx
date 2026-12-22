import React from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, Clock, Lock, MinusCircle, Timer } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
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

      <p className="text-xs leading-5 text-ink">{sla.summary}</p>

      {/* Teks dalam <p> blok (min-w-0) agar baris yang membungkus selalu menambah tinggi. */}
      <div className="flex items-start gap-1.5 text-xs leading-5 text-ink-muted">
        {sla.locked
          ? <Lock className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          : <Clock className="mt-[3px] h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
        <p className="min-w-0 flex-1 break-words">
          {sla.locked
            ? `Terkunci saat disahkan Kepala LPMQ (${dateTimeLabel(sla.cutoff_at)}). Waktu tunggu pembayaran PNBP dan serah terima tidak dihitung.`
            : `${sla.target_working_days} hari kerja (${sla.target_minutes ?? sla.target_working_days * 450} menit kerja), tanpa akhir pekan, libur nasional, dan cuti bersama. Hitungan berhenti saat disahkan Kepala LPMQ.`}
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-1 text-xs leading-5 sm:grid-cols-2">
        {sla.started_at && (
          <div className="min-w-0"><dt className="inline text-ink-muted">Mulai: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.started_at)}</dd></div>
        )}
        {sla.due_at && (
          <div className="min-w-0"><dt className="inline text-ink-muted">Batas: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.due_at)}</dd></div>
        )}
      </dl>

      {sla.progress?.current_label && (
        <p className="text-xs leading-5 text-ink">
          <span className="font-semibold">Posisi berkas:</span> {sla.progress.current_label}
        </p>
      )}

      {!compact && steps.length > 0 && (
        <details className="group border-t border-line pt-2">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 rounded text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
            <span>
              Riwayat proses · {steps.filter((step) => step.state === 'DONE').length}/{steps.length} selesai
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="mt-2 space-y-0 text-[11px]" aria-label="Progres pasca-verifikasi">
            {steps.map((step, index) => {
              const s = STEP_STYLE[step.state] || STEP_STYLE.PENDING;
              const Icon = s.icon;
              const last = index === steps.length - 1;
              return (
                <li key={step.key} className="relative flex gap-2 pb-2 last:pb-0">
                  {!last && <span className="absolute left-[5.5px] top-3.5 h-full w-px bg-line" aria-hidden="true" />}
                  {Icon
                    ? <Icon className={`relative mt-0.5 h-3 w-3 shrink-0 bg-surface-subtle ${s.className}`} aria-hidden="true" />
                    : <span className="relative mt-0.5 h-3 w-3 shrink-0 rounded-full border border-line-strong bg-surface-subtle" aria-hidden="true" />}
                  <div className="flex flex-1 flex-wrap items-baseline justify-between gap-x-2">
                    <span className={s.className}>{step.label}</span>
                    {step.at && <span className="font-mono text-ink-muted">{dateTimeLabel(step.at)}</span>}
                  </div>
                  <span className="sr-only">({s.label})</span>
                </li>
              );
            })}
          </ol>
        </details>
      )}
    </section>
  );
}
