import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, List, Plus } from 'lucide-react';
import { supervisionApi } from '@/api/supervision.api';
import { useAuth } from '@/features/auth/AuthContext';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { ActivityForm } from './ActivityForm';
import { ACTIVITY_STATUS, KINDS, SCALES, formatDay, formatPeriod, inputClass, todayWib } from './supervision.constants';
import { useLoad } from './useSupervision';
import { DataTable, Loaded, Pager, Select, Stat, Status } from './parts';

const linkClass = 'font-semibold text-brand-fg hover:underline';

const AlertList = ({ title, total, items, render }) => total > 0 && (
  <div>
    <h3 className="text-sm font-bold text-ink">{title} ({total})</h3>
    <ul className="mt-1.5 space-y-1 text-sm text-ink">{items.map((item, index) => <li key={item.id || index}>{render(item)}</li>)}</ul>
    {total > items.length && <p className="mt-1 text-xs text-ink-muted">dan {total - items.length} lainnya</p>}
  </div>
);

function Suggestions() {
  const state = useLoad(supervisionApi.suggestions);
  return (
    <Card title="Saran Sasaran Pembinaan" subtitle="Penerbit dengan temuan terbuka atau naskah yang berulang kali dikembalikan.">
      <Loaded state={state}>
        {items => (items.length ? (
          <ul className="divide-y divide-line">
            {items.map(item => <li key={item.id} className="py-2 text-sm"><span className="font-semibold text-ink">{item.legal_name}</span><span className="block text-xs text-ink-muted">{item.reasons.join(' · ')}</span></li>)}
          </ul>
        ) : <p className="text-sm text-ink-muted">Belum ada penerbit yang memerlukan perhatian khusus.</p>)}
      </Loaded>
    </Card>
  );
}

function Alerts() {
  const state = useLoad(supervisionApi.alerts);
  return (
    <Card title="Peringatan Sistem" subtitle="Dihitung dari data STT, bukti cetak, aduan, dan inventaris.">
      <Loaded state={state}>
        {({ stt_expiring: expiring, proof_missing: proof, repeated_complaints: complaints, late_reprints: reprints }) => (
          expiring.total + proof.total + complaints.length + reprints.length === 0 ? <p className="text-sm text-ink-muted">Tidak ada peringatan.</p> : (
            <div className="grid gap-5 md:grid-cols-2">
              <AlertList title="STT berakhir dalam 90 hari" total={expiring.total} items={expiring.items} render={item => `${item.title} (${item.publisher_name}), ${formatDay(item.valid_until)}`} />
              <AlertList title="Bukti cetak belum diterima" total={proof.total} items={proof.items} render={item => `${item.title} (${item.publisher_name}), STT ${formatDay(item.issued_at)}`} />
              <AlertList title="Aduan berulang" total={complaints.length} items={complaints.slice(0, 10)} render={item => `${item.mushaf_name || 'Tanpa judul'} (${item.publisher_name || 'penerbit tidak disebut'}), ${item.total} aduan`} />
              <AlertList title="Dicetak setelah STT berakhir" total={reprints.length} items={reprints.slice(0, 10)} render={item => `${item.title} (${item.publisher_name}), cetak ${item.print_year}, STT sampai ${formatDay(item.valid_until)}`} />
            </div>
          )
        )}
      </Loaded>
    </Card>
  );
}

function Summary({ kind }) {
  const { path } = KINDS[kind];
  const state = useLoad(() => supervisionApi.summary(kind), kind);
  return (
    <Loaded state={state}>
      {({ my_active: active, reports_due: reports, critical_open: critical, findings_due: due }) => (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Kegiatan saya yang aktif" value={active} />
            <Stat label="Laporan saya yang tertunda" value={reports.length} danger />
            {critical !== null && <Stat label="Temuan kritis terbuka" value={critical} danger />}
            {due && <Stat label="Tenggat penerbit 7 hari ke depan" value={due.length} danger />}
          </div>
          {(reports.length > 0 || due?.length > 0) && (
            <Card className="space-y-4">
              <AlertList title="Segera lengkapi laporan" total={reports.length} items={reports} render={item => <><Link className={linkClass} to={`${path}/${item.id}`}>{item.title}</Link> <span className="text-ink-muted">berakhir {formatDay(item.ends_on)}</span></>} />
              <AlertList title="Tanggapan penerbit hampir atau sudah jatuh tempo" total={due?.length || 0} items={due || []} render={item => <><Link className={linkClass} to={`/internal/temuan/${item.id}`}>{item.finding_no}</Link> <span className="text-ink-muted">{item.mushaf.title}, tenggat {formatDay(item.due_on)}</span></>} />
            </Card>
          )}
        </div>
      )}
    </Loaded>
  );
}

const iso = date => date.toISOString().slice(0, 10);

function Calendar({ kind, filters }) {
  const { path } = KINDS[kind];
  const [month, setMonth] = useState(() => `${todayWib().slice(0, 7)}-01`);
  const first = new Date(`${month}T00:00:00Z`);
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  const query = { ...filters, kind, from: month, to: iso(last), page: 1, limit: 100 };
  const state = useLoad(() => supervisionApi.listActivities(query), JSON.stringify(query));
  const move = step => setMonth(iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + step, 1))));
  const days = Array.from({ length: last.getUTCDate() }, (_, index) => iso(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), index + 1))));
  return (
    <Card>
      <div className="mb-4 flex items-center justify-between gap-3">
        <Button variant="outline" size="sm" icon={ChevronLeft} aria-label="Bulan sebelumnya" onClick={() => move(-1)} />
        <h2 aria-live="polite" className="text-base font-bold text-ink">{first.toLocaleDateString('id-ID', { timeZone: 'UTC', month: 'long', year: 'numeric' })}</h2>
        <Button variant="outline" size="sm" icon={ChevronRight} aria-label="Bulan berikutnya" onClick={() => move(1)} />
      </div>
      <Loaded state={state}>
        {({ items, pagination }) => (
          <>
            {pagination.total > items.length && <p className="mb-3 text-xs text-civic-warning">Menampilkan {items.length} dari {pagination.total} kegiatan. Persempit filter.</p>}
            {!items.length && <p className="mb-3 text-sm text-ink-muted">Tidak ada kegiatan pada bulan ini.</p>}
            <ol className="grid grid-cols-1 gap-1 sm:grid-cols-7">
              {days.map((date, index) => {
                const today = items.filter(item => item.starts_on.slice(0, 10) <= date && item.ends_on.slice(0, 10) >= date);
                return (
                  <li key={date} style={index === 0 ? { '--awal': ((first.getUTCDay() + 6) % 7) + 1 } : undefined}
                    className={`min-w-0 rounded-lg border border-line p-1.5 sm:min-h-[84px] ${index === 0 ? 'sm:[grid-column-start:var(--awal)]' : ''} ${today.length ? '' : 'hidden sm:block'} ${date === todayWib() ? 'bg-brand-50' : ''}`}>
                    <span className="text-xs font-semibold text-ink-muted">
                      {index + 1} <span>{new Date(`${date}T00:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', weekday: 'short' })}</span>
                    </span>
                    {today.map(item => <Link key={item.id} to={`${path}/${item.id}`} title={item.title} className="mt-1 block truncate rounded bg-civic-infoSoft px-1.5 py-1 text-xs font-semibold text-civic-info hover:underline">{item.title}</Link>)}
                  </li>
                );
              })}
            </ol>
          </>
        )}
      </Loaded>
    </Card>
  );
}

const emptyFilters = { status: '', type: '', scale: '', province: '', from: '', to: '', mine: false };

/** Beranda pembinaan atau pengawasan: ringkasan, saran/peringatan, daftar dan kalender. */
export function ActivityHomePage({ kind }) {
  const config = KINDS[kind];
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const role = currentUser?.activeRole || currentUser?.role;
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState('daftar');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(emptyFilters);
  const [page, setPage] = useState(1);
  const debounced = useDebouncedValue(search.trim(), 350);
  const provinces = useLoad(supervisionApi.provinces);
  const active = { ...filters, search: debounced };
  const query = { ...active, kind, page, limit: 10 };
  const list = useLoad(() => supervisionApi.listActivities(query), JSON.stringify(query));
  const set = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1); };
  const bind = key => ({ value: filters[key], onChange: event => set(key, event.target.value) });
  const typeKey = config.typeKey;

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title={config.title}
        subtitle={kind === 'PEMBINAAN' ? 'Rencana, undangan, materi, evaluasi, dan laporan pembinaan.' : 'Pemeriksaan mushaf di penerbit, percetakan, dan peredaran.'}
        actions={['PENTASHIH', 'KEPALA_LPMQ'].includes(role) && <>
          {kind === 'PENGAWASAN' && role === 'PENTASHIH' && <Button variant="outline" onClick={() => navigate('/internal/instrumen-pengawasan')}>Usulkan Instrumen</Button>}
          <Button icon={Plus} onClick={() => setCreating(true)}>Buat Rencana</Button>
        </>} />
      <Summary kind={kind} />
      {kind === 'PEMBINAAN' ? <Suggestions /> : <Alerts />}

      <section aria-label="Daftar kegiatan" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <SearchField value={search} placeholder="Cari judul, nomor, peserta, atau anggota tim" aria-label="Cari kegiatan"
            onChange={event => { setSearch(event.target.value); setPage(1); }} onClear={() => { setSearch(''); setPage(1); }} />
          <div role="group" aria-label="Tampilan" className="flex shrink-0 gap-2">
            {[['daftar', 'Daftar', List], ['kalender', 'Kalender', CalendarDays]].map(([key, label, icon]) => (
              <Button key={key} variant={view === key ? 'primary' : 'outline'} aria-pressed={view === key} icon={icon} onClick={() => setView(key)}>{label}</Button>
            ))}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select aria-label="Status" placeholder="Semua status" options={Object.entries(ACTIVITY_STATUS).map(([key, [label]]) => [key, label])} {...bind('status')} />
          <Select aria-label={config.typeLabel} placeholder={`Semua ${config.typeLabel.toLowerCase()}`} options={config.types} {...bind('type')} />
          <Select aria-label="Skala" placeholder="Semua skala" options={SCALES} {...bind('scale')} />
          <Select aria-label="Provinsi" placeholder="Semua provinsi" options={(provinces.data || []).map(item => [item.nama, item.nama])} {...bind('province')} />
          {view === 'daftar' && <>
            <label className="text-xs font-semibold text-ink-muted">Dari tanggal<input type="date" className={`${inputClass} mt-1`} {...bind('from')} /></label>
            <label className="text-xs font-semibold text-ink-muted">Sampai tanggal<input type="date" className={`${inputClass} mt-1`} {...bind('to')} /></label>
          </>}
          <label className="flex min-h-[44px] items-center gap-2 text-sm text-ink"><input type="checkbox" checked={filters.mine} onChange={event => set('mine', event.target.checked)} /> Hanya kegiatan saya</label>
        </div>

        {view === 'kalender' ? <Calendar kind={kind} filters={{ ...active, from: undefined, to: undefined }} /> : (
          <Loaded state={list}>
            {({ items, pagination }) => (
              <div className="space-y-3" aria-busy={list.loading}>
                <DataTable caption={`Daftar ${config.title}`} rows={items} empty="Belum ada kegiatan yang cocok." columns={[
                  ['Kegiatan', item => <><Link className={linkClass} to={`${config.path}/${item.id}`}>{item.title}</Link><span className="block text-xs text-ink-muted">{item.activity_no} · {config.types[item[typeKey]]}</span></>],
                  ['Waktu', item => formatPeriod(item), 'whitespace-nowrap'],
                  ['Wilayah', item => <>{SCALES[item.scale]}<span className="block text-xs text-ink-muted">{item.province || '-'}</span></>],
                  ['Ketua', item => item.lead_name || '-'],
                  [kind === 'PEMBINAAN' ? 'Peserta' : 'Pemeriksaan', item => (kind === 'PEMBINAAN' ? item.participant_count : item.inspection_count)],
                  ['Status', item => <Status map={ACTIVITY_STATUS} value={item.status} />],
                ]} />
                <Pager pagination={pagination} onPage={setPage} />
              </div>
            )}
          </Loaded>
        )}
      </section>
      {creating && <ActivityForm kind={kind} onClose={() => setCreating(false)} onSaved={saved => navigate(`${config.path}/${saved.id}`)} />}
    </div>
  );
}

export default ActivityHomePage;
