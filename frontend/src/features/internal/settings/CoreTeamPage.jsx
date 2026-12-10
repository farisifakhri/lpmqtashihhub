import React, { useEffect, useState } from 'react';
import apiClient from '@/api/client';
import { userApi } from '@/api/user.api';

const fields = [
  ['verifier_id', 'VERIFIKATOR', 'Verifikator'],
  ['distributor_id', 'DISTRIBUTOR', 'Distributor'],
  ['documenter_id', 'DOKUMENTATOR', 'Dokumentator'],
];
const DEFAULT_TEAM_COUNT = 9;
const emptyTeams = (count = DEFAULT_TEAM_COUNT) => Array.from({ length: count }, (_, index) => ({
  team_number: index + 1, verifier_id: '', distributor_id: '', documenter_id: '',
}));

export function CoreTeamPage() {
  const [config, setConfig] = useState(null);
  const [teams, setTeams] = useState(emptyTeams);
  const [users, setUsers] = useState({});
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionErrorPath, setActionErrorPath] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    const response = await apiClient('/core-teams');
    setConfig(response.data);
    if (response.data.rosters?.length) {
      setTeams(response.data.rosters.map(row => ({
        team_number: row.team_number,
        verifier_id: row.verifier_id,
        distributor_id: row.distributor_id,
        documenter_id: row.documenter_id,
      })));
    }
  };

  // Antrean penugasan ikut berubah saat Admin menugaskan verifikator di tab lain. Hanya config yang disegarkan,
  // isian roster/nomor yang sedang diedit tidak ditimpa.
  useEffect(() => {
    const refresh = () => apiClient('/core-teams').then(response => setConfig(response.data)).catch(() => {});
    const timer = setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);

  useEffect(() => {
    Promise.all([
      reload(),
      ...fields.map(async ([, role]) => {
        const result = await userApi.listUsers({ role, status: 'ACTIVE', limit: 100 });
        // API mengurutkan akun dari yang terbaru dibuat; di sini diurutkan menurut nama agar mudah dicari.
        const items = [...(result.data.items || [])].sort((a, b) => a.name.localeCompare(b.name, 'id'));
        return [role, items];
      }),
    ]).then(([, ...lists]) => setUsers(Object.fromEntries(lists)))
      .catch(err => setError(err.message || 'Gagal memuat pengaturan tim.'));
  }, []);

  const updateTeam = (index, field, value) => setTeams(current => current.map((team, i) =>
    i === index ? { ...team, [field]: value } : team));

  // Satu akun hanya boleh menempati satu posisi di seluruh roster (ditegakkan juga di backend),
  // jadi akun yang sudah dipakai tim lain disembunyikan dari pilihan agar tidak dipilih dua kali.
  const takenIds = new Set(teams.flatMap(team => fields.map(([key]) => team[key]).filter(Boolean)));
  // Anggota roster yang nonaktif (mis. cuti) tidak ada di daftar akun aktif; diambil dari roster tersimpan
  // agar tetap tampil di posisinya dan ditandai nonaktif.
  const inactiveMembers = (config?.rosters || [])
    .flatMap(row => [row.verifier, row.distributor, row.documenter])
    .filter(account => account && account.status !== 'ACTIVE');
  const accountById = new Map([...Object.values(users).flat(), ...inactiveMembers].map(account => [account.id, account]));
  // Baris yang disorot mengikuti naskah teratas di antrean "Berikutnya ditugaskan verifikator".
  const assignTeam = config?.pending_assignment?.[0]?.team_number ?? null;
  const isInactive = (id) => inactiveMembers.some(account => account.id === id);

  const addTeam = () => setTeams(current => [...current, {
    team_number: current.length + 1, verifier_id: '', distributor_id: '', documenter_id: '',
  }]);
  const removeLastTeam = () => setTeams(current => current.length > 1 ? current.slice(0, -1) : current);

  const save = async (path, body) => {
    setBusy(true);
    setError('');
    setActionError('');
    setActionErrorPath(path);
    setMessage('');
    try {
      await apiClient(path, { method: 'PUT', body });
      await reload();
      setReason('');
      setMessage('Perubahan tim inti berhasil disimpan dan diaudit.');
    } catch (err) {
      setActionError(err.message || 'Gagal menyimpan perubahan.');
    } finally { setBusy(false); }
  };

  return <main className="max-w-6xl mx-auto p-6 space-y-6">
    <div>
      <h1 className="text-2xl font-bold">Rotasi tim inti</h1>
      <p className="text-sm text-ink-muted">Tim baru berlaku untuk permohonan berikutnya. Tim yang sudah melekat pada permohonan tetap sama.</p>
    </div>
    {error && <p role="alert" className="text-civic-danger">{error}</p>}
    {message && <p role="status" className="text-brand-fg">{message}</p>}
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Berikutnya ditugaskan verifikator</h2>
      {!config?.pending_assignment?.length ? <p className="text-sm text-ink-muted">Tidak ada naskah yang menunggu pilih verifikator.</p> : <>
        <p className="text-sm">
          <span className="font-mono">{config.pending_assignment[0].registration_no}</span> →{' '}
          <strong>Tim {config.pending_assignment[0].team_number ?? '—'}</strong>, verifikator <strong>{config.pending_assignment[0].verifier_name || '(dipilih Admin)'}</strong>
        </p>
        <p className="text-xs text-ink-muted">Master fisik sudah diterima; tim sudah melekat sejak naskah dikirim. Antrean berikutnya:</p>
        <ol className="text-xs border rounded divide-y">
          {config.pending_assignment.map((item, index) => <li key={item.registration_no} className={`flex flex-wrap gap-x-3 p-2 ${index === 0 ? 'bg-brand-50 font-semibold' : ''}`}>
            <span className="font-mono">{item.registration_no}</span>
            <span>Tim {item.team_number ?? '—'}</span>
            <span>{item.verifier_name || '(dipilih Admin)'}</span>
          </li>)}
        </ol>
      </>}
    </section>
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Tim inti</h2>
      <p className="text-sm text-ink-muted">Cocokkan setiap posisi dengan akun aktif. Jumlah tim mengikuti roster yang disimpan.</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || teams.length >= 100} onClick={addTeam} className="rounded border px-3 py-2 disabled:opacity-50">Tambah tim</button>
        <button type="button" disabled={busy || teams.length <= 1} onClick={removeLastTeam} className="rounded border px-3 py-2 disabled:opacity-50">Hapus tim terakhir</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Tim</th>{fields.map(([, , label]) => <th key={label} className="text-left p-2">{label}</th>)}</tr></thead>
        <tbody>{teams.map((team, index) => <tr key={team.team_number} className={`border-t ${team.team_number === assignTeam ? 'bg-brand-50' : ''}`}><td className="p-2">{team.team_number}
          {team.team_number === assignTeam && <span className="block text-[10px] font-semibold text-brand-800">Berikutnya ditugaskan ({config.pending_assignment[0].registration_no})</span>}
          {team.team_number === config?.next_team_number && <span className="block text-[10px] text-ink-muted">Giliran naskah baru</span>}</td>{fields.map(([field, role, label]) =>
          <td key={field} className="p-2 align-top"><select aria-label={`${label} tim ${team.team_number}`} value={team[field]} onChange={event => updateTeam(index, field, event.target.value)} className="border rounded p-2 w-full min-w-44"><option value="">Pilih akun aktif</option>{(users[role] || [])
            .filter(account => account.id === team[field] || !takenIds.has(account.id))
            .map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
            {isInactive(team[field]) && <option value={team[field]}>{accountById.get(team[field])?.name} (nonaktif)</option>}</select>
            {/* Email akun yang dipilih: nama petugas kerap mirip, email memastikan akunnya benar. */}
            <p className="mt-1 text-xs text-ink-muted break-all">{accountById.get(team[field])?.email || ' '}</p>
            {isInactive(team[field]) && (
              <p className="mt-0.5 text-xs font-semibold text-civic-danger">
                Akun nonaktif: tugas baru posisi ini dilanjutkan {label.toLowerCase()} tim berikutnya.
              </p>
            )}</td>
        )}</tr>)}</tbody></table></div>
      <label className="block text-sm font-medium">Alasan perubahan
        <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} className="block border rounded p-2 w-full mt-1" />
      </label>
      {actionErrorPath === '/core-teams/roster' && actionError && <p role="alert" className="text-sm text-civic-danger">{actionError}</p>}
      <button type="button" disabled={busy || reason.trim().length < 5 || teams.some(team => fields.some(([field]) => !team[field]))} onClick={() => save('/core-teams/roster', { teams, reason: reason.trim() })} className="bg-brand-700 text-white rounded px-4 py-2 disabled:opacity-50">Simpan versi roster</button>
    </section>
  </main>;
}

export default CoreTeamPage;
