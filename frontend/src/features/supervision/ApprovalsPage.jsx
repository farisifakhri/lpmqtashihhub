import React from 'react';
import { Link } from 'react-router-dom';
import { supervisionApi } from '@/api/supervision.api';
import { Card } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { KINDS, SANCTIONS, SEVERITY, formatDay, formatPeriod } from './supervision.constants';
import { useLoad } from './useSupervision';
import { Loaded, Status } from './parts';

const Section = ({ title, items, render }) => (
  <Card title={`${title} (${items.length})`}>
    {items.length ? <ul className="divide-y divide-line">{items.map(item => <li key={item.id} className="py-3 text-sm">{render(item)}</li>)}</ul> : <p className="text-sm text-ink-muted">Tidak ada yang menunggu.</p>}
  </Card>
);
const Row = ({ to, title, children }) => <><Link to={to} className="font-semibold text-brand-fg hover:underline">{title}</Link><div className="mt-0.5 text-xs text-ink-muted">{children}</div></>;
const activityRow = item => <Row to={`${KINDS[item.kind].path}/${item.id}`} title={item.title}>{KINDS[item.kind].title} · {item.activity_no} · {formatPeriod(item)} · oleh {item.created_by.name}</Row>;

/** Kotak persetujuan Kepala LPMQ. Keputusan diambil di halaman rincian setelah isinya dibaca. */
export function ApprovalsPage() {
  const state = useLoad(supervisionApi.approvals);
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <PageHeader title="Persetujuan Pembinaan dan Pengawasan" subtitle="Buka rincian untuk membaca isi dan mengambil keputusan." />
      <Loaded state={state}>
        {({ plans, reports, sanctions, instruments }) => (
          <>
            <Section title="Rencana kegiatan" items={plans} render={activityRow} />
            <Section title="Laporan siap disahkan" items={reports} render={activityRow} />
            <Section title="Rekomendasi sanksi" items={sanctions} render={item => (
              <Row to={`/internal/temuan/${item.finding.id}`} title={`${SANCTIONS[item.form]}: ${item.finding.mushaf.publisher_name}`}>
                {item.finding.finding_no} · {item.finding.mushaf.title} · diusulkan {item.proposed_by.name}, {formatDay(item.created_at)} <Status map={SEVERITY} value={item.finding.severity} />
              </Row>
            )} />
            <Section title="Usulan instrumen" items={instruments} render={item => <Row to="/internal/instrumen-pengawasan" title={`${item.name} (versi ${item.version})`}>{item.items.length} butir · diusulkan {item.created_by.name}</Row>} />
          </>
        )}
      </Loaded>
    </div>
  );
}

export default ApprovalsPage;
