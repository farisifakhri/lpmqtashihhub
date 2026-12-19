import React, { useState } from 'react';
import { Truck, CheckCircle2, PackageCheck } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/toast';
import { documentationApi } from '@/api/documentation.api';
import { courierLabel } from '@/lib/couriers';
import { formatDate } from '@/features/intake/intake-parts';

const today = () => new Date().toISOString().slice(0, 10);

// Kartu penerimaan 5 eksemplar hasil cetak: info kiriman penerbit + konfirmasi terima oleh Dokumentator tim inti.
export const ExemplarReceiptCard = ({ registrationId, printingReports = [], printingSummary = {}, canReceive, onReceived }) => {
  const [receivedDate, setReceivedDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const shipment = printingReports.find((r) => r.exemplar_sent) || null; // laporan diurutkan terbaru dulu
  const receipt = printingSummary.exemplar_receipt;

  const submit = async (e) => {
    e.preventDefault();
    if (!receivedDate) {
      showToast('Tanggal terima 5 eksemplar wajib diisi.', 'error');
      return;
    }
    setSaving(true);
    try {
      await documentationApi.receiveExemplars(registrationId, { received_date: receivedDate, notes: notes.trim() || null });
      showToast('Penerimaan 5 eksemplar berhasil dicatat.', 'success');
      await onReceived?.();
    } catch (err) {
      showToast(err.message || 'Gagal mencatat penerimaan 5 eksemplar.', 'error');
    } finally {
      setSaving(false);
    }
  };

  if (printingSummary.exemplar_received_by_lpmq) {
    return (
      <div role="status" className="mt-4 p-3.5 bg-civic-successSoft border border-civic-successLine rounded-lg flex items-start gap-3 text-sm text-civic-success">
        <CheckCircle2 className="w-5 h-5 shrink-0 mt-0.5" />
        <div>
          <div className="font-semibold">5 Eksemplar Hasil Cetak Telah Diterima</div>
          {receipt && (
            <div className="text-xs mt-0.5">
              Diterima {formatDate(receipt.received_date)} oleh {receipt.received_by?.name || 'Dokumentator'}
              {receipt.tracking_no && receipt.tracking_no !== '-' ? ` · Resi ${receipt.tracking_no}` : ''}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <section aria-label="Penerimaan 5 eksemplar" className="mt-4 rounded-lg border border-line p-3.5 space-y-3 text-sm">
      <div className="flex items-start gap-3">
        <Truck className="w-5 h-5 text-civic-info shrink-0 mt-0.5" />
        <div className="min-w-0">
          <div className="font-semibold text-ink">Penerimaan 5 Eksemplar Hasil Cetak</div>
          {shipment ? (
            <div className="text-xs text-ink-muted mt-0.5 space-y-0.5">
              <p>Dilaporkan dikirim penerbit (Cetakan Ke-{shipment.batch_no}).</p>
              <p>
                {courierLabel(shipment.exemplar_courier)}
                {shipment.exemplar_tracking_no && shipment.exemplar_tracking_no !== '-' && <> · Resi <span className="font-mono">{shipment.exemplar_tracking_no}</span></>}
                {shipment.exemplar_dispatch_date && <> · Dikirim {formatDate(shipment.exemplar_dispatch_date)}</>}
              </p>
            </div>
          ) : (
            <p className="text-xs text-ink-muted mt-0.5">
              Penerbit belum melaporkan pengiriman. Bila paket sudah tiba di LPMQ, penerimaan tetap dapat dicatat.
            </p>
          )}
        </div>
      </div>

      {canReceive && (
        <form onSubmit={submit} className="grid grid-cols-1 sm:grid-cols-[10rem_1fr_auto] gap-2 items-end">
          <div>
            <label htmlFor="exemplar-received-date" className="block text-xs font-semibold text-ink mb-1">Tanggal Terima *</label>
            <input
              id="exemplar-received-date"
              type="date"
              required
              value={receivedDate}
              onChange={(e) => setReceivedDate(e.target.value)}
              className="w-full h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface"
            />
          </div>
          <div>
            <label htmlFor="exemplar-received-notes" className="block text-xs font-semibold text-ink mb-1">Catatan (opsional)</label>
            <input
              id="exemplar-received-notes"
              type="text"
              maxLength={1000}
              placeholder="Kondisi paket, jumlah, dsb."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface"
            />
          </div>
          <Button type="submit" size="sm" disabled={saving} className="h-9 text-xs">
            <PackageCheck className="w-3.5 h-3.5" />
            {saving ? 'Menyimpan…' : 'Terima 5 Eksemplar'}
          </Button>
        </form>
      )}
    </section>
  );
};
