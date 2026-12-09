import React from 'react';
import { AlertTriangle, Clock, Timer } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { dateLabel } from './publisher-status';

const STATUS_STYLE = {
  IN_PROGRESS: { variant: 'info', icon: Timer },
  NEAR_DUE: { variant: 'warning', icon: Clock },
  OVERDUE: { variant: 'danger', icon: AlertTriangle },
};

/**
 * SLA sidang pentashihan untuk penerbit: batas maksimal SLA layanan pada iterasi yang berjalan
 * (Sidang Perdana / Perbaikan / Dumi), dihitung sejak Distributor menerima naskah fisik.
 * Tanggal target internal untuk pentashih tidak ditampilkan di sini.
 */
export function TashihSlaPanel({ sla }) {
  if (!sla) return null;
  const style = STATUS_STYLE[sla.status] || STATUS_STYLE.IN_PROGRESS;
  const iterasi = sla.revision_round ? ` · Iterasi #${sla.revision_round}` : '';

  return (
    <section aria-label="SLA Pentashihan" className="space-y-2 rounded-xl border border-line bg-surface-subtle p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
          SLA Pentashihan ({sla.stage_label}{iterasi})
        </span>
        <Badge variant={style.variant} icon={style.icon} data-testid="tashih-sla-badge">
          {sla.status_label}
        </Badge>
      </div>

      <p className="text-xs text-ink">{sla.summary}</p>

      <p className="flex items-start gap-1.5 text-xs text-ink-muted">
        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>
          Batas maksimal {dateLabel(sla.due_at)}
          {sla.target_working_days ? ` (${sla.target_working_days} hari kerja)` : ''}, dihitung sejak naskah fisik diterima distributor pada {dateLabel(sla.started_at)}.
        </span>
      </p>
    </section>
  );
}
