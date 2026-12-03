import React from 'react';
import { Clock } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';

/**
 * Peringatan sebelum logout otomatis karena sesi didiamkan.
 * Tidak bisa ditutup dengan Escape atau klik di luar: pengguna harus memilih
 * memperpanjang sesi atau keluar, agar peringatan tidak terlewat tanpa sengaja.
 */
export const SessionTimeoutDialog = ({ secondsLeft, onStay, onLogout }) => (
  <Modal
    isOpen={secondsLeft !== null && secondsLeft > 0}
    onClose={onStay}
    size="sm"
    showCloseButton={false}
    closeOnOverlayClick={false}
    closeOnEscape={false}
    title="Sesi Akan Berakhir"
  >
    <div className="space-y-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-civic-warningSoft text-civic-warning">
          <Clock className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <p className="text-sm text-ink">
            Anda tidak beraktivitas beberapa saat. Sesi akan berakhir dalam{' '}
            <strong className="font-mono text-ink" aria-live="polite">{secondsLeft}</strong> detik.
          </p>
          <p className="text-xs text-ink-muted">
            Pilih <strong>Tetap Masuk</strong> untuk melanjutkan. Isian yang belum disimpan akan hilang bila sesi berakhir.
          </p>
        </div>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" onClick={onLogout}>Keluar Sekarang</Button>
        <Button type="button" variant="primary" size="sm" onClick={onStay}>Tetap Masuk</Button>
      </div>
    </div>
  </Modal>
);

export default SessionTimeoutDialog;
