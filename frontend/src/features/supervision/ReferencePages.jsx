import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import { fileApi } from '@/api/file.api';
import { supervisionApi } from '@/api/supervision.api';
import { useAuth } from '@/features/auth/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { confirmAction } from '@/components/ui/confirm';
import { showToast } from '@/components/ui/toast';
import { ORIGINS, REFERENCE_STATUS, SEVERITY, formatDay, inputClass, todayWib } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { DataTable, Loaded, Pager, Select, Status, UploadButton } from './parts';

const useRole = () => {
  const { currentUser } = useAuth();
  return currentUser?.activeRole || currentUser?.role;
};
const MANAGERS = ['PENTASHIH', 'ADMIN_INTERNAL', 'SUPERADMIN'];

/** Daftar berhalaman dengan pencarian. */
function useSearchList(loader, filters = {}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const query = { ...filters, search: useDebouncedValue(search.trim(), 350), page, limit: 10 };
  const state = useLoad(() => loader(query), JSON.stringify(query));
  const field = { value: search, onChange: event => { setSearch(event.target.value); setPage(1); }, onClear: () => { setSearch(''); setPage(1); } };
  return { state, field, setPage };
}

function MaterialForm({ onClose, onSaved }) {
  const [form, setForm] = useState({ title: '', valid_from: todayWib(), valid_until: '' });
  const [file, setFile] = useState(null);
  const { busy, run } = useAction();
  const set = key => event => setForm({ ...form, [key]: event.target.value });
  const submit = async event => {
    event.preventDefault();
    if (!file) return showToast('Unggah berkas materi terlebih dahulu.');
    if (await run(() => supervisionApi.createMaterial({ ...form, file_id: file.id }), 'Materi tersimpan.')) onSaved();
    return undefined;
  };
  return (
    <Modal isOpen onClose={onClose} title="Tambah Materi">
      <form onSubmit={submit} className="space-y-4">
        <FormField label="Judul" required hint="Judul yang sama membuat versi baru dan menarik versi lama."><input required maxLength={255} className={inputClass} value={form.title} onChange={set('title')} /></FormField>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Berlaku mulai" required><input type="date" required className={inputClass} value={form.valid_from} onChange={set('valid_from')} /></FormField>
          <FormField label="Berlaku sampai"><input type="date" min={form.valid_from} className={inputClass} value={form.valid_until} onChange={set('valid_until')} /></FormField>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <UploadButton label={file ? 'Ganti berkas' : 'Unggah berkas'} multiple={false} accept=".pdf,.doc,.docx,image/jpeg,image/png" onUploaded={([uploaded]) => setFile(uploaded)} />
          <span className="text-sm text-ink-muted">{file?.file_name || 'PDF, Word, atau gambar'}</span>
        </div>
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Simpan</Button></div>
      </form>
    </Modal>
  );
}

export function MaterialsPage() {
  const canManage = MANAGERS.includes(useRole());
  const [adding, setAdding] = useState(false);
  const { state, field, setPage } = useSearchList(supervisionApi.listMaterials);
  const { busy, run } = useAction();
  const withdraw = async item => {
    if (!(await confirmAction({ title: 'Tarik materi ini?', message: `${item.title} versi ${item.version} tidak dapat dipilih lagi untuk kegiatan baru.`, confirmLabel: 'Tarik', variant: 'danger' }))) return;
    if (await run(() => supervisionApi.withdrawMaterial(item.id), 'Materi ditarik.')) state.reload();
  };
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Bank Materi Pembinaan" subtitle="Materi bersama. Versi lama tetap tersimpan." breadcrumbs={[{ label: 'Pembinaan', path: '/internal/pembinaan' }, { label: 'Bank Materi' }]}
        actions={canManage && <Button icon={Plus} onClick={() => setAdding(true)}>Tambah Materi</Button>} />
      <SearchField {...field} placeholder="Cari judul materi" />
      <Loaded state={state}>
        {({ items, pagination }) => (
          <div className="space-y-3">
            <DataTable caption="Bank materi" rows={items} empty="Belum ada materi." columns={[
              ['Materi', item => <><button type="button" className="text-left font-semibold text-brand-fg hover:underline" onClick={() => fileApi.viewPrivateFile(item.file_id, item.file).catch(error => showToast(error.message))}>{item.title}</button><span className="block text-xs text-ink-muted">Versi {item.version} · {item.created_by.name}</span></>],
              ['Masa berlaku', item => `${formatDay(item.valid_from)} – ${item.valid_until ? formatDay(item.valid_until) : 'seterusnya'}`],
              ['Dipakai', item => `${item._count.activities} kegiatan`],
              ['Status', item => <Status map={REFERENCE_STATUS} value={item.status} />],
              ...(canManage ? [['Aksi', item => item.status === 'BERLAKU' && <Button variant="outline" size="sm" disabled={busy} onClick={() => withdraw(item)}>Tarik</Button>]] : []),
            ]} />
            <Pager pagination={pagination} onPage={setPage} />
          </div>
        )}
      </Loaded>
      {adding && <MaterialForm onClose={() => setAdding(false)} onSaved={() => { setAdding(false); state.reload(); }} />}
    </div>
  );
}

const blankItem = () => ({ key: Math.random(), question: '', answer_type: 'YA_TIDAK', required: true });

function InstrumentForm({ source, onClose, onSaved }) {
  const [name, setName] = useState(source?.name || '');
  const [items, setItems] = useState(() => (source ? source.items.map(item => ({ ...blankItem(), question: item.question, answer_type: item.answer_type, required: item.required })) : [blankItem()]));
  const { busy, run } = useAction();
  const patch = (key, data) => setItems(current => current.map(item => (item.key === key ? { ...item, ...data } : item)));
  const submit = async event => {
    event.preventDefault();
    const payload = items.map(({ key: _key, ...item }) => item);
    if (await run(() => supervisionApi.createInstrument({ name, items: payload }), 'Usulan instrumen dikirim ke Kepala LPMQ.')) onSaved();
  };
  return (
    <Modal isOpen size="lg" closeOnOverlayClick={false} onClose={onClose} title={source ? 'Usulkan Versi Baru' : 'Usulkan Instrumen'} description="Kepala LPMQ menetapkan instrumen sebelum dapat dipakai.">
      <form onSubmit={submit} className="space-y-4">
        <FormField label="Nama instrumen" required hint="Nama yang sama membuat versi baru."><input required maxLength={255} className={inputClass} value={name} onChange={event => setName(event.target.value)} /></FormField>
        <ol className="space-y-3">
          {items.map((item, index) => (
            <li key={item.key} className="space-y-2 rounded-lg border border-line p-3">
              <input required maxLength={500} aria-label={`Pertanyaan butir ${index + 1}`} placeholder={`Butir ${index + 1}`} className={inputClass} value={item.question} onChange={event => patch(item.key, { question: event.target.value })} />
              <div className="flex flex-wrap items-center gap-3">
                <select aria-label={`Jenis jawaban butir ${index + 1}`} className={`${inputClass} w-auto`} value={item.answer_type} onChange={event => patch(item.key, { answer_type: event.target.value })}><option value="YA_TIDAK">Ya / Tidak</option><option value="TEKS">Uraian</option></select>
                <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={item.required} onChange={event => patch(item.key, { required: event.target.checked })} /> Wajib</label>
                {items.length > 1 && <Button type="button" variant="ghost" size="sm" onClick={() => setItems(current => current.filter(other => other.key !== item.key))}>Hapus</Button>}
              </div>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap justify-between gap-2.5">
          <Button type="button" variant="outline" icon={Plus} disabled={items.length >= 100} onClick={() => setItems(current => [...current, blankItem()])}>Tambah Butir</Button>
          <Button type="submit" disabled={busy}>Kirim Usulan</Button>
        </div>
      </form>
    </Modal>
  );
}

export const InstrumentItems = ({ items }) => (
  <ol className="space-y-1 text-sm text-ink">{items.map(item => <li key={item.id}>{item.position}. {item.question} <span className="text-xs text-ink-muted">({item.answer_type === 'YA_TIDAK' ? 'Ya/Tidak' : 'Uraian'}{item.required ? ', wajib' : ''})</span></li>)}</ol>
);

export function InstrumentsPage() {
  const role = useRole();
  const state = useLoad(supervisionApi.listInstruments);
  const [form, setForm] = useState(null);
  const { busy, run } = useAction();
  const canPropose = MANAGERS.includes(role);
  const decide = async (item, status) => {
    const approve = status === 'BERLAKU';
    if (!(await confirmAction({ title: approve ? 'Tetapkan instrumen ini?' : 'Tarik instrumen ini?', message: approve ? 'Versi yang berlaku sebelumnya otomatis ditarik.' : 'Instrumen yang ditarik tidak dapat dipakai lagi.', confirmLabel: approve ? 'Tetapkan' : 'Tarik', variant: approve ? undefined : 'danger' }))) return;
    if (await run(() => supervisionApi.decideInstrument(item.id, status), approve ? 'Instrumen berlaku.' : 'Instrumen ditarik.')) state.reload();
  };
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Instrumen Pengawasan" subtitle="Daftar periksa yang dipakai tim di lapangan." breadcrumbs={[{ label: 'Pengawasan', path: '/internal/pengawasan' }, { label: 'Instrumen' }]}
        actions={canPropose && <Button icon={Plus} onClick={() => setForm({})}>Usulkan Instrumen</Button>} />
      <Loaded state={state}>
        {items => (items.length ? items.map(item => (
          <Card key={item.id} title={`${item.name} (versi ${item.version})`} subtitle={`Diusulkan oleh ${item.created_by.name} · dipakai ${item._count.activities} kegiatan`} headerAction={<Status map={REFERENCE_STATUS} value={item.status} />}>
            <InstrumentItems items={item.items} />
            <div className="mt-4 flex flex-wrap gap-2">
              {canPropose && <Button variant="outline" size="sm" onClick={() => setForm({ source: item })}>Usulkan Versi Baru</Button>}
              {role === 'KEPALA_LPMQ' && item.status === 'USULAN' && <Button size="sm" disabled={busy} onClick={() => decide(item, 'BERLAKU')}>Tetapkan</Button>}
              {role === 'KEPALA_LPMQ' && item.status !== 'DITARIK' && <Button variant="outline" size="sm" disabled={busy} onClick={() => decide(item, 'DITARIK')}>{item.status === 'USULAN' ? 'Tolak' : 'Tarik'}</Button>}
            </div>
          </Card>
        )) : <Card><p className="text-sm text-ink-muted">Belum ada instrumen. Kegiatan pengawasan baru dapat diajukan setelah ada instrumen yang berlaku.</p></Card>)}
      </Loaded>
      {form && <InstrumentForm source={form.source} onClose={() => setForm(null)} onSaved={() => { setForm(null); state.reload(); }} />}
    </div>
  );
}

export function InventoryPage() {
  const [origin, setOrigin] = useState('');
  const { state, field, setPage } = useSearchList(supervisionApi.listInventory, { origin });
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Inventaris Mushaf Beredar" subtitle="Terisi otomatis dari pemeriksaan lapangan dan aduan." breadcrumbs={[{ label: 'Pengawasan', path: '/internal/pengawasan' }, { label: 'Inventaris' }]} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <SearchField {...field} placeholder="Cari judul, penerbit, atau nomor STT" />
        <div className="sm:w-56"><Select aria-label="Asal mushaf" placeholder="Semua asal" options={ORIGINS} value={origin} onChange={event => { setOrigin(event.target.value); setPage(1); }} /></div>
      </div>
      <Loaded state={state}>
        {({ items, pagination }) => (
          <div className="space-y-3">
            <DataTable caption="Inventaris mushaf" rows={items} empty="Belum ada mushaf tercatat." columns={[
              ['Mushaf', item => <><span className="font-semibold">{item.title}</span><span className="block text-xs text-ink-muted">{item.publisher_name}</span></>],
              ['Asal', item => ORIGINS[item.origin]],
              ['Cetakan', item => [item.print_year, item.format].filter(Boolean).join(', ') || '-'],
              ['STT', item => <>{item.stt_number || 'Tidak ada'}<span className="block text-xs text-ink-muted">{item.stt_document ? (item.stt_document.status === 'REVOKED' ? 'dicabut' : `sampai ${formatDay(item.stt_document.valid_until)}`) : item.stt_number && 'tidak ada di data LPMQ'}</span></>],
              ['Diperiksa', item => `${item._count.inspections} kali`],
              ['Temuan', item => (item.findings.length ? item.findings.map(finding => <Link key={finding.id} to={`/internal/temuan/${finding.id}`} className="mr-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-fg hover:underline">{finding.finding_no} <Status map={SEVERITY} value={finding.severity} /></Link>) : '-')],
            ]} />
            <Pager pagination={pagination} onPage={setPage} />
          </div>
        )}
      </Loaded>
    </div>
  );
}
