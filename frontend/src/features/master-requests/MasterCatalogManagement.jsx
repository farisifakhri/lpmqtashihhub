import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Eye,
  EyeOff,
  ExternalLink,
  Info,
  Library,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { showToast } from '@/components/ui/toast';
import { masterRequestApi } from '@/api/master-request.api';
import { MASTER_CATEGORIES, masterCategoryLabel } from './master-request.constants';

// Sama dengan validator backend: alamat web lengkap http(s) tanpa spasi.
const URL_PATTERN = /^https?:\/\/[^\s]+$/i;

const BLANK_FORM = { name: '', category: 'MUSHAF', download_url: '', display_order: '', is_active: true };

const toForm = (item) => ({
  name: item.name || '',
  category: item.category || 'LAINNYA',
  download_url: item.download_url || '',
  display_order: item.display_order == null ? '' : String(item.display_order),
  is_active: Boolean(item.is_active),
});

/** Validasi sisi klien; aturan yang sama ditegakkan ulang oleh backend. */
export function validateCatalogForm(form) {
  const errors = {};
  const name = form.name.trim();
  if (name.length < 3) errors.name = 'Nama master minimal 3 karakter.';
  else if (name.length > 255) errors.name = 'Nama master maksimal 255 karakter.';
  const url = form.download_url.trim();
  if (url && !URL_PATTERN.test(url)) {
    errors.download_url = 'Tautan unduh harus berupa alamat web lengkap yang diawali "https://" atau "http://".';
  }
  if (String(form.display_order).trim() !== '' && !/^\d{1,4}$/.test(String(form.display_order).trim())) {
    errors.display_order = 'Urutan berupa angka 0 sampai 9999.';
  }
  return errors;
}

const toPayload = (form) => ({
  name: form.name.trim(),
  category: form.category,
  download_url: form.download_url.trim() || null,
  ...(String(form.display_order).trim() !== '' ? { display_order: Number(form.display_order) } : {}),
  is_active: form.is_active,
});

const sortItems = (list) => [...list].sort((a, b) =>
  (a.display_order - b.display_order) || a.name.localeCompare(b.name, 'id'));

const inputClass = (hasError) =>
  `w-full rounded-lg border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-lpmq-green ${
    hasError ? 'border-civic-danger' : 'border-line'
  }`;

const FieldError = ({ id, message }) => (message
  ? <p id={id} className="mt-1 text-xs font-medium text-civic-danger">{message}</p>
  : null);

function CatalogFormModal({ item, onClose, onSaved }) {
  const isNew = !item;
  const [form, setForm] = useState(() => (item ? toForm(item) : BLANK_FORM));
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState(null);
  const [saving, setSaving] = useState(false);

  const set = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setErrors((prev) => ({ ...prev, [key]: undefined }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const found = validateCatalogForm(form);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const payload = toPayload(form);
      const res = isNew
        ? await masterRequestApi.createCatalogItem(payload)
        : await masterRequestApi.updateCatalogItem(item.id, payload);
      const saved = res?.data;
      showToast(isNew ? `Master "${saved?.name || payload.name}" ditambahkan.` : `Master "${saved?.name || payload.name}" diperbarui.`, 'success');
      onSaved(saved || { ...item, ...payload });
    } catch (err) {
      const fieldErrors = {};
      for (const issue of err?.data?.errors || []) {
        if (issue?.field && issue?.message && !fieldErrors[issue.field]) fieldErrors[issue.field] = issue.message;
      }
      setErrors(fieldErrors);
      setServerError(err?.message || 'Master belum dapat disimpan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen onClose={saving ? undefined : onClose} size="lg"
      title={isNew ? 'Tambah Master' : 'Ubah Master'}
      description="Nama master tampil di formulir permohonan penerbit. Tautan unduh dicantumkan pada surat persetujuan.">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div>
          <label htmlFor="catalog-name" className="mb-1 block text-xs font-semibold text-ink">
            Nama Master <span aria-hidden="true" className="text-civic-danger">*</span>
          </label>
          <input id="catalog-name" value={form.name} maxLength={255} autoFocus
            onChange={(e) => set('name', e.target.value)} placeholder="Contoh: Mushaf 30 Juz Khat Usman Toha"
            aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? 'catalog-name-error' : undefined}
            className={inputClass(errors.name)} />
          <FieldError id="catalog-name-error" message={errors.name} />
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div>
            <label htmlFor="catalog-category" className="mb-1 block text-xs font-semibold text-ink">Kategori di Formulir</label>
            <select id="catalog-category" value={form.category} onChange={(e) => set('category', e.target.value)}
              className={inputClass(errors.category)}>
              {MASTER_CATEGORIES.map((category) => <option key={category.id} value={category.id}>{category.label}</option>)}
            </select>
            <FieldError id="catalog-category-error" message={errors.category} />
          </div>
          <div>
            <label htmlFor="catalog-order" className="mb-1 block text-xs font-semibold text-ink">Urutan</label>
            <input id="catalog-order" inputMode="numeric" value={form.display_order}
              onChange={(e) => set('display_order', e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder={isNew ? 'Otomatis' : ''}
              aria-invalid={Boolean(errors.display_order)} aria-describedby={errors.display_order ? 'catalog-order-error' : undefined}
              className={inputClass(errors.display_order)} />
            <FieldError id="catalog-order-error" message={errors.display_order} />
          </div>
        </div>

        <div>
          <label htmlFor="catalog-url" className="mb-1 block text-xs font-semibold text-ink">Tautan Unduh</label>
          <input id="catalog-url" type="url" inputMode="url" value={form.download_url} maxLength={1000}
            onChange={(e) => set('download_url', e.target.value)} placeholder="https://drive.google.com/..."
            aria-invalid={Boolean(errors.download_url)}
            aria-describedby={`catalog-url-hint${errors.download_url ? ' catalog-url-error' : ''}`}
            className={inputClass(errors.download_url)} />
          <p id="catalog-url-hint" className="mt-1 text-[11px] text-ink-muted">
            Pastikan tautan dapat dibuka penerbit. Bila dikosongkan, surat menuliskan bahwa tautan akan disampaikan terpisah.
          </p>
          <FieldError id="catalog-url-error" message={errors.download_url} />
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-line px-3 py-2.5 text-sm text-ink">
          <input type="checkbox" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-lpmq-green" />
          <span>
            <span className="font-semibold">Tampilkan di formulir permohonan</span>
            <span className="block text-xs text-ink-muted">Hilangkan centang untuk menyembunyikan master tanpa menghapusnya.</span>
          </span>
        </label>

        {serverError && (
          <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-3 py-2 text-xs font-medium text-civic-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{serverError}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={saving}
            className="rounded-lg px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-60">Batal</button>
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg bg-lpmq-green px-4 py-2 text-xs font-bold text-white hover:bg-lpmq-dark disabled:opacity-60">
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            {isNew ? 'Simpan Master' : 'Simpan Perubahan'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeleteCatalogModal({ item, onClose, onDeleted, onHide }) {
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const remove = async () => {
    setBusy('delete');
    setError(null);
    try {
      await masterRequestApi.deleteCatalogItem(item.id);
      showToast(`Master "${item.name}" dihapus.`, 'success');
      onDeleted(item);
    } catch (err) {
      setError(err?.message || 'Master belum dapat dihapus.');
    } finally {
      setBusy(null);
    }
  };

  const hide = async () => {
    setBusy('hide');
    try {
      await onHide(item);
      onClose();
    } catch (err) {
      setError(err?.message || 'Master belum dapat disembunyikan.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <Modal isOpen onClose={busy ? undefined : onClose} size="md" title="Hapus Master?">
      <div className="space-y-4 text-sm text-ink">
        <p>
          Master <span className="font-semibold">&ldquo;{item.name}&rdquo;</span> akan dihapus dari daftar dan tidak dapat dipilih lagi
          di formulir. Permohonan dan surat yang sudah ada tetap menyimpan nama master ini.
        </p>
        {error && (
          <p role="alert" className="flex items-start gap-1.5 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-3 py-2 text-xs font-medium text-civic-danger">
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />{error}
          </p>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={Boolean(busy)}
            className="rounded-lg px-3 py-2 text-xs font-semibold text-ink-muted hover:text-ink disabled:opacity-60">Batal</button>
          {error && item.is_active && (
            <button type="button" onClick={hide} disabled={Boolean(busy)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line px-4 py-2 text-xs font-bold text-ink hover:bg-surface-subtle disabled:opacity-60">
              {busy === 'hide' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />}
              Sembunyikan dari Formulir
            </button>
          )}
          <button type="button" onClick={remove} disabled={Boolean(busy)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-civic-danger px-4 py-2 text-xs font-bold text-white hover:opacity-90 disabled:opacity-60">
            {busy === 'delete' ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
            Hapus Master
          </button>
        </div>
      </div>
    </Modal>
  );
}

/**
 * Tab "Kelola Master" pada menu Permohonan Master: CRUD nama master & tautan unduhnya.
 * Nama yang ditampilkan menjadi pilihan di formulir penerbit; saat surat persetujuan disusun,
 * nama dan tautan setiap master yang dimohon disalin ke surat.
 */
export const MasterCatalogManagement = () => {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // null | { item } (item null = tambah baru)
  const [deleting, setDeleting] = useState(null);
  const [togglingId, setTogglingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await masterRequestApi.listCatalog();
      setItems(sortItems(Array.isArray(res?.data) ? res.data : []));
    } catch (err) {
      setError(err?.message || 'Daftar master belum dapat dimuat.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const upsert = (saved) => setItems((prev) => sortItems(
    prev.some((it) => it.id === saved.id) ? prev.map((it) => (it.id === saved.id ? saved : it)) : [...prev, saved],
  ));

  const setActive = async (item, isActive) => {
    const res = await masterRequestApi.updateCatalogItem(item.id, { is_active: isActive });
    upsert(res?.data || { ...item, is_active: isActive });
    showToast(isActive ? `"${item.name}" kembali tampil di formulir.` : `"${item.name}" disembunyikan dari formulir.`, 'success');
  };

  const toggleActive = async (item) => {
    setTogglingId(item.id);
    try {
      await setActive(item, !item.is_active);
    } catch (err) {
      showToast(err?.message || 'Status tampil master belum dapat diubah.');
    } finally {
      setTogglingId(null);
    }
  };

  const stats = useMemo(() => ({
    total: items.length,
    shown: items.filter((item) => item.is_active).length,
    noLink: items.filter((item) => !item.download_url).length,
  }), [items]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-base font-bold text-ink">Daftar Master Mushaf</h2>
          <p className="mt-0.5 text-xs text-ink-muted" data-testid="catalog-summary">
            {stats.total} master · {stats.shown} tampil di formulir
            {stats.noLink > 0 && <span className="font-semibold text-civic-warning"> · {stats.noLink} belum punya tautan unduh</span>}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={load} aria-label="Muat ulang daftar master"
            className="inline-flex items-center gap-1.5 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-ink hover:bg-surface-subtle">
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
          <button type="button" onClick={() => setEditing({ item: null })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-lpmq-green px-4 py-2 text-xs font-bold text-white hover:bg-lpmq-dark">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Tambah Master
          </button>
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-civic-infoLine bg-civic-infoSoft px-3 py-2 text-xs text-ink">
        <Info className="mt-0.5 h-4 w-4 shrink-0 text-civic-info" aria-hidden="true" />
        <p>
          Master yang <span className="font-semibold">tampil</span> menjadi pilihan di formulir permohonan penerbit. Saat surat
          persetujuan disusun, nama dan tautan unduh setiap master yang dimohon disalin ke surat. Perubahan tautan sesudahnya
          hanya masuk ke surat yang belum ditandatangani bila isi surat diperbarui.
        </p>
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2 rounded-lg border border-civic-dangerLine bg-civic-dangerSoft px-4 py-3 text-sm text-civic-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" /> {error}
        </div>
      )}

      <div className="overflow-x-auto rounded-2xl border border-line bg-surface">
        <table className="w-full min-w-[860px] text-left text-xs">
          <thead className="border-b border-line bg-surface-subtle text-[11px] uppercase tracking-wide text-ink-muted">
            <tr>
              <th scope="col" className="w-16 px-4 py-3 font-bold">Urutan</th>
              <th scope="col" className="px-4 py-3 font-bold">Nama Master</th>
              <th scope="col" className="px-4 py-3 font-bold">Kategori</th>
              <th scope="col" className="px-4 py-3 font-bold">Tautan Unduh</th>
              <th scope="col" className="px-4 py-3 font-bold">Formulir</th>
              <th scope="col" className="px-4 py-3 text-right font-bold">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {loading && items.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-10 text-center text-ink-muted">
                <Loader2 className="mr-2 inline h-4 w-4 animate-spin" aria-hidden="true" />Memuat daftar master...
              </td></tr>
            ) : items.length === 0 ? (
              <tr><td colSpan={6} className="px-4 py-12 text-center text-ink-muted">
                <Library className="mx-auto mb-2 h-6 w-6" aria-hidden="true" />
                Belum ada master. Tambahkan master agar penerbit dapat mengajukan permohonan.
              </td></tr>
            ) : items.map((item) => (
              <tr key={item.id} className={`align-top hover:bg-surface-subtle/60 ${item.is_active ? '' : 'text-ink-muted'}`}>
                <td className="px-4 py-3 font-mono text-ink-muted">{item.display_order}</td>
                <td className="px-4 py-3">
                  <p className={`font-semibold ${item.is_active ? 'text-ink' : 'text-ink-muted'}`}>{item.name}</p>
                  <p className="font-mono text-[10px] text-ink-muted">{item.code}</p>
                </td>
                <td className="whitespace-nowrap px-4 py-3">{masterCategoryLabel(item.category)}</td>
                <td className="max-w-[280px] px-4 py-3">
                  {item.download_url ? (
                    <a href={item.download_url} target="_blank" rel="noopener noreferrer" title={item.download_url}
                      className="inline-flex max-w-full items-center gap-1 text-lpmq-green hover:underline">
                      <span className="truncate">{item.download_url}</span>
                      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md border border-civic-warningLine bg-civic-warningSoft px-2 py-0.5 text-[11px] font-bold text-civic-warning">
                      <AlertTriangle className="h-3 w-3" aria-hidden="true" /> Belum diisi
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-bold ${
                    item.is_active
                      ? 'border-civic-successLine bg-civic-successSoft text-civic-success'
                      : 'border-line bg-surface-subtle text-ink-muted'
                  }`}>
                    {item.is_active ? 'Tampil' : 'Disembunyikan'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button type="button" onClick={() => setEditing({ item })} aria-label={`Ubah ${item.name}`} title="Ubah"
                      className="rounded-md border border-line p-1.5 text-ink hover:bg-surface-subtle">
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button type="button" onClick={() => toggleActive(item)} disabled={togglingId === item.id}
                      aria-label={`${item.is_active ? 'Sembunyikan' : 'Tampilkan'} ${item.name}`}
                      title={item.is_active ? 'Sembunyikan dari formulir' : 'Tampilkan di formulir'}
                      className="rounded-md border border-line p-1.5 text-ink hover:bg-surface-subtle disabled:opacity-50">
                      {togglingId === item.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                        : item.is_active ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                    </button>
                    <button type="button" onClick={() => setDeleting(item)} aria-label={`Hapus ${item.name}`} title="Hapus"
                      className="rounded-md border border-civic-dangerLine p-1.5 text-civic-danger hover:bg-civic-dangerSoft">
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <CatalogFormModal
          item={editing.item}
          onClose={() => setEditing(null)}
          onSaved={(saved) => { upsert(saved); setEditing(null); }}
        />
      )}
      {deleting && (
        <DeleteCatalogModal
          item={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={(removed) => { setItems((prev) => prev.filter((it) => it.id !== removed.id)); setDeleting(null); }}
          onHide={(item) => setActive(item, false)}
        />
      )}
    </div>
  );
};

export default MasterCatalogManagement;
