import React, { useEffect, useState } from 'react';
import { Clock, AlertTriangle, CheckCircle2, Zap } from 'lucide-react';
import { clsx } from 'clsx';
import { MINUTES_PER_WORKDAY, formatWorkMinutes, isWorkingNow, jakartaDay, makeCalendar, workMinutesBetween } from '@/lib/work-minutes';

// Jam berjalan per detik selama SLA aktif agar hitung mundur menit kerja terlihat hidup.
function useNow(active) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [active]);
  return now;
}

const BADGE = {
  normal: 'bg-brand-50 text-brand-900 border-brand-100',
  warning: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine font-bold',
  overdue: 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine font-bold',
  early: 'bg-civic-successSoft text-civic-success border-civic-successLine font-bold',
  ontime: 'bg-civic-successSoft text-civic-success border-civic-successLine font-bold',
};
const BAR = { normal: 'bg-brand-700', warning: 'bg-civic-warning', overdue: 'bg-civic-danger', early: 'bg-civic-success', ontime: 'bg-civic-success' };
const ICON = { normal: Clock, warning: Clock, overdue: AlertTriangle, early: Zap, ontime: CheckCircle2 };

/**
 * Indikator SLA dalam menit kerja efektif (Sen–Kam 07.30–16.00, Jumat 07.30–16.30, istirahat tidak dihitung).
 * Berjalan: hitung mundur langsung per detik, berhenti di luar jam kerja/hari libur.
 * Selesai (completedAt): Lebih Cepat / Tepat Waktu / Terlambat beserta selisih menit kerjanya.
 */
export const SlaIndicator = ({
  dueAt,
  startAt,
  completedAt,
  targetMinutes,
  outcome,
  holidays,
  workdays,
  targetDuration = '2 hari kerja',
  className,
  showProgress = true,
  isPaused = false,
}) => {
  const running = Boolean(dueAt) && !completedAt && !isPaused;
  const now = useNow(running);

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

  const due = dueAt ? new Date(dueAt).getTime() : NaN;
  if (!Number.isFinite(due)) return null;

  const calendar = makeCalendar(holidays, workdays);
  const target = targetMinutes ?? (startAt ? workMinutesBetween(startAt, due, calendar) : MINUTES_PER_WORKDAY * 2);

  let state;
  let label;
  let used;
  let ticking = false;
  if (completedAt) {
    const end = new Date(completedAt).getTime();
    const late = end > due ? workMinutesBetween(due, end, calendar) : 0;
    const surplus = end <= due ? workMinutesBetween(end, due, calendar) : 0;
    const result = outcome || (late > 0 ? 'LATE' : jakartaDay(end) < jakartaDay(due) ? 'EARLY' : 'ON_TIME');
    used = Math.max(0, target - surplus + late);
    if (result === 'LATE') {
      state = 'overdue';
      const ratio = Math.min(1, target / Math.max(1, used));
      label = `Terlambat ${formatWorkMinutes(late)} kerja · Nilai SLA ${(ratio * 100).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;
    } else if (result === 'EARLY') {
      state = 'early';
      label = `Lebih Cepat ${formatWorkMinutes(surplus)} kerja (selesai dalam ${formatWorkMinutes(used)})`;
    } else {
      state = 'ontime';
      label = surplus >= 1 ? `Tepat Waktu · sisa ${formatWorkMinutes(surplus)} kerja` : 'Tepat Waktu';
    }
  } else {
    const remaining = now <= due ? workMinutesBetween(now, due, calendar) : -workMinutesBetween(due, now, calendar);
    used = target - remaining;
    ticking = isWorkingNow(now, calendar);
    if (now > due) {
      state = 'overdue';
      label = `Terlambat ${formatWorkMinutes(-remaining, true)} kerja (SLA ${targetDuration} terlewati)`;
    } else if (remaining <= MINUTES_PER_WORKDAY) {
      state = 'warning';
      label = `Mendekati batas: sisa ${formatWorkMinutes(remaining, true)} kerja`;
    } else {
      state = 'normal';
      label = `Sisa ${formatWorkMinutes(remaining, true)} kerja`;
    }
  }

  const Icon = ICON[state];
  const usedPercent = target > 0 ? Math.max(0, Math.min(100, Math.round((used / target) * 100))) : 0;

  return (
    <div className={clsx('space-y-1.5', className)} aria-label={`SLA: ${label}`} data-sla-state={state}>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={clsx(
            'inline-flex flex-wrap items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold border shadow-2xs max-w-full leading-snug tabular-nums',
            BADGE[state]
          )}
        >
          <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </span>
        {running && (
          <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
            <span
              className={clsx('w-2 h-2 rounded-full', ticking ? 'bg-civic-success animate-pulse motion-reduce:animate-none' : 'bg-line-strong')}
              aria-hidden="true"
            />
            {ticking ? 'jam SLA berjalan' : 'jeda · di luar jam kerja'}
          </span>
        )}
      </div>

      {showProgress && (
        <div
          role="progressbar"
          aria-label="Menit kerja terpakai dari target SLA"
          aria-valuenow={usedPercent}
          aria-valuemin="0"
          aria-valuemax="100"
          className="h-1.5 w-full bg-surface-subtle rounded-full overflow-hidden border border-line"
        >
          <div
            className={clsx('h-full transition-all duration-700 ease-out motion-reduce:transition-none', BAR[state])}
            style={{ width: `${usedPercent}%` }}
          />
        </div>
      )}
    </div>
  );
};

export default SlaIndicator;
