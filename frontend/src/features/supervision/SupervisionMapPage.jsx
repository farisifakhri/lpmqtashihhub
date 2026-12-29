import React from 'react';
import { Link } from 'react-router-dom';
import { Browser } from 'leaflet';
import { CircleMarker, MapContainer, Popup, TileLayer } from 'react-leaflet';
import { supervisionApi } from '@/api/supervision.api';
import { PageHeader } from '@/components/ui/PageHeader';
import { formatTime } from './supervision.constants';
import { useLoad } from './useSupervision';
import { Loaded } from './parts';

const COLORS = { temuan: '#b42318', bersih: '#0f6b3f', penerbit: '#1d4ed8' };
const LEGEND = [['temuan', 'Pemeriksaan dengan temuan terbuka'], ['bersih', 'Pemeriksaan tanpa temuan terbuka'], ['penerbit', 'Kantor penerbit']];
const style = (kind, radius) => ({ radius, pathOptions: { color: '#ffffff', weight: 2, fillColor: COLORS[kind], fillOpacity: 0.9 } });
const open = findings => findings.filter(item => item.status !== 'DITUTUP');

export function SupervisionMapPage() {
  const state = useLoad(supervisionApi.map);
  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <PageHeader title="Peta Pengawasan" subtitle="Lokasi pemeriksaan (500 terbaru yang memiliki koordinat) dan kantor penerbit. Sebagian titik penerbit adalah perkiraan; pastikan alamatnya sebelum berkunjung." breadcrumbs={[{ label: 'Pengawasan', path: '/internal/pengawasan' }, { label: 'Peta' }]} />
      <Loaded state={state}>
        {({ inspections, publishers }) => (
          <>
            <ul className="flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink">
              {LEGEND.map(([kind, label]) => <li key={kind} className="flex items-center gap-2"><span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ backgroundColor: COLORS[kind] }} />{label}</li>)}
            </ul>
            <p className="text-sm text-ink-muted">{inspections.length} pemeriksaan dan {publishers.length} penerbit ditampilkan.</p>
            <div className="relative isolate z-0 h-[60vh] min-h-80 overflow-hidden rounded-xl border border-line">
              <MapContainer center={[-2.5, 118]} zoom={5} minZoom={3} dragging={!Browser.mobile} className="h-full w-full" aria-label="Peta pengawasan mushaf">
                <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                {publishers.map(item => <CircleMarker key={item.id} center={[item.latitude, item.longitude]} {...style('penerbit', 6)}><Popup><strong>{item.legal_name}</strong><br />{item.finding_count} temuan</Popup></CircleMarker>)}
                {inspections.map(item => (
                  <CircleMarker key={item.id} center={[item.latitude, item.longitude]} {...style(open(item.findings).length ? 'temuan' : 'bersih', 8)}>
                    <Popup>
                      <strong>{item.mushaf.title}</strong><br />{item.mushaf.publisher_name}<br />{item.place}, {formatTime(item.inspected_at)}<br />
                      <Link to={`/internal/pengawasan/${item.activity_id}`}>Buka kegiatan</Link>
                      {item.findings.map(finding => <React.Fragment key={finding.id}><br /><Link to={`/internal/temuan/${finding.id}`}>{finding.finding_no}</Link></React.Fragment>)}
                    </Popup>
                  </CircleMarker>
                ))}
              </MapContainer>
            </div>
          </>
        )}
      </Loaded>
    </div>
  );
}

export default SupervisionMapPage;
