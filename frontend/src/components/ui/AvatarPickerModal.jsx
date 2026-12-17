import React from 'react';
import { createPortal } from 'react-dom';
import { X, Check } from 'lucide-react';
import {
  AVATAR_OPTIONS,
  UserAvatar,
} from './UserAvatar';
import { clsx } from 'clsx';

export function AvatarPickerModal({
  isOpen,
  onClose,
  currentAvatarId,
  onSelectAvatar,
  userName = '',
  userRole = '',
}) {
  if (!isOpen) return null;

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
        className="my-auto flex max-h-[calc(100dvh-1.5rem)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl animate-scaleUp sm:max-h-[calc(100dvh-2.5rem)]"
      >
        {/* Header Modal */}
        <div className="flex items-start justify-between gap-4 border-b border-line bg-surface-subtle px-4 py-4 sm:px-6">
          <div className="min-w-0">
            <h3 id="avatar-picker-title" className="text-base font-bold leading-6 text-ink sm:text-lg">Pilih Avatar Profil Islami</h3>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-ink-muted sm:text-sm">
              Pilih karakter ilustrasi santun & berwibawa khas LPMQ Kemenag RI
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink cursor-pointer"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="min-h-0 space-y-6 overflow-y-auto p-4 sm:p-6">
          {/* Pilihan 0: Inisial Bintang Rub el Hizb (Default) */}
          <div>
            <div className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted sm:text-sm">
              Simbol Resmi Al-Qur'an
            </div>
            <button
              type="button"
              aria-pressed={!currentAvatarId}
              onClick={() => {
                onSelectAvatar(null);
                onClose();
              }}
              className={clsx(
                'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition-all cursor-pointer sm:gap-4 sm:p-4',
                !currentAvatarId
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
              {!currentAvatarId && <Check className="w-5 h-5 text-brand-700 shrink-0" />}
            </button>
          </div>

          {/* Bagian Pria */}
          <div>
            <div className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted sm:text-sm">
              Karakter Laki-Laki
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AVATAR_OPTIONS.filter((opt) => opt.gender === 'male').map((opt) => {
                const isSelected = currentAvatarId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${opt.label}. ${opt.description}${isSelected ? ', karakter aktif' : ''}`}
                    onClick={() => {
                      onSelectAvatar(opt.id);
                      onClose();
                    }}
                    className={clsx(
                      'flex min-h-48 flex-col items-center gap-2.5 rounded-xl border p-4 text-center transition-all cursor-pointer group',
                      isSelected
                        ? 'border-brand-700 bg-brand-50/50 dark:bg-brand-950/40 shadow-xs'
                        : 'border-line hover:border-line-strong hover:bg-surface-subtle'
                    )}
                  >
                    <div className="relative">
                      <UserAvatar avatarId={opt.id} name={userName} role={userRole} size="xl" showRoleBadge />
                      {isSelected && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-brand-700 text-white flex items-center justify-center shadow-xs">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="w-full break-words text-sm font-bold leading-snug text-ink">{opt.label}</div>
                    <div className="w-full break-words text-xs leading-relaxed text-ink-muted">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bagian Wanita */}
          <div>
            <div className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-muted sm:text-sm">
              Karakter Perempuan
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {AVATAR_OPTIONS.filter((opt) => opt.gender === 'female').map((opt) => {
                const isSelected = currentAvatarId === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-label={`${opt.label}. ${opt.description}${isSelected ? ', karakter aktif' : ''}`}
                    onClick={() => {
                      onSelectAvatar(opt.id);
                      onClose();
                    }}
                    className={clsx(
                      'flex min-h-48 flex-col items-center gap-2.5 rounded-xl border p-4 text-center transition-all cursor-pointer group',
                      isSelected
                        ? 'border-brand-700 bg-brand-50/50 dark:bg-brand-950/40 shadow-xs'
                        : 'border-line hover:border-line-strong hover:bg-surface-subtle'
                    )}
                  >
                    <div className="relative">
                      <UserAvatar avatarId={opt.id} name={userName} role={userRole} size="xl" showRoleBadge />
                      {isSelected && (
                        <span className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-brand-700 text-white flex items-center justify-center shadow-xs">
                          <Check className="w-3 h-3" />
                        </span>
                      )}
                    </div>
                    <div className="w-full break-words text-sm font-bold leading-snug text-ink">{opt.label}</div>
                    <div className="w-full break-words text-xs leading-relaxed text-ink-muted">{opt.description}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Modal */}
        <div className="flex justify-end border-t border-line bg-surface-subtle px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-sm font-bold text-ink transition-colors hover:bg-surface cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </section>
    </div>,
    document.body
  );
}

export default AvatarPickerModal;

