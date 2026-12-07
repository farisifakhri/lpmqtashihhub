import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Pencil, Trash2, Copy, Lock, X } from 'lucide-react';
import { surveyApi } from '@/api/survey.api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { FormField } from '@/components/ui/FormField';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { showToast } from '@/components/ui/toast';
import { inputClass, OPTION_PRESETS, unsurLabel, unsurForSurvey } from './survey-constants';

const EMPTY = { text: '', type: 'PILIHAN', survey_id: '', unsur_id: '', options: OPTION_PRESETS[0].options, original: { text: '', type: 'PILIHAN', options: OPTION_PRESETS[0].options } };

// Bank soal dikelompokkan per unsur (urutan dari server); pertanyaan lama tanpa unsur di grup terakhir.
const groupByUnsur = (questions) => {
  const groups = new Map();
  for (const q of questions) {
    const key = q.unsur_id || 'none';
    if (!groups.has(key)) groups.set(key, { unsur: q.unsur, items: [] });
    groups.get(key).items.push(q);
  }
  return [...groups.values()];
};

export function QuestionBankTab() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [surveyFilter, setSurveyFilter] = useState('');
  const [unsurFilter, setUnsurFilter] = useState('');
  const [unsurList, setUnsurList] = useState([]);
  const [surveyList, setSurveyList] = useState([]);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(() => {
    const req = ++requestId.current;
    setLoading(true);
    surveyApi.listQuestions({ search: debouncedSearch || undefined, unsur_id: unsurFilter || undefined, survey_id: surveyFilter || undefined })
      .then((res) => { if (req === requestId.current) setItems(res.data || []); })
      .catch(() => {})
      .finally(() => { if (req === requestId.current) setLoading(false); });
  }, [debouncedSearch, unsurFilter, surveyFilter]);

  useEffect(load, [load]);
  useEffect(() => { surveyApi.listUnsur().then((r) => setUnsurList(r.data || [])).catch(() => {}); }, []);
  useEffect(() => { surveyApi.listSurveys().then((r) => setSurveyList(r.data || [])).catch(() => {}); }, []);
  const formUnsur = unsurList.find((u) => u.id === form?.unsur_id);
  // Filter unsur hanya menawarkan unsur milik survei terpilih (mis. survei IKM → unsur IKM saja).
  const unsurPilihan = unsurForSurvey(unsurList, surveyFilter, surveyList.find((sv) => sv.id === surveyFilter)?.kind);
  const gantiSurveiFilter = (survey_id) => {
    setSurveyFilter(survey_id);
    const tetapBerlaku = unsurForSurvey(unsurList, survey_id, surveyList.find((sv) => sv.id === survey_id)?.kind).some((u) => u.id === unsurFilter);
    if (!tetapBerlaku) setUnsurFilter('');
  };

  // Pertanyaan terkunci: isi lama tetap utuh demi jawaban responden, tetapi admin tidak perlu
  // menduplikat manual lalu mencari salinannya — menyimpan isi yang berubah langsung membuat versi baru.
  const isiBerubah = (f) => f.text !== f.original.text
    || f.type !== f.original.type
    || f.options.length !== f.original.options.length
    || f.options.some((o, i) => o.label !== f.original.options[i]?.label || o.value !== f.original.options[i]?.value);
  const buatVersiBaru = form?.locked && isiBerubah(form);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      const body = { text: form.text, type: form.type, unsur_id: form.unsur_id, survey_id: form.survey_id || null, options: form.type === 'PILIHAN' ? form.options : [] };
      if (buatVersiBaru) {
        await surveyApi.createQuestion(body);
        showToast('Versi baru dibuat. Pertanyaan lama tetap tersimpan beserta jawabannya.', 'success', 4000);
      } else if (form.id) {
        await surveyApi.updateQuestion(form.id, body);
        showToast('Pertanyaan diperbarui.', 'success');
      } else {
        await surveyApi.createQuestion(body);
        showToast('Pertanyaan ditambahkan.', 'success');
      }
      setForm(null);
      load();
    } catch { /* pesan galat sudah ditampilkan apiClient */ } finally {
      setSaving(false);
    }
  };

  const run = async (fn, message, duration) => {
    try { await fn(); showToast(message, 'success', duration); load(); } catch { /* sudah ditampilkan */ }
  };

  const removeQuestion = (q) => {
    const answers = q._count?.answers || 0;
    const surveys = q.items?.length ? ` dan dikeluarkan dari survei ${q.items.map((i) => i.survey.name).join(', ')}` : '';
    // Hapus tanpa konfirmasi; jawaban responden atas pertanyaan ini ikut terhapus bila ada.
    const note = answers ? ` beserta ${answers} jawabannya` : '';
    run(() => surveyApi.deleteQuestion(q.id, answers ? 'true' : undefined), `Pertanyaan dihapus${note}${surveys}.`, 500);
  };

  const setOption = (index, patch) =>
    setForm({ ...form, options: form.options.map((o, i) => (i === index ? { ...o, ...patch } : o)) });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted">Pertanyaan yang sudah dijawab tetap bisa diubah: teks, tipe, atau opsi yang berubah tersimpan sebagai versi baru agar jawaban lama tidak berubah arti. Unsur dan penempatan survei langsung diperbarui.</p>
        <div className="flex items-center gap-2">
          <select className={`${inputClass} w-56`} aria-label="Filter survei" value={surveyFilter} onChange={(e) => gantiSurveiFilter(e.target.value)}>
            <option value="">Semua survei</option>
            {surveyList.map((sv) => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
          </select>
          <select className={`${inputClass} w-56`} aria-label="Filter unsur" value={unsurFilter} onChange={(e) => setUnsurFilter(e.target.value)}>
            <option value="">Semua unsur</option>
            {unsurPilihan.map((u) => <option key={u.id} value={u.id}>{unsurLabel(u)}</option>)}
          </select>
          <input className={`${inputClass} w-56`} placeholder="Cari pertanyaan…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Cari pertanyaan" />
          <Button size="sm" onClick={() => setForm({ ...EMPTY, survey_id: surveyFilter, unsur_id: unsurFilter })}><Plus className="w-4 h-4" /> Tambah Pertanyaan</Button>
        </div>
      </div>

      {!loading && !items.length ? (
        <EmptyState title={surveyFilter || unsurFilter || debouncedSearch ? 'Tidak ada pertanyaan yang cocok' : 'Belum ada pertanyaan'}
          description={surveyFilter || unsurFilter || debouncedSearch ? 'Ubah atau kosongkan filter untuk melihat pertanyaan lain.' : 'Tambahkan pertanyaan beserta opsi jawabannya, lalu masukkan ke survei.'} />
      ) : (
        <div className="space-y-5">
          {groupByUnsur(items).map((group) => (
          <section key={group.unsur?.id || 'none'} className="space-y-2.5" aria-label={group.unsur ? `Pertanyaan unsur ${group.unsur.name}` : 'Pertanyaan tanpa unsur'}>
            <h3 className="text-sm font-bold text-ink">
              {group.unsur ? unsurLabel(group.unsur) : 'Belum dikelompokkan ke unsur'}
              <span className="ml-2 text-xs font-normal text-ink-muted">{group.items.length} pertanyaan</span>
            </h3>
          {group.items.map((q) => {
            const locked = q._count?.answers > 0;
            return (
              <article key={q.id} className="rounded-xl border border-line bg-white p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="flex-1 min-w-0 text-sm text-ink">{q.text}</p>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={q.type === 'PILIHAN' ? 'info' : 'default'}>{q.type === 'PILIHAN' ? 'Pilihan' : 'Esai'}</Badge>
                    {locked && <Badge variant="warning" icon={<Lock className="w-3 h-3" />} title="Sudah dijawab responden: perubahan isi disimpan sebagai versi baru.">Sudah dijawab</Badge>}
                  </div>
                </div>
                {q.options?.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {q.options.map((o) => (
                      <span key={o.id} className="rounded-md border border-line bg-surface-subtle px-2 py-0.5 text-xs text-ink">
                        {o.label} <strong className="text-brand-800">({o.value})</strong>
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-ink-muted">
                    {q.items?.length ? `Dipakai di: ${q.items.map((i) => i.survey.name).join(", ")}` : 'Belum dipakai di survei'} · {q._count?.answers || 0} jawaban
                  </span>
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="ghost" aria-label="Ubah pertanyaan"
                      title={locked ? 'Sudah dijawab: mengubah isinya akan tersimpan sebagai versi baru.' : undefined}
                      onClick={() => {
                        const options = q.options.map(({ label, value }) => ({ label, value }));
                        setForm({ id: q.id, locked, text: q.text, type: q.type, survey_id: '', unsur_id: q.unsur_id || '', options, original: { text: q.text, type: q.type, options } });
                      }}><Pencil className="w-4 h-4" /></Button>
                    <Button size="sm" variant="ghost" aria-label="Duplikat pertanyaan" onClick={() => run(() => surveyApi.duplicateQuestion(q.id), 'Pertanyaan diduplikat.')}><Copy className="w-4 h-4" /></Button>
                    {/* Pertanyaan yang sudah dijawab tetap bisa dihapus, tetapi jawabannya ikut hilang → dikonfirmasi dulu. */}
                    <Button size="sm" variant="ghost" aria-label="Hapus pertanyaan"
                      title={locked ? 'Pertanyaan sudah dijawab; penghapusan ikut membuang jawabannya.' : undefined}
                      onClick={() => removeQuestion(q)}>
                      <Trash2 className="w-4 h-4 text-civic-danger" />
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
          </section>
          ))}
        </div>
      )}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.id ? 'Ubah Pertanyaan' : 'Tambah Pertanyaan'} size="lg">
        {form && (
          <form onSubmit={save} className="space-y-4">
            <FormField label="Nama survei" hint="Opsional. Pertanyaan langsung masuk ke susunan survei ini; kosongkan bila hanya disimpan di bank soal.">
              <select className={inputClass} value={form.survey_id} onChange={(e) => {
                const survey_id = e.target.value;
                // Unsur khusus survei lain tidak berlaku lagi setelah survei diganti.
                const keep = unsurForSurvey(unsurList, survey_id, surveyList.find((sv) => sv.id === survey_id)?.kind).some((u) => u.id === form.unsur_id);
                setForm({ ...form, survey_id, unsur_id: keep ? form.unsur_id : '' });
              }}>
                <option value="">Tidak dimasukkan ke survei</option>
                {surveyList.map((sv) => <option key={sv.id} value={sv.id}>{sv.name}</option>)}
              </select>
            </FormField>
            <FormField label="Unsur" required hint={formUnsur?.definition || 'Pertanyaan akan muncul di Pemilihan Survei saat unsur ini dipilih.'}>
              <select className={inputClass} required value={form.unsur_id} onChange={(e) => setForm({ ...form, unsur_id: e.target.value })}>
                <option value="">Pilih unsur…</option>
                {unsurForSurvey(unsurList, form.survey_id, surveyList.find((sv) => sv.id === form.survey_id)?.kind).map((u) => <option key={u.id} value={u.id}>{unsurLabel(u)}</option>)}
              </select>
            </FormField>
            <FormField label="Teks pertanyaan" required hint={form.locked ? 'Sudah dijawab responden: mengubah teks, tipe, atau opsi akan tersimpan sebagai versi baru, bukan menimpa yang lama.' : undefined}>
              <textarea className={inputClass} rows={3} minLength={5} maxLength={2000} required
                value={form.text} onChange={(e) => setForm({ ...form, text: e.target.value })} />
            </FormField>
            <fieldset className="space-y-1.5">
              <legend className="text-[13px] font-semibold text-ink">Tipe</legend>
              <div className="flex gap-4 text-sm">
                {[['PILIHAN', 'Pilihan (skala nilai)'], ['ESAI', 'Esai (isian bebas, tidak dihitung ke indeks)']].map(([value, label]) => (
                  <label key={value} className="flex items-center gap-2">
                    <input type="radio" name="question-type" value={value} checked={form.type === value} onChange={() => setForm({ ...form, type: value })} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>

            {form.type === 'PILIHAN' && (
              <fieldset className="space-y-2.5 rounded-xl border border-line bg-surface-subtle/50 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-semibold text-ink">Isi cepat:</span>
                  {OPTION_PRESETS.map((p) => (
                    <Button key={p.id} type="button" size="sm" variant="outline" onClick={() => setForm({ ...form, options: p.options })}>{p.label}</Button>
                  ))}
                </div>
                <p className="text-xs text-ink-muted">Nilai tertinggi = jawaban terbaik (4 untuk skala 1–4, 5 untuk skala Likert 1–5), 1 = terburuk. Untuk pertanyaan negatif (mis. pungutan liar), "Tidak pernah" bernilai tertinggi.</p>
                {form.options.map((o, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input className={inputClass} aria-label={`Label opsi ${i + 1}`} value={o.label} required maxLength={150} onChange={(e) => setOption(i, { label: e.target.value })} />
                    <select className={`${inputClass} w-24`} aria-label={`Nilai opsi ${i + 1}`} value={o.value} onChange={(e) => setOption(i, { value: Number(e.target.value) })}>
                      {[5, 4, 3, 2, 1].map((v) => <option key={v} value={v}>{v}</option>)}
                    </select>
                    <Button type="button" size="sm" variant="ghost" aria-label={`Hapus opsi ${i + 1}`} disabled={form.options.length <= 2}
                      onClick={() => setForm({ ...form, options: form.options.filter((_, idx) => idx !== i) })}>
                      <X className="w-4 h-4" />
                    </Button>
                  </div>
                ))}
                {form.options.length < 10 && (
                  <Button type="button" size="sm" variant="ghost" onClick={() => setForm({ ...form, options: [...form.options, { label: '', value: 1 }] })}>
                    <Plus className="w-4 h-4" /> Tambah opsi
                  </Button>
                )}
              </fieldset>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : buatVersiBaru ? 'Simpan sebagai Versi Baru' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
