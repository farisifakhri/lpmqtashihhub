import React from 'react';
import { RotateCcw, UserX, History, ChevronDown, ChevronUp } from 'lucide-react';
import { clsx } from 'clsx';
import { groupAssignmentsByPeriod } from '../distribution-view-model';

const STAGE_LABELS = {
  INITIAL: 'Pentashihan Awal',
  REVISION: 'Revisi Naskah',
  DUMMY: 'Naskah Dummy',
};

const formatDateTime = (value) => {
  if (!value) return '-';
  const d = new Date(value);
  if (isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
};

// Riwayat penugasan sidang per iterasi; iterasi terbaru di atas (urutan dari getAssignmentHistory).
export const AssignmentHistoryAccordion = ({ history, isExpanded, onToggle }) => {
  if (!history || history.length === 0) return null;

  return (
    <div className="rounded-xl border border-line bg-surface-subtle/80 p-3 sm:p-3.5 transition-all">
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between text-left cursor-pointer select-none group"
        aria-expanded={isExpanded}
      >
        <div className="flex items-center gap-2.5 font-bold text-sm text-ink">
          <History className="w-5 h-5 text-ink" />
          <span>Riwayat Penugasan</span>
          <span className="px-2 py-0.5 rounded-full bg-surface-strong text-ink-muted text-xs font-semibold">
            {history.length}
          </span>
        </div>
        {isExpanded ? (
          <ChevronUp className="w-5 h-5 text-ink-muted group-hover:text-ink transition-colors" />
        ) : (
          <ChevronDown className="w-5 h-5 text-ink-muted group-hover:text-ink transition-colors" />
        )}
      </button>

      {isExpanded && (
        <ol className="mt-3 pt-2.5 space-y-2.5 border-t border-line">
          {history.map((entry) => (
            <li key={entry.iteration} className="rounded-lg border border-line bg-white px-3 py-2.5">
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
              <div className="mt-1.5 text-xs text-ink-muted">
                {/* Pekan rotasi tim inti, sama dengan kartu Anggota Sidang */}
                <span className="font-semibold text-ink">
                  {groupAssignmentsByPeriod(entry.items).map((p) => p.label).join(', ')}
                </span>
                <span className="mx-1">•</span>
                Ditugaskan: {formatDateTime(entry.startedAt)}
                {entry.finishedAt && (
                  <>
                    <span className="mx-1">•</span>
                    Selesai: {formatDateTime(entry.finishedAt)}
                  </>
                )}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {entry.items.map((item) => (
                  <span
                    key={item.id}
                    className={clsx(
                      'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border',
                      item.status === 'REVOKED'
                        ? 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine line-through'
                        : item.status === 'COMPLETED'
                        ? 'bg-civic-successSoft text-civic-success border-civic-successLine'
                        : 'bg-surface-strong text-ink border-line'
                    )}
                    title={item.status === 'REVOKED' && item.revocation_reason ? item.revocation_reason : undefined}
                  >
                    {item.assignee?.name || 'Pentashih'}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
};
