import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supervisionApi } from '@/api/supervision.api';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { FormField } from '@/components/ui/FormField';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatVerse } from '@/lib/surah';
import { ActivityForm } from './ActivityForm';
import { ACTIVITY_STATUS, DECISION, FINDING_STATUS, ORIGINS, SANCTIONS, SEVERITY, formatDay, formatTime, inputClass } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { ActionDialog, Facts, FileList, Loaded, Select, Status, Timeline, UploadButton } from './parts';

const ACTIONS = {
  verifikasi: { label: 'Verifikasi', title: 'Verifikasi temuan', message: 'Bukti terkunci setelah temuan diverifikasi.', confirmLabel: 'Verifikasi', severity: true },
  tolak: { label: 'Tolak', title: 'Tolak temuan', message: 'Temuan langsung ditutup.', confirmLabel: 'Tolak Temuan', danger: true, note: { label: 'Alasan penolakan', required: true } },
  kirim: { label: 'Kirim ke Penerbit', title: 'Kirim temuan ke penerbit', message: 'Penerbit melihat uraian dan bukti. Pastikan keduanya tidak memuat identitas pelapor aduan.', confirmLabel: 'Kirim', due: true },
  tangani: { label: 'Tangani Langsung', title: 'Tangani tanpa akun penerbit', message: 'Penerbit belum punya akun. Tindak lanjut dicatat oleh tim, lalu temuan diperiksa ulang.', confirmLabel: 'Lanjutkan', note: { label: 'Tindak lanjut di luar aplikasi', required: false } },
  perbaikan: { label: 'Minta Perbaikan Lagi', title: 'Minta perbaikan lagi', confirmLabel: 'Kirim', due: true, note: { label: 'Hasil pemeriksaan ulang (dibaca penerbit)', required: true } },
  tutup: { label: 'Tutup Temuan', title: 'Tutup temuan', confirmLabel: 'Tutup Temuan', note: { label: 'Catatan penutupan (dibaca penerbit)', required: true } },
};

function VerifierDialog({ onClose, onSubmit, busy }) {
  const options = useLoad(supervisionApi.options);
  const [user, setUser] = useState('');
  return (
    <Modal isOpen onClose={onClose} title="Tunjuk Verifikator Pengganti">
      <Loaded state={options}>
        {({ pentashih }) => (
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); onSubmit(user); }}>
            <FormField label="Pentashih" required hint="Pentashih yang pernah mentashih naskah mushaf ini tidak dapat ditunjuk."><Select required placeholder="Pilih pentashih" options={pentashih.map(item => [item.id, item.name])} value={user} onChange={event => setUser(event.target.value)} /></FormField>
            <div className="flex justify-end"><Button type="submit" disabled={busy}>Tunjuk</Button></div>
          </form>
        )}
      </Loaded>
    </Modal>
  );
}

function CoachingDialog({ onClose, onAttach, onCreate, busy }) {
  const state = useLoad(() => supervisionApi.listActivities({ kind: 'PEMBINAAN', limit: 100 }));
  const [activity, setActivity] = useState('');
  return (
    <Modal isOpen onClose={onClose} title="Pembinaan untuk Temuan Ini">
      <Loaded state={state}>
        {({ items }) => (
          <form className="space-y-4" onSubmit={event => { event.preventDefault(); onAttach(activity); }}>
            <FormField label="Tautkan kegiatan yang sudah ada" hint="Menampilkan 100 kegiatan terbaru.">
              <Select required placeholder="Pilih kegiatan" options={items.filter(item => item.status !== 'DIBATALKAN').map(item => [item.id, `${item.activity_no} · ${item.title}`])} value={activity} onChange={event => setActivity(event.target.value)} />
            </FormField>
            <div className="flex flex-wrap justify-end gap-2.5">
              <Button type="button" variant="outline" onClick={onCreate}>Buat Kegiatan Baru</Button>
              <Button type="submit" disabled={busy}>Tautkan</Button>
            </div>
          </form>
        )}
      </Loaded>
    </Modal>
  );
}

function SanctionDialog({ onClose, onSubmit, busy }) {
  const [form, setForm] = useState({ form: '', reason: '' });
  return (
    <Modal isOpen onClose={onClose} title="Usulkan Sanksi" description="Kepala LPMQ yang memutuskan. Keputusan ini tidak mencabut STT secara otomatis.">
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); onSubmit(form); }}>
        <FormField label="Bentuk sanksi" required><Select required placeholder="Pilih bentuk" options={SANCTIONS} value={form.form} onChange={event => setForm({ ...form, form: event.target.value })} /></FormField>
        <FormField label="Alasan" required><textarea required minLength={10} maxLength={5000} rows={5} className={inputClass} value={form.reason} onChange={event => setForm({ ...form, reason: event.target.value })} /></FormField>
        <div className="flex justify-end"><Button type="submit" disabled={busy}>Usulkan</Button></div>
      </form>
    </Modal>
  );
}

export const sanctionDecisionDialog = approve => (approve
  ? { title: 'Setujui rekomendasi sanksi?', message: 'Keputusan tercatat dan tidak dapat diubah. STT tidak dicabut otomatis.', confirmLabel: 'Setujui', note: { label: 'Catatan', required: false } }
  : { title: 'Tolak rekomendasi sanksi', confirmLabel: 'Tolak', danger: true, note: { label: 'Alasan penolakan', required: true } });

export function FindingDetailPage() {
  const { id } = useParams();
  const state = useLoad(() => supervisionApi.getFinding(id), id);
  const { busy, run } = useAction();
  const [dialog, setDialog] = useState(null);
  const close = () => setDialog(null);
  const update = async (fn, message) => {
    const fresh = await run(fn, message);
    if (fresh) { state.setData(fresh); close(); }
  };
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <Loaded state={state}>
        {finding => {
          const { permissions, mushaf } = finding;
          const config = ACTIONS[dialog?.action];
          return (
            <>
              <PageHeader title={finding.finding_no} subtitle={`${finding.error_type} · ${mushaf.title}`} breadcrumbs={[{ label: 'Temuan', path: '/internal/temuan' }, { label: finding.finding_no }]}
                badges={<><Status map={SEVERITY} value={finding.severity} /><Status map={FINDING_STATUS} value={finding.status} /></>}
                actions={finding.allowed_actions.map(name => <Button key={name} disabled={busy} variant={name === 'tolak' ? 'danger' : 'primary'} onClick={() => setDialog({ action: name })}>{ACTIONS[name].label}</Button>)} />
              {finding.verifier_conflict && finding.status !== 'DITUTUP' && (
                <p role="note" className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-sm text-civic-warning">Anda pernah mentashih naskah mushaf ini, jadi tidak dapat memutuskan temuannya. Kepala LPMQ perlu menunjuk verifikator pengganti.</p>
              )}
              {finding.no_response && <p role="note" className="rounded-xl border border-civic-dangerLine bg-civic-dangerSoft p-4 text-sm text-civic-danger">Penerbit tidak menanggapi sampai tenggat {formatDay(finding.due_on)}.</p>}
              <div className="grid gap-5 lg:grid-cols-3">
                <div className="space-y-5 lg:col-span-2">
                  <Card title="Rincian">
                    <Facts items={[
                      ['Lokasi ayat', formatVerse(finding.surah, finding.ayah)], ['Halaman', finding.page], ['Uraian', finding.description, true],
                      ['Penerbit', `${finding.publisher?.legal_name || mushaf.publisher_name}${finding.publisher?.user_id ? '' : ' (belum punya akun)'}`], ['Nomor STT', mushaf.stt_number || 'Tidak ada'],
                      ['Asal mushaf', ORIGINS[mushaf.origin]], ['Tahun cetak', mushaf.print_year], ['Tenggat penerbit', formatDay(finding.due_on)],
                      ['Dicatat oleh', `${finding.recorded_by.name}, ${formatTime(finding.created_at)}`],
                      ['Verifikator', finding.verifiers.map(item => item.name).join(', ')], finding.closing_note && ['Catatan penutupan', finding.closing_note, true],
                    ]} />
                    <div className="mt-4 flex flex-wrap gap-3 text-sm">
                      {finding.inspection && <Link className="font-semibold text-brand-fg hover:underline" to={`/internal/pengawasan/${finding.inspection.activity.id}`}>Kegiatan {finding.inspection.activity.activity_no}</Link>}
                      {finding.complaints.map(item => <span key={item.id} className="text-ink-muted">Aduan {item.complaint_code}</span>)}
                      {permissions.appoint_verifier && <Button variant="outline" size="sm" onClick={() => setDialog({ type: 'verifier' })}>Ganti Verifikator</Button>}
                    </div>
                  </Card>
                  <Card title="Bukti" headerAction={permissions.add_evidence && <UploadButton label="Tambah Bukti" disabled={busy} onUploaded={files => update(() => supervisionApi.addEvidence(id, files.map(file => file.id)), 'Bukti ditambahkan.')} />}><FileList files={finding.files} /></Card>
                  <Card title="Tanggapan Penerbit">
                    {finding.responses.length ? (
                      <ol className="space-y-5">{finding.responses.map(item => (
                        <li key={item.id} className="space-y-2">
                          <p className="text-xs text-ink-muted">{formatTime(item.sent_at)}</p><p className="whitespace-pre-line text-sm text-ink">{item.content}</p><FileList files={item.files} />
                          {item.recheck_result && <p className="rounded-lg bg-surface-subtle p-3 text-sm text-ink"><strong>Pemeriksaan ulang:</strong> {item.recheck_result}</p>}
                        </li>
                      ))}</ol>
                    ) : <p className="text-sm text-ink-muted">Belum ada tanggapan.</p>}
                  </Card>
                  <Card title="Pembinaan Terkait" headerAction={permissions.link_coaching && <Button variant="outline" size="sm" onClick={() => setDialog({ type: 'coaching' })}>Tautkan Pembinaan</Button>}>
                    {finding.coachings.length ? <ul className="space-y-2">{finding.coachings.map(item => <li key={item.id} className="flex flex-wrap items-center gap-2 text-sm"><Link className="font-semibold text-brand-fg hover:underline" to={`/internal/pembinaan/${item.id}`}>{item.title}</Link><Status map={ACTIVITY_STATUS} value={item.status} /></li>)}</ul>
                      : <p className="text-sm text-ink-muted">Belum ada pembinaan terkait.</p>}
                  </Card>
                  <Card title="Rekomendasi Sanksi" headerAction={permissions.propose_sanction && <Button variant="outline" size="sm" onClick={() => setDialog({ type: 'sanction' })}>Usulkan Sanksi</Button>}>
                    {finding.sanctions.length ? <ul className="space-y-4">{finding.sanctions.map(item => (
                      <li key={item.id} className="space-y-1.5 text-sm">
                        <p className="flex flex-wrap items-center gap-2 font-semibold text-ink">{SANCTIONS[item.form]} <Status map={DECISION} value={item.decision} /></p>
                        <p className="whitespace-pre-line text-ink">{item.reason}</p>
                        {item.decision_note && <p className="text-ink-muted">Catatan keputusan: {item.decision_note}</p>}
                        {permissions.decide_sanction && item.decision === 'MENUNGGU' && (
                          <div className="flex gap-2 pt-1">
                            <Button size="sm" onClick={() => setDialog({ type: 'decide', sanction: item.id, approve: true })}>Setujui</Button>
                            <Button size="sm" variant="outline" onClick={() => setDialog({ type: 'decide', sanction: item.id, approve: false })}>Tolak</Button>
                          </div>
                        )}
                      </li>
                    ))}</ul> : <p className="text-sm text-ink-muted">Belum ada rekomendasi sanksi.</p>}
                  </Card>
                </div>
                <Card title="Linimasa" className="self-start"><Timeline items={finding.timeline} statusMap={FINDING_STATUS} /></Card>
              </div>

              {config && (
                <ActionDialog busy={busy} onClose={close} config={{ ...config, severity: config.severity && finding.severity }}
                  onSubmit={data => update(() => supervisionApi.runFinding(id, dialog.action, data), 'Status temuan diperbarui.')} />
              )}
              {dialog?.type === 'verifier' && <VerifierDialog busy={busy} onClose={close} onSubmit={user => update(() => supervisionApi.appointVerifier(id, user), 'Verifikator ditunjuk.')} />}
              {dialog?.type === 'coaching' && <CoachingDialog busy={busy} onClose={close} onCreate={() => setDialog({ type: 'newCoaching' })} onAttach={activity => update(() => supervisionApi.attachCoaching(id, activity), 'Pembinaan ditautkan.')} />}
              {dialog?.type === 'newCoaching' && <ActivityForm kind="PEMBINAAN" findingId={id} initialTitle={`Pembinaan tindak lanjut ${finding.finding_no}`} onClose={close} onSaved={() => { close(); state.reload(); }} />}
              {dialog?.type === 'sanction' && <SanctionDialog busy={busy} onClose={close} onSubmit={data => update(() => supervisionApi.proposeSanction(id, data), 'Rekomendasi dikirim ke Kepala LPMQ.')} />}
              {dialog?.type === 'decide' && (
                <ActionDialog busy={busy} onClose={close} config={sanctionDecisionDialog(dialog.approve)}
                  onSubmit={data => update(() => supervisionApi.decideSanction(id, dialog.sanction, { ...data, decision: dialog.approve ? 'DISETUJUI' : 'DITOLAK' }), 'Keputusan tersimpan.')} />
              )}
            </>
          );
        }}
      </Loaded>
    </div>
  );
}

export default FindingDetailPage;
