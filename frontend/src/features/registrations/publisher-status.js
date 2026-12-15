export const ACTION_STATUSES = ['REVISION_REQUIRED', 'REJECTED', 'AWAITING_PAYMENT', 'VERIFICATION_APPROVED'];
export const publisherAction = registration => {
  if (registration.status === 'DRAFT') return { label: 'Lengkapi berkas', description: 'Periksa sampel naskah dan kelengkapan sebelum mengirim permohonan.', path: `/publisher/registrations/${registration.id}` };
  if (registration.status === 'REJECTED') {
    return {
      label: 'Ajukan Permohonan Baru',
      description: 'Permohonan ditolak pada verifikasi awal. Baca surat dan catatan penolakan, lalu ajukan permohonan baru.',
      path: '/publisher/new-registration',
    };
  }
  if (registration.status === 'REVISION_REQUIRED') {
    const isPhysical = registration.revision_source === 'PHYSICAL_MASTER' || registration.physical_master_intake?.status === 'RETURNED';
    if (isPhysical) {
      return { label: 'Lihat catatan naskah fisik', description: 'Perbaiki jilid master fisik sesuai catatan Admin Internal dan serahkan ulang ke LPMQ.', path: `/publisher/registrations/${registration.id}` };
    }
    return { label: 'Unggah perbaikan & kirim fisik', description: 'Baca surat perbaikan, unggah naskah terbaru bila ada, kirimkan naskah fisik, lalu ajukan ulang.', path: `/publisher/registrations/${registration.id}` };
  }
  if (['AWAITING_PAYMENT', 'VERIFICATION_APPROVED'].includes(registration.status)) {
    return { label: 'Cek tagihan & konfirmasi bayar', description: 'Periksa kode billing SIMPONI dan kirim bukti pembayaran.', path: `/publisher/billing?registration_id=${registration.id}` };
  }
  return null;
};
export const dateLabel = value => value ? new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' }) : 'Belum tersedia';
export const dateTimeLabel = value => value ? `${new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' }).replace(/\./g, ':')} WIB` : 'Belum tersedia';
// Selisih menit jadi "1 hari 3 jam 5 menit" (kalender, bukan hari kerja).
export const durationLabel = ms => {
  const total = Math.max(0, Math.floor(ms / 60000));
  const d = Math.floor(total / 1440); const h = Math.floor((total % 1440) / 60); const m = total % 60;
  return [d && `${d} hari`, h && `${h} jam`, `${m} menit`].filter(Boolean).join(' ');
};
export const downloadAvailable = document => document.status === 'ISSUED' && document.file_id && (!document.valid_until || new Date(document.valid_until) >= new Date());
