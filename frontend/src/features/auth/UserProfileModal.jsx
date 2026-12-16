import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BadgeCheck, BriefcaseBusiness, Mail, ShieldCheck, UserRound, X } from 'lucide-react';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { fileApi } from '@/api/file.api';

const ROLE_PROFILES = {
  SUPERADMIN: { label: 'Super Admin', description: 'Mengelola konfigurasi dan tata kelola sistem LPMQ.' },
  ADMIN_INTERNAL: { label: 'Admin Internal', description: 'Mendukung pengelolaan administrasi dan layanan internal.' },
  VERIFIKATOR: { label: 'Verifikator', description: 'Memeriksa berkas dan naskah permohonan.' },
  VERIFICATOR: { label: 'Verifikator', description: 'Memeriksa berkas dan naskah permohonan.' },
  DISTRIBUTOR: { label: 'Distributor', description: 'Mengelola distribusi naskah dan penugasan tim.' },
  PENTASHIH: { label: 'Pentashih', description: 'Menelaah naskah dalam sidang pentashihan.' },
  TASHIH_MEMBER: { label: 'Pentashih', description: 'Menelaah naskah dalam sidang pentashihan.' },
  DOKUMENTATOR: { label: 'Dokumentator', description: 'Mengelola dokumen dan arsip hasil pentashihan.' },
  DOCUMENTATOR: { label: 'Dokumentator', description: 'Mengelola dokumen dan arsip hasil pentashihan.' },
  KEPALA_LPMQ: { label: 'Kepala LPMQ', description: 'Meninjau, menyetujui, dan mengesahkan keputusan.' },
  HEAD_OF_LPMQ: { label: 'Kepala LPMQ', description: 'Meninjau, menyetujui, dan mengesahkan keputusan.' },
  PEMARAF: { label: 'Pemaraf', description: 'Memaraf dokumen sesuai penugasan dan kewenangan.' },
  PENERBIT: { label: 'Penerbit', description: 'Mengajukan dan memantau layanan pentashihan.' },
  PUBLISHER: { label: 'Penerbit', description: 'Mengajukan dan memantau layanan pentashihan.' },
};

const getRoleProfile = (roleCode) => ROLE_PROFILES[roleCode] || {
  label: roleCode || 'Pengguna',
  description: 'Akses aplikasi mengikuti kewenangan akun Anda.',
};

export function UserProfileModal({
  isOpen,
  onClose,
  onChangeAvatar,
  onUpdateProfileImage,
  currentUser,
  avatarId,
  profileImageFileId,
  activeRole,
}) {
  const fileInputRef = useRef(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');
  const [imageMessage, setImageMessage] = useState('');
  if (!isOpen) return null;

  const roles = [...new Set(currentUser?.roles?.length ? currentUser.roles : [activeRole].filter(Boolean))];
  const activeRoleCode = activeRole || roles[0];

  const handleImageUpload = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const extension = file.name.split('.').pop()?.toLowerCase();
    const expectedMime = ['jpg', 'jpeg'].includes(extension) ? 'image/jpeg' : extension === 'webp' ? 'image/webp' : null;
    if (!expectedMime || (file.type && file.type !== expectedMime && file.type !== 'application/octet-stream')) {
      setImageError('Pilih gambar berformat JPG, JPEG, atau WEBP.');
      setImageMessage('');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setImageError('Ukuran foto profil maksimal 10 MB.');
      setImageMessage('');
      return;
    }

    setUploadingImage(true);
    setImageError('');
    setImageMessage('');
    try {
      const uploadedFile = await fileApi.upload(file);
      if (!uploadedFile?.id) throw new Error('Unggahan belum menghasilkan identitas berkas.');
      await onUpdateProfileImage(uploadedFile.id);
      setImageMessage('Foto profil berhasil diperbarui.');
    } catch (error) {
      setImageError(error.message || 'Foto profil belum dapat diunggah.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleRemoveImage = async () => {
    setUploadingImage(true);
    setImageError('');
    setImageMessage('');
    try {
      await onUpdateProfileImage(null);
      setImageMessage('Foto profil dihapus.');
    } catch (error) {
      setImageError(error.message || 'Foto profil belum dapat dihapus.');
    } finally {
      setUploadingImage(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-ink/70 p-4 backdrop-blur-xs animate-fadeIn">
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="user-profile-title"
        className="my-auto flex max-h-[calc(100dvh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-2xl animate-scaleUp"
      >
        <header className="flex items-start justify-between gap-4 border-b border-line bg-surface-subtle px-5 py-4 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="rounded-xl bg-brand-100 p-2 text-brand-800"><UserRound className="h-5 w-5" /></span>
            <div>
              <h2 id="user-profile-title" className="text-lg font-bold leading-6 text-ink">Profil Saya</h2>
              <p className="text-sm leading-relaxed text-ink-muted">Identitas akun dan peran yang diberikan</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup profil"
            className="rounded-lg p-1.5 text-ink-muted transition-colors hover:bg-surface hover:text-ink"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 space-y-5 overflow-y-auto p-5 sm:p-6">
          <div className="flex flex-col gap-4 rounded-2xl border border-line bg-surface-subtle/50 p-4 sm:flex-row sm:items-center">
            <UserAvatar avatarId={avatarId} profileImageFileId={profileImageFileId} name={currentUser?.name} role={activeRoleCode} size="2xl" showRoleBadge />
            <div className="min-w-0 flex-1">
              <h3 className="truncate text-lg font-bold leading-snug text-ink sm:text-xl">{currentUser?.name || 'Pengguna'}</h3>
              <p className="mt-1 truncate text-sm text-ink-muted">{getRoleProfile(activeRoleCode).label}</p>
              {currentUser?.publisherName && (
                <p className="mt-1 truncate text-sm text-ink-muted">{currentUser.publisherName}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
              <input
                ref={fileInputRef}
                type="file"
                accept=".jpg,.jpeg,.webp,image/jpeg,image/webp"
                className="sr-only"
                aria-label="Unggah foto profil JPG, JPEG, atau WEBP"
                onChange={handleImageUpload}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingImage}
                className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand-500 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {uploadingImage ? 'Mengunggah…' : 'Unggah foto'}
              </button>
              <button
                type="button"
                onClick={onChangeAvatar}
                disabled={uploadingImage}
                className="inline-flex items-center justify-center rounded-lg border border-line bg-surface px-3 py-2 text-sm font-semibold text-ink transition-colors hover:border-brand-500 hover:bg-brand-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                Pilih karakter
              </button>
              {profileImageFileId && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  disabled={uploadingImage}
                  className="inline-flex items-center justify-center rounded-lg px-2 py-2 text-sm font-semibold text-civic-danger transition-colors hover:bg-civic-dangerSoft disabled:cursor-not-allowed disabled:opacity-60"
                >
                  Hapus foto
                </button>
              )}
            </div>
          </div>
          <p className="-mt-3 text-xs leading-relaxed text-ink-muted">Format JPG, JPEG, atau WEBP. Ukuran maksimal 10 MB.</p>
          {imageError && <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-3 py-2 text-xs font-medium text-civic-danger">{imageError}</p>}
          {imageMessage && <p role="status" className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs font-medium text-brand-800">{imageMessage}</p>}

          <section aria-labelledby="profile-identity-title">
            <h3 id="profile-identity-title" className="mb-2.5 text-sm font-bold uppercase tracking-wider text-ink-muted">Identitas akun</h3>
            <div className="grid gap-2 sm:grid-cols-2">
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-line p-3">
                <Mail className="h-4 w-4 shrink-0 text-brand-700" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Email</div>
                  <div className="truncate text-sm font-medium text-ink">{currentUser?.email || 'Belum tersedia'}</div>
                </div>
              </div>
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-line p-3">
                <BriefcaseBusiness className="h-4 w-4 shrink-0 text-brand-700" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-ink-muted">NIP</div>
                  <div className="truncate text-sm font-medium text-ink">{currentUser?.nip || 'Belum tercatat'}</div>
                </div>
              </div>
            </div>
          </section>

          <section aria-labelledby="profile-roles-title">
            <div className="mb-2.5 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand-700" />
              <h3 id="profile-roles-title" className="text-sm font-bold uppercase tracking-wider text-ink-muted">Profil peran</h3>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {roles.map((roleCode) => {
                const profile = getRoleProfile(roleCode);
                const isActive = roleCode === activeRoleCode;
                return (
                  <div
                    key={roleCode}
                    className={`rounded-xl border p-3 ${isActive ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-950/30' : 'border-line bg-surface'}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-sm font-bold text-ink">{profile.label}</div>
                      {isActive && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-brand-700 px-2 py-0.5 text-[11px] font-semibold text-white">
                          <BadgeCheck className="h-3 w-3" /> Aktif
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-sm leading-relaxed text-ink-muted">{profile.description}</p>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        <footer className="flex justify-end border-t border-line bg-surface-subtle px-5 py-3 sm:px-6">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line bg-surface px-4 py-2 text-sm font-semibold text-ink transition-colors hover:bg-surface-subtle"
          >
            Tutup
          </button>
        </footer>
      </section>
    </div>,
    document.body
  );
}

export default UserProfileModal;
