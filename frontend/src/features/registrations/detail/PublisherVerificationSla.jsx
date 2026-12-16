import React from 'react';
import { Clock } from 'lucide-react';
import { formatWorkMinutes } from '@/lib/work-minutes';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';

// Hasil SLA telaah verifikasi dari backend (enum VerificationSlaOutcome).
const OUTCOME = {
  EARLY: { label: 'Lebih Cepat dari Target', cls: 'bg-civic-successSoft text-civic-success border-civic-successLine' },
  ON_TIME: { label: 'Tepat Waktu', cls: 'bg-civic-successSoft text-civic-success border-civic-successLine' },
  LATE: { label: 'Terlambat', cls: 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine' },
};
const RUNNING = { label: 'Sedang Berjalan', cls: 'bg-civic-infoSoft text-civic-info border-civic-infoLine' };

const formatDate = (value) => (value
  ? `${new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })} WIB`
  : '-');

/**
 * Ketepatan waktu telaah verifikasi untuk penerbit. Angka dihitung backend saat Kepala LPMQ
 * mengesahkan hasil; di sini hanya ditampilkan. Target = due_at (2 HK = 900 menit kerja sejak penugasan).
 * `sla` = verification_sla dari backend (menit kerja efektif); tanpa itu jatuh ke hitungan hari.
 */
export function PublisherVerificationSla({ assignments, sla = null }) {
  // Penugasan terbaru: yang paling akhir ditugaskan.
  const latest = (assignments || [])
    .slice()
    .sort((a, b) => new Date(b.assigned_at || 0) - new Date(a.assigned_at || 0))[0];
  if (!latest) return null;

  const outcome = OUTCOME[latest.sla_outcome] || RUNNING;
  const done = Boolean(latest.sla_outcome);

  return (
    <section className="rounded-xl border border-line bg-white p-5 space-y-3 shadow-2xs">
      <div className="flex items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <h2 className="font-bold text-ink text-sm">Ketepatan waktu telaah verifikasi</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Target penyelesaian 2 hari kerja (15 jam kerja) sejak verifikator ditugaskan
          </p>
        </div>
        {sla?.started_at && sla?.target_minutes ? (
          <SlaPercentBadge
            className="shrink-0 font-bold"
            startAt={sla.started_at}
            endAt={sla.locked ? sla.cutoff_at : null}
            targetMinutes={sla.target_minutes}
            holidays={sla.holidays}
            workdays={sla.workdays}
          />
        ) : (
          <span className={`shrink-0 rounded-lg border px-2.5 py-1 text-xs font-bold ${outcome.cls}`}>
            {outcome.label}
          </span>
        )}
      </div>

      <dl className="grid gap-3 text-xs sm:grid-cols-3">
        <div>
          <dt className="text-ink-muted">Batas waktu</dt>
          <dd className="mt-0.5 font-mono font-semibold text-ink">{formatDate(latest.due_at)}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">{done ? 'Selesai ditelaah' : 'Status'}</dt>
          <dd className="mt-0.5 font-mono font-semibold text-ink">
            {done ? formatDate(latest.completed_at) : 'Masih dalam proses'}
          </dd>
        </div>
        <div>
          <dt className="text-ink-muted">Lama telaah</dt>
          <dd className="mt-0.5 font-mono font-semibold text-ink">
            {Number.isFinite(sla?.used_minutes)
              ? `${formatWorkMinutes(sla.used_minutes)} kerja`
              : typeof latest.sla_working_days_used === 'number'
              ? `${latest.sla_working_days_used} hari kerja`
              : '-'}
          </dd>
        </div>
      </dl>

      {!done && (
        <p className="flex items-start gap-1.5 text-xs text-ink-muted pt-2 border-t border-line">
          <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Ketepatan waktu ditetapkan setelah hasil verifikasi disahkan Kepala LPMQ.</span>
        </p>
      )}
    </section>
  );
}

export default PublisherVerificationSla;
