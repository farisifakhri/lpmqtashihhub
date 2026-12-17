import React from 'react';
import { CheckCircle2, Clock, AlertCircle, ShieldCheck } from 'lucide-react';
import { clsx } from 'clsx';

export const SignatoryProgress = ({
  signatories = [],
  className,
}) => {
  if (!signatories || signatories.length === 0) {
    return null;
  }

  return (
    <div className={clsx('rounded-xl border border-line bg-white p-4 sm:p-5 shadow-2xs space-y-3', className)}>
      <div className="flex items-center gap-2 border-b border-line pb-2.5">
        <ShieldCheck className="w-4 h-4 text-brand-800" />
        <h3 className="text-xs sm:text-sm font-bold text-ink">
          Progres Tanda Tangan Berjenjang Resmi
        </h3>
      </div>

      <div className="space-y-2">
        {signatories.map((sig, idx) => {
          const isSigned = sig.status === 'SIGNED' || Boolean(sig.signed_at);
          const isRejected = sig.status === 'REJECTED' || sig.status === 'RETURNED';
          const isPending = !isSigned && !isRejected;

          const signedDate = sig.signed_at
            ? new Date(sig.signed_at).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Jakarta',
              })
            : null;

          return (
            <div
              key={sig.id || idx}
              className={clsx(
                'rounded-lg border p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs transition-colors',
                isSigned && 'border-brand-100 bg-brand-50/30',
                isPending && 'border-line bg-canvas/60',
                isRejected && 'border-civic-dangerLine bg-civic-dangerSoft/30'
              )}
            >
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-ink text-sm">
                    {sig.label || sig.role_label || sig.role || `Penandatangan ${idx + 1}`}
                  </span>
                  {(sig.name || sig.name_position_snapshot) && (
                    <span className="text-ink-muted font-medium">{sig.name || sig.name_position_snapshot}</span>
                  )}
                </div>
                {sig.title && <p className="text-ink-muted text-xs">{sig.title}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {isSigned && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-100 text-brand-900 border border-brand-100 font-semibold text-xs">
                    <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                    <span>{sig.signedText || 'Ditandatangani'} {signedDate ? `· ${signedDate} WIB` : ''}</span>
                  </span>
                )}

                {isPending && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-civic-warningSoft text-civic-warning border border-civic-warningLine font-semibold text-xs">
                    <Clock className="w-3.5 h-3.5 text-civic-warning" />
                    <span>{sig.pendingText || 'Menunggu tanda tangan'}</span>
                  </span>
                )}

                {isRejected && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine font-semibold text-xs">
                    <AlertCircle className="w-3.5 h-3.5 text-civic-danger" />
                    <span>Ditolak / Dikembalikan</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default SignatoryProgress;

