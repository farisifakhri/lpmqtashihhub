import React, { useEffect, useState } from 'react';
import apiClient from '@/api/client';
import { masterApi } from '@/api/master.api';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { confirmAction } from '@/components/ui/confirm';

const today = () => new Date().toISOString().slice(0, 10);
const emptyForm = () => ({
  id: null, name: '', decree_no: '', year: new Date().getFullYear(),
  active_from: today(), active_to: '', leader_user_id: '', status: 'ACTIVE', member_ids: [],
});
const dateLabel = (value) => (value ? new Date(value).toLocaleDateString('id-ID') : '—');

// Kelompok kerja pentashih (DistributionTeam) yang dipilih distributor saat "Mulai Penugasan".
export function PentashihTeamPage() {
  const [teams, setTeams] = useState([]);
  const [candidates, setCandidates] = useState([]);
  const [form, setForm] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const response = await apiClient('/master/distribution-teams?include_inactive=true');
    setTeams(response.data || []);
  };

  useEffect(() => {
    Promise.all([reload(), masterApi.getPentashihCandidates().then(res => setCandidates(res.data || []))])
      .catch(err => setError(err.message || 'Gagal memuat kelompok tim pentashih.'));
  }, []);

  const openForm = (team) => {
    setMessage('');
    setError('');
    setSearch('');
    setForm(team ? {
      id: team.id, name: team.name, decree_no: team.decree_no, year: team.year,
      active_from: team.active_from?.slice(0, 10) || today(), active_to: team.active_to?.slice(0, 10) || '',
      leader_user_id: team.leader_user_id || '', status: team.status,
      member_ids: team.members.map(member => member.user_id),
    } : emptyForm());
  };

  const set = (field, value) => setForm(current => ({ ...current, [field]: value }));
  const toggleMember = (id) => setForm(current => {
    const member_ids = current.member_ids.includes(id) ? current.member_ids.filter(item => item !== id) : [...current.member_ids, id];
    return { ...current, member_ids, leader_user_id: member_ids.includes(current.leader_user_id) ? current.leader_user_id : '' };
  });

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = {
        name: form.name.trim(), decree_no: form.decree_no.trim(), year: Number(form.year),
        active_from: form.active_from, active_to: form.active_to || null,
        leader_user_id: form.leader_user_id || null, status: form.status, member_ids: form.member_ids,
      };
      await apiClient(form.id ? `/master/distribution-teams/${form.id}` : '/master/distribution-teams', { method: form.id ? 'PUT' : 'POST', body });
      await reload();
      setMessage(form.id ? 'Kelompok tim pentashih diperbarui.' : 'Kelompok tim pentashih dibuat.');
      setForm(null);
    } catch (err) {
      setError(err.message || 'Gagal menyimpan kelompok.');
    } finally { setBusy(false); }
  };

  const remove = async (team) => {
    if (!(await confirmAction({
      title: `Hapus "${team.name}" secara permanen?`,
      message: 'Penugasan lama tetap tersimpan tanpa kelompok.',
      confirmLabel: 'Hapus',
      variant: 'danger',
    }))) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await apiClient(`/master/distribution-teams/${team.id}`, { method: 'DELETE' });
      await reload();
      if (form?.id === team.id) setForm(null);
      setMessage('Kelompok tim pentashih dihapus.');
    } catch (err) {
      setError(err.message || 'Gagal menghapus kelompok.');
    } finally { setBusy(false); }
  };

  const candidateById = new Map(candidates.map(user => [user.id, user]));
  const q = search.trim().toLowerCase();
  const shownCandidates = candidates.filter(user => !q || [user.name, user.nip, user.email].some(value => value?.toLowerCase().includes(q)));

  return <main className="max-w-7xl mx-auto space-y-6 pb-12">
    <PageHeader
      title="Kelompok tim pentashih"
      subtitle="Kelompok aktif muncul sebagai pilihan saat distributor memulai penugasan pentashihan."
      actions={<Button type="button" disabled={busy} onClick={() => openForm(null)}>Tambah kelompok</Button>}
    />
    {error && !form && <p role="alert" className="text-civic-danger">{error}</p>}
    {message && <p role="status" className="text-brand-fg">{message}</p>}

    {form && <form onSubmit={submit} className="border rounded-xl p-4 space-y-4">
      <h2 className="font-semibold">{form.id ? `Ubah ${form.name}` : 'Kelompok baru'}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-medium">Nama kelompok
          <input required minLength={3} value={form.name} onChange={e => set('name', e.target.value)} placeholder="Tim Pentashih A 2027" className="block border rounded p-2 w-full mt-1" />
        </label>
        <label className="text-sm font-medium">Nomor SK
          <input required value={form.decree_no} onChange={e => set('decree_no', e.target.value)} className="block border rounded p-2 w-full mt-1" />
        </label>
        <label className="text-sm font-medium">Tahun
          <input required type="number" min={2000} max={2100} value={form.year} onChange={e => set('year', e.target.value)} className="block border rounded p-2 w-full mt-1" />
        </label>
        <label className="text-sm font-medium">Status
          <select value={form.status} onChange={e => set('status', e.target.value)} className="block border rounded p-2 w-full mt-1">
            <option value="ACTIVE">Aktif</option>
            <option value="INACTIVE">Nonaktif</option>
          </select>
        </label>
        <label className="text-sm font-medium">Aktif mulai
          <input required type="date" value={form.active_from} onChange={e => set('active_from', e.target.value)} className="block border rounded p-2 w-full mt-1" />
        </label>
        <label className="text-sm font-medium">Aktif sampai (kosongkan bila tanpa batas)
          <input type="date" min={form.active_from} value={form.active_to} onChange={e => set('active_to', e.target.value)} className="block border rounded p-2 w-full mt-1" />
        </label>
      </div>

      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Anggota pentashih ({form.member_ids.length} dipilih)</legend>
        <input type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Cari nama, NIP, atau email" aria-label="Cari pentashih" className="border rounded p-2 w-full" />
        <div className="max-h-72 overflow-y-auto border rounded divide-y">
          {shownCandidates.length === 0 && <p className="p-3 text-sm text-ink-muted">Tidak ada akun aktif berperan Pentashih.</p>}
          {shownCandidates.map(user => <label key={user.id} className="flex items-start gap-3 p-2 text-sm cursor-pointer hover:bg-surface-subtle">
            <input type="checkbox" checked={form.member_ids.includes(user.id)} onChange={() => toggleMember(user.id)} className="mt-1" />
            <span className="min-w-0">
              <span className="font-medium">{user.name}</span>
              <span className="block text-xs text-ink-muted break-all">{[user.nip, user.email].filter(Boolean).join(' · ')}</span>
              {user.teams?.length > 0 && <span className="block text-xs text-ink-muted">Kelompok: {user.teams.map(team => team.name).join(', ')}</span>}
            </span>
          </label>)}
        </div>
      </fieldset>

      <label className="block text-sm font-medium">Ketua kelompok
        <select value={form.leader_user_id} onChange={e => set('leader_user_id', e.target.value)} className="block border rounded p-2 w-full mt-1">
          <option value="">Tanpa ketua</option>
          {form.member_ids.map(id => <option key={id} value={id}>{candidateById.get(id)?.name || id}</option>)}
        </select>
      </label>

      {error && <p role="alert" className="text-sm text-civic-danger">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className="rounded bg-brand-700 px-4 py-2 text-sm text-white disabled:opacity-50">{form.id ? 'Simpan perubahan' : 'Buat kelompok'}</button>
        <button type="button" disabled={busy} onClick={() => { setForm(null); setError(''); }} className="rounded border px-4 py-2 text-sm disabled:opacity-50">Batal</button>
      </div>
    </form>}

    <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {teams.length === 0 && <p className="text-sm text-ink-muted">Belum ada kelompok tim pentashih.</p>}
      {teams.map(team => <article key={team.id} className={`rounded-xl border p-4 space-y-2 ${form?.id === team.id ? 'border-brand-700 ring-1 ring-brand-700' : ''}`}>
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-semibold">{team.name}</h3>
          <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${team.status === 'ACTIVE' ? 'bg-brand-50 text-brand-800' : 'bg-surface-subtle text-ink-muted'}`}>{team.status === 'ACTIVE' ? 'Aktif' : 'Nonaktif'}</span>
        </div>
        <p className="text-xs text-ink-muted">SK {team.decree_no} · {team.year} · {dateLabel(team.active_from)} s.d. {team.active_to ? dateLabel(team.active_to) : 'tanpa batas'}</p>
        <p className="text-xs">Ketua: {team.leader?.name || '—'}</p>
        <p className="text-xs text-ink-muted">{team.members.length} anggota: {team.members.map(member => member.user?.name).filter(Boolean).join(', ') || '—'}</p>
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={() => openForm(team)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">Kelola</button>
          {team.status !== 'ACTIVE' && <button type="button" disabled={busy} onClick={() => remove(team)} className="rounded border border-civic-dangerLine px-3 py-1.5 text-sm text-civic-danger disabled:opacity-50">Hapus</button>}
        </div>
      </article>)}
    </section>
  </main>;
}

export default PentashihTeamPage;
