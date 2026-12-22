import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { confirmAction } from '@/components/ui/confirm';
import { landingPageQuickLinkApi } from '@/api/landing-page-quick-link.api';
import { QUICK_LINK_ICONS, quickLinkIcon } from '@/features/landing-page/quick-link-icons';

const FIELDS = ['title', 'description', 'href', 'icon', 'open_new_tab', 'is_published'];

const toDraft = (item) => ({
  title: item.title ?? '',
  description: item.description ?? '',
  href: item.href ?? '',
  icon: item.icon ?? 'LinkIcon',
  open_new_tab: Boolean(item.open_new_tab),
  is_published: Boolean(item.is_published),
});

const BLANK = { title: '', description: '', href: '/', icon: 'LinkIcon', open_new_tab: false, is_published: true };

// Tautan dibatasi sama seperti validator backend, agar pesan galat muncul sebelum dikirim.
const HREF_PATTERN = /^(\/[^\s]*|#[^\s]+|https?:\/\/[^\s]+)$/i;

const inputClass = 'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-lpmq-green focus:outline-none focus:ring-1 focus:ring-lpmq-green';

const validate = (draft) => {
  if (draft.title.trim().length < 3) return 'Judul minimal 3 karakter.';
  if (!draft.description.trim()) return 'Deskripsi wajib diisi.';
  if (!HREF_PATTERN.test(draft.href.trim())) return 'Tautan harus diawali "/", "#", "http://" atau "https://".';
  return null;
};

const IconPicker = ({ value, onChange, id }) => (
  <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass}>
    {Object.entries(QUICK_LINK_ICONS).map(([code, { label }]) => (
      <option key={code} value={code}>{label}</option>
    ))}
  </select>
);

// Pintasan "Akses Menu Cepat" di beranda publik: redaksi, tautan, ikon dan urutannya.
export const QuickLinkManagement = () => {
  const [items, setItems] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [newDraft, setNewDraft] = useState(BLANK);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [message, setMessage] = useState(null);

  const apply = (list) => {
    setItems(list);
    setDrafts(Object.fromEntries(list.map((item) => [item.id, toDraft(item)])));
  };

  const load = async () => {
    setLoading(true);
    try {
      const res = await landingPageQuickLinkApi.listAdmin();
      apply(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Daftar pintasan belum dapat dimuat.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isDirty = (item) => FIELDS.some((key) => drafts[item.id]?.[key] !== toDraft(item)[key]);

  const change = (id, key, value) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  const handleSave = async (item) => {
    const draft = drafts[item.id];
    const error = validate(draft);
    if (error) {
      setMessage({ type: 'error', text: error });
      return;
    }
    setBusyId(item.id);
    setMessage(null);
    try {
      const res = await landingPageQuickLinkApi.update(item.id, {
        ...draft,
        title: draft.title.trim(),
        description: draft.description.trim(),
        href: draft.href.trim(),
      });
      const updated = res?.data || { ...item, ...draft };
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      setDrafts((prev) => ({ ...prev, [item.id]: toDraft(updated) }));
      setMessage({ type: 'success', text: `Pintasan "${updated.title}" tersimpan.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Pintasan gagal disimpan.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleCreate = async () => {
    const error = validate(newDraft);
    if (error) {
      setMessage({ type: 'error', text: error });
      return;
    }
    setBusyId('new');
    setMessage(null);
    try {
      const res = await landingPageQuickLinkApi.create({
        ...newDraft,
        title: newDraft.title.trim(),
        description: newDraft.description.trim(),
        href: newDraft.href.trim(),
      });
      const created = res?.data;
      if (created) apply([...items, created]);
      setNewDraft(BLANK);
      setMessage({ type: 'success', text: `Pintasan "${created?.title || newDraft.title}" ditambahkan.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Pintasan gagal ditambahkan.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item) => {
    if (!(await confirmAction({
      title: `Hapus pintasan "${item.title}" dari beranda?`,
      message: 'Tindakan ini tidak dapat dibatalkan.',
      confirmLabel: 'Hapus',
      variant: 'danger',
    }))) return;
    setBusyId(item.id);
    setMessage(null);
    try {
      await landingPageQuickLinkApi.delete(item.id);
      apply(items.filter((it) => it.id !== item.id));
      setMessage({ type: 'success', text: `Pintasan "${item.title}" dihapus.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Pintasan gagal dihapus.' });
    } finally {
      setBusyId(null);
    }
  };

  const handleMove = async (index, step) => {
    const target = index + step;
    if (target < 0 || target >= items.length) return;
    const reordered = [...items];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
    apply(reordered);
    setBusyId(items[index].id);
    setMessage(null);
    try {
      const res = await landingPageQuickLinkApi.reorder(reordered.map((it) => it.id));
      if (Array.isArray(res?.data)) apply(res.data);
      setMessage({ type: 'success', text: 'Urutan pintasan tersimpan.' });
    } catch (err) {
      apply(items);
      setMessage({ type: 'error', text: err?.message || 'Urutan gagal disimpan.' });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink">Pintasan Akses Menu Cepat</h3>
          <p className="mt-0.5 text-xs text-ink-muted">
            Kotak pintasan di beranda publik. Jumlahnya bebas; kartu ditata rata tengah mengikuti urutan di bawah.
          </p>
        </div>
        {loading && <Loader2 aria-label="Memuat" className="h-4 w-4 animate-spin text-ink-muted" />}
      </div>

      {message && (
        <p
          role="status"
          className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            message.type === 'success' ? 'bg-lpmq-soft text-lpmq-green' : 'bg-civic-dangerSoft text-civic-danger'
          }`}
        >
          {message.type === 'success' ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          {message.text}
        </p>
      )}

      <ul className="space-y-3">
        {items.map((item, index) => {
          const draft = drafts[item.id] || toDraft(item);
          const Icon = quickLinkIcon(draft.icon);
          const busy = busyId === item.id;
          return (
            <li key={item.id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3">
                <span className="flex items-center gap-2 text-sm font-semibold text-ink">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-lpmq-soft text-lpmq-green">
                    <Icon className="h-4 w-4" />
                  </span>
                  Urutan {index + 1}
                </span>
                <div className="flex items-center gap-1">
                  <Button type="button" variant="ghost" size="sm" disabled={busy || index === 0}
                    aria-label={`Naikkan ${item.title}`} onClick={() => handleMove(index, -1)}>
                    <ArrowUp className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy || index === items.length - 1}
                    aria-label={`Turunkan ${item.title}`} onClick={() => handleMove(index, 1)}>
                    <ArrowDown className="h-4 w-4" />
                  </Button>
                  <Button type="button" variant="ghost" size="sm" disabled={busy}
                    aria-label={`Hapus ${item.title}`} onClick={() => handleDelete(item)}>
                    <Trash2 className="h-4 w-4 text-civic-danger" />
                  </Button>
                </div>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                <label className="block text-xs font-semibold text-ink-muted">
                  Judul
                  <input className={`mt-1 ${inputClass}`} value={draft.title} maxLength={120}
                    onChange={(e) => change(item.id, 'title', e.target.value)} />
                </label>
                <label className="block text-xs font-semibold text-ink-muted">
                  Tautan
                  <input className={`mt-1 ${inputClass}`} value={draft.href} maxLength={500}
                    onChange={(e) => change(item.id, 'href', e.target.value)} />
                </label>
                <label className="block text-xs font-semibold text-ink-muted md:col-span-2">
                  Deskripsi
                  <input className={`mt-1 ${inputClass}`} value={draft.description} maxLength={255}
                    onChange={(e) => change(item.id, 'description', e.target.value)} />
                </label>
                <div className="text-xs font-semibold text-ink-muted">
                  <label htmlFor={`icon-${item.id}`}>Ikon</label>
                  <div className="mt-1">
                    <IconPicker id={`icon-${item.id}`} value={draft.icon} onChange={(value) => change(item.id, 'icon', value)} />
                  </div>
                </div>
                <div className="flex flex-wrap items-end gap-4 text-xs font-semibold text-ink-muted">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={draft.open_new_tab}
                      onChange={(e) => change(item.id, 'open_new_tab', e.target.checked)} />
                    Buka di tab baru
                  </label>
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={draft.is_published}
                      onChange={(e) => change(item.id, 'is_published', e.target.checked)} />
                    Tampilkan di beranda
                  </label>
                </div>
              </div>

              <div className="pt-3">
                <Button type="button" size="sm" disabled={busy || !isDirty(item)} onClick={() => handleSave(item)}>
                  {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
                  Simpan
                </Button>
              </div>
            </li>
          );
        })}
      </ul>

      {!loading && !items.length && (
        <p role="status" className="rounded-lg border border-dashed border-line px-3 py-6 text-center text-sm text-ink-muted">
          Belum ada pintasan. Beranda akan menampilkan daftar bawaan sampai Anda menambahkannya di sini.
        </p>
      )}

      <div className="rounded-xl border border-dashed border-line p-4 space-y-3">
        <h4 className="text-sm font-bold text-ink">Tambah Pintasan</h4>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="block text-xs font-semibold text-ink-muted">
            Judul
            <input className={`mt-1 ${inputClass}`} value={newDraft.title} maxLength={120}
              onChange={(e) => setNewDraft((prev) => ({ ...prev, title: e.target.value }))} />
          </label>
          <label className="block text-xs font-semibold text-ink-muted">
            Tautan
            <input className={`mt-1 ${inputClass}`} value={newDraft.href} maxLength={500}
              onChange={(e) => setNewDraft((prev) => ({ ...prev, href: e.target.value }))} />
          </label>
          <label className="block text-xs font-semibold text-ink-muted md:col-span-2">
            Deskripsi
            <input className={`mt-1 ${inputClass}`} value={newDraft.description} maxLength={255}
              onChange={(e) => setNewDraft((prev) => ({ ...prev, description: e.target.value }))} />
          </label>
          <div className="text-xs font-semibold text-ink-muted">
            <label htmlFor="icon-new">Ikon</label>
            <div className="mt-1">
              <IconPicker id="icon-new" value={newDraft.icon} onChange={(value) => setNewDraft((prev) => ({ ...prev, icon: value }))} />
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-4 text-xs font-semibold text-ink-muted">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={newDraft.open_new_tab}
                onChange={(e) => setNewDraft((prev) => ({ ...prev, open_new_tab: e.target.checked }))} />
              Buka di tab baru
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={newDraft.is_published}
                onChange={(e) => setNewDraft((prev) => ({ ...prev, is_published: e.target.checked }))} />
              Tampilkan di beranda
            </label>
          </div>
        </div>
        <Button type="button" size="sm" disabled={busyId === 'new'} onClick={handleCreate}>
          {busyId === 'new' ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Plus className="mr-1.5 h-4 w-4" />}
          Tambah Pintasan
        </Button>
      </div>
    </Card>
  );
};

export default QuickLinkManagement;
