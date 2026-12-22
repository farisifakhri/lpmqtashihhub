import React, { useState } from 'react';
import { supervisionApi } from '@/api/supervision.api';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { FormField } from '@/components/ui/FormField';
import { PageHeader } from '@/components/ui/PageHeader';
import { showToast } from '@/components/ui/toast';
import { formatVerse } from '@/lib/surah';
import { ACTIVITY_STATUS, ATTENDANCE, COACHING_TYPES, FINDING_STATUS, METHODS, SEVERITY, formatDay, formatPeriod, formatTime, inputClass, todayWib } from './supervision.constants';
import { useAction, useLoad } from './useSupervision';
import { Facts, FileList, FilePicker, Loaded, Pager, Select, Status } from './parts';

function FeedbackForm({ saved, busy, onSubmit }) {
  const [feedback, setFeedback] = useState(saved || '');
  return (
    <form className="space-y-2" onSubmit={event => { event.preventDefault(); onSubmit(feedback); }}>
      <FormField label="Umpan balik"><textarea required maxLength={2000} rows={3} className={inputClass} value={feedback} onChange={event => setFeedback(event.target.value)} /></FormField>
      <Button type="submit" size="sm" disabled={busy}>{saved ? 'Perbarui' : 'Kirim'}</Button>
    </form>
  );
}

export function PublisherCoachingPage() {
  const [page, setPage] = useState(1);
  const state = useLoad(() => supervisionApi.listInvitations({ page }), page);
  const { busy, run } = useAction();
  const answer = async (activity, data, message) => { if (await run(() => supervisionApi.answerInvitation(activity.id, data), message)) state.reload(); };
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Undangan Pembinaan" subtitle="Konfirmasi kehadiran, unduh materi, dan isi umpan balik." />
      <Loaded state={state}>
        {({ items, pagination }) => (items.length ? (
          <>
            {items.map(({ id, activity, ...mine }) => (
              <Card key={id} title={activity.title} subtitle={`${activity.activity_no} · ${COACHING_TYPES[activity.coaching_type]}`} headerAction={<Status map={ATTENDANCE} value={mine.attendance} />}>
                <div className="space-y-4">
                  <Facts items={[
                    ['Waktu', formatPeriod(activity)], ['Status', ACTIVITY_STATUS[activity.status][0]], ['Metode', METHODS[activity.method]],
                    ['Tempat', [activity.location, activity.province].filter(Boolean).join(', ')], activity.objective && ['Tujuan', activity.objective, true],
                    mine.pre_score !== null && ['Nilai tes awal', String(mine.pre_score)], mine.post_score !== null && ['Nilai tes akhir', String(mine.post_score)],
                  ]} />
                  {activity.materials.length > 0 && <div><h3 className="mb-2 text-sm font-bold text-ink">Materi</h3><FileList files={activity.materials.map(item => ({ id: item.id, file_id: item.file_id, file: { file_name: `${item.title} (versi ${item.version})` } }))} /></div>}
                  {activity.status === 'DISETUJUI' && (
                    <div className="flex flex-wrap gap-2.5">
                      <Button disabled={busy || mine.attendance === 'KONFIRMASI'} onClick={() => answer(activity, { hadir: true }, 'Konfirmasi hadir tersimpan.')}>Saya Hadir</Button>
                      <Button variant="outline" disabled={busy || mine.attendance === 'BERHALANGAN'} onClick={() => answer(activity, { hadir: false }, 'Konfirmasi berhalangan tersimpan.')}>Berhalangan</Button>
                    </div>
                  )}
                  {mine.attendance === 'HADIR' && <FeedbackForm saved={mine.feedback} busy={busy} onSubmit={feedback => answer(activity, { feedback }, 'Umpan balik tersimpan.')} />}
                </div>
              </Card>
            ))}
            <Pager pagination={pagination} onPage={setPage} />
          </>
        ) : <EmptyState title="Belum ada undangan" description="Undangan pembinaan dari LPMQ akan tampil di sini." />)}
      </Loaded>
    </div>
  );
}

function ResponseForm({ finding, onSaved }) {
  const [content, setContent] = useState('');
  const [files, setFiles] = useState([]);
  const { busy, run } = useAction();
  const submit = async event => {
    event.preventDefault();
    if (!files.length) return showToast('Unggah minimal satu bukti perbaikan.');
    if (await run(() => supervisionApi.respondFinding(finding.id, { content, file_ids: files.map(file => file.id) }), 'Tanggapan terkirim.')) onSaved();
    return undefined;
  };
  return (
    <form onSubmit={submit} className="space-y-3 rounded-lg border border-line p-4">
      <FormField label="Tanggapan dan tindakan perbaikan" required><textarea required minLength={10} maxLength={5000} rows={4} className={inputClass} value={content} onChange={event => setContent(event.target.value)} /></FormField>
      <FilePicker label="Unggah bukti perbaikan" files={files} onChange={setFiles} />
      <Button type="submit" disabled={busy}>Kirim Tanggapan</Button>
    </form>
  );
}

const PUBLISHER_STATUS = { ...FINDING_STATUS, MENUNGGU_PENERBIT: ['Perlu tanggapan', 'warning'], DIPERIKSA_ULANG: ['Diperiksa LPMQ', 'info'] };

export function PublisherFindingsPage() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const state = useLoad(() => supervisionApi.listPublisherFindings({ status, page }), `${status}|${page}`);
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Temuan Pengawasan" subtitle="Temuan LPMQ pada mushaf terbitan Anda. Tanggapi sebelum tenggat." />
      <div className="sm:w-64"><Select aria-label="Status" placeholder="Semua status" options={['MENUNGGU_PENERBIT', 'DIPERIKSA_ULANG', 'DITUTUP'].map(key => [key, PUBLISHER_STATUS[key][0]])} value={status} onChange={event => { setStatus(event.target.value); setPage(1); }} /></div>
      <Loaded state={state}>
        {({ items, pagination }) => (items.length ? (
          <>
            {items.map(item => {
              const waiting = item.status === 'MENUNGGU_PENERBIT';
              const late = waiting && item.due_on?.slice(0, 10) < todayWib();
              return (
                <Card key={item.id} title={`${item.error_type}: ${item.mushaf.title}`} subtitle={item.finding_no} headerAction={<Status map={PUBLISHER_STATUS} value={item.status} />}>
                  <div className="space-y-4">
                    <div className="flex flex-wrap gap-2"><Status map={SEVERITY} value={item.severity} />{waiting && <Badge variant={late ? 'danger' : 'warning'}>{late ? 'Terlambat, tenggat' : 'Tenggat'} {formatDay(item.due_on)}</Badge>}</div>
                    <Facts items={[
                      ['Lokasi ayat', formatVerse(item.surah, item.ayah)], ['Halaman', item.page], ['Nomor STT', item.mushaf.stt_number], ['Tahun cetak', item.mushaf.print_year],
                      ['Uraian', item.description, true], item.closing_note && ['Catatan penutupan', item.closing_note, true],
                    ]} />
                    <div><h3 className="mb-2 text-sm font-bold text-ink">Bukti dari LPMQ</h3><FileList files={item.files} /></div>
                    {item.responses.length > 0 && (
                      <div><h3 className="mb-2 text-sm font-bold text-ink">Tanggapan Anda</h3>
                        <ol className="space-y-4">{item.responses.map(response => (
                          <li key={response.id} className="space-y-2"><p className="text-xs text-ink-muted">{formatTime(response.sent_at)}</p><p className="whitespace-pre-line text-sm text-ink">{response.content}</p><FileList files={response.files} />
                            {response.recheck_result && <p className="rounded-lg bg-surface-subtle p-3 text-sm text-ink"><strong>Hasil pemeriksaan ulang:</strong> {response.recheck_result}</p>}</li>
                        ))}</ol></div>
                    )}
                    {waiting && <ResponseForm finding={item} onSaved={state.reload} />}
                  </div>
                </Card>
              );
            })}
            <Pager pagination={pagination} onPage={setPage} />
          </>
        ) : <EmptyState title="Tidak ada temuan" description="Belum ada temuan yang dikirim LPMQ kepada Anda." />)}
      </Loaded>
    </div>
  );
}
