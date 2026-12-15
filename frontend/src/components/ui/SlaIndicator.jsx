import React from 'react';
import { Clock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { clsx } from 'clsx';

function formatDurationWithMinutes(absMs) {
  if (absMs < 60_000) return '< 1 menit';

  const totalMinutes = Math.floor(absMs / 60_000);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days >= 1) {
    if (hours === 0 && minutes === 0) return `${days} hari`;
    return `${days} hari ${hours} jam ${minutes} menit`;
  }

  if (hours >= 1) {
    return `${hours} jam ${minutes} menit`;
  }

  return `${minutes} menit`;
}

export const SlaIndicator = ({
  dueAt,
  remainingMs,
  targetDuration = '2 hari kerja',
  dayType = 'HARI_KERJA', // 'HARI_KERJA' | 'HARI_KALENDER'
  className,
  showProgress = true,
  totalTargetHours = 48,
  isPaused = false,
  pauseReason = 'Di luar hitungan SLA internal',
}) => {
  if (isPaused) {
    return (
      <div className={clsx('space-y-1', className)} aria-label="SLA: Jeda (Di luar hitungan SLA)">
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold bg-civic-warningSoft text-civic-warning border border-civic-warningLine shadow-2xs">
          <span className="w-2 h-2 rounded-full bg-civic-warning animate-pulse" aria-hidden="true" />
          <span>Jeda SLA · Menunggu Penerbit</span>
        </span>
      </div>
    );
  }

  let diffMs;
  if (typeof remainingMs === 'number' && Number.isFinite(remainingMs)) {
    diffMs = remainingMs;
  } else {
    if (!dueAt) return null;
    const dueTime = new Date(dueAt).getTime();
    if (!Number.isFinite(dueTime)) return null;
    diffMs = dueTime - Date.now();
  }

  const isOverdue = diffMs < 0;
  const hoursRemaining = Math.max(0, Math.floor(diffMs / 3_600_000));

  const totalTargetMs = totalTargetHours * 3_600_000;
  const remainingPercent = Math.max(0, Math.min(100, Math.round((diffMs / totalTargetMs) * 100)));

  const dayTypeLabel = dayType === 'HARI_KALENDER' ? 'hari kalender' : 'hari kerja';

  let statusType = 'normal';
  let labelText = '';

  if (isOverdue) {
    statusType = 'overdue';
    const overdueText = formatDurationWithMinutes(-diffMs);
    labelText = `Terlambat ${overdueText} (SLA ${targetDuration} terlewati)`;
  } else if (hoursRemaining < 12) {
    statusType = 'warning';
    const remainingText = formatDurationWithMinutes(diffMs);
    labelText = `Mendekati batas: Sisa ${remainingText} (${dayTypeLabel})`;
  } else {
    statusType = 'normal';
    const remainingText = formatDurationWithMinutes(diffMs);
    labelText = `Sisa ${remainingText} (${dayTypeLabel})`;
  }

  const badgeStyles = {
    normal: 'bg-brand-50 text-brand-900 border-brand-100',
    warning: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine font-bold',
    overdue: 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine font-bold',
  };

  const barStyles = {
    normal: 'bg-brand-700',
    warning: 'bg-civic-warning',
    overdue: 'bg-civic-danger',
  };

  return (
    <div className={clsx('space-y-1.5', className)} aria-label={`SLA: ${labelText}`}>
      <div className="flex items-center gap-2">
        <span
          className={clsx(
            'inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs max-w-full leading-snug',
            badgeStyles[statusType]
          )}
        >
          {isOverdue ? (
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-civic-danger" aria-hidden="true" />
          ) : (
            <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{labelText}</span>
        </span>
      </div>

      {showProgress && !isOverdue && (
        <div
          role="progressbar"
          aria-valuenow={remainingPercent}
          aria-valuemin="0"
          aria-valuemax="100"
          className="h-1.5 w-full bg-surface-subtle rounded-full overflow-hidden border border-line"
        >
          <div
            className={clsx('h-full transition-all duration-300', barStyles[statusType])}
            style={{ width: `${remainingPercent}%` }}
          />
        </div>
      )}
    </div>
  );
};

export default SlaIndicator;

