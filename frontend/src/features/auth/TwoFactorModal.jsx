import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { authApi } from '@/api/auth.api';

const INPUT = 'w-full px-3 py-2 text-sm bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink';

export const TwoFactorModal = ({ isOpen, onClose }) => {
  const [enabled, setEnabled] = useState(null); // null = status belum terbaca
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const run = async (action) => {
    setError('');
    setLoading(true);
    try {
      await action();
    } catch (err) {
      setError(err.message || 'Permintaan gagal. Silakan coba lagi.');
    } finally {
      setLoading(false);
    }
  };

  const clear = () => {
    setSetup(null);
    setCode('');
    setPassword('');
  };

  useEffect(() => {
    if (!isOpen) return;
    clear();
    setEnabled(null);
    run(async () => setEnabled((await authApi.getTwoFactor()).data.enabled));
  }, [isOpen]);

  const handleSubmit = (event) => {
    event.preventDefault();
    run(async () => {
      const res = enabled
        ? await authApi.disableTwoFactor({ password, code })
        : await authApi.enableTwoFactor(code);
      setEnabled(res.data.enabled);
      clear();
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Verifikasi Dua Langkah"
      description="Setelah kata sandi, sistem meminta kode 6 angka dari aplikasi autentikator di ponsel Anda."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4 text-sm text-ink">
        {enabled === true && (
          <p role="status" className="p-3 rounded-xl bg-civic-successSoft border border-civic-successLine text-civic-success flex items-start gap-2">
            <CheckCircle2 aria-hidden="true" className="w-4 h-4 shrink-0 mt-0.5" />
            <span>Verifikasi dua langkah aktif pada akun ini. Untuk mematikannya, isi kata sandi dan kode terbaru.</span>
          </p>
        )}

        {enabled === false && !setup && (
          <p>Pasang aplikasi autentikator di ponsel lebih dulu, misalnya Google Authenticator atau Microsoft Authenticator. Bila ponsel hilang, Super Admin dapat memberi kata sandi baru sekaligus mematikan verifikasi ini.</p>
        )}

        {setup && (
          <div className="space-y-3">
            <p>Pindai kode QR ini dengan aplikasi autentikator, lalu masukkan 6 angka yang tampil.</p>
            <img src={setup.qr} alt="Kode QR untuk aplikasi autentikator" width={220} height={220} className="mx-auto rounded-lg border border-line bg-white" />
            <p className="text-xs text-ink-muted">
              Tidak bisa memindai? Ketik kunci ini di aplikasi:{' '}
              <span className="break-all font-mono text-ink">{setup.key}</span>
            </p>
          </div>
        )}

        {enabled && (
          <div className="space-y-1">
            <label htmlFor="two-factor-password" className="block text-xs font-bold">Kata sandi</label>
            <input id="two-factor-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required className={INPUT} />
          </div>
        )}

        {(enabled || setup) && (
          <div className="space-y-1">
            <label htmlFor="two-factor-setup-code" className="block text-xs font-bold">Kode 6 angka</label>
            <input
              id="two-factor-setup-code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
              className={INPUT}
            />
          </div>
        )}

        {error && (
          <div role="alert" className="flex items-start gap-2 rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-3 text-xs text-civic-danger">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
          <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={loading}>Tutup</Button>
          {enabled === false && !setup && (
            <Button type="button" variant="primary" size="sm" disabled={loading} onClick={() => run(async () => setSetup((await authApi.setupTwoFactor()).data))}>
              Mulai Aktifkan
            </Button>
          )}
          {(enabled || setup) && (
            <Button type="submit" variant={enabled ? 'danger' : 'primary'} size="sm" disabled={loading}>
              {enabled ? 'Matikan' : 'Aktifkan'}
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
};

export default TwoFactorModal;
