import React, { useState } from 'react';
import { FileCheck2, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { toPegon, toArabicDigits, withCm, masehiPegon, hijriPegon } from '@/lib/pegon';

const INPUT = 'w-full h-9 px-2.5 border border-line-strong rounded-lg text-xs text-ink bg-surface focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none';
const PEGON_INPUT = `${INPUT} mt-1 text-sm bg-brand-50/40`;

// Kolom yang diisi bahasa Indonesia lalu dikonversi ke Pegon (hasil Pegon tetap bisa dikoreksi)
const TEXT_FIELDS = [
  { key: 'jenis_mushaf', label: 'Jenis Mushaf', convert: toPegon },
  { key: 'penerbit', label: 'Nama Penerbit', convert: toPegon },
  { key: 'ukuran', label: 'Ukuran', convert: (value) => toArabicDigits(toPegon(withCm(value))) }, // template STT memakai angka Arab
];

const todayIso = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });

const withDate = (row, iso) => ({ ...row, tanggal_masehi: iso, masehi_pegon: masehiPegon(iso), hijri_pegon: hijriPegon(iso) });

const newRow = (registration, size = {}) => {
  const meta = registration?.foreign_metadata || {};
  const base = { kode: '' };
  const values = { jenis_mushaf: meta.jenis_mushaf || '', penerbit: registration?.publisher?.legal_name || '', ukuran: withCm(size.ukuran) };
  for (const { key, convert } of TEXT_FIELDS) Object.assign(base, { [key]: values[key], [`${key}_pegon`]: convert(values[key]) });
  return withDate(base, todayIso());
};

const initialRows = (registration) => {
  const sizes = registration?.foreign_metadata?.sizes;
  return Array.isArray(sizes) && sizes.length ? sizes.map((size) => newRow(registration, size)) : [newRow(registration)];
};

const REQUIRED = ['kode', 'masehi_pegon', 'hijri_pegon', ...TEXT_FIELDS.flatMap(({ key }) => [key, `${key}_pegon`])];
const isComplete = (row) => REQUIRED.every((key) => String(row[key] || '').trim());

// Tabel isian draf STT: satu baris = satu volume/ukuran = satu surat STT.
export const SttDraftDialog = ({ registration, saving, onClose, onSubmit }) => {
  const [rows, setRows] = useState(() => initialRows(registration));
  const update = (index, patch) => setRows((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));
  const complete = rows.every(isComplete);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs animate-fadeIn">
      <div role="dialog" aria-modal="true" aria-labelledby="stt-draft-title" className="bg-surface rounded-xl max-w-6xl w-full max-h-[90vh] flex flex-col shadow-xl border border-line">
        <div className="flex items-center justify-between border-b border-line p-5">
          <div>
            <h2 id="stt-draft-title" className="flex items-center gap-2 text-ink font-bold text-sm">
              <FileCheck2 className="w-5 h-5 text-brand-700" />
              Draf Surat Tanda Tashih (STT)
            </h2>
            <p className="text-xs text-ink-muted mt-1">
              {registration.registration_no} · {registration.title}. Isi dalam bahasa Indonesia; teks Pegon dibuat otomatis dan boleh dikoreksi. Setiap baris menjadi satu surat STT.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Tutup" className="text-ink-muted hover:text-ink p-1 rounded-lg cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-auto p-5">
          <table className="w-full min-w-[960px] text-xs border-collapse">
            <thead>
              <tr className="text-left text-ink-muted">
                <th className="p-2 border border-line w-20">Volume</th>
                <th className="p-2 border border-line">Kode (Latin)</th>
                {TEXT_FIELDS.map(({ key, label }) => <th key={key} className="p-2 border border-line">{label} (Pegon)</th>)}
                <th className="p-2 border border-line">Tanggal Masehi (Pegon)</th>
                <th className="p-2 border border-line">Tanggal Hijriah (Pegon)</th>
                <th className="p-2 border border-line w-10"><span className="sr-only">Hapus</span></th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={index} className="align-top">
                  <td className="p-2 border border-line font-semibold text-ink">Ukuran {index + 1}</td>
                  <td className="p-2 border border-line">
                    <input aria-label={`Kode volume ${index + 1}`} className={INPUT} value={row.kode} onChange={(e) => update(index, { kode: e.target.value })} placeholder="mis. I1IA42024091" />
                  </td>
                  {TEXT_FIELDS.map(({ key, label, convert }) => (
                    <td key={key} className="p-2 border border-line">
                      <input aria-label={`${label} volume ${index + 1}`} className={INPUT} value={row[key]} onChange={(e) => update(index, { [key]: e.target.value, [`${key}_pegon`]: convert(e.target.value) })} />
                      <input aria-label={`${label} Pegon volume ${index + 1}`} dir="rtl" lang="ar" className={PEGON_INPUT} value={row[`${key}_pegon`]} onChange={(e) => update(index, { [`${key}_pegon`]: e.target.value })} />
                    </td>
                  ))}
                  <td className="p-2 border border-line">
                    <input type="date" aria-label={`Tanggal Masehi volume ${index + 1}`} className={INPUT} value={row.tanggal_masehi} onChange={(e) => setRows((prev) => prev.map((r, i) => (i === index ? withDate(r, e.target.value) : r)))} />
                    <input aria-label={`Tanggal Masehi Pegon volume ${index + 1}`} dir="rtl" lang="ar" className={PEGON_INPUT} value={row.masehi_pegon} onChange={(e) => update(index, { masehi_pegon: e.target.value })} />
                  </td>
                  <td className="p-2 border border-line">
                    <input aria-label={`Tanggal Hijriah Pegon volume ${index + 1}`} dir="rtl" lang="ar" className={PEGON_INPUT} value={row.hijri_pegon} onChange={(e) => update(index, { hijri_pegon: e.target.value })} />
                    <p className="mt-1 text-2xs text-ink-muted">Otomatis dari tanggal Masehi; sesuaikan bila ketetapan Kemenag berbeda.</p>
                  </td>
                  <td className="p-2 border border-line">
                    <button type="button" disabled={rows.length === 1} onClick={() => setRows((prev) => prev.filter((_, i) => i !== index))} aria-label={`Hapus volume ${index + 1}`} className="p-1.5 rounded-lg text-ink-muted hover:text-civic-danger disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Button variant="outline" size="sm" className="mt-3" onClick={() => setRows((prev) => [...prev, newRow(registration)])}>
            <Plus className="w-3.5 h-3.5" />
            Tambah Volume
          </Button>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-line p-4">
          {!complete && <span className="mr-auto text-xs text-civic-warning">Lengkapi seluruh kolom setiap volume.</span>}
          <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>Batal</Button>
          <Button variant="primary" size="sm" onClick={() => onSubmit(rows)} disabled={saving || !complete} className="font-bold">
            {saving ? 'Memproses...' : `Buat ${rows.length} Draf STT`}
          </Button>
        </div>
      </div>
    </div>
  );
};

export default SttDraftDialog;
