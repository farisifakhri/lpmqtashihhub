import React, { useEffect, useState } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Badge } from '@/components/ui/Badge';
import { confirmAction } from '@/components/ui/confirm';
import { masterApi } from '@/api/master.api';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  Coins,
  FileText,
  Loader2,
  Package,
  Plus,
  Save,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import { MEDIA_GROUP } from '@/lib/item-calculator';

const FIELDS = ['fee_per_unit', 'duration_initial', 'duration_revision', 'duration_dummy'];
const toDraft = (item) => Object.fromEntries(FIELDS.map((key) => [key, String(Number(item[key] ?? 0))]));
const formatRupiah = (value) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value);

// Urutan & nama kategori sama dengan formulir penerbit dan kalkulator verifikasi.
// Nilai group_number tetap (1 jenis naskah, 2 media, 3 fitur); hanya urutan tampil yang berbeda.
export const ITEM_CATEGORIES = [
  { group: 1, label: "1. Mushaf Al-Qur'an dan Bacaan Lainnya" },
  { group: 3, label: '2. Fitur / Konten Tambahan Naskah' },
  { group: MEDIA_GROUP, label: '3. Media Penerbitan' },
];
const categoryLabel = (group) => ITEM_CATEGORIES.find((c) => c.group === Number(group))?.label || `Kelompok ${group}`;
// Peran mengikuti kategori (server menerapkan aturan yang sama).
const roleForGroup = (group) => (Number(group) === 3 ? 'TAMBAHAN' : 'DASAR');

const EMPTY_FORM = {
  code: '',
  name: '',
  group_number: 1,
  role: 'DASAR',
  service_kind: 'CETAK',
  unit_fee_rate: 1,
  fee_per_unit: 0,
  duration_initial: 15,
  duration_revision: 7,
  duration_dummy: 3,
  status: 'ACTIVE',
};

export const JenisNaskahItemSettings = () => {
  const [items, setItems] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingItem, setEditingItem] = useState(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await masterApi.getJenisNaskahItems({ include_inactive: 'true' });
      const list = Array.isArray(res?.data) ? res.data : [];
      setItems(list);
      setDrafts(Object.fromEntries(list.map((item) => [item.id, toDraft(item)])));
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Master item jenis naskah belum dapat dimuat.' });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const isDirty = (item) => FIELDS.some((key) => drafts[item.id]?.[key] !== toDraft(item)[key]);
  const handleChange = (id, key, value) => setDrafts((prev) => ({ ...prev, [id]: { ...prev[id], [key]: value } }));

  const handleSave = async (item) => {
    const draft = drafts[item.id];
    const payload = Object.fromEntries(FIELDS.map((key) => [key, Number(draft[key])]));
    if (FIELDS.some((key) => !Number.isFinite(payload[key]) || payload[key] < 0)) {
      setMessage({ type: 'error', text: `Nilai ${item.name} harus angka 0 atau lebih.` });
      return;
    }
    setSavingId(item.id);
    setMessage(null);
    try {
      const res = await masterApi.updateJenisNaskahItem(item.id, payload);
      const updated = res?.data || { ...item, ...payload };
      setItems((prev) => prev.map((it) => (it.id === item.id ? updated : it)));
      setDrafts((prev) => ({ ...prev, [item.id]: toDraft(updated) }));
      setMessage({ type: 'success', text: `Tarif & SLA ${item.name} tersimpan.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Tarif & SLA belum dapat disimpan.' });
    } finally {
      setSavingId(null);
    }
  };

  const openCreate = () => {
    setEditingItem(null);
    setForm(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEdit = (item) => {
    setEditingItem(item);
    setForm({
      code: item.code || '',
      name: item.name || '',
      group_number: item.group_number || 1,
      role: item.role || 'DASAR',
      service_kind: item.service_kind || 'CETAK',
      unit_fee_rate: item.unit_fee_rate || 1,
      fee_per_unit: Number(item.fee_per_unit || 0),
      duration_initial: Number(item.duration_initial || 0),
      duration_revision: Number(item.duration_revision || 0),
      duration_dummy: Number(item.duration_dummy || 0),
      status: item.status || 'ACTIVE',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSavingId('create');
    setMessage(null);
    try {
      const payload = {
        ...form,
        code: form.code.trim() || undefined,
        group_number: Number(form.group_number),
        role: roleForGroup(form.group_number),
        unit_fee_rate: Number(form.unit_fee_rate),
        fee_per_unit: Number(form.group_number) === MEDIA_GROUP ? 0 : Number(form.fee_per_unit),
        duration_initial: Number(form.duration_initial),
        duration_revision: Number(form.duration_revision),
        duration_dummy: Number(form.duration_dummy),
      };
      if (editingItem) {
        await masterApi.updateJenisNaskahItem(editingItem.id, payload);
      } else {
        await masterApi.createJenisNaskahItem(payload);
      }
      await load();
      setIsModalOpen(false);
      setForm(EMPTY_FORM);
      setEditingItem(null);
      setMessage({ type: 'success', text: editingItem ? 'Item jenis naskah berhasil diperbarui.' : 'Item jenis naskah berhasil ditambahkan.' });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Item jenis naskah belum dapat ditambahkan.' });
    } finally {
      setSavingId(null);
    }
  };

  const handleDeactivate = async (item) => {
    if (!(await confirmAction({
      title: `Nonaktifkan item "${item.name}"?`,
      message: 'Transaksi lama tidak akan berubah.',
      confirmLabel: 'Nonaktifkan',
      variant: 'danger',
    }))) return;
    setSavingId(item.id);
    setMessage(null);
    try {
      await masterApi.deleteJenisNaskahItem(item.id);
      await load();
      setMessage({ type: 'success', text: `${item.name} dinonaktifkan.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Item belum dapat dinonaktifkan.' });
    } finally {
      setSavingId(null);
    }
  };

  const handleRemove = async (item) => {
    if (!(await confirmAction({
      title: `Hapus permanen item "${item.name}"?`,
      message: 'Item yang sudah dipakai pengajuan tidak dapat dihapus (gunakan Nonaktifkan).',
      confirmLabel: 'Hapus',
      variant: 'danger',
    }))) return;
    setSavingId(item.id);
    setMessage(null);
    try {
      await masterApi.removeJenisNaskahItem(item.id);
      await load();
      setMessage({ type: 'success', text: `${item.name} dihapus.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Item belum dapat dihapus.' });
    } finally {
      setSavingId(null);
    }
  };

  const handleMove = async (item, direction) => {
    const groupItems = items
      .filter((candidate) => candidate.group_number === item.group_number && candidate.status !== 'INACTIVE')
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const index = groupItems.findIndex((candidate) => candidate.id === item.id);
    const targetIndex = index + direction;
    if (index < 0 || targetIndex < 0 || targetIndex >= groupItems.length) return;

    const reordered = [...groupItems];
    [reordered[index], reordered[targetIndex]] = [reordered[targetIndex], reordered[index]];
    setSavingId(item.id);
    setMessage(null);
    try {
      await masterApi.reorderJenisNaskahItems(reordered.map((candidate) => candidate.id));
      await load();
      setMessage({ type: 'success', text: `Urutan ${item.name} diperbarui.` });
    } catch (err) {
      setMessage({ type: 'error', text: err?.message || 'Urutan item belum dapat diperbarui.' });
    } finally {
      setSavingId(null);
    }
  };

  const activeItems = items.filter((item) => item.status === 'ACTIVE');
  const stats = {
    total: activeItems.length,
    popular: 0,
    categories: new Set(activeItems.map((item) => item.group_number)).size,
    free: activeItems.filter((item) => Number(item.fee_per_unit) === 0).length,
  };
  const inputClass = 'w-24 px-2 py-1.5 text-sm text-right border border-line rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-brand-700';
  // Urutan tampil kelompok 1, 3, 2 — sama seperti tampilan penerbit & verifikator (Step2JenisMateri, VerificationCalculatorTab)
  const GROUP_DISPLAY_ORDER = { 1: 0, 3: 1, 2: 2 };
  const displayItems = [...items].sort((a, b) => (GROUP_DISPLAY_ORDER[a.group_number] ?? 99) - (GROUP_DISPLAY_ORDER[b.group_number] ?? 99));

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4"><div className="flex justify-between text-xs text-ink-muted"><span>Total Konten</span><Package className="w-4 h-4 text-brand-700" /></div><div className="text-2xl font-bold mt-2">{stats.total}</div></Card>
        <Card className="p-4"><div className="flex justify-between text-xs text-ink-muted"><span>Layanan Populer</span><Star className="w-4 h-4 text-civicGold-700" /></div><div className="text-2xl font-bold mt-2">{stats.popular}</div><p className="text-xs text-ink-muted mt-1">Belum ditandai pada master</p></Card>
        <Card className="p-4"><div className="flex justify-between text-xs text-ink-muted"><span>Kategori</span><FileText className="w-4 h-4 text-civic-info" /></div><div className="text-2xl font-bold mt-2">{stats.categories}</div></Card>
        <Card className="p-4"><div className="flex justify-between text-xs text-ink-muted"><span>Bebas Tarif</span><Coins className="w-4 h-4 text-brand-700" /></div><div className="text-2xl font-bold mt-2">{stats.free}</div></Card>
      </div>

      <Card>
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
          <div>
            <h2 className="text-base font-bold text-ink flex items-center gap-2"><Clock className="w-4 h-4 text-brand-700" />Tarif & SLA per Item Jenis Naskah</h2>
            <p className="text-xs text-ink-muted mt-1">Sumber tunggal untuk pilihan penerbit, tarif PNBP, dan SLA pengerjaan.</p>
          </div>
          <div className="flex items-center gap-2">
            {loading && <Loader2 className="w-4 h-4 animate-spin text-brand-700" />}
            <Button variant="primary" size="sm" icon={<Plus className="w-4 h-4" />} onClick={openCreate}>Tambah Item Jenis Naskah</Button>
          </div>
        </div>

        {message && (
          <div role="status" className={`mb-4 p-3 rounded-lg flex items-center gap-2 text-sm border ${message.type === 'success' ? 'bg-brand-50 border-brand-100 text-brand-800' : 'bg-civic-dangerSoft border-civic-dangerLine text-civic-danger'}`}>
            {message.type === 'success' ? <CheckCircle2 className="w-4 h-4" /> : <AlertTriangle className="w-4 h-4" />}
            <span>{message.text}</span>
          </div>
        )}

        <div className="overflow-x-auto -mx-6">
          <table className="w-full text-left border-collapse min-w-[900px]">
            <thead><tr className="bg-brand-100 text-brand-700 text-xs font-semibold uppercase"><th className="py-3 px-6">Item</th><th className="py-3 px-4">Peran</th><th className="py-3 px-4 text-right">Tarif / Unit</th><th className="py-3 px-4 text-right">SLA Awal</th><th className="py-3 px-4 text-right">SLA Revisi</th><th className="py-3 px-4 text-right">SLA Dumi</th><th className="py-3 px-6 text-right">Urutan / Aksi</th></tr></thead>
            <tbody className="divide-y divide-line text-sm">
              {displayItems.map((item) => {
                const draft = drafts[item.id] || toDraft(item);
                const inactive = item.status === 'INACTIVE';
                const media = item.group_number === MEDIA_GROUP;
                return (
                  <tr key={item.id} className={inactive ? 'bg-canvas opacity-70' : 'hover:bg-canvas'}>
                    <td className="py-2.5 px-6"><div className="font-semibold text-ink">{item.name}</div><div className="text-xs text-ink-muted font-mono">{item.code} · {categoryLabel(item.group_number)}</div></td>
                    <td className="py-2.5 px-4"><div className="text-xs">{item.role === 'DASAR' ? 'Dasar (mutlak)' : 'Tambahan (+HK)'}</div>{inactive ? <Badge variant="default">Nonaktif</Badge> : null}</td>
                    {media ? (
                      <td colSpan={4} className="py-2.5 px-4 text-center text-xs text-ink-muted">Media penerbitan, tanpa tarif &amp; SLA (tidak memengaruhi PNBP)</td>
                    ) : (
                      <>
                        <td className="py-2.5 px-4 text-right"><input type="number" min="0" step="1000" aria-label={`Tarif per unit ${item.name}`} disabled={inactive} className={`${inputClass} w-32`} value={draft.fee_per_unit} onChange={(e) => handleChange(item.id, 'fee_per_unit', e.target.value)} /></td>
                        {['duration_initial', 'duration_revision', 'duration_dummy'].map((key) => (
                          <td key={key} className="py-2.5 px-4 text-right"><input type="number" min={item.role === 'DASAR' ? 1 : 0} step="1" disabled={inactive} aria-label={`${key === 'duration_initial' ? 'SLA awal' : key === 'duration_revision' ? 'SLA revisi' : 'SLA dumi'} ${item.name} (hari kerja)`} className={inputClass} value={draft[key]} onChange={(e) => handleChange(item.id, key, e.target.value)} /></td>
                        ))}
                      </>
                    )}
                    <td className="py-2.5 px-6 text-right space-x-2">
                      {!inactive && (
                        <>
                          <Button variant="outline" size="sm" aria-label={`Naikkan ${item.name}`} onClick={() => handleMove(item, -1)} icon={<ArrowUp className="w-3.5 h-3.5" />} />
                          <Button variant="outline" size="sm" aria-label={`Turunkan ${item.name}`} onClick={() => handleMove(item, 1)} icon={<ArrowDown className="w-3.5 h-3.5" />} />
                        </>
                      )}
                      <Button variant="outline" size="sm" onClick={() => openEdit(item)}>Edit</Button>
                      {!inactive && <>{!media && <Button variant="primary" size="sm" disabled={!isDirty(item) || savingId === item.id} onClick={() => handleSave(item)} icon={savingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}>Simpan</Button>}<Button variant="outline" size="sm" disabled={savingId === item.id} onClick={() => handleDeactivate(item)}>Nonaktifkan</Button></>}
                      <Button variant="danger" size="sm" aria-label={`Hapus ${item.name}`} disabled={savingId === item.id} onClick={() => handleRemove(item)} icon={<Trash2 className="w-3.5 h-3.5" />}>Hapus</Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>

      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={handleSubmit} className="w-full max-w-2xl bg-white rounded-xl shadow-lg p-6 space-y-4">
            <div className="flex items-center justify-between"><h3 className="text-lg font-bold">{editingItem ? 'Edit Item Jenis Naskah' : 'Tambah Item Jenis Naskah'}</h3><button type="button" onClick={() => setIsModalOpen(false)} aria-label="Tutup"><X className="w-5 h-5" /></button></div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="text-sm">Nama item<input required className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
              <label className="text-sm">Kode (opsional)<input className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></label>
              <label className="text-sm">Kategori<select className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.group_number} onChange={(e) => setForm({ ...form, group_number: Number(e.target.value), role: roleForGroup(e.target.value) })}>{ITEM_CATEGORIES.map((c) => <option key={c.group} value={c.group}>{c.label}</option>)}</select></label>
              <div className="text-sm">Peran<p className="mt-1 px-3 py-2 rounded-md border border-line bg-canvas text-ink-muted">{roleForGroup(form.group_number) === 'TAMBAHAN' ? 'Tambahan (+tarif, +HK)' : Number(form.group_number) === MEDIA_GROUP ? 'Media (tanpa tarif & SLA)' : 'Dasar (tarif & SLA mutlak)'}</p></div>
              <label className="text-sm">Jenis layanan<select className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.service_kind} onChange={(e) => setForm({ ...form, service_kind: e.target.value })}><option value="CETAK">Cetak</option><option value="DIGITAL">Digital</option><option value="AUDIO_VISUAL">Audio Visual</option><option value="BRAILLE">Braille</option></select></label>
              <label className="text-sm">Pengali unit<input type="number" min="1" className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.unit_fee_rate} onChange={(e) => setForm({ ...form, unit_fee_rate: e.target.value })} /></label>
              {form.group_number !== MEDIA_GROUP && <label className="text-sm">Tarif per unit<input type="number" min="0" className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.fee_per_unit} onChange={(e) => setForm({ ...form, fee_per_unit: e.target.value })} /></label>}
              <label className="text-sm">Status<select className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}><option value="ACTIVE">Aktif</option><option value="INACTIVE">Nonaktif</option></select></label>
              {form.group_number !== MEDIA_GROUP && [
                ['duration_initial', 'SLA awal'],
                ['duration_revision', 'SLA revisi'],
                ['duration_dummy', 'SLA dumi'],
              ].map(([key, label]) => <label key={key} className="text-sm">{label}<input type="number" min="0" className="mt-1 w-full border border-line rounded-md px-3 py-2" value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} /></label>)}
            </div>
            <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={() => setIsModalOpen(false)}>Batal</Button><Button type="submit" variant="primary" disabled={savingId === 'create'}>{savingId === 'create' ? 'Menyimpan...' : 'Simpan'}</Button></div>
          </form>
        </div>
      )}
    </div>
  );
};

export default JenisNaskahItemSettings;
