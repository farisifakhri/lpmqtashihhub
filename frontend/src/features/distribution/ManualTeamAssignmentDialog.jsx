import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X, Users, User, AlertCircle, Search, CheckCircle2, Sliders, FileText, ChevronDown, ChevronLeft, ChevronRight, CalendarDays, ArrowLeft } from 'lucide-react';
import { clsx } from 'clsx';
import { registrationApi } from '@/api/registration.api';
import { invalidateQueueCounts } from '@/api/queue.api';
import { masterApi } from '@/api/master.api';
import { getAssignmentStage } from './distribution-view-model';
import { useOptionalAuth } from '@/features/auth/AuthContext';
import { layananLabel } from '@/lib/glossary';

// Periode penugasan: pilih tahun, lalu salah satu dari 12 bulan, lalu masuk ke Pekan 1-5 bulan itu.
const CURRENT_YEAR = new Date().getFullYear();
const PERIOD_YEARS = Array.from({ length: 201 }, (_, index) => CURRENT_YEAR - 100 + index);
const MONTH_NAMES = Array.from({ length: 12 }, (_, index) => new Date(2000, index, 1).toLocaleDateString('id-ID', { month: 'long' }));
const PERIOD_WEEKS = [1, 2, 3, 4, 5];

export const QUICK_PRESETS = Object.freeze([
  { id: '1-30', label: 'Juz 1–30 (Penuh)', from: 1, to: 30 },
  { id: '1-20', label: 'Juz 1–20 (20 Juz)', from: 1, to: 20 },
  { id: '21-30', label: 'Juz 21–30 (10 Juz)', from: 21, to: 30 },
  { id: '1-15', label: 'Juz 1–15 (15 Juz)', from: 1, to: 15 },
  { id: '16-30', label: 'Juz 16–30 (15 Juz)', from: 16, to: 30 },
  { id: '1-10', label: 'Juz 1–10 (10 Juz)', from: 1, to: 10 },
  { id: '11-20', label: 'Juz 11–20 (10 Juz)', from: 11, to: 20 },
  { id: '1-5', label: 'Juz 1–5', from: 1, to: 5 },
  { id: '6-10', label: 'Juz 6–10', from: 6, to: 10 },
  { id: '11-15', label: 'Juz 11–15', from: 11, to: 15 },
  { id: '16-20', label: 'Juz 16–20', from: 16, to: 20 },
  { id: '21-25', label: 'Juz 21–25', from: 21, to: 25 },
  { id: '26-30', label: 'Juz 26–30', from: 26, to: 30 },
]);

export function ManualTeamAssignmentDialog({ id, stage: chosenStage, initialReason, onClose, onAssigned }) {
  const dialog = useRef(null);
  const [registration, setRegistration] = useState(null);
  const [teams, setTeams] = useState([]);
  const [teamId, setTeamId] = useState('');
  const [assignmentMode, setAssignmentMode] = useState('TEAM'); // 'TEAM' | 'INDIVIDUAL'
  const [allCandidates, setAllCandidates] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selected, setSelected] = useState([]);
  const [juzByAssignee, setJuzByAssignee] = useState({});
  const [reassignmentReason, setReassignmentReason] = useState(initialReason || 'BEBAN_KERJA');
  const [reassignmentNotes, setReassignmentNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [rangeInputs, setRangeInputs] = useState({});
  const [groupRange, setGroupRange] = useState({ from: 1, to: 30 });
  const [groupFrom, setGroupFrom] = useState(1);
  const [groupTo, setGroupTo] = useState(30);
  const [comparisonNotes, setComparisonNotes] = useState('');
  const [periodYear, setPeriodYear] = useState(CURRENT_YEAR);
  const [yearPickerOpen, setYearPickerOpen] = useState(false);
  const [openMonth, setOpenMonth] = useState(null); // bulan yang dipilih (null = layar pilih bulan)
  const periodMonths = MONTH_NAMES.map((name, index) => ({ key: `${periodYear}-${index + 1}`, name, label: `${name} ${periodYear}` }));
  const [openPeriod, setOpenPeriod] = useState(null); // card pekan yang sedang terbuka
  const [confirmClosePeriod, setConfirmClosePeriod] = useState(false);
  // Pilihan pentashih disimpan per pekan: pentashih pekan lain tidak ikut terbawa ke pekan yang dibuka.
  const periodDrafts = useRef({});

  const auth = useOptionalAuth ? useOptionalAuth() : null;
  const currentUser = auth?.currentUser;
  const isSuperAdmin = Boolean(
    currentUser?.roles?.includes('SUPERADMIN') ||
    currentUser?.role === 'SUPERADMIN'
  );

  const [slaInfo, setSlaInfo] = useState(null);
  const [dueAt, setDueAt] = useState('');
  const [dueOverrideReason, setDueOverrideReason] = useState('');

  useEffect(() => {
    let active = true;
    const previousFocus = document.activeElement;
    const element = dialog.current;
    if (element.showModal) element.showModal(); else element.setAttribute('open', '');

    Promise.all([
      registrationApi.getDetail(id),
      masterApi.getDistributionTeams(),
      masterApi.getPentashihCandidates().catch(() => ({ data: [] })),
      registrationApi.getAssignmentSla ? registrationApi.getAssignmentSla(id, chosenStage).catch(() => null) : Promise.resolve(null),
    ])
      .then(([detail, list, candidates, slaRes]) => {
        if (!active) return;
        setRegistration(detail.data);
        const now = new Date();
        setTeams((list.data || []).filter(team =>
          team.status === 'ACTIVE' &&
          new Date(team.active_from) <= now &&
          (!team.active_to || new Date(team.active_to) >= now)
        ));
        setAllCandidates(candidates.data || []);
        if (slaRes?.data) {
          setSlaInfo(slaRes.data);
          if (slaRes.data.max_due_at) {
            const formatted = new Date(slaRes.data.max_due_at).toISOString().slice(0, 10);
            setDueAt(formatted);
          }
        }
      })
      .catch(err => {
        if (active) setError(err.message || 'Data penugasan tidak dapat dimuat.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (element.close) element.close();
      previousFocus?.focus();
    };
  }, [id]);

  const previous = registration?.assignments?.length > 0;
  const stage = chosenStage || getAssignmentStage(registration).stage;

  const team = teams.find(item => item.id === teamId);

  // Pentashih yang masih bertugas di naskah lain (status penugasan saat ini); naskah yang sedang dibuka tidak dihitung.
  const busyById = useMemo(() => new Map(allCandidates
    .map(c => [c.id, (c.active_registrations || []).filter(r => r.id !== id).map(r => r.registration_no)])
    .filter(([, nos]) => nos.length)), [allCandidates, id]);
  const busyLabel = userId => (busyById.has(userId) ? `Sedang mentashih ${busyById.get(userId).join(', ')}` : '');
  // Kelompok baru dapat ditugaskan bila seluruh anggota pentashih aktifnya sudah selesai.
  const teamBlocker = item => (item.members || []).find(member => member.status === 'ACTIVE' && member.user?.status === 'ACTIVE' && busyById.has(member.user_id));

  // Pool pentashih yang tersedia: jika kelompok dipilih, ambil dari kelompok itu; jika mode individu, ambil seluruh kandidat
  // Penugasan aktif pada iterasi & tahap yang sedang berjalan; REVOKED/COMPLETED tidak termasuk.
  const alreadyAssignedIds = useMemo(() => {
    if (registration?.status !== 'TASHIH_IN_PROGRESS') return new Set();
    const list = registration.assignments || [];
    const maxIteration = Math.max(0, ...list.map((a) => a.iteration || 0));
    return new Set(list
      .filter((a) => (a.iteration || 0) === maxIteration && ['ASSIGNED', 'IN_PROGRESS'].includes(a.status))
      .map((a) => a.assignee_id));
  }, [registration]);

  const availablePentashih = useMemo(() => {
    let pool = [];
    if (assignmentMode === 'TEAM' && team) {
      pool = (team.members || [])
        .filter(member => member.status === 'ACTIVE' && member.user?.status === 'ACTIVE' && member.user.roles?.some(item => (item.role?.code || item) === 'PENTASHIH'))
        .map(member => ({
          id: member.user_id,
          name: member.user.name,
          nip: member.user.nip,
          email: member.user.email,
        }));
    } else {
      pool = allCandidates.map(c => ({
        id: c.id,
        name: c.name,
        nip: c.nip,
        email: c.email,
        active_assignments_count: c.active_assignments_count,
      }));
    }

    // Menambah anggota di tengah sidang: yang sudah bertugas aktif disembunyikan karena server menolaknya
    // (duplikat penugasan). Yang penugasannya dicabut tetap muncul agar bisa ditugaskan ulang.
    if (alreadyAssignedIds.size) pool = pool.filter((p) => !alreadyAssignedIds.has(p.id));

    if (!searchQuery.trim()) return pool;
    const raw = searchQuery.trim().replace(/\s+/g, ' ').toLowerCase();
    const compactTerm = raw.replace(/[\s-]+/g, '');
    return pool.filter((p) => {
      const compactNip = String(p.nip || '').replace(/[\s-]+/g, '').toLowerCase();
      return (
        String(p.name || '').toLowerCase().includes(raw) ||
        String(p.nip || '').toLowerCase().includes(raw) ||
        (compactTerm && compactNip.includes(compactTerm)) ||
        String(p.email || '').toLowerCase().includes(raw)
      );
    });
  }, [assignmentMode, team, allCandidates, searchQuery, alreadyAssignedIds]);

  const ready = ['WAITING_DISTRIBUTION', 'TASHIH_IN_PROGRESS'].includes(registration?.status) &&
    registration.payment_records?.some(item => item.status === 'VERIFIED');

  const allSelectedHaveJuz = selected.length > 0 && selected.every(userId => (juzByAssignee[userId] || []).length > 0);

  const hasOverlap = useMemo(() => {
    const all = selected.flatMap(uid => juzByAssignee[uid] || []);
    return all.length > 0 && new Set(all).size !== all.length;
  }, [selected, juzByAssignee]);

  // Validasi matematis cakupan 30 Juz
  const uniqueAssignedJuz = useMemo(() => {
    const all = selected.flatMap(uid => juzByAssignee[uid] || []);
    return Array.from(new Set(all)).sort((a, b) => a - b);
  }, [selected, juzByAssignee]);

  const missingJuz = useMemo(() => {
    const missing = [];
    for (let j = 1; j <= 30; j++) {
      if (!uniqueAssignedJuz.includes(j)) missing.push(j);
    }
    return missing;
  }, [uniqueAssignedJuz]);

  const isFull30Juz = uniqueAssignedJuz.length === 30;

  // Terapkan rentang ke seluruh anggota kelompok yang sedang tercentang (Item 4 & Item 5)
  const applyRangeToAllMembers = (from, to) => {
    const f = Math.min(Math.max(Number(from) || 1, 1), 30);
    const t = Math.max(Math.min(Number(to) || 30, 30), f);
    const range = Array.from({ length: t - f + 1 }, (_, i) => f + i);

    setGroupRange({ from: f, to: t });
    setGroupFrom(f);
    setGroupTo(t);
    setError('');

    setJuzByAssignee(prev => {
      const next = { ...prev };
      selected.forEach(uid => {
        next[uid] = range;
      });
      return next;
    });
  };

  const switchPeriod = (nextPeriod) => {
    if (openPeriod) {
      periodDrafts.current[openPeriod] = { selected, juzByAssignee, rangeInputs, teamId, assignmentMode, groupRange, groupFrom, groupTo };
    }
    const draft = (nextPeriod && periodDrafts.current[nextPeriod]) || {};
    setSelected(draft.selected || []);
    setJuzByAssignee(draft.juzByAssignee || {});
    setRangeInputs(draft.rangeInputs || {});
    setTeamId(draft.teamId || '');
    setAssignmentMode(draft.assignmentMode || 'TEAM');
    setGroupRange(draft.groupRange || { from: 1, to: 30 });
    setGroupFrom(draft.groupFrom ?? 1);
    setGroupTo(draft.groupTo ?? 30);
    setOpenPeriod(nextPeriod);
    setConfirmClosePeriod(false);
  };

  // Pilih Tim -> Otomatis centang seluruh anggota tim aktif (Item 3)
  const handleTeamChange = (newTeamId) => {
    setTeamId(newTeamId);
    if (!newTeamId) {
      setSelected([]);
      setJuzByAssignee({});
      return;
    }

    const selectedTeam = teams.find(item => item.id === newTeamId);
    if (selectedTeam) {
      const activeMemberIds = (selectedTeam.members || [])
        .filter(member => member.status === 'ACTIVE' && member.user?.status === 'ACTIVE' && member.user.roles?.some(item => (item.role?.code || item) === 'PENTASHIH'))
        .map(member => member.user_id);

      setSelected(activeMemberIds);
      // Default: seluruh anggota tim ditugaskan untuk rentang kelompok aktif (1..30)
      const f = groupRange.from || 1;
      const t = groupRange.to || 30;
      const range = Array.from({ length: t - f + 1 }, (_, i) => f + i);
      const nextJuz = {};
      activeMemberIds.forEach(uid => {
        nextJuz[uid] = range;
      });
      setJuzByAssignee(nextJuz);
    } else {
      setSelected([]);
      setJuzByAssignee({});
    }
  };

  // Ganti skema penugasan: pilihan skema lama tidak boleh terbawa (tim tercentang ikut terbawa ke mode mandiri).
  const switchAssignmentMode = (nextMode) => {
    if (nextMode === assignmentMode) return;
    setAssignmentMode(nextMode);
    setTeamId('');
    setSelected([]);
    setJuzByAssignee({});
    setRangeInputs({});
    setError('');
  };

  const setJuzRange = (userId, from, to) => {
    const f = Math.min(Math.max(Number(from) || 1, 1), 30);
    const t = Math.max(Math.min(Number(to) || 30, 30), f);
    const range = Array.from({ length: t - f + 1 }, (_, i) => f + i);

    setError('');
    setJuzByAssignee(prev => ({ ...prev, [userId]: range }));
    return true;
  };

  const getRangeDescription = (juzNumbers) => {
    if (!juzNumbers || !juzNumbers.length) return 'Belum dipilih';
    const sorted = [...juzNumbers].sort((a, b) => a - b);
    return `Juz ${sorted[0]} s.d. ${sorted[sorted.length - 1]} (${sorted.length} Juz)`;
  };

  const toggleJuz = (userId, juzNumber) => setJuzByAssignee(previousState => {
    const current = previousState[userId] || [];
    return {
      ...previousState,
      [userId]: current.includes(juzNumber)
        ? current.filter(value => value !== juzNumber)
        : [...current, juzNumber].sort((a, b) => a - b),
    };
  });

  const toggleMember = (userId, checked) => {
    setSelected(previousState => checked ? [...previousState, userId] : previousState.filter(item => item !== userId));
    if (checked) {
      const f = groupRange.from || 1;
      const t = groupRange.to || 30;
      const range = Array.from({ length: t - f + 1 }, (_, i) => f + i);
      setJuzByAssignee(previousState => ({ ...previousState, [userId]: range }));
    } else {
      setJuzByAssignee(previousState => ({ ...previousState, [userId]: [] }));
    }
  };

  const isRevisionRound = useMemo(() => {
    return Boolean(
      stage === 'REVISION' ||
      stage === 'DUMMY' ||
      registration?.official_documents?.some(d => d.document_type === 'REVISION_RETURN_LETTER') ||
      registration?.revision_source === 'TASHIH_REVISION'
    );
  }, [stage, registration]);

  const isInitialRoundAssignment = Boolean(
    isRevisionRound && (
      registration?.status === 'WAITING_DISTRIBUTION' ||
      !registration?.assignments?.some(a => a.stage === stage)
    )
  );

  const submit = async event => {
    event.preventDefault();
    if (!ready || !allSelectedHaveJuz || saving) return;

    if (slaInfo?.max_due_at && dueAt) {
      const maxStr = new Date(slaInfo.max_due_at).toISOString().slice(0, 10);
      if (dueAt > maxStr && !isSuperAdmin) {
        setError(`Tenggat waktu yang dipilih tidak boleh melebihi batas maksimal SLA (${maxStr}).`);
        return;
      }
      if (dueAt > maxStr && isSuperAdmin && (!dueOverrideReason || dueOverrideReason.trim().length < 10)) {
        setError('Alasan perpanjangan tenggat waktu wajib diisi (minimal 10 karakter) bila melebihi batas maksimal SLA.');
        return;
      }
    }

    setSaving(true);
    setError('');

    try {
      const payload = {
        juz_assignments: selected.map(assignee_id => ({ assignee_id, juz_numbers: juzByAssignee[assignee_id] })),
        stage,
        ...(assignmentMode === 'TEAM' && teamId ? { team_id: teamId } : { is_individual: true }),
        ...(hasOverlap ? { allow_overlap: true } : {}),
        ...(registration?.status === 'TASHIH_IN_PROGRESS' || previous ? {
          reassignment_reason: reassignmentReason,
          reassignment_notes: reassignmentNotes || undefined,
        } : {}),
        ...(isInitialRoundAssignment && comparisonNotes.trim() ? { comparison_notes: comparisonNotes.trim() } : {}),
        ...(dueAt ? { due_at: dueAt } : {}),
        ...(dueOverrideReason?.trim() ? { due_override_reason: dueOverrideReason.trim() } : {}),
        // Pekan yang sedang dibuka distributor ("YYYY-M-W"), untuk menampilkan anggota sidang per pekan.
        ...(openPeriod ? { period: openPeriod } : {}),
      };

      await registrationApi.createAssignments(id, payload);
      invalidateQueueCounts();
      onAssigned();
    } catch (err) {
      setError(err.message || 'Penugasan gagal. Muat ulang untuk memeriksa status terbaru.');
    } finally {
      setSaving(false);
    }
  };

  const quickPresets = QUICK_PRESETS;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="manual-team-title"
      onCancel={event => { event.preventDefault(); if (!saving) onClose(); }}
      className="w-[calc(100%_-_2rem)] max-w-2xl max-h-[90vh] overflow-auto rounded-2xl p-0 shadow-2xl backdrop:bg-ink/50"
    >
      <div className="sticky top-0 z-10 bg-surface flex items-center justify-between gap-4 border-b border-line p-5">
        <h2 id="manual-team-title" className="flex items-center gap-2 font-bold text-ink">
          <Users className="h-5 w-5 text-brand-700" />
          {registration?.status === 'TASHIH_IN_PROGRESS'
            ? 'Tambah Anggota Sidang Pentashihan'
            : 'Penetapan Penugasan Pentashihan (Kelompok & Individu)'}
        </h2>
        <button
          type="button"
          disabled={saving}
          onClick={onClose}
          aria-label="Tutup penugasan tim"
          className="rounded-lg p-2 hover:bg-surface-subtle disabled:opacity-40"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <form
        onSubmit={submit}
        // Enter di kolom isian tidak boleh langsung menjalankan sidang; penugasan hanya lewat tombol.
        onKeyDown={event => {
          if (event.key === 'Enter' && !['TEXTAREA', 'BUTTON'].includes(event.target.tagName)) event.preventDefault();
        }}
        noValidate
        className="space-y-5 p-5 sm:p-6"
      >
        {loading ? (
          <p role="status" className="text-sm text-ink-muted">Memuat data kelompok dan kelayakan pengajuan…</p>
        ) : registration && (
          <>
            {/* Header Informasi Naskah & SLA */}
            <div className="bg-canvas p-4 rounded-xl border border-line space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs font-bold text-brand-fg">{registration.registration_no}</span>
                <span className="font-bold text-xs px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-800 border border-brand-200">
                  SLA Sidang: {registration.fee_sla_snapshot?.[`sla_${stage.toLowerCase()}_days`] || (stage === 'INITIAL' ? (registration.service_type?.duration_initial || 15) : stage === 'REVISION' ? (registration.service_type?.duration_revision || 7) : (registration.service_type?.duration_dummy || 3))} Hari Kerja
                </span>
              </div>
              <p className="font-bold text-ink text-sm">{registration.title}</p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-ink-muted text-xs pt-1.5 border-t border-line/60">
                <span>Layanan: <strong className="text-ink font-semibold">{layananLabel(registration, 'Mushaf Standar 30 Juz')}</strong></span>
                <span>Tahap: <strong className="text-brand-900 font-semibold">{stage}</strong></span>
                <span>· Tenggat dihitung server dari kalender hari kerja resmi Kemenag RI</span>
              </div>
            </div>

            {!ready && (
              <p className="rounded-lg bg-civic-warningSoft p-3 text-sm text-civic-warning">
                Pengajuan harus berstatus Menunggu Distribusi atau Sedang Ditashih dan pembayaran sudah terverifikasi.
              </p>
            )}

            {/* Daftar card bulan & pekan; form penugasan baru tampil setelah salah satu card dibuka */}
            {!openMonth && (
              <div className="space-y-2">
                {/* Kepala kalender: panah geser tahun, pop-up kisi tahun di tengah untuk lompat jauh */}
                <div className="relative flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-2 py-1.5">
                  <button
                    type="button"
                    aria-label="Tahun sebelumnya"
                    disabled={periodYear <= PERIOD_YEARS[0]}
                    onClick={() => setPeriodYear(periodYear - 1)}
                    className="rounded-lg p-2 text-ink hover:bg-surface-subtle disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label="Pilih Tahun"
                    aria-haspopup="true"
                    aria-expanded={yearPickerOpen}
                    onClick={() => setYearPickerOpen(open => !open)}
                    className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-bold text-ink hover:bg-surface-subtle cursor-pointer"
                  >
                    {periodYear}
                    <ChevronDown className={clsx('h-4 w-4 text-ink-muted transition-transform', yearPickerOpen && 'rotate-180')} />
                  </button>
                  {yearPickerOpen && (
                    <div role="group" aria-label="Daftar tahun" className="absolute left-0 right-0 top-full z-10 mt-1 grid max-h-56 grid-cols-3 gap-1.5 overflow-y-auto rounded-xl border border-line bg-white p-2 shadow-lg">
                      {PERIOD_YEARS.map(year => (
                        <button
                          key={year}
                          type="button"
                          aria-pressed={year === periodYear}
                          // daftar tahun panjang: gulir pop-up ke tahun terpilih saat dibuka
                          ref={year === periodYear ? el => el?.scrollIntoView?.({ block: 'nearest' }) : undefined}
                          onClick={() => { setPeriodYear(year); setYearPickerOpen(false); }}
                          className={clsx('rounded-lg px-3 py-2 text-sm font-semibold cursor-pointer', year === periodYear ? 'bg-brand-700 text-white' : 'text-ink hover:bg-brand-50')}
                        >
                          {year}
                        </button>
                      ))}
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label="Tahun berikutnya"
                    disabled={periodYear >= PERIOD_YEARS[PERIOD_YEARS.length - 1]}
                    onClick={() => setPeriodYear(periodYear + 1)}
                    className="rounded-lg p-2 text-ink hover:bg-surface-subtle disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
                <p className="text-xs font-bold uppercase tracking-wider text-ink">Pilih Bulan</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {periodMonths.map(month => (
                    <button
                      key={month.key}
                      type="button"
                      onClick={() => setOpenMonth(month.key)}
                      className="flex items-center gap-2 rounded-xl border border-line bg-white px-4 py-3 text-left text-sm font-bold text-ink hover:border-brand-700 hover:bg-brand-50/40 cursor-pointer"
                    >
                      <CalendarDays className="h-4 w-4 shrink-0 text-brand-700" />
                      {month.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {periodMonths.filter(month => month.key === openMonth).map(month => (
              <section key={month.key} aria-label={month.label} className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                    <CalendarDays className="h-3.5 w-3.5 text-brand-700" />
                    {month.label}
                  </h3>
                  <button
                    type="button"
                    onClick={() => {
                      // Tidak kembali ke daftar bulan diam-diam selagi ada pekan terbuka: minta konfirmasi di card pekannya
                      if (openPeriod) setConfirmClosePeriod(true);
                      else setOpenMonth(null);
                    }}
                    className="flex items-center gap-1 rounded-lg border border-line-strong px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-subtle cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Ganti bulan
                  </button>
                </div>
                {PERIOD_WEEKS.map(week => {
                  const periodKey = `${month.key}-${week}`;
                  const isOpen = openPeriod === periodKey;
                  return (
                    <div key={periodKey} className={clsx('rounded-xl border', isOpen ? 'border-brand-700 bg-brand-50/20' : 'border-line bg-white')}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() => {
                          if (isOpen) setConfirmClosePeriod(true);
                          else switchPeriod(periodKey);
                        }}
                        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-bold text-ink cursor-pointer"
                      >
                        <span>Pekan {week}</span>
                        <ChevronDown className={clsx('h-4 w-4 text-ink-muted transition-transform', isOpen && 'rotate-180')} />
                      </button>
                      {isOpen && confirmClosePeriod && (
                        <div role="alertdialog" aria-label={`Konfirmasi tutup Pekan ${week}`} className="mx-4 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-civic-warningLine bg-civic-warningSoft p-3 text-xs text-ink">
                          <span>Tutup Pekan {week}? Isian penugasan tidak hilang selama dialog ini masih terbuka.</span>
                          <span className="flex gap-2">
                            <button type="button" onClick={() => setConfirmClosePeriod(false)} className="rounded-lg border border-line-strong bg-white px-3 py-1.5 font-semibold cursor-pointer">Tetap buka</button>
                            <button type="button" onClick={() => switchPeriod(null)} className="rounded-lg bg-brand-700 px-3 py-1.5 font-bold text-white hover:bg-brand-800 cursor-pointer">Ya, tutup</button>
                          </span>
                        </div>
                      )}
                      {isOpen && (
                        <div className="space-y-5 border-t border-line p-4">
            {/* Penetapan Tanggal Tenggat Pentashihan oleh Distributor (B-23) */}
            <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
              <div className="flex items-center justify-between border-b border-brand-200/60 pb-2">
                <label htmlFor="tashih-due-date" className="block text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                  <CalendarDays className="w-3.5 h-3.5 text-brand-700" />
                  Tenggat Waktu Pentashihan (Ditentukan Distributor)
                </label>
                {slaInfo && (
                  <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-brand-100 text-brand-900 border border-brand-300">
                    Batas Maksimal: {slaInfo.sla_days} Hari Kerja
                  </span>
                )}
              </div>

              <div className="space-y-2">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                  <div>
                    <label htmlFor="tashih-due-date" className="block text-xs font-semibold text-ink-muted mb-1">
                      Tanggal Target Selesai Pentashihan:
                    </label>
                    <input
                      id="tashih-due-date"
                      type="date"
                      aria-label="Tanggal Target Selesai Pentashihan"
                      disabled={!ready || saving}
                      value={dueAt}
                      onChange={e => setDueAt(e.target.value)}
                      min={slaInfo?.start_date ? new Date(slaInfo.start_date).toISOString().slice(0, 10) : undefined}
                      max={isSuperAdmin ? undefined : (slaInfo?.max_due_at ? new Date(slaInfo.max_due_at).toISOString().slice(0, 10) : undefined)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg border border-line-strong bg-white focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
                    />
                  </div>
                  <div className="text-xs text-ink-muted space-y-1">
                    {slaInfo?.max_due_at ? (
                      <>
                        <p>
                          Batas Maksimal SLA: <strong className="text-ink">{new Date(slaInfo.max_due_at).toLocaleDateString('id-ID', { dateStyle: 'full' })}</strong>
                        </p>
                        <p className="text-[11px]">
                          {isSuperAdmin
                            ? 'Super Admin dapat menetapkan tanggal melampaui batas maksimal dengan alasan perpanjangan.'
                            : 'Distributor dapat menentukan tanggal lebih awal atau maksimal hingga batas SLA di atas.'}
                        </p>
                      </>
                    ) : (
                      <p className="text-[11px] italic">
                        Tenggat waktu maksimal dihitung berdasarkan kalender hari kerja resmi Kemenag RI.
                      </p>
                    )}
                  </div>
                </div>

                {/* Input Alasan Override bila Superadmin memilih tanggal melebihi batas maksimal */}
                {isSuperAdmin && slaInfo?.max_due_at && dueAt && dueAt > new Date(slaInfo.max_due_at).toISOString().slice(0, 10) && (
                  <div className="rounded-lg border border-civic-warningLine bg-civic-warningSoft p-3 space-y-2 text-xs">
                    <label htmlFor="due-override-reason" className="block font-bold text-ink">
                      Alasan Perpanjangan Tenggat Waktu (Wajib diisi bila melebihi batas maksimal SLA):
                    </label>
                    <textarea
                      id="due-override-reason"
                      aria-label="Alasan Perpanjangan Tenggat Waktu"
                      rows={2}
                      value={dueOverrideReason}
                      onChange={e => setDueOverrideReason(e.target.value)}
                      placeholder="Tuliskan justifikasi perpanjangan tenggat waktu (minimal 10 karakter)..."
                      className="w-full p-2.5 text-xs bg-white border border-line-strong rounded-lg outline-none focus:ring-2 focus:ring-brand-700/20"
                    />
                    <div className="flex justify-between text-[11px] text-ink-muted">
                      <span>Tenggat waktu melampaui standar SLA resmi. Alasan akan dicatat dalam audit trail.</span>
                      <span>{dueOverrideReason.length}/500 karakter (min. 10)</span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Pilihan Mode Penugasan: Tim Kelompok vs Pentashih Pribadi (Item 2) */}
            <div className="space-y-1.5">
              <label className="block text-xs font-bold uppercase tracking-wider text-ink">
                Skema Penugasan Pentashih
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-surface-subtle rounded-xl border border-line text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => switchAssignmentMode('TEAM')}
                  className={clsx(
                    "py-2.5 px-3 rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer",
                    assignmentMode === 'TEAM'
                      ? "bg-white text-brand-900 shadow-2xs font-bold border border-line/60"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Users className="w-4 h-4 text-brand-700" />
                  <span>Tim Pentashih (Kelompok Sidang)</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchAssignmentMode('INDIVIDUAL')}
                  className={clsx(
                    "py-2.5 px-3 rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer",
                    assignmentMode === 'INDIVIDUAL'
                      ? "bg-white text-brand-900 shadow-2xs font-bold border border-line/60"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <User className="w-4 h-4 text-brand-700" />
                  <span>Pentashih Pribadi (Mandiri / Non-Tim)</span>
                </button>
              </div>
            </div>

            {/* Pemilihan Kelompok Kerja jika mode TEAM */}
            {assignmentMode === 'TEAM' && (
              <div>
                <label htmlFor="manual-team-select" className="block text-sm font-semibold text-ink mb-1.5">
                  Kelompok Kerja Pentashihan
                </label>
                <select
                  id="manual-team-select"
                  aria-label="Kelompok Kerja Pentashihan"
                  disabled={!ready || saving}
                  value={teamId}
                  onChange={event => handleTeamChange(event.target.value)}
                  className="w-full rounded-lg border border-line-strong px-3 py-2.5 text-sm bg-surface"
                >
                  <option value="">-- Pilih Kelompok Kerja Pentashihan --</option>
                  {teams.map(item => {
                    const blocker = teamBlocker(item);
                    return (
                      <option key={item.id} value={item.id} disabled={Boolean(blocker)}>
                        {item.name} · {item.decree_no}{blocker ? ` (${blocker.user?.name}: ${busyLabel(blocker.user_id)})` : ''}
                      </option>
                    );
                  })}
                </select>
                {!teams.length && (
                  <p className="text-xs text-civic-warning mt-1.5">Belum ada kelompok kerja aktif. Hubungi Super Admin.</p>
                )}
                {teamId && (
                  <p className="text-xs text-brand-800 mt-1.5 font-medium flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                    <span>Seluruh anggota kelompok otomatis tercentang. Hapus centang bila ada anggota yang berhalangan hadir.</span>
                  </p>
                )}
              </div>
            )}

            {/* Pilihan Rentang Kelompok (Fitur Pilih Rentang untuk Satu Kelompok - Item 4 & 5) */}
            {assignmentMode === 'TEAM' && selected.length > 0 && (
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3.5 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sliders className="w-4 h-4 text-brand-800" />
                    <span className="text-xs font-bold text-ink uppercase tracking-wider">
                      Pilihan Rentang Juz Kelompok (Berlaku untuk Seluruh Anggota)
                    </span>
                  </div>
                  <span data-testid="group-range-badge" className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-brand-700 text-white shadow-2xs">
                    {getRangeDescription(Array.from({ length: groupRange.to - groupRange.from + 1 }, (_, i) => groupRange.from + i))}
                  </span>
                </div>

                {/* Preset Rentang Cepat Kelompok */}
                <div>
                  <span className="block text-[11px] font-semibold text-ink-muted mb-1.5">
                    Preset Rentang Kelompok:
                  </span>
                  <div data-testid="group-presets-container" className="flex flex-wrap gap-1.5">
                    {quickPresets.map(preset => {
                      const isActive = Number(groupRange.from) === preset.from && Number(groupRange.to) === preset.to;
                      return (
                        <button
                          key={preset.id || preset.label}
                          type="button"
                          onClick={() => applyRangeToAllMembers(preset.from, preset.to)}
                          className={clsx(
                            "px-2.5 py-1 text-xs rounded-lg border font-medium transition-all cursor-pointer shadow-2xs",
                            isActive
                              ? "bg-brand-700 text-white border-brand-700 font-bold"
                              : "border-line bg-white hover:bg-brand-50 hover:text-brand-800 hover:border-brand-300"
                          )}
                          aria-pressed={isActive}
                        >
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Rentang Kustom Kelompok */}
                <div className="flex flex-wrap items-center gap-2 text-xs pt-1 border-t border-brand-100">
                  <span className="text-ink-muted font-medium">Rentang Kustom Kelompok:</span>
                  <label className="flex items-center gap-1">
                    <span>Dari Juz</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={groupFrom}
                      onChange={e => setGroupFrom(Number(e.target.value))}
                      className="w-14 px-2 py-1 border border-line-strong rounded text-center text-xs font-mono bg-white"
                      aria-label="Dari Juz Kelompok"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    <span>s.d.</span>
                    <input
                      type="number"
                      min="1"
                      max="30"
                      value={groupTo}
                      onChange={e => setGroupTo(Number(e.target.value))}
                      className="w-14 px-2 py-1 border border-line-strong rounded text-center text-xs font-mono bg-white"
                      aria-label="Sampai Juz Kelompok"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => applyRangeToAllMembers(groupFrom, groupTo)}
                    className="px-3 py-1 rounded bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs shadow-2xs cursor-pointer"
                  >
                    Terapkan ke Seluruh Anggota
                  </button>
                </div>
              </div>
            )}

            {/* Reassignment Reason (Bila Tahap Sedang Berjalan / Revisi) */}
            {(registration.status === 'TASHIH_IN_PROGRESS' || previous) && (
              <div className="rounded-xl border border-line p-3.5 bg-canvas space-y-3">
                <span className="block text-xs font-bold text-ink">Alasan Penambahan / Pergantian Pentashih (Administratif):</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <select
                    value={reassignmentReason}
                    onChange={e => setReassignmentReason(e.target.value)}
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs bg-surface"
                    aria-label="Alasan pergantian pentashih"
                  >
                    <option value="BEBAN_KERJA">Penyesuaian Beban Kerja</option>
                    <option value="PENDELEGASIAN">Pendelegasian Tugas Tambahan</option>
                    <option value="PERMINTAAN_DISTRIBUTOR">Kebutuhan Penyesuaian oleh Distributor</option>
                    <option value="TASHIH_ULANG">Tashih Ulang (Tambah Pekan Pentashihan)</option>
                    <option value="LAINNYA">Penyesuaian Administratif Lainnya</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Catatan administratif (opsional)..."
                    value={reassignmentNotes}
                    onChange={e => setReassignmentNotes(e.target.value)}
                    maxLength={500}
                    className="rounded-lg border border-line-strong px-3 py-2 text-xs bg-surface"
                  />
                </div>
              </div>
            )}

            {/* Pencarian Pentashih */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="search-pentashih" className="text-sm font-semibold text-ink">
                  {assignmentMode === 'TEAM' ? 'Anggota Kelompok Sidang' : 'Cari Pentashih Pribadi'}
                </label>
                <span className="text-xs text-ink-muted">
                  {availablePentashih.length} pentashih tersedia · {selected.length} dipilih
                </span>
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-muted" />
                <input
                  id="search-pentashih"
                  type="text"
                  placeholder="Cari berdasarkan nama, NIP, atau email..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  disabled={!ready || saving}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-line-strong bg-surface placeholder:text-ink-muted"
                />
              </div>
            </div>

            {/* Indikator Langsung Cakupan 30 Juz */}
            {selected.length > 0 && (
              <div className="space-y-1.5">
                {isFull30Juz ? (
                  <div className="rounded-xl bg-civic-successSoft border border-civic-successLine p-3 text-xs text-civic-success flex items-center justify-between">
                    <span className="flex items-center gap-1.5 font-bold">
                      <CheckCircle2 className="h-4 w-4 text-civic-success" />
                      Cakupan Penuh: Seluruh 30 Juz Lengkap Teralokasikan
                    </span>
                    <span className="px-2.5 py-0.5 rounded-full bg-civic-successSoft text-civic-success font-bold border border-civic-successLine">
                      30/30 Juz
                    </span>
                  </div>
                ) : (
                  <div className="rounded-xl bg-civic-warningSoft border border-civic-warningLine p-3 text-xs text-civic-warning space-y-1">
                    <div className="flex items-center justify-between font-bold">
                      <span>Cakupan Juz Belum Lengkap ({uniqueAssignedJuz.length}/30 Juz Terbagi)</span>
                      <span className="px-2 py-0.5 rounded-full bg-civic-warningSoft text-civic-warning font-bold border border-civic-warningLine">
                        {missingJuz.length} Juz Belum Teralokasi
                      </span>
                    </div>
                    <p className="text-[11px] text-civic-warning">
                      Juz yang belum dipilih: <strong>{missingJuz.join(', ')}</strong>
                    </p>
                  </div>
                )}
              </div>
            )}

            {/* Mode Pentashihan Silang / Overlap */}
            {hasOverlap && (
              <div className="p-2.5 rounded-lg bg-brand-50 border border-brand-200 text-xs text-brand-900 flex items-center gap-2">
                <span className="font-bold">Mode Pentashihan Ganda / Bersama:</span>
                <span>Nomor juz ditelaah bersama oleh anggota kelompok sidang.</span>
              </div>
            )}

            {/* Daftar Pentashih & Penjatahan Juz */}
            <fieldset disabled={saving || !ready} className="space-y-3">
              <legend className="text-sm font-semibold text-ink mb-1">
                {assignmentMode === 'TEAM' ? 'Daftar Anggota Kelompok Terpilih' : 'Daftar Pentashih Aktif'}
              </legend>

              {availablePentashih.length ? (
                availablePentashih.map(member => {
                  const userJuz = juzByAssignee[member.id] || [];
                  const currentFrom = rangeInputs[member.id]?.from ?? (userJuz[0] || 1);
                  const currentTo = rangeInputs[member.id]?.to ?? (userJuz[userJuz.length - 1] || 10);
                  const isChecked = selected.includes(member.id);
                  const busyText = busyLabel(member.id);

                  return (
                    <div
                      key={member.id}
                      className={`rounded-xl border p-3.5 space-y-3 transition-colors ${
                        isChecked ? 'border-brand-300 bg-brand-50/20' : 'border-line bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <label className="flex gap-3 items-center text-sm font-medium cursor-pointer">
                          <input
                            type="checkbox"
                            aria-label={member.name}
                            checked={isChecked}
                            disabled={Boolean(busyText) && !isChecked}
                            onChange={event => toggleMember(member.id, event.target.checked)}
                            className="h-4 w-4 accent-brand-700"
                          />
                          <div>
                            <span className="text-ink font-semibold">{member.name}</span>
                            {member.nip && (
                              <span className="block text-[11px] text-ink-muted">NIP: {member.nip}</span>
                            )}
                            {busyText && (
                              <span className="block text-[11px] font-semibold text-civic-warning">{busyText}</span>
                            )}
                          </div>
                        </label>
                        {isChecked && (
                          <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-800 border border-brand-200">
                            {getRangeDescription(userJuz)}
                          </span>
                        )}
                      </div>

                      {isChecked && (
                        <div className="space-y-3 pl-7 border-t border-line/60 pt-3">
                          {/* Preset Rentang Cepat */}
                          <div>
                            <span className="block text-xs font-semibold text-ink-muted mb-1.5">
                              {assignmentMode === 'TEAM' ? 'Sesuaikan Khusus Anggota Ini (Opsional):' : 'Preset Pembagian Cepat:'}
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {quickPresets.map(preset => (
                                <button
                                  key={preset.label}
                                  type="button"
                                  onClick={() => {
                                    setRangeInputs(prev => ({
                                      ...prev,
                                      [member.id]: { from: preset.from, to: preset.to },
                                    }));
                                    setJuzRange(member.id, preset.from, preset.to);
                                  }}
                                  className="px-2 py-1 text-xs rounded border border-line bg-surface-subtle hover:bg-brand-50 hover:text-brand-800 hover:border-brand-300 font-medium transition-colors cursor-pointer"
                                >
                                  {preset.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Rentang Kustom */}
                          <div className="flex items-center gap-2 text-xs">
                            <span className="text-ink-muted">Rentang Kustom:</span>
                            <label className="flex items-center gap-1">
                              <span>Dari</span>
                              <input
                                type="number"
                                min="1"
                                max="30"
                                value={currentFrom}
                                onChange={e => setRangeInputs(prev => ({
                                  ...prev,
                                  [member.id]: { ...prev[member.id], from: Number(e.target.value) },
                                }))}
                                className="w-14 px-2 py-1 border border-line-strong rounded text-center text-xs font-mono"
                              />
                            </label>
                            <label className="flex items-center gap-1">
                              <span>s.d.</span>
                              <input
                                type="number"
                                min="1"
                                max="30"
                                value={currentTo}
                                onChange={e => setRangeInputs(prev => ({
                                  ...prev,
                                  [member.id]: { ...prev[member.id], to: Number(e.target.value) },
                                }))}
                                className="w-14 px-2 py-1 border border-line-strong rounded text-center text-xs font-mono"
                              />
                            </label>
                            <button
                              type="button"
                              onClick={() => setJuzRange(member.id, currentFrom, currentTo)}
                              className="px-2.5 py-1 rounded bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs cursor-pointer"
                            >
                              Terapkan
                            </button>
                          </div>

                          {/* Grid 30 Juz Checklist */}
                          <div className="mt-2 grid grid-cols-6 sm:grid-cols-10 gap-1.5" aria-label={`Juz untuk ${member.name}`}>
                            {Array.from({ length: 30 }, (_, index) => index + 1).map(juzNumber => {
                              const checked = userJuz.includes(juzNumber);
                              return (
                                <label
                                  key={juzNumber}
                                  className={`rounded-md border p-1 text-center text-xs ${
                                    checked ? 'bg-brand-700 text-white border-brand-700 font-bold' : 'border-line text-ink'
                                  } cursor-pointer`}
                                  title={`Juz ${juzNumber}`}
                                >
                                  <input
                                    type="checkbox"
                                    className="sr-only"
                                    aria-label={`Juz ${juzNumber} untuk ${member.name}`}
                                    checked={checked}
                                    onChange={() => toggleJuz(member.id, juzNumber)}
                                  />
                                  {juzNumber}
                                </label>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <p className="text-xs text-civic-warning">
                  Tidak ditemukan pentashih yang sesuai dengan kata kunci pencarian atau kelompok terpilih.
                </p>
              )}
            </fieldset>
                        </div>
                      )}
                    </div>
                  );
                })}
              </section>
            ))}
          </>
        )}

        {isInitialRoundAssignment && (
          <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-4 space-y-3">
            <div className="flex items-center justify-between border-b border-brand-200/60 pb-2">
              <label className="block text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-brand-700" />
                Catatan Telaah Pembanding Naskah Masuk
              </label>
            </div>

            <div className="p-2.5 rounded-lg bg-white border border-brand-200 text-xs flex items-center justify-between gap-2">
              <span className="text-ink-muted font-semibold">Rekapitulasi Perbaikan dari Penerbit:</span>
              {registration?.publisher_revision_recaps?.[0] ? (
                <span className="text-brand-900 font-medium flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                  <span>Tersedia (Iterasi #{registration.publisher_revision_recaps[0].round_number})</span>
                </span>
              ) : (
                <span className="text-civic-warning font-medium italic">
                  Belum ada berkas rekap dari penerbit
                </span>
              )}
            </div>

            <div>
              <textarea
                rows={3}
                value={comparisonNotes}
                maxLength={5000}
                onChange={(e) => setComparisonNotes(e.target.value)}
                placeholder="Tuliskan analisis perbandingan antara catatan koreksi iterasi sebelumnya dengan perbaikan naskah yang baru diserahkan oleh penerbit..."
                className="w-full p-3 text-xs bg-white border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 transition-all font-mono leading-relaxed"
              />
              <div className="flex items-center justify-between text-[11px] text-ink-muted mt-1">
                <span>Catatan ini disimpan ke arsip internal distributor dan tidak dipublikasikan ke penerbit.</span>
                <span>{comparisonNotes.length}/5000 karakter</span>
              </div>
            </div>
          </div>
        )}

        <p className="text-xs text-ink-muted">
          Tindakan ini menetapkan penugasan pentashih pada tahap berjalan. Bukan persetujuan SOP, hasil sidang, atau pengesahan STT.
        </p>

        {error && (
          <p role="alert" className="flex items-start gap-2 rounded-lg bg-civic-dangerSoft p-3 text-sm text-civic-danger">
            <AlertCircle className="h-5 w-5 shrink-0" />
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-line-strong px-4 py-2 text-sm disabled:opacity-40 cursor-pointer"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={loading || saving || !ready || !allSelectedHaveJuz || !openPeriod}
            className="rounded-lg bg-brand-700 px-4 py-2 text-sm font-bold text-white hover:bg-brand-800 disabled:opacity-40 cursor-pointer"
          >
            {saving ? 'Menyimpan…' : 'Tetapkan penugasan'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
