import React, { useState } from 'react';
import { SURAHS } from '@/lib/surah';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { FINDING_TYPES, SEVERITY, SEVERITY_HELP, inputClass } from './supervision.constants';
import { FilePicker, Select } from './parts';
import { MushafFields, mushafPayload } from './MushafFields';

/** Formulir temuan; `initialMushaf` hanya untuk temuan dari aduan (temuan lapangan memakai mushaf pemeriksaannya). */
export function FindingForm({ initial, initialMushaf, evidenceHint, busy, onSubmit, onCancel }) {
  const [form, setForm] = useState({ error_type: '', severity: '', surah: '', ayah: '', page: '', description: '', ...initial });
  const [mushaf, setMushaf] = useState(initialMushaf);
  const [files, setFiles] = useState([]);
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value, ...(key === 'surah' && { ayah: '' }) }));
  const submit = event => {
    event.preventDefault();
    onSubmit({ ...form, file_ids: files.map(file => file.id), ...(mushaf && { mushaf: mushafPayload(mushaf) }) });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      {mushaf && <MushafFields value={mushaf} onChange={setMushaf} />}
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Jenis temuan" required><Select required placeholder="Pilih jenis" options={FINDING_TYPES.map(type => [type, type])} value={form.error_type} onChange={set('error_type')} /></FormField>
        <FormField label="Tingkat" required hint={SEVERITY_HELP[form.severity]}>
          <Select required placeholder="Pilih tingkat" options={Object.entries(SEVERITY).map(([key, [label]]) => [key, label])} value={form.severity} onChange={set('severity')} />
        </FormField>
        <FormField label="Surah"><Select placeholder="Tidak terkait ayat" options={SURAHS.map(([name], index) => [index + 1, `${index + 1}. ${name}`])} value={form.surah} onChange={set('surah')} /></FormField>
        <FormField label="Ayat" hint={form.surah ? `1 sampai ${SURAHS[form.surah - 1][1]}` : 'Pilih surah dahulu'}>
          <input type="number" min={1} max={form.surah ? SURAHS[form.surah - 1][1] : undefined} disabled={!form.surah} className={inputClass} value={form.ayah} onChange={set('ayah')} />
        </FormField>
        <FormField label="Halaman mushaf"><input maxLength={60} className={inputClass} value={form.page} onChange={set('page')} /></FormField>
      </div>
      <FormField label="Uraian" required hint="Uraian dibaca penerbit. Jangan menulis nama pelapor aduan."><textarea required minLength={5} maxLength={5000} rows={4} className={inputClass} value={form.description} onChange={set('description')} /></FormField>
      <div>
        <p className="mb-2 text-[13px] font-semibold text-ink">Bukti</p>
        <FilePicker label="Unggah foto atau PDF bukti" files={files} onChange={setFiles} />
        <p className="mt-1 text-xs text-ink-muted">{evidenceHint || 'Bukti wajib ada sebelum temuan diverifikasi.'}</p>
      </div>
      <div className="flex justify-end gap-2.5">
        <Button type="button" variant="outline" onClick={onCancel}>Batal</Button>
        <Button type="submit" disabled={busy}>Simpan Temuan</Button>
      </div>
    </form>
  );
}
