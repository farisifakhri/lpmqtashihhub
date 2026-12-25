// Pejabat yang tercetak di surat resmi. Nama akun bisa memuat label aplikasi ("Super Admin LPMQ", "… (Kepala LPMQ)")
// yang bukan nama orang, jadi tidak boleh ikut tercetak.
export const KEPALA_TITLE = "Kepala Lajnah Pentashihan Mushaf Al-Qur'an";
export const KEPALA_NAME = 'Dr. H. Abdul Aziz Sidqi, M.Ag.';
export const KEPALA_NIP = '197106061998031006';

/** Nama & NIP petugas untuk dicetak; null bila akunnya bukan nama orang. */
export function officer(user) {
  const name = String(user?.name || '').replace(/\s*\([^()]*\)\s*$/, '').trim();
  if (!name || name === '-' || /\badmin\b|^kepala lpmq$/i.test(name)) return null;
  return { name, nip: user.nip || '-' };
}

/** Penandatangan Kepala LPMQ: akun pejabat definitif selalu dicetak dengan nama dan gelar resminya. */
export function kepalaSigner(user) {
  const signer = officer(user);
  return signer && signer.nip !== KEPALA_NIP ? signer : { name: KEPALA_NAME, nip: KEPALA_NIP };
}
