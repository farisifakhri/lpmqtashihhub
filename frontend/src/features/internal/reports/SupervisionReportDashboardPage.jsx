import React, { useCallback } from 'react';
import { reportApi } from '@/api/report.api';
import { SegmentedReportDashboard } from './SegmentedReportDashboard.jsx';
import { SUPERVISION_REPORTS, SUPERVISION_SUMMARY_CARDS } from './supervision-report.config.js';

export function SupervisionReportDashboardPage() {
  const loadSummary = useCallback((params) => reportApi.getSupervisionDashboardSummary(params), []);
  return (
    <SegmentedReportDashboard
      title="Dashboard Laporan Pengawasan"
      subtitle="Monitoring dan rekapitulasi kegiatan pengawasan, pemeriksaan lapangan, temuan, sanksi, dan inventaris mushaf."
      summaryHeading="Ringkasan Pengawasan"
      summaryCards={SUPERVISION_SUMMARY_CARDS}
      reports={SUPERVISION_REPORTS}
      loadSummary={loadSummary}
    />
  );
}

export default SupervisionReportDashboardPage;
