import React from 'react';
import { EmptyState } from '@/components/ui/EmptyState';
import { formatReportValue } from './report-dashboard.utils.js';

const toneForStatus = (value) => {
  if (['DISETUJUI', 'PASSED', 'VERIFIED', 'COMPLETED', 'ISSUED', 'RECEIVED', 'SELESAI', 'BERLAKU', 'HADIR', 'DITUTUP'].includes(value)) {
    return 'border-civic-successLine bg-civic-successSoft text-civic-success';
  }
  if (['DITOLAK', 'REJECTED', 'CANCELLED', 'REVOKED', 'EXPIRED', 'KRITIS', 'DIBATALKAN', 'TIDAK_HADIR', 'DITARIK', 'PENARIKAN_LARANGAN_EDAR', 'PENCABUTAN_IZIN'].includes(value)) {
    return 'border-civic-dangerLine bg-civic-dangerSoft text-civic-danger';
  }
  if (['PERLU_PERBAIKAN', 'REVISION_REQUIRED', 'OVERDUE', 'IN_PROGRESS', 'PENDING', 'DIAJUKAN', 'MENUNGGU_LAPORAN', 'MENUNGGU_PENERBIT', 'MAYOR', 'BERHALANGAN', 'USULAN', 'MENUNGGU', 'BARU'].includes(value)) {
    return 'border-civic-warningLine bg-civic-warningSoft text-civic-warning';
  }
  return 'border-line bg-surface-subtle text-ink';
};

function CellValue({ value, type }) {
  if (type === 'pegon' && value) return <span dir="rtl" lang="ar" className="block text-right text-base">{value}</span>;
  if (type !== 'status') return formatReportValue(value, type);
  return (
    <span className={`inline-flex rounded-md border px-2 py-1 text-xs font-semibold ${toneForStatus(value)}`}>
      {formatReportValue(value, type)}
    </span>
  );
}

export function ReportDataTable({ columns, items, loading, rowOffset = 0 }) {
  if (!loading && items.length === 0) {
    return (
      <EmptyState
        title="Belum ada data"
        description="Tidak ada data yang sesuai dengan periode dan filter saat ini."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line bg-white">
      <table className="min-w-full divide-y divide-line text-left text-sm">
        <thead className="bg-surface-subtle text-xs uppercase tracking-wide text-ink-muted">
          <tr>
            <th scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">No.</th>
            {columns.map((column) => (
              <th key={column.key} scope="col" className="whitespace-nowrap px-4 py-3 font-semibold">
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {loading && items.length === 0 ? (
            <tr>
              <td colSpan={columns.length + 1} className="px-4 py-10 text-center text-ink-muted" role="status">
                Memuat data laporan…
              </td>
            </tr>
          ) : items.map((item, index) => (
            <tr key={item.id || `${rowOffset + index}`} className="align-top hover:bg-canvas/70">
              <td className="whitespace-nowrap px-4 py-3 text-ink-muted">{rowOffset + index + 1}</td>
              {columns.map((column) => (
                <td key={column.key} className="max-w-[22rem] px-4 py-3 text-ink">
                  <CellValue value={item[column.key]} type={column.type} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {loading && items.length > 0 && (
        <div className="border-t border-line px-4 py-2 text-xs text-ink-muted" role="status">
          Memperbarui hasil…
        </div>
      )}
    </div>
  );
}

export default ReportDataTable;
