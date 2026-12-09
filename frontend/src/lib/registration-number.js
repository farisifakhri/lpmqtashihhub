// Nomor registrasi terbit saat pengajuan pertama kali dikirim; draf belum bernomor.
export const DRAFT_NO_LABEL = 'Belum bernomor (draf)';

export const registrationNoLabel = (registration) => registration?.registration_no || DRAFT_NO_LABEL;
