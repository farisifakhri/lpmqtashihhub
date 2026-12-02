import React, { useState } from 'react';
import { AlertCircle, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { tashihApi } from '@/api/tashih.api';

const MIN_REASON = 10;

/**
 * D1-14: Pemaraf ditunjuk / Kepala LPMQ yang tidak setuju mengembalikan keputusan sidang ke distributor beserta alasannya.
 * Dipakai di dialog reviu keputusan dan antrean paraf.
 */
export const ReturnDistributionForm = ({ registrationId, onCancel, onReturned }) => {
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const length = reason.trim().length;

  // Form ini bisa berada di dalam <form> lain (dialog reviu), jadi dikirim lewat tombol, bukan submit bersarang.
  const handleReturn = async () => {
    if (length < MIN_REASON) return;
    setSubmitting(true);
    setError(null);
    try {
      await tashihApi.returnDistribution(registrationId, reason.trim());
      onReturned?.();
    } catch (err) {
      setError(err.message || 'Gagal mengembalikan keputusan ke distributor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-2">
      <label htmlFor={`return-reason-${registrationId}`} className="block text-xs font-bold text-ink">
        Alasan pengembalian ke distributor <span className="text-civic-danger">*</span>
      </label>
      <textarea
        id={`return-reason-${registrationId}`}
        rows={3}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        disabled={submitting}
        placeholder="Contoh: Catatan keputusan belum memuat temuan pentashih pada juz 5, mohon dilengkapi."
        className="w-full rounded-xl border border-line bg-white p-3 text-xs focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-700/20"
      />
      <div className="flex justify-between text-xs text-ink-muted">
        <span>Minimal {MIN_REASON} karakter. Distributor menerima alasan ini dan dapat memutuskan ulang.</span>
        <span>{length} karakter</span>
      </div>
      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-2.5 text-xs text-civic-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> <span>{error}</span>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onCancel} disabled={submitting}>Batal</Button>
        <Button type="button" variant="danger" size="sm" onClick={handleReturn} disabled={submitting || length < MIN_REASON}
          icon={<Undo2 className="h-3.5 w-3.5" />}>
          {submitting ? 'Mengembalikan...' : 'Kembalikan ke Distributor'}
        </Button>
      </div>
    </div>
  );
};

export default ReturnDistributionForm;
