import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ClipboardCheck, FileText, Pencil } from 'lucide-react';
import { supervisionApi } from '@/api/supervision.api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { confirmAction } from '@/components/ui/confirm';
import { showToast } from '@/components/ui/toast';
import { formatVerse } from '@/lib/surah';
import { ActivityForm } from './ActivityForm';
import { FindingForm } from './FindingForm';
import { ACTIVITY_STATUS, ATTENDANCE, FINDING_STATUS, KINDS, METHODS, SCALES, SEVERITY, formatPeriod, formatTime, inputClass } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { ActionDialog, DataTable, Facts, FileList, Loaded, Status, Timeline, UploadButton } from './parts';

const ACTIONS = {
  ajukan: { title: 'Ajukan rencana ke Kepala LPMQ?', message: 'Rencana tidak dapat diubah selama menunggu keputusan.', confirmLabel: 'Ajukan' },
  setujui: { title: 'Setujui rencana ini?', message: 'Tim diberi tahu. Peserta pembinaan menerima undangan, dan kegiatan pengawasan mendapat surat tugas bernomor.', confirmLabel: 'Setujui' },
  kembalikan: { title: 'Kembalikan rencana', confirmLabel: 'Kembalikan', note: { label: 'Catatan perbaikan', required: true } },
  mulai: { title: 'Mulai kegiatan sekarang?', confirmLabel: 'Mulai' },
  akhiri: { title: 'Akhiri kegiatan?', message: 'Kehadiran dan pemeriksaan baru tidak dapat dicatat lagi. Kirim dahulu semua pemeriksaan yang masih tersimpan di ponsel anggota tim.', confirmLabel: 'Akhiri' },
  sahkan: { title: 'Sahkan laporan?', message: 'Isi laporan dibekukan dan kegiatan ditutup. Tindakan ini tidak dapat dibatalkan.', confirmLabel: 'Sahkan' },
  batalkan: { title: 'Batalkan kegiatan', message: 'Kegiatan yang dibatalkan tidak dapat dilanjutkan lagi.', confirmLabel: 'Batalkan Kegiatan', danger: true, note: { label: 'Alasan pembatalan', required: true } },
};
const ACTION_LABEL = { ajukan: 'Ajukan', setujui: 'Setujui', kembalikan: 'Kembalikan', mulai: 'Mulai Kegiatan', akhiri: 'Akhiri Kegiatan', sahkan: 'Sahkan Laporan', batalkan: 'Batalkan' };

function PickDialog({ title, items, selected: initial, busy, confirmLabel, onClose, onSubmit }) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(initial || []);
  const shown = items.filter(item => item.label.toLowerCase().includes(search.trim().toLowerCase()));
  return (
    <Modal isOpen onClose={onClose} title={title}>
      <SearchField value={search} onChange={event => setSearch(event.target.value)} onClear={() => setSearch('')} placeholder="Cari nama" />
      <div className="my-3 max-h-72 overflow-y-auto rounded-lg border border-line p-2">
        {shown.map(item => (
          <label key={item.id} className="flex min-h-[40px] items-center gap-2 rounded px-2 text-sm text-ink hover:bg-surface-subtle">
            <input type="checkbox" checked={selected.includes(item.id)} onChange={event => setSelected(current => (event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id)))} />
            <span>{item.label}{item.hint && <span className="block text-xs text-ink-muted">{item.hint}</span>}</span>
          </label>
        ))}
        {!shown.length && <p className="p-4 text-center text-sm text-ink-muted">Tidak ada pilihan.</p>}
      </div>
      <div className="flex justify-end gap-2.5">
        <Button variant="outline" onClick={onClose}>Batal</Button>
        <Button disabled={busy || (!initial && !selected.length)} onClick={() => onSubmit(selected)}>{confirmLabel} ({selected.length})</Button>
      </div>
    </Modal>
  );
}

function getSubmissionBlockers(activity, kind) {
  if (!activity?.allowed_actions?.includes('ajukan')) return [];
  const blockers = [];
  if (!activity.members?.some(item => item.role === 'KETUA')) {
    blockers.push({
      key: 'lead',
      message: 'Tentukan ketua tim di form Ubah Rencana sebelum mengajukan.',
      actions: [{ label: 'Ubah Rencana', target: 'edit' }],
    });
  }
  if (kind === 'PEMBINAAN' && !activity.participants?.length) {
    blockers.push({
      key: 'participants',
      message: 'Pilih minimal satu sasaran (peserta pembinaan) di form Ubah Rencana atau tab Peserta sebelum mengajukan rencana.',
      actions: [
        { label: 'Ubah Rencana', target: 'edit' },
        { label: 'Buka Tab Peserta', target: 'peserta' },
      ],
    });
  }
  if (kind === 'PENGAWASAN' && !(activity.location && activity.instrument_id)) {
    blockers.push({
      key: 'inspection-setup',
      message: 'Isi lokasi dan instrumen pengawasan di form Ubah Rencana sebelum mengajukan.',
      actions: [{ label: 'Ubah Rencana', target: 'edit' }],
    });
  }
  return blockers;
}

function getBlockerActions(blockers) {
  const seen = new Set();
  return blockers.flatMap(item => item.actions || []).filter(action => {
    if (seen.has(action.target)) return false;
    seen.add(action.target);
    return true;
  });
}

function PlanTab({ activity, kind, update }) {
  const config = KINDS[kind];
  const lead = activity.members.find(item => item.role === 'KETUA');
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <Card className="space-y-5 lg:col-span-2" title={kind === 'PEMBINAAN' ? 'Rencana' : 'Penugasan'}>
        <Facts items={[
          [config.typeLabel, config.types[activity[config.typeKey]]],
          kind === 'PEMBINAAN' ? ['Metode', METHODS[activity.method]] : ['Instrumen', activity.instrument && `${activity.instrument.name} (versi ${activity.instrument.version})`],
          ['Skala', SCALES[activity.scale]], ['Provinsi', activity.province], ['Waktu', formatPeriod(activity)], ['Tempat', activity.location],
          ['Ketua tim', lead?.user.name], ['Anggota', activity.members.filter(item => item !== lead).map(item => item.user.name).join(', ')],
          kind === 'PEMBINAAN' && ['Peserta pembinaan', activity.participants.length ? `${activity.participants.length} peserta` : 'Belum ada peserta (tambahkan di tab Peserta)'],
          ['Pembuat', activity.created_by.name], ['Disetujui oleh', activity.approved_by && `${activity.approved_by.name}, ${formatTime(activity.approved_at)}`],
          kind === 'PENGAWASAN' && ['Surat tugas', activity.assignment_letter_no || 'Terbit setelah rencana disetujui'],
          ['Tujuan', activity.objective, true],
        ]} />
        {activity.assignment_letter_no && (
          <Button variant="outline" size="sm" icon={FileText} disabled={update.busy} onClick={() => update.run(() => supervisionApi.openAssignmentLetter(activity.id))}>Buka Surat Tugas</Button>
        )}
      </Card>
      <Card title="Riwayat"><Timeline items={activity.timeline} statusMap={ACTIVITY_STATUS} /></Card>
    </div>
  );
}

function ParticipantsTab({ activity, update, onEditing }) {
  const [adding, setAdding] = useState(false);
  const [edits, setEdits] = useState({});
  const options = useLoad(() => (adding ? supervisionApi.options() : Promise.resolve(null)), adding);
  const { edit_participants: canEdit, record } = activity.permissions;
  const canRemove = canEdit && ['DRAF', 'DIKEMBALIKAN'].includes(activity.status);
  const known = new Set(activity.participants.flatMap(item => [item.publisher_id, item.user_id]).filter(Boolean));
  const dirty = Object.keys(edits).length > 0;
  useEffect(() => { onEditing(dirty); return () => onEditing(false); }, [dirty, onEditing]);
  const value = (item, key) => edits[item.id]?.[key] ?? item[key] ?? '';
  const edit = (item, key, next) => setEdits(current => ({ ...current, [item.id]: { ...current[item.id], [key]: next } }));
  const save = async () => {
    const score = input => (input === '' ? null : Number(input));
    const items = Object.entries(edits).map(([id, data]) => ({
      id, ...(data.attendance && { attendance: data.attendance }),
      ...('pre_score' in data && { pre_score: score(data.pre_score) }), ...('post_score' in data && { post_score: score(data.post_score) }),
    }));
    if (await update(() => supervisionApi.recordAttendance(activity.id, items), 'Kehadiran dan nilai tersimpan.')) setEdits({});
  };
  const scoreInput = (key, label) => item => (record ? (
    <input type="number" min={0} max={100} aria-label={`${label} ${item.name}`} className={`${inputClass} w-20`} value={value(item, key)} onChange={event => edit(item, key, event.target.value)} />
  ) : item[key] ?? '-');
  const participants = options.data && [
    ...options.data.publishers.map(item => ({ id: `p:${item.id}`, raw: item.id, label: item.legal_name, hint: 'Penerbit' })),
    ...options.data.pentashih.map(item => ({ id: `u:${item.id}`, raw: item.id, label: item.name, hint: 'Pentashih' })),
  ].filter(item => !known.has(item.raw));
  const add = async picked => {
    const ids = prefix => picked.filter(id => id.startsWith(prefix)).map(id => id.slice(2));
    if (await update(() => supervisionApi.addParticipants(activity.id, { publisher_ids: ids('p:'), user_ids: ids('u:') }), 'Peserta ditambahkan.')) setAdding(false);
  };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-muted">
          {activity.participants.length} peserta
          {record && '. Catat kehadiran dan nilai tes, lalu simpan.'}
          {!record && canEdit && !activity.participants.length && ' · Tambahkan minimal satu peserta agar rencana dapat diajukan.'}
        </p>
        <div className="flex gap-2">
          {canEdit && <Button variant="outline" size="sm" onClick={() => setAdding(true)}>Tambah Peserta</Button>}
          {record && <Button size="sm" disabled={!dirty || update.busy} onClick={save}>Simpan Kehadiran dan Nilai</Button>}
        </div>
      </div>
      <DataTable caption="Peserta pembinaan" rows={activity.participants} empty="Belum ada peserta. Klik Tambah Peserta untuk memilih penerbit atau pentashih sebagai sasaran pembinaan." columns={[
        ['Peserta', item => <>{item.name}<span className="block text-xs text-ink-muted">{item.publisher ? 'Penerbit' : 'Pentashih'}{item.publisher && !item.publisher.user_id && ' · belum punya akun, undang manual'}</span></>],
        ['Kehadiran', item => (record ? (
          <select aria-label={`Kehadiran ${item.name}`} className={inputClass} value={value(item, 'attendance')} onChange={event => edit(item, 'attendance', event.target.value)}>
            {!['HADIR', 'TIDAK_HADIR'].includes(value(item, 'attendance')) && <option value={item.attendance} disabled>{ATTENDANCE[item.attendance][0]}</option>}
            <option value="HADIR">Hadir</option><option value="TIDAK_HADIR">Tidak hadir</option>
          </select>
        ) : <Status map={ATTENDANCE} value={item.attendance} />)],
        ['Nilai tes awal', scoreInput('pre_score', 'Nilai tes awal')],
        ['Nilai tes akhir', scoreInput('post_score', 'Nilai tes akhir')],
        ...(canRemove ? [['Aksi', item => <Button variant="ghost" size="sm" disabled={update.busy} onClick={() => update(() => supervisionApi.removeParticipant(activity.id, item.id), 'Peserta dihapus.')}>Hapus</Button>]] : []),
      ]} />
      {adding && (participants
        ? <PickDialog title="Tambah Peserta" confirmLabel="Tambahkan" items={participants} busy={update.busy} onClose={() => setAdding(false)} onSubmit={add} />
        : <Modal isOpen onClose={() => setAdding(false)} title="Tambah Peserta"><Loaded state={options}>{() => null}</Loaded></Modal>)}
    </div>
  );
}

function MaterialsTab({ activity, update }) {
  const [choosing, setChoosing] = useState(false);
  const options = useLoad(() => (choosing ? supervisionApi.options() : Promise.resolve(null)), choosing);
  const attached = activity.materials.map(item => item.id);
  const [starts, ends] = [activity.starts_on.slice(0, 10), activity.ends_on.slice(0, 10)];
  const items = options.data && [
    ...activity.materials,
    ...options.data.materials.filter(item => !attached.includes(item.id) && item.valid_from.slice(0, 10) <= ends && (!item.valid_until || item.valid_until.slice(0, 10) >= starts)),
  ].map(item => ({ id: item.id, label: item.title, hint: `Versi ${item.version}` }));
  return (
    <Card title="Materi" subtitle="Peserta dapat membuka materi ini setelah rencana disetujui."
      headerAction={activity.permissions.edit_participants && <Button variant="outline" size="sm" onClick={() => setChoosing(true)}>Pilih Materi</Button>}>
      <FileList files={activity.materials.map(item => ({ id: item.id, file_id: item.file_id, file: { file_name: `${item.title} (versi ${item.version})` } }))} />
      {choosing && (items ? (
        <PickDialog title="Pilih Materi yang Berlaku" confirmLabel="Simpan" items={items} selected={attached} busy={update.busy} onClose={() => setChoosing(false)}
          onSubmit={async ids => { if (await update(() => supervisionApi.setMaterials(activity.id, ids), 'Materi diperbarui.')) setChoosing(false); }} />
      ) : <Modal isOpen onClose={() => setChoosing(false)} title="Pilih Materi"><Loaded state={options}>{() => null}</Loaded></Modal>)}
    </Card>
  );
}

function EvaluationTab({ activity }) {
  const scored = activity.participants.filter(item => item.pre_score !== null && item.post_score !== null);
  const mean = key => (scored.length ? (scored.reduce((sum, item) => sum + item[key], 0) / scored.length).toFixed(1) : '-');
  const feedback = activity.participants.filter(item => item.feedback);
  return (
    <div className="space-y-4">
      <Card title="Hasil Tes"><Facts items={[['Peserta dengan nilai lengkap', String(scored.length)], ['Rata-rata tes awal', mean('pre_score')], ['Rata-rata tes akhir', mean('post_score')]]} /></Card>
      <Card title="Umpan Balik Peserta">
        {feedback.length ? <ul className="space-y-3">{feedback.map(item => <li key={item.id} className="text-sm"><p className="font-semibold text-ink">{item.name}</p><p className="whitespace-pre-line text-ink">{item.feedback}</p></li>)}</ul>
          : <p className="text-sm text-ink-muted">Belum ada umpan balik.</p>}
      </Card>
    </div>
  );
}

function InspectionsTab({ activity, update }) {
  const [target, setTarget] = useState(null);
  const canRecord = activity.permissions.report;
  return (
    <div className="space-y-4">
      {activity.permissions.record && (
        <Link to={`/internal/pengawasan/${activity.id}/periksa`} className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-brand-700 px-4 text-sm font-semibold text-white hover:bg-brand-800"><ClipboardCheck className="h-4 w-4" aria-hidden="true" /> Isi Pemeriksaan</Link>
      )}
      {!activity.inspections.length && <Card><p className="text-sm text-ink-muted">Belum ada pemeriksaan.</p></Card>}
      {activity.inspections.map(item => (
        <Card key={item.id} title={item.mushaf.title} subtitle={`${item.mushaf.publisher_name} · ${item.mushaf.stt_number ? `STT ${item.mushaf.stt_number}` : 'tanpa nomor STT'}`}
          headerAction={canRecord && <Button variant="outline" size="sm" onClick={() => setTarget(item)}>Catat Temuan</Button>}>
          <div className="space-y-4">
            <Facts items={[
              ['Waktu', formatTime(item.inspected_at)], ['Tempat', [item.place, item.province].filter(Boolean).join(', ')], ['Pemeriksa', item.inspector.name],
              ['Koordinat', item.latitude !== null && item.latitude !== undefined ? `${item.latitude}, ${item.longitude}` : 'Tidak tercatat'], item.notes && ['Catatan', item.notes, true],
            ]} />
            {item.answers.length > 0 && (
              <details>
                <summary className="cursor-pointer text-sm font-semibold text-brand-fg">Daftar periksa ({item.answers.length} butir)</summary>
                <ol className="mt-2 space-y-1.5 text-sm text-ink">
                  {[...item.answers].sort((a, b) => a.item.position - b.item.position).map(answer => (
                    <li key={answer.id}>{answer.item.position}. {answer.item.question} <strong>{{ YA: 'Ya', TIDAK: 'Tidak' }[answer.answer] || answer.answer}</strong>{answer.note && <span className="text-ink-muted"> ({answer.note})</span>}</li>
                  ))}
                </ol>
              </details>
            )}
            <FileList files={item.files} />
            {item.findings.length > 0 && <FindingLinks items={item.findings} />}
          </div>
        </Card>
      ))}
      {target && (
        <Modal isOpen size="lg" closeOnOverlayClick={false} onClose={() => setTarget(null)} title="Catat Temuan" description={target.mushaf.title}>
          <FindingForm busy={update.busy} onCancel={() => setTarget(null)} onSubmit={async data => {
            const saved = await update.run(() => supervisionApi.createFinding({ ...data, inspection_id: target.id }), 'Temuan tercatat.');
            if (saved) { setTarget(null); update.reload(); }
          }} />
        </Modal>
      )}
    </div>
  );
}

const FindingLinks = ({ items }) => (
  <ul className="space-y-2">
    {items.map(item => (
      <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm">
        <Link to={`/internal/temuan/${item.id}`} className="font-semibold text-brand-fg hover:underline">{item.finding_no}</Link>
        <span className="text-ink">{[item.error_type, formatVerse(item.surah, item.ayah)].filter(Boolean).join(', ')}</span>
        <Status map={SEVERITY} value={item.severity} /><Status map={FINDING_STATUS} value={item.status} />
      </li>
    ))}
  </ul>
);

function ReportTab({ activity, update, onEditing }) {
  const saved = { report_summary: activity.report_summary || activity.report_draft, recommendation: activity.recommendation || '' };
  const [edits, setEdits] = useState({});
  const form = { ...saved, ...edits };
  const editable = activity.permissions.report;
  const dirty = Object.keys(edits).length > 0;
  useEffect(() => { onEditing(dirty); return () => onEditing(false); }, [dirty, onEditing]);
  const set = key => event => setEdits(current => ({ ...current, [key]: event.target.value }));
  const available = ['BERLANGSUNG', 'MENUNGGU_LAPORAN', 'SELESAI'].includes(activity.status);
  const submit = async event => {
    event.preventDefault();
    if (await update(() => supervisionApi.saveReport(activity.id, form), 'Laporan disimpan.')) setEdits({});
  };
  if (!available) return <Card><p className="text-sm text-ink-muted">Laporan diisi setelah kegiatan dimulai.</p></Card>;
  return (
    <div className="space-y-4">
      <Card title="Laporan" subtitle={activity.status === 'SELESAI' ? `Disahkan oleh ${activity.ratified_by?.name}, ${formatTime(activity.ratified_at)}` : 'Ringkasan awal disusun otomatis dari data pelaksanaan. Sunting seperlunya.'}
        headerAction={<Button variant="outline" size="sm" icon={FileText} disabled={update.busy} onClick={() => update.run(() => supervisionApi.openReport(activity.id))}>{activity.status === 'SELESAI' ? 'Buka PDF' : 'Pratinjau PDF'}</Button>}>
        {editable ? (
          <form onSubmit={submit} className="space-y-4">
            <FormField label="Ringkasan" required><textarea required rows={7} maxLength={10000} className={inputClass} value={form.report_summary} onChange={set('report_summary')} /></FormField>
            <FormField label="Rekomendasi" required><textarea required rows={5} maxLength={10000} className={inputClass} value={form.recommendation} onChange={set('recommendation')} /></FormField>
            {edits.report_summary === undefined && activity.report_summary && activity.report_summary !== activity.report_draft && (
              <Button type="button" variant="ghost" size="sm" onClick={() => setEdits(current => ({ ...current, report_summary: activity.report_draft }))}>Pakai ringkasan otomatis terbaru</Button>
            )}
            <div className="flex justify-end"><Button type="submit" disabled={update.busy}>Simpan Laporan</Button></div>
          </form>
        ) : <Facts items={[['Ringkasan', activity.report_summary, true], ['Rekomendasi', activity.recommendation, true]]} />}
      </Card>
      <Card title="Dokumentasi" subtitle="Minimal satu berkas agar laporan dapat disahkan."
        headerAction={editable && <UploadButton label="Unggah" disabled={update.busy} onUploaded={files => update(() => supervisionApi.addDocumentation(activity.id, files.map(file => file.id)), 'Dokumentasi tersimpan.')} />}>
        <FileList files={activity.files} onRemove={editable ? async item => {
          if (await confirmAction({ title: 'Hapus dokumentasi?', message: item.file?.file_name, confirmLabel: 'Hapus', variant: 'danger' })) update(() => supervisionApi.removeDocumentation(activity.id, item.id), 'Dokumentasi dihapus.');
        } : undefined} />
      </Card>
    </div>
  );
}

/** Undangan bagi pentashih yang menjadi peserta (penerbit menjawab dari portalnya). */
function InvitationBanner({ activity, update }) {
  const [feedback, setFeedback] = useState('');
  const { confirm, feedback: canFeedback } = activity.permissions;
  const answer = (data, message) => update.run(() => supervisionApi.answerInvitation(activity.id, data), message).then(done => done && update.reload());
  if (confirm) {
    return (
      <Card title="Anda diundang sebagai peserta">
        <div className="flex flex-wrap gap-2.5">
          <Button disabled={update.busy} onClick={() => answer({ hadir: true }, 'Konfirmasi hadir tersimpan.')}>Saya Hadir</Button>
          <Button variant="outline" disabled={update.busy} onClick={() => answer({ hadir: false }, 'Konfirmasi berhalangan tersimpan.')}>Berhalangan</Button>
        </div>
      </Card>
    );
  }
  return canFeedback && (
    <Card title="Umpan balik Anda">
      <form className="space-y-3" onSubmit={event => { event.preventDefault(); answer({ feedback }, 'Umpan balik tersimpan.'); }}>
        <textarea required maxLength={2000} rows={3} aria-label="Umpan balik" className={inputClass} value={feedback} onChange={event => setFeedback(event.target.value)} />
        <Button type="submit" size="sm" disabled={update.busy}>Kirim</Button>
      </form>
    </Card>
  );
}

const TABS = {
  PEMBINAAN: [['rencana', 'Rencana'], ['peserta', 'Peserta'], ['materi', 'Materi'], ['evaluasi', 'Evaluasi'], ['laporan', 'Laporan']],
  PENGAWASAN: [['rencana', 'Penugasan'], ['pemeriksaan', 'Pemeriksaan'], ['temuan', 'Temuan'], ['laporan', 'Laporan']],
};

export function ActivityDetailPage({ kind }) {
  const { id } = useParams();
  const config = KINDS[kind];
  const state = useLoad(() => supervisionApi.getActivity(id), id);
  const { busy, run } = useAction();
  const [tab, setTab] = useState('rencana');
  const [dialog, setDialog] = useState(null);
  const [editing, setEditing] = useState(false);
  const [unsaved, setUnsaved] = useState(false);

  // Endpoint kegiatan mengembalikan detail terbaru, jadi tidak perlu memuat ulang.
  const update = async (fn, message) => {
    const fresh = await run(fn, message);
    if (fresh) state.setData(fresh);
    return fresh;
  };
  Object.assign(update, { busy, run, reload: state.reload });

  const changeTab = async next => {
    if (unsaved && !(await confirmAction({ title: 'Isian belum disimpan', message: 'Pindah tab akan membuang isian yang belum disimpan.', confirmLabel: 'Buang isian', variant: 'danger' }))) return;
    setTab(next);
  };
  const openAction = name => (unsaved ? showToast('Simpan isian Anda terlebih dahulu.', 'warning') : setDialog(name));

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Loaded state={state}>
        {activity => {
          const findings = activity.inspections.flatMap(item => item.findings);
          const submissionBlockers = getSubmissionBlockers(activity, kind);
          const blockerActions = getBlockerActions(submissionBlockers);
          const resolveBlocker = blocker => {
            setDialog(null);
            if (blocker.target === 'edit') {
              setEditing(true);
              return;
            }
            changeTab(blocker.target);
          };
          return (
            <>
              <PageHeader title={activity.title} subtitle={`${activity.activity_no} · ${formatPeriod(activity)}`} badges={<Status map={ACTIVITY_STATUS} value={activity.status} />}
                breadcrumbs={[{ label: config.title, path: config.path }, { label: activity.activity_no }]}
                actions={<>
                  {activity.permissions.edit_plan && <Button variant="outline" icon={Pencil} onClick={() => setEditing(true)}>Ubah Rencana</Button>}
                  {activity.allowed_actions.filter(name => name !== 'sahkan' || activity.report_complete).map(name => (
                    <Button key={name} disabled={busy} variant={name === 'batalkan' ? 'danger' : name === 'kembalikan' ? 'outline' : 'primary'} onClick={() => openAction(name)}>{ACTION_LABEL[name]}</Button>
                  ))}
                </>} />
              {activity.decision_note && ['DIKEMBALIKAN', 'DIBATALKAN'].includes(activity.status) && (
                <p role="note" className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-sm text-civic-warning"><strong>Catatan:</strong> {activity.decision_note}</p>
              )}
              {submissionBlockers.length > 0 && (
                <div role="note" className="flex flex-col gap-3 rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-sm text-civic-warning sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <p className="font-semibold">Syarat pengajuan belum lengkap:</p>
                    <ul className="list-disc space-y-0.5 pl-5">
                      {submissionBlockers.map(item => <li key={item.key}>{item.message}</li>)}
                    </ul>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    {blockerActions.map(action => (
                      <Button key={action.target} type="button" variant="outline" size="sm" onClick={() => resolveBlocker(action)}>
                        {action.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
              {activity.status === 'MENUNGGU_LAPORAN' && !activity.report_complete && (
                <p role="note" className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-sm text-civic-warning">Laporan belum lengkap. Isi ringkasan, rekomendasi, dan dokumentasi agar dapat disahkan.</p>
              )}
              <InvitationBanner activity={activity} update={update} />
              <nav aria-label="Bagian kegiatan" className="flex gap-1 overflow-x-auto border-b border-line">
                {TABS[kind].map(([key, label]) => (
                  <button key={key} type="button" aria-current={tab === key ? 'page' : undefined} onClick={() => changeTab(key)}
                    className={`min-h-[44px] whitespace-nowrap border-b-2 px-4 text-sm font-semibold ${tab === key ? 'border-brand-700 text-brand-fg' : 'border-transparent text-ink-muted hover:text-ink'}`}>
                    {label}{kind === 'PEMBINAAN' && key === 'peserta' ? ` (${activity.participants.length})` : ''}
                  </button>
                ))}
              </nav>
              {tab === 'rencana' && <PlanTab activity={activity} kind={kind} update={update} />}
              {tab === 'peserta' && <ParticipantsTab activity={activity} update={update} onEditing={setUnsaved} />}
              {tab === 'materi' && <MaterialsTab activity={activity} update={update} />}
              {tab === 'evaluasi' && <EvaluationTab activity={activity} />}
              {tab === 'pemeriksaan' && <InspectionsTab activity={activity} update={update} />}
              {tab === 'temuan' && <Card title="Temuan">{findings.length ? <FindingLinks items={findings} /> : <p className="text-sm text-ink-muted">Belum ada temuan. Catat temuan dari tab Pemeriksaan.</p>}</Card>}
              {tab === 'laporan' && <ReportTab activity={activity} update={update} onEditing={setUnsaved} />}
              {kind === 'PEMBINAAN' && activity.findings.length > 0 && <Card title="Temuan yang melatarbelakangi"><FindingLinks items={activity.findings} /></Card>}

              {editing && <ActivityForm kind={kind} activity={activity} onClose={() => setEditing(false)} onSaved={fresh => { state.setData(fresh); setEditing(false); }} />}
              {dialog && (
                <ActionDialog
                  config={ACTIONS[dialog]}
                  blockers={dialog === 'ajukan' ? submissionBlockers : []}
                  blockerActions={dialog === 'ajukan' ? blockerActions : []}
                  busy={busy}
                  onClose={() => setDialog(null)}
                  onResolveBlocker={resolveBlocker}
                  onSubmit={async data => { if (await update(() => supervisionApi.runActivity(id, dialog, data), 'Status kegiatan diperbarui.')) setDialog(null); }}
                />
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

export default ActivityDetailPage;
