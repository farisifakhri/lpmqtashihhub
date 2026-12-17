import React, { useCallback, useEffect, useState } from 'react';
import { Edit2, Plus, Trash2, X } from 'lucide-react';
import { complaintApi } from '@/api/complaint.api';

const SECTIONS = [
  {
    type: 'KESALAHAN_CETAK',
    title: "Kategori Kesalahan — Pengaduan Kesalahan Cetak Mushaf Al-Qur'an",
    description: 'Pilihan "Kategori Kesalahan" pada setiap informasi kesalahan di formulir publik.',
  },
  {
    type: 'PELAYANAN',
    title: 'Kategori Pengaduan — Pengaduan Pelayanan Surat Tanda Tashih/Izin Edar',
    description: 'Pilihan "Kategori Pengaduan" pada formulir pengaduan pelayanan.',
  },
];

const EMPTY_FORM = { name: '', sort_order: '' };

function CategorySection({ type, title, description }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await complaintApi.listCategories(type);
      setItems(res?.data || []);
    } catch (err) {
      setError(err.message || 'Kategori tidak dapat dimuat.');
    } finally {
      setLoading(false);
    }
  }, [type]);

  useEffect(() => { load(); }, [load]);

  const openForm = (item = null) => {
    setEditing(item);
    setForm(item
      ? { name: item.name, sort_order: String(item.sort_order) }
      : { name: '', sort_order: String(items.reduce((max, row) => Math.max(max, row.sort_order), 0) + 1) });
    setFormError('');
    setFormOpen(true);
  };

  const save = async (event) => {
    event.preventDefault();
    const name = form.name.trim();
    if (name.length < 2 || name.length > 120) {
      setFormError('Nama kategori harus berisi 2 sampai 120 karakter.');
      return;
    }
    const payload = { name, sort_order: Number(form.sort_order) || 0 };
    setSaving(true);
    setFormError('');
    try {
      if (editing) await complaintApi.updateCategory(editing.id, payload);
      else await complaintApi.createCategory({ type, ...payload });
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err.message || 'Kategori tidak dapat disimpan.');
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    setDeleting(true);
    try {
      await complaintApi.deleteCategory(toDelete.id);
      setToDelete(null);
      await load();
    } catch (err) {
      setToDelete(null);
      setError(err.message || 'Kategori tidak dapat dihapus.');
    } finally {
      setDeleting(false);
    }
  };

  const titleId = `complaint-category-${type}`;
  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h3 id={titleId} className="text-base font-bold text-ink">{title}</h3>
          <p className="mt-0.5 text-sm text-ink-muted">{description}</p>
        </div>
        <button type="button" onClick={() => openForm()} className="inline-flex items-center justify-center gap-2 rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-600">
          <Plus className="h-4 w-4" /> Tambah Kategori
        </button>
      </div>

      {error && <p role="alert" className="rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-3 text-sm text-civic-danger">{error}</p>}

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface shadow-sm" aria-busy={loading}>
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="border-b border-line bg-surface-subtle text-xs font-bold uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="w-24 px-4 py-3">Urutan</th>
              <th scope="col" className="px-4 py-3">Nama Kategori</th>
              <th scope="col" className="w-32 px-4 py-3 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading ? (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-ink-muted">Memuat kategori...</td></tr>
            ) : items.length ? items.map((item) => (
              <tr key={item.id}>
                <td className="px-4 py-3 text-ink-muted">{item.sort_order}</td>
                <td className="px-4 py-3 font-semibold text-ink">{item.name}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-center gap-1.5">
                    <button type="button" onClick={() => openForm(item)} aria-label={`Edit kategori ${item.name}`} title="Edit kategori" className="rounded-lg border border-line p-2 text-ink-muted hover:bg-surface-subtle hover:text-brand-700"><Edit2 className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setToDelete(item)} aria-label={`Hapus kategori ${item.name}`} title="Hapus kategori" className="rounded-lg border border-line p-2 text-civic-danger hover:bg-civic-dangerSoft"><Trash2 className="h-4 w-4" /></button>
                  </div>
                </td>
              </tr>
            )) : (
              <tr><td colSpan={3} className="px-4 py-8 text-center text-sm text-ink-muted">Belum ada kategori.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby={`${titleId}-form`}>
          <form onSubmit={save} className="w-full max-w-lg rounded-2xl border border-line bg-surface p-5 shadow-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between border-b border-line pb-4">
              <div>
                <h3 id={`${titleId}-form`} className="text-lg font-bold text-ink">{editing ? 'Edit Kategori' : 'Tambah Kategori'}</h3>
                <p className="mt-1 text-sm text-ink-muted">Pengaduan yang sudah masuk tetap menyimpan nama kategori saat dikirim.</p>
              </div>
              <button type="button" onClick={() => setFormOpen(false)} aria-label="Tutup form kategori" className="rounded-lg p-2 text-ink-muted hover:bg-surface-subtle"><X className="h-5 w-5" /></button>
            </div>
            <div className="space-y-4">
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-ink">Nama Kategori</span>
                <input autoFocus required minLength={2} maxLength={120} value={form.name}
                  onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none" />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-semibold text-ink">Urutan Tampil</span>
                <input type="number" min={0} max={9999} value={form.sort_order}
                  onChange={(event) => setForm((current) => ({ ...current, sort_order: event.target.value }))}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2.5 text-sm text-ink focus:border-brand-600 focus:outline-none" />
              </label>
            </div>
            {formError && <p className="mt-4 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-sm text-civic-danger" role="alert">{formError}</p>}
            <div className="mt-6 flex justify-end gap-2 border-t border-line pt-4">
              <button type="button" onClick={() => setFormOpen(false)} disabled={saving} className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold text-ink">Batal</button>
              <button type="submit" disabled={saving} className="rounded-xl bg-brand-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-800 disabled:opacity-50">{saving ? 'Menyimpan...' : 'Simpan'}</button>
            </div>
          </form>
        </div>
      )}

      {toDelete && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby={`${titleId}-delete`}>
          <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-xl">
            <h3 id={`${titleId}-delete`} className="text-lg font-bold text-ink">Hapus Kategori?</h3>
            <p className="mt-2 text-sm leading-6 text-ink-muted">Kategori “{toDelete.name}” tidak lagi dapat dipilih pada formulir. Pengaduan yang sudah masuk tidak berubah.</p>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setToDelete(null)} disabled={deleting} className="rounded-xl border border-line px-4 py-2 text-sm font-semibold text-ink">Batal</button>
              <button type="button" onClick={confirmDelete} disabled={deleting} className="inline-flex items-center gap-2 rounded-xl bg-civic-danger px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"><Trash2 className="h-4 w-4" />{deleting ? 'Menghapus...' : 'Hapus'}</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/** Kelola Landing Page > Pengaduan > Kategori Pengaduan: CRUD kategori untuk kedua formulir pengaduan publik. */
export function ComplaintCategoryManagement() {
  return (
    <div className="space-y-8">
      {SECTIONS.map((section) => <CategorySection key={section.type} {...section} />)}
    </div>
  );
}

export default ComplaintCategoryManagement;
