import React, { useCallback } from 'react';
import { reportApi } from '@/api/report.api';
import { SegmentedReportDashboard } from './SegmentedReportDashboard.jsx';
import { COACHING_REPORTS, COACHING_SUMMARY_CARDS } from './supervision-report.config.js';

export function CoachingReportDashboardPage() {
  const loadSummary = useCallback((params) => reportApi.getCoachingDashboardSummary(params), []);
  return (
    <SegmentedReportDashboard
      title="Dashboard Laporan Pembinaan"
      subtitle="Monitoring dan rekapitulasi kegiatan pembinaan, kehadiran serta evaluasi peserta, dan bank materi."
      summaryHeading="Ringkasan Pembinaan"
      summaryCards={COACHING_SUMMARY_CARDS}
      reports={COACHING_REPORTS}
      loadSummary={loadSummary}
    />
  );
}

export default CoachingReportDashboardPage;
