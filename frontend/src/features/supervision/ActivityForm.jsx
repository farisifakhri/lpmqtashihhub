import React, { useState } from 'react';
import { supervisionApi } from '@/api/supervision.api';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { KINDS, METHODS, SCALES, inputClass } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { Loaded, Select } from './parts';

const day = value => value?.slice(0, 10) || '';

const initialForm = (kind, activity) => ({
  title: activity?.title || '', scale: activity?.scale || 'WILAYAH', province: activity?.province || '', location: activity?.location || '', objective: activity?.objective || '',
  starts_on: day(activity?.starts_on), ends_on: day(activity?.ends_on),
  ...(kind === 'PEMBINAAN'
    ? { coaching_type: activity?.coaching_type || '', method: activity?.method || 'LURING' }
    : { object_type: activity?.object_type || '', instrument_id: activity?.instrument_id || '' }),
});

/** Buat rencana baru, atau ubah rencana bila `activity` diisi. `findingId` menautkan pembinaan baru ke temuan. */
export function ActivityForm({ kind, activity, findingId, initialTitle, onClose, onSaved }) {
  const config = KINDS[kind];
  const choices = useLoad(async () => {
    const [options, provinces] = await Promise.all([supervisionApi.options(), supervisionApi.provinces()]);
    return { ...options, provinces };
  });
  const [form, setForm] = useState(() => ({ ...initialForm(kind, activity), ...(initialTitle && { title: initialTitle }) }));
  const [lead, setLead] = useState(activity?.members.find(item => item.role === 'KETUA')?.user_id || '');
  const [team, setTeam] = useState(() => (activity?.members || []).filter(item => item.role === 'ANGGOTA').map(item => item.user_id));
  const { busy, run } = useAction();
  const set = key => event => setForm(current => ({ ...current, [key]: event.target.value }));

  const submit = async event => {
    event.preventDefault();
    const data = {
      ...form,
      members: [...(lead ? [{ user_id: lead, role: 'KETUA' }] : []), ...team.filter(id => id !== lead).map(user_id => ({ user_id, role: 'ANGGOTA' }))],
    };
    const saved = await run(
      () => (activity ? supervisionApi.updateActivity(activity.id, data) : supervisionApi.createActivity({ ...data, kind, ...(findingId && { finding_id: findingId }) })),
      activity ? 'Rencana diperbarui.' : 'Rencana tersimpan sebagai draf.',
    );
    if (saved) onSaved(saved);
  };

  return (
    <Modal isOpen onClose={onClose} size="lg" closeOnOverlayClick={false} title={activity ? 'Ubah Rencana' : `Rencana ${config.title}`}>
      <Loaded state={choices}>
        {({ pentashih, provinces, instruments }) => (
          <form onSubmit={submit} className="space-y-4">
            <FormField label="Judul kegiatan" required><input required maxLength={255} className={inputClass} value={form.title} onChange={set('title')} /></FormField>
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={config.typeLabel} required><Select required placeholder="Pilih" options={config.types} value={form[config.typeKey]} onChange={set(config.typeKey)} /></FormField>
              {kind === 'PEMBINAAN' ? (
                <FormField label="Metode" required><Select required options={METHODS} value={form.method} onChange={set('method')} /></FormField>
              ) : (
                <FormField label="Instrumen" hint={instruments.length ? 'Wajib terisi sebelum rencana diajukan.' : 'Belum ada instrumen berlaku. Usulkan lewat menu Instrumen Pengawasan.'}>
                  <Select placeholder="Belum dipilih" options={instruments.map(item => [item.id, `${item.name} (versi ${item.version})`])} value={form.instrument_id} onChange={set('instrument_id')} />
                </FormField>
              )}
              <FormField label="Skala" required><Select required options={SCALES} value={form.scale} onChange={set('scale')} /></FormField>
              <FormField label="Provinsi" required={form.scale === 'WILAYAH'}>
                <Select required={form.scale === 'WILAYAH'} placeholder="Pilih provinsi" options={provinces.map(item => [item.nama, item.nama])} value={form.province} onChange={set('province')} />
              </FormField>
              <FormField label="Tanggal mulai" required><input type="date" required className={inputClass} value={form.starts_on} onChange={set('starts_on')} /></FormField>
              <FormField label="Tanggal selesai" required><input type="date" required min={form.starts_on} className={inputClass} value={form.ends_on} onChange={set('ends_on')} /></FormField>
            </div>
            <FormField label={kind === 'PEMBINAAN' ? 'Tempat atau tautan daring' : 'Lokasi'} hint={kind === 'PENGAWASAN' ? 'Wajib terisi sebelum rencana diajukan.' : undefined}>
              <input maxLength={255} className={inputClass} value={form.location} onChange={set('location')} />
            </FormField>
            <FormField label="Tujuan"><textarea rows={3} maxLength={5000} className={inputClass} value={form.objective} onChange={set('objective')} /></FormField>
            <FormField label="Ketua tim" hint="Wajib terisi sebelum rencana diajukan.">
              <Select placeholder="Pilih ketua" options={pentashih.map(item => [item.id, item.name])} value={lead} onChange={event => setLead(event.target.value)} />
            </FormField>
            <fieldset>
              <legend className="mb-1.5 text-[13px] font-semibold text-ink">Anggota tim</legend>
              <div className="grid max-h-44 gap-1 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
                {pentashih.filter(item => item.id !== lead).map(item => (
                  <label key={item.id} className="flex min-h-[36px] items-center gap-2 rounded px-2 text-sm text-ink hover:bg-surface-subtle">
                    <input type="checkbox" checked={team.includes(item.id)} onChange={event => setTeam(current => (event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id)))} />
                    {item.name}
                  </label>
                ))}
              </div>
            </fieldset>
            {kind === 'PEMBINAAN' && (
              <p className="text-xs text-ink-muted">
                Sasaran/peserta pembinaan ditambahkan melalui tab <strong>Peserta</strong> setelah draf rencana tersimpan.
              </p>
            )}
            <div className="flex justify-end gap-2.5">
              <Button type="button" variant="outline" onClick={onClose}>Batal</Button>
              <Button type="submit" disabled={busy}>{activity ? 'Simpan Perubahan' : 'Simpan Draf'}</Button>
            </div>
          </form>
        )}
      </Loaded>
    </Modal>
  );
}
