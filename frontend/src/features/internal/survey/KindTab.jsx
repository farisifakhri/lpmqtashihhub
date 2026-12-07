import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Pencil, Trash2, Archive, ArchiveRestore, Lock, GripVertical, ArrowUp, ArrowDown } from 'lucide-react';
import { surveyApi } from '@/api/survey.api';
import { useRowDrag, moveItem } from './useRowDrag';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import { FormField } from '@/components/ui/FormField';
import { Badge } from '@/components/ui/Badge';
import { EmptyState } from '@/components/ui/EmptyState';
import { showToast } from '@/components/ui/toast';
import { inputClass, IKM_CATEGORIES } from './survey-constants';

const EMPTY = { code: '', name: '', description: '', mutu_labels: {}, show_landing: false };

// Jenis survei (IKM, IPAK, IPKP, …) menentukan label mutu bawaan, unsur baku yang ikut dimuat
// saat survei dibuat, dan apakah hasilnya diringkas di landing page.
export function KindTab() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showArchived, setShowArchived] = useState(false);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    surveyApi.listKinds({ include_archived: showArchived ? 'true' : undefined })
      .then((res) => setItems(res.data || []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [showArchived]);

  useEffect(load, [load]);

  const run = async (fn, message) => {
    try { await fn(); showToast(message, 'success'); load(); } catch { /* pesan galat sudah ditampilkan apiClient */ }
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    try {
      // Label kosong tidak dikirim agar tidak menimpa bawaan dengan string kosong.
      const mutu_labels = Object.fromEntries(Object.entries(form.mutu_labels || {}).filter(([, v]) => v?.trim()));
      const body = {
        code: form.code.trim().toUpperCase(),
        name: form.name.trim(),
        description: form.description.trim() || null,
        mutu_labels: Object.keys(mutu_labels).length ? mutu_labels : null,
        show_landing: form.show_landing,
      };
      if (form.id) await surveyApi.updateKind(form.id, body);
      else await surveyApi.createKind(body);
      showToast(form.id ? 'Jenis survei diperbarui.' : 'Jenis survei ditambahkan.', 'success');
      setForm(null);
      load();
    } catch { /* pesan galat sudah ditampilkan apiClient */ } finally {
      setSaving(false);
    }
  };

  // Urutan disimpan optimistis; bila server menolak, daftar dimuat ulang.
  const applyOrder = (from, to) => {
    const next = moveItem(items, from, to);
    if (next === items) return;
    setItems(next);
    surveyApi.reorderKinds(next.map((k) => k.id)).catch(load);
  };
  const drag = useRowDrag(applyOrder);
  const move = (index, delta) => applyOrder(index, index + delta);

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-ink-muted">
          Jenis menentukan label mutu bawaan, unsur baku yang ikut dimuat saat survei dibuat, dan ringkasan di landing page.
        </p>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-xs text-ink-muted">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Tampilkan yang diarsipkan
          </label>
          <Button size="sm" onClick={() => setForm({ ...EMPTY })}><Plus className="w-4 h-4" /> Tambah Jenis</Button>
        </div>
      </div>

      {!loading && !items.length ? (
        <EmptyState title="Belum ada jenis survei" description="Tambahkan jenis seperti IKM, IPAK, atau IPKP." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-surface-subtle text-xs uppercase tracking-wider text-ink-muted">
              <tr>
                <th className="px-3 py-2.5 w-10"><span className="sr-only">Urutan</span></th>
                <th className="px-3 py-2.5">Kode</th>
                <th className="px-3 py-2.5">Nama & Keterangan</th>
                <th className="px-3 py-2.5">Landing Page</th>
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line bg-white">
              {items.map((k, index) => (
                <tr key={k.id} className={`${k.is_archived ? 'opacity-60' : ''}${drag.isOver(index) ? ' bg-brand-50' : ''}`} {...drag.rowProps(index)}>
                  <td className="px-3 py-2.5 text-ink-muted">
                    <div className="flex items-center gap-0.5">
                      <GripVertical className="w-4 h-4 cursor-grab" {...drag.gripProps(index)} />
                      <button type="button" aria-label={`Naikkan ${k.name}`} disabled={index === 0}
                        className="disabled:opacity-30" onClick={() => move(index, -1)}><ArrowUp className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={`Turunkan ${k.name}`} disabled={index === items.length - 1}
                        className="disabled:opacity-30" onClick={() => move(index, 1)}><ArrowDown className="w-3.5 h-3.5" /></button>
                    </div>
                  </td>
                  <td className="px-3 py-2.5">
                    <span className="font-mono text-xs font-bold text-ink">{k.code}</span>
                    {k.is_standard && <Badge variant="info" className="ml-1.5" icon={<Lock className="w-3 h-3" />}>Baku</Badge>}
                    {k.is_archived && <Badge variant="default" className="ml-1.5">Diarsipkan</Badge>}
                  </td>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-ink">{k.name}</p>
                    {k.description && <p className="text-xs text-ink-muted">{k.description}</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    {k.show_landing ? <Badge variant="success">Tampil</Badge> : <span className="text-xs text-ink-muted">Tidak</span>}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ghost" aria-label={`Ubah ${k.name}`}
                        onClick={() => setForm({
                          id: k.id, code: k.code, name: k.name, description: k.description || '',
                          mutu_labels: k.mutu_labels || {}, show_landing: k.show_landing, is_standard: k.is_standard,
                        })}><Pencil className="w-4 h-4" /></Button>
                      <Button size="sm" variant="ghost" aria-label={k.is_archived ? `Pulihkan ${k.name}` : `Arsipkan ${k.name}`}
                        onClick={() => run(() => surveyApi.updateKind(k.id, { is_archived: !k.is_archived }),
                          k.is_archived ? 'Jenis survei dipulihkan.' : 'Jenis survei diarsipkan.')}>
                        {k.is_archived ? <ArchiveRestore className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                      </Button>
                      {/* Jenis baku dikunci: kodenya dipakai data lama dan logika unsur baku. */}
                      <Button size="sm" variant="ghost" aria-label={`Hapus ${k.name}`} disabled={k.is_standard}
                        title={k.is_standard ? 'Jenis baku tidak dapat dihapus; arsipkan bila tidak dipakai.' : undefined}
                        onClick={() => run(() => surveyApi.deleteKind(k.id), 'Jenis survei dihapus.')}>
                        <Trash2 className="w-4 h-4 text-civic-danger" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal isOpen={!!form} onClose={() => setForm(null)} title={form?.id ? 'Ubah Jenis Survei' : 'Tambah Jenis Survei'} size="md">
        {form && (
          <form onSubmit={save} className="space-y-4">
            <FormField label="Kode jenis" required
              hint={form.is_standard
                ? 'Jenis baku: kode dikunci karena dipakai survei dan unsur yang sudah ada.'
                : 'Huruf besar tanpa spasi, mis. IPKP. Dipakai menandai survei dan unsur milik jenis ini.'}>
              <input className={inputClass} value={form.code} minLength={2} maxLength={20} required readOnly={form.is_standard}
                aria-readonly={form.is_standard || undefined} pattern="[A-Za-z0-9_]+"
                onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} />
            </FormField>
            <FormField label="Nama jenis" required hint="Nama lengkap yang tampil di hasil survei, mis. Indeks Persepsi Kualitas Pelayanan.">
              <input className={inputClass} value={form.name} minLength={3} maxLength={255} required
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </FormField>
            <FormField label="Keterangan" hint="Opsional. Penjelasan singkat untuk admin lain.">
              <textarea className={inputClass} rows={2} maxLength={2000} value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </FormField>
            <FormField label="Label mutu bawaan" hint="Dipakai bila survei tidak menetapkan labelnya sendiri. Kosongkan untuk memakai label IKM.">
              <div className="grid gap-2 sm:grid-cols-2">
                {IKM_CATEGORIES.slice().reverse().map((c) => (
                  <label key={c.mutu} className="flex items-center gap-2 text-xs font-semibold text-ink">
                    <span className="w-14 shrink-0">Mutu {c.mutu}</span>
                    <input className={inputClass} aria-label={`Label mutu ${c.mutu}`} maxLength={60} placeholder={c.kinerja}
                      value={form.mutu_labels?.[c.mutu] || ''}
                      onChange={(e) => setForm({ ...form, mutu_labels: { ...form.mutu_labels, [c.mutu]: e.target.value } })} />
                  </label>
                ))}
              </div>
            </FormField>
            <label className="flex items-start gap-2 text-sm text-ink">
              <input type="checkbox" className="mt-1" checked={form.show_landing}
                onChange={(e) => setForm({ ...form, show_landing: e.target.checked })} />
              <span>
                Tampilkan di landing page
                <span className="block text-xs text-ink-muted">Ringkasan survei terbaru jenis ini muncul di halaman depan bila sudah ada responden.</span>
              </span>
            </label>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setForm(null)}>Batal</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan'}</Button>
            </div>
          </form>
        )}
      </Modal>
    </section>
  );
}
