import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { supervisionApi } from '@/api/supervision.api';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';
import { PageHeader } from '@/components/ui/PageHeader';
import { SearchField } from '@/components/ui/SearchField';
import { Badge } from '@/components/ui/Badge';
import { formatVerse } from '@/lib/surah';
import { FINDING_STATUS, SEVERITY, formatDay } from './supervision.constants';
import { useLoad } from './useSupervision';
import { DataTable, Loaded, Pager, Select, Status } from './parts';

const labels = map => Object.entries(map).map(([key, [label]]) => [key, label]);
const publisherNameOf = item => item.publisher?.legal_name || item.mushaf?.publisher_name || '-';
const provinceOf = ({ inspection, complaints = [] }) => (inspection || !complaints.length ? inspection?.province || '-' : (
  <>{[...new Set(complaints.map(({ complaint }) => complaint.province_name))].join(', ')}<span className="block text-xs text-ink-muted">Domisili pelapor</span></>
));

export function FindingsPage() {
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', severity: '', province: '', mine: false });
  const [page, setPage] = useState(1);
  const query = { ...filters, search: useDebouncedValue(search.trim(), 350), page, limit: 10 };
  const state = useLoad(() => supervisionApi.listFindings(query), JSON.stringify(query));
  const provinces = useLoad(supervisionApi.provinces);
  const set = (key, value) => { setFilters(current => ({ ...current, [key]: value })); setPage(1); };
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Temuan Pengawasan" subtitle="Temuan dari pemeriksaan lapangan dan aduan masyarakat, sampai ditutup." />
      <SearchField value={search} placeholder="Cari nomor, jenis temuan, judul mushaf, atau penerbit" aria-label="Cari temuan"
        onChange={event => { setSearch(event.target.value); setPage(1); }} onClear={() => { setSearch(''); setPage(1); }} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select aria-label="Status" placeholder="Semua status" options={labels(FINDING_STATUS)} value={filters.status} onChange={event => set('status', event.target.value)} />
        <Select aria-label="Tingkat" placeholder="Semua tingkat" options={labels(SEVERITY)} value={filters.severity} onChange={event => set('severity', event.target.value)} />
        <Select aria-label="Provinsi" placeholder="Semua provinsi" options={(provinces.data || []).map(item => [item.nama, item.nama])} value={filters.province} onChange={event => set('province', event.target.value)} />
        <label className="flex min-h-[44px] items-center gap-2 text-sm text-ink"><input type="checkbox" checked={filters.mine} onChange={event => set('mine', event.target.checked)} /> Hanya yang melibatkan saya</label>
      </div>
      {filters.province && <p className="text-xs text-ink-muted">Provinsi mengikuti lokasi pemeriksaan. Untuk temuan dari aduan, provinsi mengikuti domisili pelapor.</p>}
      <Loaded state={state}>
        {({ items, pagination }) => (
          <div className="space-y-3" aria-busy={state.loading}>
            <DataTable caption="Daftar temuan" rows={items} empty="Belum ada temuan yang cocok." columns={[
              ['Temuan', item => <><Link to={`/internal/temuan/${item.id}`} className="font-semibold text-brand-fg hover:underline">{item.finding_no}</Link><span className="block text-xs text-ink-muted">{[item.error_type, formatVerse(item.surah, item.ayah)].filter(Boolean).join(', ')}</span></>],
              ['Nama Penerbit', item => (item.publisher?.id
                ? <Link to={`/internal/kepatuhan-penerbit/${item.publisher.id}`} className="font-medium text-ink hover:text-brand-fg hover:underline">{publisherNameOf(item)}</Link>
                : <span className="text-ink">{publisherNameOf(item)}</span>)],
              ['Mushaf', item => item.mushaf?.title || '-'],
              ['Provinsi', provinceOf],
              ['Tingkat', item => <Status map={SEVERITY} value={item.severity} />],
              ['Tenggat', item => <>{formatDay(item.due_on)}{item.no_response && <Badge variant="danger" className="mt-1">Tidak menanggapi</Badge>}</>],
              ['Status', item => <Status map={FINDING_STATUS} value={item.status} />],
            ]} />
            <Pager pagination={pagination} onPage={setPage} />
          </div>
        )}
      </Loaded>
    </div>
  );
}

export default FindingsPage;
