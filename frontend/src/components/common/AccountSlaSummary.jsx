import React from 'react';
import { SlaIndicator } from '@/components/ui/SlaIndicator';
import { formatWorkMinutes } from '@/lib/work-minutes';

/**
 * SLA verifikasi akun penerbit: indikator putaran pemeriksaan berjalan/terakhir (2 HK = 900 menit kerja)
 * plus total seluruh putaran bila ada perbaikan. Jeda saat berkas di penerbit tidak dihitung.
 */
export function AccountSlaSummary({ sla, className, showProgress = true }) {
  if (!sla) return null;
  const total = sla.total;
  return (
    <div className={className} data-testid="account-sla-summary">
      {sla.round > 1 && (
        <p className="mb-1 text-[11px] font-semibold text-ink-muted">Pemeriksaan putaran ke-{sla.round}</p>
      )}
      <SlaIndicator
        dueAt={sla.due_at}
        startAt={sla.started_at}
        completedAt={sla.paused ? null : sla.completed_at}
        targetMinutes={sla.target_minutes}
        outcome={sla.outcome}
        holidays={sla.holidays}
        workdays={sla.workdays}
        isPaused={sla.paused}
        showProgress={showProgress}
      />
      {total?.rounds > 1 && (
        <p className="mt-1 text-[11px] text-ink-muted">
          Total {total.rounds} putaran: {formatWorkMinutes(total.used_minutes)} dari {formatWorkMinutes(total.target_minutes)} kerja ·{' '}
          {(total.sla_ratio * 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}% · {total.status_label}
        </p>
      )}
    </div>
  );
}
