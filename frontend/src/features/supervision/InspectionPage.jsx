import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Camera, Images, MapPin, RefreshCw } from 'lucide-react';
import { supervisionApi } from '@/api/supervision.api';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { PageHeader } from '@/components/ui/PageHeader';
import { confirmAction } from '@/components/ui/confirm';
import { showToast } from '@/components/ui/toast';
import { MushafFields, emptyMushaf, mushafPayload } from './MushafFields';
import { listInspections, removeInspection, saveInspection, sendQueuedInspection } from './inspection-queue';
import { formatTime, inputClass } from './supervision.constants';
import { useLoad } from './useSupervision';
import { Loaded, Select, toReportPhoto } from './parts';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 10 * 1024 * 1024; // sama dengan batas server; foto yang ditolak menahan seluruh pemeriksaan di antrean
const PHOTO_INPUTS = [
  ['Ambil Foto', Camera, { accept: 'image/*', capture: 'environment' }],
  ['Pilih dari Galeri', Images, { accept: PHOTO_TYPES.join(','), multiple: true }],
];

// crypto.randomUUID hanya ada pada HTTPS/localhost; getRandomValues selalu tersedia.
const newKey = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(byte => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

function useQueue(userId, activityId) {
  const [items, setItems] = useState([]);
  const [errors, setErrors] = useState({});
  const [sending, setSending] = useState(false);
  const lock = useRef(false);
  const flush = useCallback(async () => {
    if (lock.current) return;
    lock.current = true;
    setSending(true);
    try {
      for (const item of await listInspections(userId, activityId)) {
        try {
          await sendQueuedInspection(item);
          setErrors(({ [item.client_key]: _sent, ...rest }) => rest);
          showToast(`Pemeriksaan ${item.data.mushaf.title} terkirim.`, 'success');
        } catch (error) {
          setErrors(current => ({ ...current, [item.client_key]: error.message }));
          if (error.status === 0) break; // tidak ada sinyal: sisanya pasti gagal juga
        }
      }
      setItems(await listInspections(userId, activityId));
    } catch {
      showToast('Penyimpanan perangkat tidak dapat dibaca. Jangan memakai mode penyamaran.');
    } finally {
      lock.current = false;
      setSending(false);
    }
  }, [userId, activityId]);
  useEffect(() => {
    flush();
    window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [flush]);
  const refresh = async () => setItems(await listInspections(userId, activityId));
  return { items, errors, sending, flush, refresh };
}

const emptyForm = activity => ({ place: activity.location || '', province: activity.province || '', notes: '', coords: null, mushaf: emptyMushaf, answers: {}, photos: [] });

function InspectionForm({ activity, userId, queue }) {
  const [form, setForm] = useState(() => emptyForm(activity));
  const [saving, setSaving] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const provinces = useLoad(supervisionApi.provinces);
  // Provinsi kegiatan selalu tersedia walau daftar tidak termuat saat luring.
  const provinceNames = [...new Set([activity.province, ...(provinces.data || []).map(item => item.nama)].filter(Boolean))];
  const items = activity.instrument?.items || [];
  const patch = data => setForm(current => ({ ...current, ...data }));
  const answer = (id, data) => setForm(current => ({ ...current, answers: { ...current.answers, [id]: { ...current.answers[id], ...data } } }));

  // Foto yang diterima server disimpan asli agar detail cetakan tidak hilang; hanya yang terlalu besar atau berformat lain yang diolah.
  const accepted = file => PHOTO_TYPES.includes(file.type) && file.size <= MAX_PHOTO_BYTES;
  const addPhotos = async event => {
    const files = [...event.target.files];
    event.target.value = '';
    setPreparing(true);
    const added = [];
    for (const file of files) {
      try {
        const photo = accepted(file) ? file : await toReportPhoto(file, 4000);
        if (!accepted(photo)) throw new Error(`Foto ${file.name} tidak dapat dipakai. Pilih foto lain.`);
        added.push(photo);
      } catch (error) {
        showToast(error.message);
      }
    }
    setForm(current => ({ ...current, photos: [...current.photos, ...added].slice(0, 20) }));
    setPreparing(false);
  };

  const locate = () => navigator.geolocation?.getCurrentPosition(
    ({ coords }) => patch({ coords: { latitude: Number(coords.latitude.toFixed(6)), longitude: Number(coords.longitude.toFixed(6)) } }),
    () => showToast('Lokasi tidak dapat dibaca. Izinkan akses lokasi atau lanjutkan tanpa koordinat.', 'warning'),
    { enableHighAccuracy: true, timeout: 15000 },
  );

  const submit = async event => {
    event.preventDefault();
    const page = event.currentTarget.parentElement;
    setSaving(true);
    try {
      // Selalu simpan ke perangkat dahulu; pengiriman memakai antrean yang sama saat ada maupun tidak ada sinyal.
      await saveInspection({
        client_key: newKey(), user_id: userId, activity_id: activity.id, photos: form.photos, file_ids: [], saved_at: new Date().toISOString(),
        data: {
          inspected_at: new Date().toISOString(), place: form.place, province: form.province, notes: form.notes, ...form.coords, mushaf: mushafPayload(form.mushaf),
          answers: Object.entries(form.answers).filter(([, value]) => value.answer?.trim()).map(([item_id, value]) => ({ item_id, ...value })),
        },
      });
      setForm(emptyForm(activity));
      showToast('Pemeriksaan tersimpan di perangkat.', 'success');
      await queue.refresh();
      page.scrollIntoView();
      queue.flush();
    } catch {
      showToast('Pemeriksaan belum tersimpan. Periksa ruang penyimpanan perangkat, lalu coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5">
      <Card><MushafFields value={form.mushaf} onChange={mushaf => patch({ mushaf })} /></Card>
      <Card title="Tempat">
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Tempat pemeriksaan" required><input required maxLength={255} className={inputClass} value={form.place} onChange={event => patch({ place: event.target.value })} /></FormField>
          <FormField label="Provinsi"><Select placeholder="Pilih provinsi" options={provinceNames.map(name => [name, name])} value={form.province} onChange={event => patch({ province: event.target.value })} /></FormField>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" icon={MapPin} onClick={locate}>Ambil Koordinat</Button>
          <span role="status" className="text-xs text-ink-muted">{form.coords ? `${form.coords.latitude}, ${form.coords.longitude}` : 'Koordinat belum diambil (opsional).'}</span>
        </div>
      </Card>
      <Card title="Daftar Periksa" subtitle={activity.instrument?.name}>
        <ol className="space-y-5">
          {items.map(item => (
            <li key={item.id}>
              <fieldset>
                <legend className="text-sm font-semibold text-ink">{item.position}. {item.question}{item.required && <span className="text-civic-danger"> *</span>}</legend>
                {item.answer_type === 'YA_TIDAK' ? (
                  <div className="mt-2 flex gap-2">
                    {[['YA', 'Ya'], ['TIDAK', 'Tidak']].map(([value, label]) => (
                      <label key={value} className="flex min-h-[44px] flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border border-line text-sm font-semibold text-ink has-[:checked]:border-brand-700 has-[:checked]:bg-brand-50">
                        <input type="radio" name={item.id} required={item.required} checked={form.answers[item.id]?.answer === value} onChange={() => answer(item.id, { answer: value })} /> {label}
                      </label>
                    ))}
                  </div>
                ) : <textarea rows={2} maxLength={1000} required={item.required} aria-label={item.question} className={`${inputClass} mt-2`} value={form.answers[item.id]?.answer || ''} onChange={event => answer(item.id, { answer: event.target.value })} />}
                <input aria-label={`Catatan butir ${item.position}`} placeholder="Catatan (opsional)" maxLength={1000} className={`${inputClass} mt-2`} value={form.answers[item.id]?.note || ''} onChange={event => answer(item.id, { note: event.target.value })} />
              </fieldset>
            </li>
          ))}
        </ol>
      </Card>
      <Card title="Foto dan Catatan">
        <div className="flex flex-wrap gap-2">
          {PHOTO_INPUTS.map(([label, Icon, input]) => (
            <label key={label} className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-line-strong px-4 text-sm font-semibold text-ink focus-within:ring-2 focus-within:ring-brand-700">
              <Icon className="h-4 w-4" aria-hidden="true" /> {label}
              <input type="file" className="sr-only" {...input} disabled={preparing} onChange={addPhotos} />
            </label>
          ))}
        </div>
        {preparing && <p role="status" className="mt-2 text-xs text-ink-muted">Menyiapkan foto…</p>}
        {form.photos.length > 0 && (
          <ul className="mt-3 space-y-1.5">
            {form.photos.map((photo, index) => (
              <li key={`${photo.name}-${index}`} className="flex items-center justify-between gap-2 text-sm text-ink"><span className="truncate">{photo.name}</span>
                <Button type="button" variant="ghost" size="sm" onClick={() => patch({ photos: form.photos.filter((_, position) => position !== index) })}>Hapus</Button></li>
            ))}
          </ul>
        )}
        <FormField label="Catatan" className="mt-4"><textarea rows={3} maxLength={5000} className={inputClass} value={form.notes} onChange={event => patch({ notes: event.target.value })} /></FormField>
      </Card>
      <Button type="submit" size="lg" className="w-full" disabled={saving || preparing}>Simpan Pemeriksaan</Button>
    </form>
  );
}

// shortcut: isian dan foto aman tanpa sinyal selama halaman ini sudah terbuka; pasang service worker bila tim perlu membukanya saat luring.
export function InspectionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const state = useLoad(() => supervisionApi.getActivity(id), id);
  const queue = useQueue(currentUser.id, id);
  const discard = async item => {
    if (!(await confirmAction({ title: 'Hapus pemeriksaan ini dari perangkat?', message: 'Data dan foto yang belum terkirim akan hilang permanen.', confirmLabel: 'Hapus', variant: 'danger' }))) return;
    await removeInspection(item.client_key);
    queue.refresh();
  };
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Pemeriksaan Lapangan" subtitle="Buka halaman ini selagi ada sinyal. Setelah terbuka, isian dan foto tersimpan di perangkat dan terkirim saat sinyal kembali."
        breadcrumbs={[{ label: 'Pengawasan', path: `/internal/pengawasan/${id}` }, { label: 'Pemeriksaan' }]}
        actions={<Button variant="outline" onClick={() => navigate(`/internal/pengawasan/${id}`)}>Kembali ke Kegiatan</Button>} />
      {queue.items.length > 0 && (
        <Card title={`Menunggu terkirim (${queue.items.length})`} headerAction={<Button size="sm" icon={RefreshCw} disabled={queue.sending} onClick={queue.flush}>{queue.sending ? 'Mengirim…' : 'Kirim Sekarang'}</Button>}>
          <ul className="divide-y divide-line">
            {queue.items.map(item => (
              <li key={item.client_key} className="flex items-start justify-between gap-3 py-2 text-sm">
                <div><p className="font-semibold text-ink">{item.data.mushaf.title}</p><p className="text-xs text-ink-muted">Disimpan {formatTime(item.saved_at)}, {item.photos.length} foto belum terunggah</p>
                  {queue.errors[item.client_key] && <p role="alert" className="text-xs text-civic-danger">{queue.errors[item.client_key]}</p>}</div>
                <Button variant="ghost" size="sm" disabled={queue.sending} onClick={() => discard(item)}>Hapus</Button>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Loaded state={state}>
        {activity => (activity.permissions.record
          ? <InspectionForm activity={activity} userId={currentUser.id} queue={queue} />
          : <Card><p className="text-sm text-ink-muted">Pemeriksaan hanya dapat diisi oleh tim saat kegiatan berlangsung.</p></Card>)}
      </Loaded>
    </div>
  );
}

export default InspectionPage;
