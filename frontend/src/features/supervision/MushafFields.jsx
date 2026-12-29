import React, { useId } from 'react';
import { Search } from 'lucide-react';
import { supervisionApi } from '@/api/supervision.api';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { ORIGINS, formatDay, inputClass } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { Select } from './parts';

export const emptyMushaf = { title: '', publisher_name: '', stt_number: '', origin: 'DALAM_NEGERI', format: '', print_year: '' };

/** Identitas mushaf; nomor STT dicocokkan ke data LPMQ untuk mengisi judul dan penerbit. */
export function MushafFields({ value, onChange }) {
  const { busy, run } = useAction();
  const listId = useId();
  // Saat luring daftar bisa kosong; nama tetap dapat diketik.
  const publishers = useLoad(supervisionApi.options).data?.publishers || [];
  const name = value.publisher_name.trim().toLowerCase();
  const registered = Boolean(value.stt) || publishers.some(item => item.legal_name.trim().toLowerCase() === name);
  const publisherHint = !name || !(value.stt || publishers.length) ? 'Ketik lalu pilih dari daftar penerbit terdaftar.'
    : registered ? 'Penerbit terdaftar.' : 'Nama ini tidak ada di daftar penerbit terverifikasi. Pilih dari daftar, atau lanjutkan bila penerbit memang belum terdaftar.';
  const set = key => event => onChange({ ...value, [key]: event.target.value, ...(key === 'stt_number' && { stt: undefined }) });
  const check = async () => {
    const stt = await run(() => supervisionApi.lookupStt(value.stt_number.trim()));
    if (stt) onChange({ ...value, title: stt.title, publisher_name: stt.publisher_name, stt });
  };
  return (
    <fieldset className="grid gap-4 sm:grid-cols-2">
      <legend className="mb-3 text-sm font-bold text-ink">Mushaf yang diperiksa</legend>
      <div className="sm:col-span-2">
        <FormField label="Nomor STT" hint="Tulis persis seperti yang tercetak, termasuk bila diduga palsu. Kosongkan bila tidak ada.">
          {field => (
            <div className="flex gap-2">
              <input {...field} className={inputClass} maxLength={191} value={value.stt_number} onChange={set('stt_number')} />
              <Button type="button" variant="outline" icon={Search} disabled={busy || !value.stt_number.trim()} onClick={check}>Cek</Button>
            </div>
          )}
        </FormField>
        {value.stt && (
          <p role="status" className={`mt-2 text-xs font-semibold ${value.stt.is_valid ? 'text-civic-success' : 'text-civic-danger'}`}>
            {value.stt.is_valid ? 'STT berlaku' : value.stt.status === 'REVOKED' ? 'STT sudah dicabut' : 'STT kedaluwarsa'}
            {value.stt.valid_until && ` (sampai ${formatDay(value.stt.valid_until)})`}. Judul dan penerbit diisi dari data LPMQ.
          </p>
        )}
      </div>
      <FormField label="Judul mushaf" required><input required maxLength={255} className={inputClass} value={value.title} onChange={set('title')} /></FormField>
      <FormField label="Penerbit" required hint={publisherHint}>
        {field => (
          <>
            <input {...field} required maxLength={255} list={listId} autoComplete="off" className={inputClass} value={value.publisher_name} onChange={set('publisher_name')} />
            <datalist id={listId}>{publishers.map(item => <option key={item.id} value={item.legal_name} />)}</datalist>
          </>
        )}
      </FormField>
      <FormField label="Asal" required><Select required options={ORIGINS} value={value.origin} onChange={set('origin')} /></FormField>
      <FormField label="Tahun cetak"><input type="number" min={1900} max={2100} className={inputClass} value={value.print_year} onChange={set('print_year')} /></FormField>
      <FormField label="Bentuk atau ukuran" className="sm:col-span-2"><input maxLength={120} className={inputClass} value={value.format} onChange={set('format')} placeholder="Contoh: A5, terjemah per kata" /></FormField>
    </fieldset>
  );
}

// Hasil cek STT hanya untuk tampilan, tidak ikut dikirim.
export const mushafPayload = ({ stt: _stt, ...mushaf }) => mushaf;
