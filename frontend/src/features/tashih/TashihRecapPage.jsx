import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download } from 'lucide-react';
import { tashihRecapApi } from '@/api/supervision.api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { ACTIVITY_STATUS, KINDS, formatPeriod, formatTime, inputClass } from '@/features/supervision/supervision.constants';
import { DataTable, Loaded, Pager, Select, Stat, Status } from '@/features/supervision/parts';
import { useAction, useLoad } from '@/features/supervision/useSupervision';

const STAGES = { INITIAL: 'Naskah Awal', REVISION: 'Perbaikan', DUMMY: 'Dumi' };
const STATUSES = { ASSIGNED: ['Ditugaskan', 'info'], IN_PROGRESS: ['Dikerjakan', 'info'], OVERDUE: ['Terlambat', 'danger'], COMPLETED: ['Selesai', 'success'], REVOKED: ['Dibatalkan', 'default'] };
const RESULTS = { PASSED: 'Lulus', REVISION_REQUIRED: 'Perlu perbaikan', REJECTED: 'Ditolak' };
const TIMELINESS = { 'Tepat Waktu': ['Tepat Waktu', 'success'], Terlambat: ['Terlambat', 'danger'] };

/** Rekap pelaporan milik pentashih yang sedang masuk. */
export function TashihRecapPage() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ from: '', to: '', status: '', stage: '' });
  const [page, setPage] = useState(1);
  const [activityPage, setActivityPage] = useState(1);
  const { busy, run } = useAction();
  // Server menolak periode yang baru terisi separuh atau terbalik; tunggu sampai keduanya benar.
  const period = filters.from && filters.to && filters.from <= filters.to ? { from: filters.from, to: filters.to } : {};
  const active = { status: filters.status, stage: filters.stage, search: useDebouncedValue(search.trim(), 350), ...period };
  const recapQuery = { ...active, page, limit: 10 };
  const activityQuery = { ...period, page: activityPage, limit: 10 };
  const recap = useLoad(() => tashihRecapApi.list(recapQuery), JSON.stringify(recapQuery));
  const activities = useLoad(() => tashihRecapApi.activities(activityQuery), JSON.stringify(activityQuery));
  const bind = key => ({ value: filters[key], onChange: event => { setFilters({ ...filters, [key]: event.target.value }); setPage(1); setActivityPage(1); } });
  const download = format => run(async () => {
    const url = URL.createObjectURL(await tashihRecapApi.download(format, active));
    const link = Object.assign(document.createElement('a'), { href: url, download: `rekap-pelaporan-pentashih.${format}` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, 'Rekap diunduh.');

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Rekap Pelaporan" subtitle="Penugasan sidang serta kegiatan pembinaan dan pengawasan yang Anda ikuti."
        actions={<>
          <Button variant="outline" icon={Download} disabled={busy} onClick={() => download('xlsx')}>Excel</Button>
          <Button variant="outline" icon={Download} disabled={busy} onClick={() => download('pdf')}>PDF</Button>
        </>} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className="text-xs font-semibold text-ink-muted">Dari tanggal<input type="date" max={filters.to || undefined} className={`${inputClass} mt-1`} {...bind('from')} /></label>
        <label className="text-xs font-semibold text-ink-muted">Sampai tanggal<input type="date" min={filters.from || undefined} className={`${inputClass} mt-1`} {...bind('to')} /></label>
        <label className="text-xs font-semibold text-ink-muted">Tahap<span className="mt-1 block"><Select placeholder="Semua tahap" options={STAGES} {...bind('stage')} /></span></label>
        <label className="text-xs font-semibold text-ink-muted">Status<span className="mt-1 block"><Select placeholder="Semua status" options={Object.entries(STATUSES).map(([key, [label]]) => [key, label])} {...bind('status')} /></span></label>
      </div>
      {Boolean(filters.from || filters.to) && !period.from && <p role="status" className="text-xs text-civic-warning">Isi tanggal awal dan akhir secara berurutan agar periode diterapkan.</p>}
      <SearchField value={search} placeholder="Cari kode registrasi, judul, atau penerbit" onChange={event => { setSearch(event.target.value); setPage(1); }} onClear={() => { setSearch(''); setPage(1); }} />

      <section aria-label="Penugasan sidang" className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Penugasan Sidang Pentashihan</h2>
        <Loaded state={recap}>
          {({ summary, items, pagination }) => (
            <div className="space-y-3" aria-busy={recap.loading}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Stat label="Total penugasan" value={summary.total} /><Stat label="Masih berjalan" value={summary.active} /><Stat label="Selesai" value={summary.completed} />
                <Stat label="Tepat waktu" value={summary.on_time} /><Stat label="Terlambat" value={summary.late} danger /><Stat label="Juz ditugaskan" value={summary.juz} />
              </div>
              <DataTable caption="Rekap penugasan sidang" rows={items} empty="Tidak ada penugasan pada saringan ini." columns={[
                ['Naskah', item => <><span className="font-semibold">{item.title}</span><span className="block text-xs text-ink-muted">{item.registration_no} · {item.publisher_name}</span></>],
                ['Tahap', item => <>{STAGES[item.stage] || item.stage}<span className="block text-xs text-ink-muted">Putaran {item.iteration}{item.team_name && ` · ${item.team_name}`}</span></>],
                ['Juz', item => <>{item.juz || '-'}{item.juz_revision_count > 0 && <span className="block text-xs text-ink-muted">{item.juz_revision_count} perlu perbaikan</span>}</>],
                ['Jumlah Juz', item => item.juz_count],
                ['Waktu', item => <span className="text-xs">Ditugaskan {formatTime(item.assigned_at)}<br />Batas {formatTime(item.due_at)}<br />Selesai {formatTime(item.completed_at)}</span>],
                ['Ketepatan', item => (item.timeliness ? <Status map={TIMELINESS} value={item.timeliness} /> : '-')],
                ['Hasil', item => <><Status map={STATUSES} value={item.status} />{item.result && <span className="mt-1 block text-xs text-ink-muted">{RESULTS[item.result] || item.result}</span>}</>],
              ]} footer={items.length > 0 && (
                <tr>
                  <th scope="row" colSpan={3} className="px-4 py-3 text-left">Jumlah Total Juz Yang Ditashih{pagination.totalPages > 1 && <span className="block text-xs font-normal text-ink-muted">Dari semua halaman pada saringan ini</span>}</th>
                  <td colSpan={4} className="px-4 py-3">{summary.juz}</td>
                </tr>
              )} />
              <Pager pagination={pagination} onPage={setPage} />
            </div>
          )}
        </Loaded>
      </section>

      <section aria-label="Kegiatan" className="space-y-3">
        <h2 className="text-lg font-bold text-ink">Kegiatan Pembinaan dan Pengawasan</h2>
        <p className="text-xs text-ink-muted">Hanya mengikuti saringan tanggal.</p>
        <Loaded state={activities}>
          {({ items, pagination }) => (
            <div className="space-y-3">
              <DataTable caption="Rekap kegiatan" rows={items} empty="Belum ada kegiatan yang Anda ikuti pada periode ini." columns={[
                ['Kegiatan', item => <><Link className="font-semibold text-brand-fg hover:underline" to={`${KINDS[item.kind].path}/${item.id}`}>{item.title}</Link><span className="block text-xs text-ink-muted">{item.activity_no} · {KINDS[item.kind].title}</span></>],
                ['Peran', item => (item.role === 'KETUA' ? 'Ketua' : 'Anggota')], ['Waktu', formatPeriod], ['Status', item => <Status map={ACTIVITY_STATUS} value={item.status} />],
              ]} />
              <Pager pagination={pagination} onPage={setActivityPage} />
            </div>
          )}
        </Loaded>
      </section>
    </div>
  );
}

export default TashihRecapPage;
