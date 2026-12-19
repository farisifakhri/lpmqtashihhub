import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Check, CheckCircle2 } from 'lucide-react';
import {
  AVATAR_OPTIONS,
  UserAvatar,
} from './UserAvatar';
import { clsx } from 'clsx';

const GROUPS = [
  ['male', 'Karakter Laki-Laki'],
  ['female', 'Karakter Perempuan'],
];

export function AvatarPickerModal({
  isOpen,
  onClose,
  currentAvatarId,
  onSelectAvatar,
  userName = '',
  userRole = '',
}) {
  // Pilihan sementara; baru tersimpan saat "Simpan Avatar Pilihan" ditekan.
  const [pendingId, setPendingId] = useState(currentAvatarId ?? null);
  const [openedFor, setOpenedFor] = useState(isOpen);
  if (isOpen !== openedFor) {
    setOpenedFor(isOpen);
    if (isOpen) setPendingId(currentAvatarId ?? null);
  }

  if (!isOpen) return null;

  const changed = pendingId !== (currentAvatarId ?? null);
  const save = () => {
    onSelectAvatar(pendingId);
    onClose();
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto bg-black/60 p-3 backdrop-blur-sm animate-fadeIn sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatar-picker-title"
        className="my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl animate-scaleUp sm:max-h-[calc(100dvh-2.5rem)]"
      >
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface-subtle px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 id="avatar-picker-title" className="text-base font-bold leading-6 text-ink sm:text-lg">Pilih Avatar Profil Islami</h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
              Pilih karakter ilustrasi santun & berwibawa khas LPMQ Kemenag RI
            </p>
          </div>
          <div className="flex shrink-0 items-start gap-3">
            <div className="hidden items-center gap-2.5 rounded-xl border border-civicGold-500/40 bg-civicGold-100 px-3 py-2 sm:flex">
              <UserAvatar avatarId={currentAvatarId} name={userName} role={userRole} size="md" />
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-civicGold-700">Avatar Aktif Anda</div>
                <div className="max-w-40 truncate text-sm font-bold text-ink">
                  {AVATAR_OPTIONS.find((opt) => opt.id === currentAvatarId)?.label || 'Monogram Rub el Hizb'}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink cursor-pointer"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="min-h-0 space-y-6 overflow-y-auto p-4 sm:p-6">
          {/* Pilihan 0: Inisial Bintang Rub el Hizb (Default) */}
          <button
            type="button"
            aria-pressed={!pendingId}
            onClick={() => setPendingId(null)}
            className={clsx(
              'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer sm:gap-4 sm:p-4',
              !pendingId
                ? 'border-brand-700 bg-brand-50/50 dark:bg-brand-950/40 shadow-xs'
                : 'border-line hover:border-line-strong hover:bg-surface-subtle'
            )}
          >
            <UserAvatar avatarId={null} name={userName} role={userRole} size="lg" showRoleBadge />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 text-sm font-bold leading-snug text-ink sm:text-base">
                Rub el Hizb Monogram (۞)
                {!currentAvatarId && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-brand-700 text-white font-semibold">
                    Aktif
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs leading-relaxed text-ink-muted sm:text-sm">
                Bintang 8 sudut penanda mushaf dengan inisial nama Anda
              </div>
            </div>
            {!pendingId && <Check className="w-5 h-5 text-brand-700 shrink-0" />}
          </button>

          {GROUPS.map(([gender, title]) => (
            <div key={gender}>
              <div className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted sm:text-sm">{title}</div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {AVATAR_OPTIONS.filter((opt) => opt.gender === gender).map((opt) => {
                  const isSelected = pendingId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={isSelected}
                      aria-label={`${opt.label}. ${opt.description}${isSelected ? ', dipilih' : ''}`}
                      onClick={() => setPendingId(opt.id)}
                      className={clsx(
                        'group flex flex-col overflow-hidden rounded-xl border-2 bg-surface text-center transition-all cursor-pointer',
                        isSelected
                          ? 'border-brand-700 shadow-md ring-2 ring-brand-700/20'
                          : 'border-line hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md motion-reduce:hover:translate-y-0'
                      )}
                    >
                      <div className={clsx('relative flex h-36 items-end justify-center bg-gradient-to-br', opt.bg)}>
                        <span className="absolute left-2.5 top-2.5 rounded-full bg-white/90 px-2.5 py-0.5 text-[11px] font-semibold text-ink shadow-xs">
                          {opt.tag}
                        </span>
                        {isSelected && (
                          <span className="absolute right-2.5 top-2.5 flex h-6 w-6 items-center justify-center rounded-full bg-brand-700 text-white shadow-xs">
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        )}
                        <UserAvatar avatarId={opt.id} name={userName} role={userRole} size="3xl" className="mb-3 rounded-full ring-4 ring-white/70" />
                      </div>
                      <div className="flex flex-1 flex-col gap-1 px-4 pb-4 pt-3">
                        <div className="text-sm font-bold leading-snug text-ink sm:text-base">{opt.label}</div>
                        <div className="text-xs leading-relaxed text-ink-muted">{opt.description}</div>
                        <span
                          className={clsx(
                            'mt-3 inline-flex items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-bold transition-colors',
                            isSelected
                              ? 'border-brand-700 bg-brand-700 text-white'
                              : 'border-line text-ink group-hover:bg-surface-subtle'
                          )}
                        >
                          {isSelected ? <><Check className="h-4 w-4" /> Terpilih</> : 'Pilih Karakter'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Footer Modal */}
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-subtle px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-surface cursor-pointer"
          >
            Tutup
          </button>
          <button
            type="button"
            onClick={save}
            disabled={!changed}
            className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-brand-800 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
          >
            <CheckCircle2 className="h-4 w-4" />
            Simpan Avatar Pilihan
          </button>
        </div>
      </section>
    </div>,
    document.body
  );
}

export default AvatarPickerModal;
