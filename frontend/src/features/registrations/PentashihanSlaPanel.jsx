import React from 'react';
import { ChevronDown, Clock, PauseCircle } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import { formatWorkMinutes, slaPercent } from '@/lib/work-minutes';
import { dateTimeLabel } from './publisher-status';

const STAGE_LABELS = { INITIAL: 'Naskah Awal', REVISION: 'Perbaikan', DUMMY: 'Dumi' };

/**
 * SLA pentashihan untuk penerbit: sama dengan SLA di panel distribusi (target HK tahap × 450 menit kerja,
 * dihitung sejak naskah diterima distributor). Saat naskah di tangan penerbit SLA dijeda.
 */
export function PentashihanSlaPanel({ sla }) {
  if (!sla?.started_at || !sla.target_minutes) return null;
  const paused = sla.sla_status === 'PAUSED';
  const stages = sla.total?.stages || [];
  const total = sla.total && stages.length > 1 ? sla.total : null;

  return (
    <section aria-label="SLA Pentashihan" className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          SLA Pentashihan · {STAGE_LABELS[sla.stage] || 'Sidang'}
        </span>
        {paused ? (
          <Badge variant="default" icon={PauseCircle} data-testid="pentashihan-sla-badge">Jeda · naskah di penerbit</Badge>
        ) : (
          <SlaPercentBadge
            data-testid="pentashihan-sla-badge"
            startAt={sla.started_at}
            endAt={sla.completed_at}
            targetMinutes={sla.target_minutes}
            holidays={sla.holidays}
            workdays={sla.workdays}
          />
        )}
      </div>

      <p className="text-xs text-ink">
        Target {formatWorkMinutes(sla.target_minutes)} · {sla.completed_at ? 'Selesai dalam' : 'Berjalan'} {formatWorkMinutes(sla.used_minutes)}
      </p>

      <dl className="grid grid-cols-1 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-2">
        <div><dt className="inline text-ink-muted">Mulai: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.started_at)}</dd></div>
        {sla.sla_due_at && (
          <div><dt className="inline text-ink-muted">Batas SLA: </dt><dd className="inline font-mono text-ink">{dateTimeLabel(sla.sla_due_at)}</dd></div>
        )}
      </dl>

      {total && (
        <details className="group border-t border-line pt-2">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xs font-semibold text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 rounded">
            <span>
              Total semua tahap · Target {formatWorkMinutes(total.target_minutes)} · Berjalan {formatWorkMinutes(total.used_minutes)} · {slaPercent(total.used_minutes, total.target_minutes).label}
            </span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ol className="mt-2 space-y-1 text-[11px]">
            {stages.map((st) => (
              <li key={st.iteration} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-surface px-2 py-1.5">
                <span className="inline-flex items-center gap-1 font-semibold text-ink">
                  <Clock className="h-3 w-3 text-ink-muted" aria-hidden="true" />
                  Iterasi {st.iteration} · {STAGE_LABELS[st.stage] || st.stage}
                </span>
                <span className="text-ink-muted">
                  Target {formatWorkMinutes(st.target_minutes)} · {st.completed_at ? 'Selesai' : 'Berjalan'} {formatWorkMinutes(st.used_minutes)} · {slaPercent(st.used_minutes, st.target_minutes).label}
                </span>
              </li>
            ))}
          </ol>
        </details>
      )}
    </section>
  );
}

export default PentashihanSlaPanel;
