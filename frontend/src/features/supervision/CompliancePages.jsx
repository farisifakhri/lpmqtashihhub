import React, { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supervisionApi } from '@/api/supervision.api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { ACTIVITY_STATUS, ATTENDANCE, COACHING_TYPES, FINDING_STATUS, SANCTIONS, SEVERITY, formatDay, formatPeriod } from './supervision.constants';
import { useLoad } from './useSupervision';
import { DataTable, Facts, Loaded, Pager, Select, Stat, Status } from './parts';

const linkClass = 'font-semibold text-brand-fg hover:underline';

/** Daftar dengan pencarian dan halaman; `children` menerima items. */
function SearchableList({ placeholder, load, filter, children }) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [extra, setExtra] = useState('');
  const query = { search: useDebouncedValue(search.trim(), 350), page, limit: 10, ...(filter && { [filter.name]: extra }) };
  const state = useLoad(() => load(query), JSON.stringify(query));
  const change = value => { setSearch(value); setPage(1); };
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <div className={filter ? 'sm:col-span-2' : 'sm:col-span-3'}>
          <SearchField value={search} placeholder={placeholder} aria-label={placeholder} onChange={event => change(event.target.value)} onClear={() => change('')} />
        </div>
        {filter && <Select aria-label={filter.label} placeholder={filter.placeholder} options={filter.options} value={extra} onChange={event => { setExtra(event.target.value); setPage(1); }} />}
      </div>
      <Loaded state={state}>
        {({ items, pagination }) => <div className="space-y-3" aria-busy={state.loading}>{children(items)}<Pager pagination={pagination} onPage={setPage} /></div>}
      </Loaded>
    </>
  );
}

export function CompliancePage() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Kepatuhan Penerbit" subtitle="Ringkasan STT, temuan terbukti, sanksi, dan pembinaan setiap penerbit." />
      <SearchableList placeholder="Cari nama penerbit" load={supervisionApi.listCompliance}>
        {items => (
          <DataTable caption="Kepatuhan penerbit" rows={items} empty="Tidak ada penerbit yang cocok." columns={[
            ['Penerbit', item => <Link to={`/internal/kepatuhan-penerbit/${item.id}`} className={linkClass}>{item.legal_name}</Link>],
            ['STT berlaku', item => item.stt_active],
            ['Temuan terbukti', item => <>{item.findings}{item.findings_open > 0 && <span className="block text-xs text-ink-muted">{item.findings_open} belum ditutup</span>}</>],
            ['Kritis', item => (item.critical ? <Badge variant="danger">{item.critical}</Badge> : 0)],
            ['Tidak menanggapi', item => item.no_response],
            ['Sanksi', item => item.sanctions],
            ['Pembinaan diikuti', item => item.coachings],
          ]} />
        )}
      </SearchableList>
    </div>
  );
}

const coachingColumns = [
  ['Kegiatan', item => <><Link to={`/internal/pembinaan/${item.activity.id}`} className={linkClass}>{item.activity.title}</Link><span className="block text-xs text-ink-muted">{item.activity.activity_no}</span></>],
  ['Jenis', item => COACHING_TYPES[item.activity.coaching_type] || '-'],
  ['Tanggal', item => formatPeriod(item.activity)],
  ['Kehadiran', item => <Status map={ATTENDANCE} value={item.attendance} />],
  ['Nilai awal / akhir', item => `${item.pre_score ?? '-'} / ${item.post_score ?? '-'}`],
  ['Status kegiatan', item => <Status map={ACTIVITY_STATUS} value={item.activity.status} />],
];

function PublisherCoachings({ publisherId }) {
  const [page, setPage] = useState(1);
  const state = useLoad(() => supervisionApi.coachingHistory({ publisher_id: publisherId, page, limit: 10 }), `${publisherId}-${page}`);
  return (
    <Loaded state={state}>
      {({ items, pagination }) => <div className="space-y-3"><DataTable caption="Riwayat pembinaan" rows={items} empty="Belum pernah mengikuti pembinaan." columns={coachingColumns} /><Pager pagination={pagination} onPage={setPage} /></div>}
    </Loaded>
  );
}

export function ComplianceDetailPage() {
  const { id } = useParams();
  const state = useLoad(() => supervisionApi.getCompliance(id), id);
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <Loaded state={state}>
        {({ publisher, summary, stt, findings }) => (
          <>
            <PageHeader title={publisher.legal_name} subtitle="Profil kepatuhan penerbit" />
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <Stat label="STT berlaku" value={summary.stt_active} />
              <Stat label="STT berakhir atau dicabut" value={summary.stt_inactive} />
              <Stat label="Temuan terbukti" value={summary.findings} />
              <Stat label="Temuan belum ditutup" value={summary.findings_open} danger />
              <Stat label="Temuan kritis" value={summary.critical} danger />
              <Stat label="Tidak menanggapi tenggat" value={summary.no_response} danger />
              <Stat label="Sanksi disetujui" value={summary.sanctions} danger />
              <Stat label="Aduan masyarakat" value={summary.complaints} />
            </div>
            <Card><Facts items={[['Bentuk usaha', publisher.entity_type], ['Status akun', publisher.verification_status === 'VERIFIED' ? 'Terverifikasi' : 'Belum terverifikasi'], ['Alamat', publisher.address, true]]} /></Card>
            <Card title="Temuan" subtitle="Hanya temuan yang sudah diverifikasi.">
              <DataTable caption="Temuan penerbit" rows={findings} empty="Tidak ada temuan terbukti." columns={[
                ['Temuan', item => <><Link to={`/internal/temuan/${item.id}`} className={linkClass}>{item.finding_no}</Link><span className="block text-xs text-ink-muted">{item.error_type}</span></>],
                ['Mushaf', item => item.mushaf.title],
                ['Tingkat', item => <Status map={SEVERITY} value={item.severity} />],
                ['Sanksi', item => item.sanctions.map(sanction => SANCTIONS[sanction.form]).join(', ') || '-'],
                ['Status', item => <><Status map={FINDING_STATUS} value={item.status} />{item.no_response && <Badge variant="danger" className="mt-1">Tidak menanggapi</Badge>}</>],
              ]} />
            </Card>
            <Card title="Riwayat Binaan"><PublisherCoachings publisherId={id} /></Card>
            <Card title="Surat Tanda Tashih">
              <DataTable caption="STT penerbit" rows={stt} empty="Belum memiliki STT." columns={[
                ['Nomor STT', item => item.document_no],
                ['Naskah', item => item.title],
                ['Berlaku sampai', item => formatDay(item.valid_until)],
                ['Status', item => <Badge variant={item.is_valid ? 'success' : 'danger'}>{item.is_valid ? 'Berlaku' : item.status === 'REVOKED' ? 'Dicabut' : 'Berakhir'}</Badge>],
              ]} />
            </Card>
          </>
        )}
      </Loaded>
    </div>
  );
}

export function CoachingHistoryPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Riwayat Binaan" subtitle="Seluruh pembinaan yang diikuti setiap penerbit dan pentashih." />
      <SearchableList placeholder="Cari nama penerbit atau pentashih" load={supervisionApi.coachingHistory}
        filter={{ name: 'participant', label: 'Jenis peserta', placeholder: 'Semua peserta', options: { PENERBIT: 'Penerbit', PENTASHIH: 'Pentashih' } }}>
        {items => (
          <DataTable caption="Riwayat binaan" rows={items} empty="Belum ada riwayat pembinaan yang cocok." columns={[
            ['Peserta', item => <>{item.publisher_id ? <Link to={`/internal/kepatuhan-penerbit/${item.publisher_id}`} className={linkClass}>{item.name}</Link> : item.name}<span className="block text-xs text-ink-muted">{item.publisher_id ? 'Penerbit' : 'Pentashih'}</span></>],
            ...coachingColumns,
          ]} />
        )}
      </SearchableList>
    </div>
  );
}
