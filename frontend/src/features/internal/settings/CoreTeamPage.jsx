import React, { useEffect, useRef, useState } from 'react';
import apiClient from '@/api/client';
import { userApi } from '@/api/user.api';
import { PageHeader } from '@/components/ui/PageHeader';
import { confirmAction } from '@/components/ui/confirm';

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
  const [pointerTeam, setPointerTeam] = useState('');
  const [pointerReason, setPointerReason] = useState('');
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionErrorPath, setActionErrorPath] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Tahun baru yang sedang disusun dari kosong; baru tercatat di server saat roster pertamanya disimpan.
  const [draftYear, setDraftYear] = useState(null);
  // Tahun tim inti yang sedang dikelola (kartu terpilih); null = tahun yang aktif.
  const yearRef = useRef(null);
  const configPath = () => (yearRef.current ? `/core-teams?year=${yearRef.current}` : '/core-teams');

  const reload = async () => {
    const response = await apiClient(configPath());
    setConfig(response.data);
    yearRef.current = response.data.selected_year ?? null;
    setDraftYear(null);
    setTeams(response.data.rosters?.length ? response.data.rosters.map(row => ({
      team_number: row.team_number,
      verifier_id: row.verifier_id,
      distributor_id: row.distributor_id,
      documenter_id: row.documenter_id,
    })) : emptyTeams());
  };

  // Antrean penugasan ikut berubah saat Admin menugaskan verifikator di tab lain. Hanya config yang disegarkan,
  // isian roster/nomor yang sedang diedit tidak ditimpa.
  useEffect(() => {
    const refresh = () => apiClient(configPath()).then(response => setConfig(response.data)).catch(() => {});
    const timer = setInterval(refresh, 10000);
    window.addEventListener('focus', refresh);
    return () => { clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);

  const loadUsers = () => Promise.all(fields.map(async ([, role]) => {
    const result = await userApi.listUsers({ role, status: 'ACTIVE', limit: 100 });
    // API mengurutkan akun dari yang terbaru dibuat; di sini diurutkan menurut nama agar mudah dicari.
    const items = [...(result.data.items || [])].sort((a, b) => a.name.localeCompare(b.name, 'id'));
    return [role, items];
  })).then(lists => setUsers(Object.fromEntries(lists)));

  useEffect(() => {
    Promise.all([reload(), loadUsers()])
      .catch(err => setError(err.message || 'Gagal memuat pengaturan tim.'));
  }, []);

  const updateTeam = (index, field, value) => setTeams(current => current.map((team, i) =>
    i === index ? { ...team, [field]: value } : team));

  // Satu akun hanya boleh menempati satu posisi di seluruh roster (ditegakkan juga di backend),
  // jadi akun yang sudah dipakai tim lain disembunyikan dari pilihan agar tidak dipilih dua kali.
  const takenIds = new Set(teams.flatMap(team => fields.map(([key]) => team[key]).filter(Boolean)));
  // Anggota roster yang nonaktif (mis. cuti) tidak ada di daftar akun aktif; diambil dari roster tersimpan
  // agar tetap tampil di posisinya dan ditandai nonaktif.
  const savedRosters = draftYear ? [] : config?.rosters || [];
  const inactiveMembers = savedRosters
    .flatMap(row => [row.verifier, row.distributor, row.documenter])
    .filter(account => account && account.status !== 'ACTIVE');
  const accountById = new Map([...Object.values(users).flat(), ...inactiveMembers].map(account => [account.id, account]));
  // Baris yang disorot mengikuti naskah teratas di antrean "Berikutnya ditugaskan verifikator".
  // Hanya disorot bila naskah itu memakai versi roster yang sedang ditampilkan (nomor tim sama bisa beda tahun).
  const nextPending = config?.pending_assignment?.[0];
  const assignTeam = !draftYear && nextPending && nextPending.team_version === savedRosters[0]?.version ? nextPending.team_number : null;
  const isInactive = (id) => inactiveMembers.some(account => account.id === id);

  const addTeam = () => setTeams(current => [...current, {
    team_number: current.length + 1, verifier_id: '', distributor_id: '', documenter_id: '',
  }]);
  const removeLastTeam = () => setTeams(current => current.length > 1 ? current.slice(0, -1) : current);

  const save = async (path, body, { method = 'PUT', success = 'Perubahan tim inti berhasil disimpan dan diaudit.', refreshUsers = false } = {}) => {
    setBusy(true);
    setError('');
    setActionError('');
    setActionErrorPath(path);
    setMessage('');
    try {
      await apiClient(path, { method, body });
      await reload();
      if (refreshUsers) await loadUsers();
      if (path === '/core-teams/roster') setReason('');
      if (path === '/core-teams/next') { setPointerTeam(''); setPointerReason(''); }
      setMessage(success);
    } catch (err) {
      setActionError(err.message || 'Gagal menyimpan perubahan.');
    } finally { setBusy(false); }
  };

  const periods = config?.periods || [];
  const selectedYear = draftYear ?? config?.selected_year ?? null;
  const selectedPeriod = periods.find(period => period.year === selectedYear);
  const isActivePeriod = Boolean(selectedPeriod?.is_active);
  const newYear = Math.max(new Date().getFullYear(), ...periods.map(period => period.year)) + 1;
  const openYear = (year) => { yearRef.current = year; setMessage(''); setActionError(''); reload().catch(err => setError(err.message)); };
  const openDraft = () => { yearRef.current = newYear; setDraftYear(newYear); setTeams(emptyTeams()); setReason(''); setMessage(''); setActionError(''); };
  // Setelah mengaktifkan, tabel ikut pindah ke tahun yang diaktifkan.
  const activate = (year) => { yearRef.current = year; save(`/core-teams/periods/${year}/activate`, undefined, { method: 'POST', success: `Tim Inti ${year} aktif dipakai rotasi.` }); };
  // Status akun anggota yang tersimpan di roster tahun terpilih (untuk tombol cuti).
  const savedStatus = new Map(savedRosters.flatMap(row => [row.verifier, row.distributor, row.documenter])
    .filter(Boolean).map(account => [account.id, account.status]));
  const toggleLeave = async (account, onLeave) => {
    const question = onLeave
      ? { title: `Cutikan ${account.name}?`, message: 'Akunnya dinonaktifkan dan tugas baru posisinya dilanjutkan petugas posisi yang sama dari tim berikutnya.', confirmLabel: 'Cutikan' }
      : { title: `Aktifkan kembali ${account.name}?`, message: 'Akun kembali aktif dari cuti.', confirmLabel: 'Aktifkan' };
    if (!(await confirmAction(question))) return;
    save(`/core-teams/members/${account.id}/leave`, { on_leave: onLeave }, {
      success: onLeave ? `${account.name} dicutikan. Tugas baru posisinya dilanjutkan tim berikutnya.` : `${account.name} aktif kembali.`,
      refreshUsers: true,
    });
  };

  return <main className="max-w-7xl mx-auto space-y-6 pb-12">
    <PageHeader
      title="Rotasi tim inti"
      subtitle="Tim dipilih urut saat verifikator ditugaskan. Tim yang sudah melekat pada permohonan tetap sama."
    />
    {error && <p role="alert" className="text-civic-danger">{error}</p>}
    {message && <p role="status" className="text-brand-fg">{message}</p>}
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Berikutnya ditugaskan verifikator</h2>
      {!config?.pending_assignment?.length ? <p className="text-sm text-ink-muted">Tidak ada naskah yang menunggu pilih verifikator.</p> : <>
        <p className="text-sm">
          <span className="font-mono">{config.pending_assignment[0].registration_no}</span> →{' '}
          <strong>{teamLabel(config.pending_assignment[0])}</strong>, verifikator <strong>{config.pending_assignment[0].verifier_name || '(dipilih Admin)'}</strong>
        </p>
        <p className="text-xs text-ink-muted">Master fisik sudah diterima; tim diberikan urut saat verifikator ditugaskan (perkiraan sesuai antrean). Antrean berikutnya:</p>
        <ol className="text-xs border rounded divide-y">
          {config.pending_assignment.map((item, index) => <li key={item.registration_no} className={`flex flex-wrap gap-x-3 p-2 ${index === 0 ? 'bg-brand-50 font-semibold' : ''}`}>
            <span className="font-mono">{item.registration_no}</span>
            <span>{teamLabel(item)}</span>
            <span>{item.verifier_name || '(dipilih Admin)'}</span>
          </li>)}
        </ol>
      </>}
    </section>
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Giliran tim</h2>
      <p className="text-sm">Giliran saat ini: <strong>Tim {config?.next_team_number ?? '—'}</strong>. Giliran maju satu tim tiap verifikator ditugaskan, kembali ke Tim 1 setelah tim terakhir.</p>
      <div className="flex flex-wrap items-end gap-2">
        <label className="text-sm font-medium">Pindahkan giliran ke
          <select aria-label="Pindahkan giliran ke tim" value={pointerTeam} onChange={event => setPointerTeam(event.target.value)} className="block border rounded p-2 mt-1">
            <option value="">Pilih tim</option>
            {savedRosters.map(row => <option key={row.team_number} value={row.team_number}>Tim {row.team_number}</option>)}
          </select>
        </label>
        <label className="text-sm font-medium grow">Alasan
          <input aria-label="Alasan pindah giliran" value={pointerReason} onChange={event => setPointerReason(event.target.value)} maxLength={1000} className="block border rounded p-2 mt-1 w-full" />
        </label>
        <button type="button" disabled={busy || !isActivePeriod || !pointerTeam || pointerReason.trim().length < 5}
          onClick={() => save('/core-teams/next', { next_team_number: Number(pointerTeam), reason: pointerReason.trim() }, { success: `Giliran dipindahkan ke Tim ${pointerTeam}.` })}
          className="rounded bg-brand-700 px-3 py-2 text-sm text-white disabled:opacity-50">Pindahkan giliran</button>
      </div>
      {actionErrorPath === '/core-teams/next' && actionError && <p role="alert" className="text-sm text-civic-danger">{actionError}</p>}
      {config?.pointer_history?.length > 0 && <>
        <h3 className="text-sm font-semibold pt-2">Riwayat giliran (10 terakhir)</h3>
        <ol className="text-xs border rounded divide-y">
          {config.pointer_history.map(item => <li key={item.id} className="flex flex-wrap gap-x-3 p-2">
            <span className="font-mono text-ink-muted">{new Date(item.at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB</span>
            <span>{pointerHistoryLabel(item)}</span>
            {item.actor_name && <span className="text-ink-muted">oleh {item.actor_name}</span>}
          </li>)}
        </ol>
      </>}
    </section>
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Tim inti per tahun</h2>
      <p className="text-sm text-ink-muted">Hanya satu tim inti yang aktif dipakai rotasi. Tim tahun baru dimulai kosong: susun anggotanya, simpan, lalu aktifkan.</p>
      {actionErrorPath.startsWith('/core-teams/periods') && actionError && <p role="alert" className="text-sm text-civic-danger">{actionError}</p>}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {periods.map(period => <div key={period.year} className={`rounded-xl border p-4 space-y-2 ${period.year === selectedYear ? 'border-brand-700 ring-1 ring-brand-700' : ''}`}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">Tim Inti {period.year}</h3>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${period.is_active ? 'bg-brand-50 text-brand-800' : 'bg-surface-subtle text-ink-muted'}`}>{period.is_active ? 'Aktif' : 'Nonaktif'}</span>
          </div>
          <p className="text-xs text-ink-muted">{period.team_count} tim · versi roster {period.version}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy || period.year === selectedYear} onClick={() => openYear(period.year)} className="rounded border px-3 py-1.5 text-sm disabled:opacity-50">{period.year === selectedYear ? 'Sedang dikelola' : 'Kelola'}</button>
            {period.is_active
              ? <button type="button" disabled={busy} onClick={async () => (await confirmAction({ title: `Nonaktifkan Tim Inti ${period.year}?`, message: 'Naskah baru tidak mendapat tim otomatis sampai ada tim inti yang diaktifkan.', confirmLabel: 'Nonaktifkan', variant: 'danger' })) && save(`/core-teams/periods/${period.year}/deactivate`, undefined, { method: 'POST', success: `Tim Inti ${period.year} dinonaktifkan.` })} className="rounded border border-civic-danger px-3 py-1.5 text-sm text-civic-danger disabled:opacity-50">Nonaktifkan</button>
              : <button type="button" disabled={busy} onClick={async () => (await confirmAction({ title: `Aktifkan Tim Inti ${period.year}?`, message: 'Naskah baru berikutnya memakai tim inti ini, dan naskah yang belum ditugaskan verifikator dari tim inti tahun lain ikut dirotasi ulang.', confirmLabel: 'Aktifkan' })) && activate(period.year)} className="rounded bg-brand-700 px-3 py-1.5 text-sm text-white disabled:opacity-50">Aktifkan</button>}
          </div>
        </div>)}
        <div className={`rounded-xl border border-dashed p-4 space-y-2 flex flex-col justify-between ${draftYear ? 'border-brand-700 ring-1 ring-brand-700' : ''}`}>
          <div>
            <h3 className="font-semibold">Tim Inti {newYear}</h3>
            <p className="text-xs text-ink-muted">{draftYear ? 'Sedang disusun. Tersimpan setelah roster disimpan.' : 'Belum dibuat. Dimulai dari tabel kosong.'}</p>
          </div>
          <button type="button" disabled={busy || Boolean(draftYear)} onClick={openDraft} className="self-start rounded border px-3 py-1.5 text-sm disabled:opacity-50">{draftYear ? 'Sedang disusun' : `Buat Tim Inti ${newYear}`}</button>
        </div>
      </div>
    </section>
    <section className="border rounded-xl p-4 space-y-3">
      <h2 className="font-semibold">Tim inti{selectedYear ? ` ${selectedYear}` : ''}{(draftYear || (selectedPeriod && !isActivePeriod)) && <span className="ml-2 text-xs font-normal text-ink-muted">(nonaktif — menyimpan tidak mengubah rotasi yang berjalan)</span>}</h2>
      <p className="text-sm text-ink-muted">Cocokkan setiap posisi dengan akun aktif. Jumlah tim mengikuti roster yang disimpan.</p>
      <div className="flex gap-2">
        <button type="button" disabled={busy || teams.length >= 100} onClick={addTeam} className="rounded border px-3 py-2 disabled:opacity-50">Tambah tim</button>
        <button type="button" disabled={busy || teams.length <= 1} onClick={removeLastTeam} className="rounded border px-3 py-2 disabled:opacity-50">Hapus tim terakhir</button>
      </div>
      <div className="overflow-x-auto"><table className="w-full text-sm"><thead><tr><th className="text-left p-2">Tim</th>{fields.map(([, , label]) => <th key={label} className="text-left p-2">{label}</th>)}</tr></thead>
        <tbody>{teams.map((team, index) => <tr key={team.team_number} className={`border-t ${team.team_number === assignTeam ? 'bg-brand-50' : ''}`}><td className="p-2">{team.team_number}
          {team.team_number === assignTeam && <span className="block text-2xs font-semibold text-brand-800">Berikutnya ditugaskan ({config.pending_assignment[0].registration_no})</span>}
          {team.team_number === config?.next_team_number && <span className="block text-2xs text-ink-muted">Giliran penugasan berikutnya</span>}</td>{fields.map(([field, role, label]) =>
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
            )}
            {/* Cuti hanya untuk anggota tim inti aktif yang sudah tersimpan di roster. */}
            {isActivePeriod && savedStatus.has(team[field]) && (
              <button type="button" disabled={busy} onClick={() => toggleLeave(accountById.get(team[field]) || { id: team[field], name: label }, savedStatus.get(team[field]) === 'ACTIVE')}
                className="mt-1 rounded border px-2 py-0.5 text-xs disabled:opacity-50">
                {savedStatus.get(team[field]) === 'ACTIVE' ? 'Cuti' : 'Aktifkan kembali'}
              </button>
            )}
            {actionErrorPath === `/core-teams/members/${team[field]}/leave` && actionError && <p role="alert" className="mt-0.5 text-xs text-civic-danger">{actionError}</p>}</td>
        )}</tr>)}</tbody></table></div>
      <label className="block text-sm font-medium">Alasan perubahan
        <textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} className="block border rounded p-2 w-full mt-1" />
      </label>
      {actionErrorPath === '/core-teams/roster' && actionError && <p role="alert" className="text-sm text-civic-danger">{actionError}</p>}
      <button type="button" disabled={busy || reason.trim().length < 5 || teams.some(team => fields.some(([field]) => !team[field]))} onClick={() => save('/core-teams/roster', { teams, reason: reason.trim(), ...(selectedYear ? { year: selectedYear } : {}) })} className="bg-brand-700 text-white rounded px-4 py-2 disabled:opacity-50">Simpan versi roster</button>
    </section>
  </main>;
}

const pointerHistoryLabel = (item) => {
  if (item.action === 'ALLOCATE_CORE_TEAM') return `${item.registration_no || 'Naskah'} mendapat Tim ${item.team_number ?? '—'}`;
  if (item.action === 'SET_NEXT_CORE_TEAM') return `Giliran dipindahkan manual${item.from_team_number ? ` dari Tim ${item.from_team_number}` : ''} ke Tim ${item.next_team_number}${item.reason ? ` · ${item.reason}` : ''}`;
  if (item.action === 'ACTIVATE_CORE_TEAM_PERIOD') return `Tim inti diaktifkan, giliran ke Tim ${item.next_team_number ?? '—'}`;
  return `Roster disimpan${item.reason ? ` · ${item.reason}` : ''}`;
};

const teamLabel = (item) => `${item.team_year ? `Tim Inti ${item.team_year} · ` : ''}Tim ${item.team_number ?? '—'}`;

export default CoreTeamPage;
