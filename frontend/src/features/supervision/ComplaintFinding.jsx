import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supervisionApi } from '@/api/supervision.api';
import { Button } from '@/components/ui/Button';
import { confirmAction } from '@/components/ui/confirm';
import { formatVerse } from '@/lib/surah';
import { FindingForm } from './FindingForm';
import { emptyMushaf } from './MushafFields';
import { FINDING_STATUS } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { Loaded, Status } from './parts';

/** Jadikan aduan kesalahan cetak sebagai temuan pengawasan, atau gabungkan ke temuan yang sudah ada. */
export function ComplaintFinding({ complaint, onChanged }) {
  const state = useLoad(() => supervisionApi.complaintContext(complaint.id), complaint.id);
  const [creating, setCreating] = useState(false);
  const { busy, run } = useAction();
  const done = async (fn, message) => {
    if (!(await run(fn, message))) return;
    setCreating(false);
    state.reload();
    onChanged();
  };
  const merge = async item => {
    if (!(await confirmAction({ title: `Gabungkan ke ${item.finding_no}?`, message: 'Aduan hanya dapat ditautkan ke satu temuan dan tautannya tidak dapat diubah.', confirmLabel: 'Gabungkan' }))) return;
    done(() => supervisionApi.mergeComplaint(complaint.id, item.id), 'Aduan digabungkan ke temuan.');
  };
  return (
    <Loaded state={state}>
      {({ linked, stt, similar_findings: similar, similar_complaints: others }) => {
        if (linked) return <p className="flex flex-wrap items-center gap-2 text-sm"><Link to={`/internal/temuan/${linked.id}`} className="font-semibold text-brand-fg hover:underline">{linked.finding_no}</Link><Status map={FINDING_STATUS} value={linked.status} /></p>;
        if (!['MENUNGGU_TINDAK_LANJUT', 'DALAM_PROSES'].includes(complaint.status)) return <p className="text-sm text-ink-muted">Aduan ini tidak dalam tahap tindak lanjut.</p>;
        return (
          <div className="space-y-4">
            {others > 0 && <p className="text-sm text-ink">Ada {others} aduan lain untuk mushaf dan penerbit yang sama.</p>}
            {similar.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-ink">Temuan terbuka yang mirip</p>
                <ul className="divide-y divide-line">{similar.map(item => (
                  <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span><Link to={`/internal/temuan/${item.id}`} className="font-semibold text-brand-fg hover:underline">{item.finding_no}</Link><span className="block text-xs text-ink-muted">{[item.mushaf.title, item.error_type, formatVerse(item.surah, item.ayah)].filter(Boolean).join(', ')}</span></span>
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => merge(item)}>Gabungkan</Button>
                  </li>
                ))}</ul>
              </div>
            )}
            {creating ? (
              <FindingForm busy={busy} onCancel={() => setCreating(false)}
                evidenceHint="Foto JPEG halaman salah dari aduan disalin otomatis tanpa data lokasi. PNG atau PDF perlu diunggah ulang."
                initialMushaf={{ ...emptyMushaf, title: stt?.title || complaint.mushaf_name || '', publisher_name: stt?.publisher_name || complaint.publisher_name || '', stt_number: complaint.tashih_number || '', ...(stt && { stt }) }}
                onSubmit={data => done(() => supervisionApi.convertComplaint(complaint.id, data), 'Temuan dibuat dari aduan.')} />
            ) : <Button variant="outline" size="sm" onClick={() => setCreating(true)}>Jadikan Temuan Baru</Button>}
          </div>
        );
      }}
    </Loaded>
  );
}
