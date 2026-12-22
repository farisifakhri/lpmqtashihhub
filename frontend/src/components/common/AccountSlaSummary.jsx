import React from 'react';
import { SlaIndicator } from '@/components/ui/SlaIndicator';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import { formatWorkMinutes, slaPercent } from '@/lib/work-minutes';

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
      {!sla.paused && (
        <SlaPercentBadge
          className="mt-1.5 font-bold"
          startAt={sla.started_at}
          endAt={sla.completed_at}
          targetMinutes={sla.target_minutes}
          holidays={sla.holidays}
          workdays={sla.workdays}
        />
      )}
      {total?.rounds > 1 && (
        <p className="mt-1 text-[11px] text-ink-muted">
          Total {total.rounds} putaran: Target {formatWorkMinutes(total.target_minutes)} · Berjalan {formatWorkMinutes(total.used_minutes)} ·{' '}
          {slaPercent(total.used_minutes, total.target_minutes).label}
        </p>
      )}
    </div>
  );
}
