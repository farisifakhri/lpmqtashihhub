// Pilihan metode kirim naskah/eksemplar ke LPMQ; nilai sama dengan enum courier di backend.
export const COURIER_OPTIONS = [
  { value: 'LOKET_LPMQ', label: 'Antar Langsung ke LPMQ TMII' },
  { value: 'JNE', label: 'JNE Express' },
  { value: 'POS_INDONESIA', label: 'Pos Indonesia' },
  { value: 'TIKI', label: 'TIKI' },
  { value: 'SICEPAT', label: 'SiCepat' },
  { value: 'LAINNYA', label: 'Kurir / Ekspedisi Lainnya' },
];

export const courierLabel = (value) => COURIER_OPTIONS.find((c) => c.value === value)?.label || value || '-';
