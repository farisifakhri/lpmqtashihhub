import React from 'react';

// Istilah mengikuti pilihan kategori di halaman pendaftaran penerbit (NewRegistrationPage).
// Perpanjangan dibedakan karena penugasannya langsung masuk tahap Dumi, bukan Penugasan Awal.
const TYPES = {
  NEW: { label: 'Mushaf Baru', cls: 'bg-brand-50 text-brand-800 border-brand-100' },
  EXTENSION: { label: 'Perpanjangan', cls: 'bg-civic-warningSoft text-civic-warning border-civic-warningLine' },
  FOREIGN_MANUSCRIPT: { label: 'Mushaf Luar Negeri', cls: 'bg-civic-infoSoft text-civic-info border-civic-infoLine' },
};

/** Badge jenis pendaftaran naskah. Mengembalikan null bila jenisnya tidak dikenal. */
export function RegistrationTypeBadge({ type, className = '' }) {
  const meta = TYPES[type];
  if (!meta) return null;
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-bold ${meta.cls} ${className}`}>
      {meta.label}
    </span>
  );
}

export default RegistrationTypeBadge;
