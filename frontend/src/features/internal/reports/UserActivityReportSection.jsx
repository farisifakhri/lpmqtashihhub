import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Search, Users, CheckCircle2, Activity, Ban, CircleDashed, FileSpreadsheet, FileText } from 'lucide-react';
import { reportApi } from '@/api/report.api';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { ErrorState } from '@/components/ui/ErrorState';
import { Modal } from '@/components/ui/Modal';
import { Button } from '@/components/ui/Button';
import { showToast } from '@/components/ui/toast';
import { QueuePagination } from '@/components/common/QueueOverview';
import { formatReportValue } from './report-dashboard.utils.js';

const USER_STATUS_LABELS = { INACTIVE: 'Nonaktif', SUSPENDED: 'Ditangguhkan' };

const ACTIVITY_TYPES = [
  ['AUDIT_ACTION', 'Tindakan audit'],
  ['VERIFICATION', 'Verifikasi naskah'],
  ['VERIFICATION_DOCUMENT', 'Dokumen verifikasi'],
  ['PHYSICAL_INTAKE', 'Penerimaan master fisik'],
  ['PHYSICAL_HANDOVER', 'Serah terima fisik'],
  ['DISTRIBUTOR_COMPARISON', 'Perbandingan distributor'],
  ['PENTASHIH_ASSIGNMENT', 'Penugasan pentashihan'],
  ['DOCUMENTATION', 'Dokumentasi'],
  ['PARAF', 'Paraf'],
  ['DOCUMENT_SIGNATURE', 'Tanda tangan dokumen'],
  ['Kepala_LPMQ_APPROVAL', 'Persetujuan Kepala LPMQ'],
];

const STATUS_OPTIONS = [
  ['COMPLETED', 'Selesai'],
  ['IN_PROGRESS', 'Sedang diproses'],
  ['NOT_COMPLETED', 'Belum selesai'],
  ['CANCELLED', 'Dicabut/Dibatalkan'],
];

const EMPTY_PAGINATION = { total: 0, page: 1, limit: 20, totalPages: 0 };

const statusLabel = (value) => {
  if (!value) return '-';
  return STATUS_OPTIONS.find(([code]) => code === value)?.[1]
    || value.replaceAll('_', ' ').toLowerCase().replace(/^\w/, (char) => char.toUpperCase());
};

export function UserActivityReportSection({ dateQuery }) {
  const [roles, setRoles] = useState([]);
  const [role, setRole] = useState('');
  const [users, setUsers] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [debouncedUserSearch, setDebouncedUserSearch] = useState('');
  const [selectedUserId, setSelectedUserId] = useState('');
  const [activityType, setActivityType] = useState('');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState('');
  const [items, setItems] = useState([]);
  const [pagination, setPagination] = useState(EMPTY_PAGINATION);
  const [tableLoading, setTableLoading] = useState(false);
  const [tableError, setTableError] = useState('');
  const [reload, setReload] = useState(0);
  const [exportingFormat, setExportingFormat] = useState('');
  const [selectedActivity, setSelectedActivity] = useState(null);
  const userSearchRequest = useRef(0);
  const summaryRequest = useRef(0);
  const tableRequest = useRef(0);

  useEffect(() => {
    reportApi.getUserActivityRoles()
      .then((response) => setRoles(response?.data || []))
      .catch(() => setRoles([]));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      const next = search.trim();
      setDebouncedSearch((prev) => {
        if (prev === next) return prev;
        setPage(1);
        return next;
      });
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedUserSearch(userSearch.trim()), 300);
    return () => clearTimeout(timer);
  }, [userSearch]);

  useEffect(() => {
    setSelectedUserId('');
    setPage(1);
    if (!role) {
      setUsers([]);
      return undefined;
    }
    setUserSearch('');
    setDebouncedUserSearch('');
  }, [role]);

  useEffect(() => {
    if (!role) return undefined;
    const req = ++userSearchRequest.current;
    reportApi.getUserActivityUsers({ role, search: debouncedUserSearch, limit: 100 })
      .then((response) => {
        if (req === userSearchRequest.current) setUsers(response?.data?.items || []);
      })
      .catch(() => {
        if (req === userSearchRequest.current) setUsers([]);
      });
    return () => { userSearchRequest.current += 1; };
  }, [role, debouncedUserSearch]);

  const params = useMemo(() => ({
    ...(role ? { role } : {}),
    ...(selectedUserId ? { user_id: selectedUserId } : {}),
    ...(dateQuery || {}),
    ...(activityType ? { activity_type: activityType } : {}),
    ...(status ? { status } : {}),
    ...(debouncedSearch ? { search: debouncedSearch } : {}),
  }), [role, selectedUserId, dateQuery, activityType, status, debouncedSearch]);

  useEffect(() => {
    if (!role) {
      setSummary(null);
      setItems([]);
      setPagination(EMPTY_PAGINATION);
      setSummaryError('');
      setTableError('');
      return undefined;
    }
    const summaryId = ++summaryRequest.current;
    const tableId = ++tableRequest.current;
    setSummaryLoading(true);
    setTableLoading(true);
    setSummaryError('');
    setTableError('');

    reportApi.getUserActivitySummary(params)
      .then((response) => {
        if (summaryId === summaryRequest.current) setSummary(response?.data || null);
      })
      .catch((error) => {
        if (summaryId === summaryRequest.current) setSummaryError(error.message || 'Ringkasan aktivitas gagal dimuat.');
      })
      .finally(() => {
        if (summaryId === summaryRequest.current) setSummaryLoading(false);
      });

    reportApi.getUserActivityDetails({ ...params, page, limit })
      .then((response) => {
        if (tableId === tableRequest.current) {
          setItems(response?.data?.items || []);
          setPagination(response?.data?.pagination || EMPTY_PAGINATION);
        }
      })
      .catch((error) => {
        if (tableId === tableRequest.current) setTableError(error.message || 'Riwayat aktivitas gagal dimuat.');
      })
      .finally(() => {
        if (tableId === tableRequest.current) setTableLoading(false);
      });
  }, [role, selectedUserId, dateQuery?.from, dateQuery?.to, activityType, status, debouncedSearch, page, limit, reload]);

  const resetFilters = () => {
    setRole('');
    setUsers([]);
    setUserSearch('');
    setSelectedUserId('');
    setActivityType('');
    setStatus('');
    setSearch('');
    setDebouncedSearch('');
    setPage(1);
  };

  const exportReport = async (format) => {
    if (!role || exportingFormat) return;
    setExportingFormat(format);
    try {
      const blob = await reportApi.downloadUserActivityReport(format, params);
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      const date = new Date().toISOString().slice(0, 10);
      anchor.href = objectUrl;
      anchor.download = `laporan-aktivitas-pengguna-${date}.${format}`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
      showToast(`Laporan aktivitas pengguna berhasil diekspor ke ${format.toUpperCase()}.`, 'success');
    } catch (error) {
      showToast(error.message || 'Laporan aktivitas pengguna gagal diekspor.', 'error');
    } finally {
      setExportingFormat('');
    }
  };

  const cards = [
    { key: 'total', label: 'Total Aktivitas', icon: Users },
    { key: 'completed', label: 'Selesai', icon: CheckCircle2 },
    { key: 'in_progress', label: 'Sedang Diproses', icon: Activity },
    { key: 'not_completed', label: 'Belum Selesai', icon: CircleDashed },
    { key: 'cancelled', label: 'Dicabut/Dibatalkan', icon: Ban },
  ];

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div>
            <label htmlFor="activity-role" className="mb-1 block text-xs font-semibold text-ink">Role</label>
            <select id="activity-role" value={role} onChange={(event) => { setRole(event.target.value); setSelectedUserId(''); setPage(1); }} className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm">
              <option value="">Pilih role</option>
              {roles.map((item) => <option key={item.code} value={item.code}>{item.name}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-user-search" className="mb-1 block text-xs font-semibold text-ink">Cari pengguna</label>
            <div className="relative">
              <Search className="absolute left-3 top-3 h-4 w-4 text-ink-muted" />
              <input id="activity-user-search" type="search" value={userSearch} onChange={(event) => setUserSearch(event.target.value)} disabled={!role} placeholder="Nama, email, atau NIP" className="min-h-11 w-full rounded-lg border border-line-strong bg-white pl-9 pr-3 text-sm disabled:bg-surface-subtle" />
            </div>
          </div>
          <div>
            <label htmlFor="activity-user" className="mb-1 block text-xs font-semibold text-ink">Pengguna</label>
            <select id="activity-user" value={selectedUserId} onChange={(event) => { setSelectedUserId(event.target.value); setPage(1); }} disabled={!role} className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm disabled:bg-surface-subtle">
              <option value="">Semua pengguna pada role</option>
              {users.map((item) => <option key={item.id} value={item.id}>{item.name}{item.status !== 'ACTIVE' ? ` (${USER_STATUS_LABELS[item.status] || item.status})` : ''}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-search" className="mb-1 block text-xs font-semibold text-ink">Cari riwayat</label>
            <input id="activity-search" type="search" value={search} onChange={(event) => setSearch(event.target.value)} disabled={!role} placeholder="Nama aktivitas atau nomor" className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm disabled:bg-surface-subtle" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="activity-type" className="mb-1 block text-xs font-semibold text-ink">Jenis aktivitas</label>
            <select id="activity-type" value={activityType} onChange={(event) => { setActivityType(event.target.value); setPage(1); }} disabled={!role} className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm">
              <option value="">Semua jenis</option>
              {ACTIVITY_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-status" className="mb-1 block text-xs font-semibold text-ink">Status</label>
            <select id="activity-status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }} disabled={!role} className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm">
              <option value="">Semua status</option>
              {STATUS_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div>
            <label htmlFor="activity-limit" className="mb-1 block text-xs font-semibold text-ink">Baris per halaman</label>
            <select id="activity-limit" value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }} className="min-h-11 w-full rounded-lg border border-line-strong bg-white px-3 text-sm">
              {[10, 20, 50, 100].map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </div>
        </div>
        {role && (
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={resetFilters} className="min-h-9 self-start text-xs font-semibold text-brand-800">Reset filter aktivitas</button>
            <div className="ml-auto flex gap-2" role="group" aria-label="Ekspor aktivitas pengguna">
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={FileSpreadsheet}
                disabled={Boolean(exportingFormat)}
                onClick={() => exportReport('xlsx')}
              >
                {exportingFormat === 'xlsx' ? 'Menyiapkan Excel…' : 'Ekspor Excel'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                icon={FileText}
                disabled={Boolean(exportingFormat)}
                onClick={() => exportReport('pdf')}
              >
                {exportingFormat === 'pdf' ? 'Menyiapkan PDF…' : 'Ekspor PDF'}
              </Button>
            </div>
          </div>
        )}
      </Card>

      {!role ? (
        <EmptyState title="Pilih role" description="Pilih salah satu dari delapan role untuk menampilkan pengguna dan aktivitas." />
      ) : summaryError ? (
        <ErrorState title="Ringkasan belum tersedia" message={summaryError} savedStatus={null} onRetry={() => setReload((current) => current + 1)} />
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-busy={summaryLoading}>
          {cards.map(({ key, label, icon: Icon }) => (
            <Card key={key} className="p-4">
              <div className="flex items-start gap-3">
                <span className="rounded-lg bg-brand-50 p-2 text-brand-700"><Icon className="h-4 w-4" /></span>
                <div>
                  <p className="text-xs font-medium text-ink-muted">{label}</p>
                  <p className="mt-1 text-2xl font-bold text-ink">{summaryLoading ? '…' : formatReportValue(summary?.[key], 'number')}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {role && (
        <Card className="space-y-4">
          <div>
            <h3 className="text-lg font-bold text-ink">Riwayat Aktivitas</h3>
            <p className="text-xs text-ink-muted">Hanya aktivitas dan bukti yang tercatat pada database; penugasan tidak otomatis dianggap selesai.</p>
          </div>
          {tableError ? (
            <ErrorState title="Riwayat belum tersedia" message={tableError} savedStatus={null} onRetry={() => setReload((current) => current + 1)} />
          ) : (
            <>
              <div className="overflow-x-auto rounded-xl border border-line">
                <table className="min-w-full divide-y divide-line text-left text-sm">
                  <thead className="bg-surface-subtle text-xs uppercase tracking-wide text-ink-muted">
                    <tr>
                      <th className="px-4 py-3">No.</th>
                      <th className="px-4 py-3">Tanggal</th>
                      <th className="px-4 py-3">Jenis Aktivitas</th>
                      <th className="px-4 py-3">Nomor Referensi</th>
                      <th className="px-4 py-3">Peran</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Hasil</th>
                      <th className="px-4 py-3">Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {tableLoading && items.length === 0 ? (
                      <tr><td colSpan={8} className="px-4 py-10 text-center text-ink-muted">Memuat riwayat aktivitas…</td></tr>
                    ) : items.length === 0 ? (
                      <tr><td colSpan={8}><EmptyState title="Tidak ada aktivitas" description="Tidak ada riwayat yang sesuai dengan filter saat ini." /></td></tr>
                    ) : items.map((item, index) => (
                      <tr key={item.activity_id} className="align-top">
                        <td className="px-4 py-3 text-ink-muted">{(page - 1) * limit + index + 1}</td>
                        <td className="whitespace-nowrap px-4 py-3">{formatReportValue(item.action_at || item.assigned_at, 'date')}</td>
                        <td className="px-4 py-3 font-medium text-ink">{item.activity_title}</td>
                        <td className="px-4 py-3">{item.reference_number || '-'}</td>
                        <td className="px-4 py-3">{item.role ? roleLabel(item.role) : '-'}</td>
                        <td className="px-4 py-3">{statusLabel(item.normalized_status)}</td>
                        <td className="px-4 py-3">{item.result === null || item.result === undefined ? '-' : String(item.result)}</td>
                        <td className="px-4 py-3"><button type="button" onClick={() => setSelectedActivity(item)} className="text-xs font-semibold text-brand-800 underline">Lihat detail</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <QueuePagination pagination={pagination} loading={tableLoading} onPageChange={setPage} label="Navigasi riwayat aktivitas pengguna" />
            </>
          )}
        </Card>
      )}

      <Modal isOpen={Boolean(selectedActivity)} onClose={() => setSelectedActivity(null)} title="Detail Aktivitas" description={selectedActivity?.activity_title || ''} size="lg">
        {selectedActivity && (
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            {[
              ['Pengguna', selectedActivity.user_name],
              ['Role', selectedActivity.role ? roleLabel(selectedActivity.role) : null],
              ['Nomor referensi', selectedActivity.reference_number],
              ['Ditugaskan oleh', selectedActivity.assigned_by],
              ['Ditugaskan kepada', selectedActivity.assigned_to],
              ['Pelaksana aktual', selectedActivity.performed_by],
              ['Pengubah status', selectedActivity.status_changed_by],
              ['Penyelesai', selectedActivity.completed_by],
              ['Tanggal penugasan', selectedActivity.assigned_at],
              ['Tanggal mulai', selectedActivity.started_at],
              ['Tanggal tindakan', selectedActivity.action_at],
              ['Tanggal selesai', selectedActivity.completed_at],
              ['Status', statusLabel(selectedActivity.normalized_status)],
              ['Hasil', selectedActivity.result],
              ['Catatan', selectedActivity.notes],
              ['Sumber tabel', selectedActivity.source_table],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border border-line p-3">
                <dt className="text-xs font-semibold text-ink-muted">{label}</dt>
                <dd className="mt-1 break-words text-ink">{['Tanggal penugasan', 'Tanggal mulai', 'Tanggal tindakan', 'Tanggal selesai'].includes(label) && value ? formatReportValue(value, 'date') : value || '-'}</dd>
              </div>
            ))}
          </dl>
        )}
      </Modal>
    </div>
  );
}

const roleLabel = (code) => ({
  SUPERADMIN: 'Super Admin',
  ADMIN_INTERNAL: 'Helper Admin',
  VERIFIKATOR: 'Verifikator Naskah',
  DISTRIBUTOR: 'Distributor Sidang',
  PENTASHIH: 'Pentashih',
  DOKUMENTATOR: 'Dokumentator',
  KEPALA_LPMQ: 'Kepala LPMQ',
  PEMARAF: 'Pemaraf',
}[code] || code);

export default UserActivityReportSection;
