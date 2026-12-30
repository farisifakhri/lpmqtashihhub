import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { reportApi } from '@/api/report.api';
import { CoachingReportDashboardPage } from './CoachingReportDashboardPage';
import { SupervisionReportDashboardPage } from './SupervisionReportDashboardPage';

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(reportApi, 'getCoachingDashboardSummary').mockResolvedValue({
    data: {
      generated_at: '2026-12-30T09:00:00.000Z',
      summary: {
        total_activities: 5,
        active_activities: 2,
        completed_activities: 3,
        total_participants: 24,
        attended_participants: 20,
        avg_pre_score: 68.5,
        avg_post_score: 88.2,
        active_materials: 4,
      },
    },
  });
  vi.spyOn(reportApi, 'getSupervisionDashboardSummary').mockResolvedValue({
    data: {
      generated_at: '2026-12-30T09:00:00.000Z',
      summary: {
        total_activities: 6,
        completed_activities: 4,
        total_inspections: 18,
        mushaf_inventoried: 12,
        total_findings: 9,
        open_findings: 3,
        critical_findings: 2,
        no_response_findings: 1,
        proposed_sanctions: 3,
        approved_sanctions: 1,
      },
    },
  });
  vi.spyOn(reportApi, 'getDashboardReport').mockImplementation(async (reportId) => {
    if (reportId === 'coaching-activities') {
      return {
        data: {
          items: [{
            id: 'pb-1',
            activity_no: 'PB-0001/LPMQ/XII/2026',
            title: 'Pembinaan Penerbit Jabodetabek',
            coaching_type: 'PELAKU_USAHA',
            method: 'LURING',
            scale: 'REGIONAL',
            province: 'DKI Jakarta',
            starts_on: '2026-12-10T00:00:00.000Z',
            ends_on: '2026-12-11T00:00:00.000Z',
            lead_name: 'Ust. Ahmad',
            participant_count: 10,
            attended_count: 9,
            status: 'SELESAI',
          }],
          pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
        },
      };
    }
    if (reportId === 'coaching-participants') {
      return {
        data: {
          items: [{
            id: 'part-1',
            activity_no: 'PB-0001/LPMQ/XII/2026',
            activity_title: 'Pembinaan Penerbit Jabodetabek',
            participant_name: 'PT Pustaka Quran',
            participant_kind: 'Penerbit',
            starts_on: '2026-12-10T00:00:00.000Z',
            attendance: 'HADIR',
            pre_score: 70,
            post_score: 90,
            score_delta: 20,
          }],
          pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
        },
      };
    }
    if (reportId === 'supervision-findings') {
      return {
        data: {
          items: [{
            id: 'tm-1',
            finding_no: 'TM-0002/LPMQ/XII/2026',
            publisher_name: 'CV Cahaya Quran',
            mushaf_title: 'Mushaf Standar Indonesia',
            error_type: 'Desain berubah tanpa tashih baru',
            severity: 'KRITIS',
            province: 'Jawa Barat',
            created_at: '2026-12-15T00:00:00.000Z',
            due_on: '2026-12-25T00:00:00.000Z',
            no_response_label: 'Tidak menanggapi',
            status: 'MENUNGGU_PENERBIT',
          }],
          pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
        },
      };
    }
    return {
      data: {
        items: [{
          id: 'pw-1',
          activity_no: 'PW-0001/LPMQ/XII/2026',
          title: 'Pengawasan Peredaran Jawa Barat',
          object_type: 'PEREDARAN',
          scale: 'WILAYAH',
          province: 'Jawa Barat',
          starts_on: '2026-12-12T00:00:00.000Z',
          ends_on: '2026-12-13T00:00:00.000Z',
          lead_name: 'Ust. Budi',
          inspection_count: 5,
          status: 'BERLANGSUNG',
        }],
        pagination: { total: 1, page: 1, limit: 20, totalPages: 1 },
      },
    };
  });
  vi.spyOn(reportApi, 'downloadDashboardReport').mockResolvedValue(
    new Blob(['excel'], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  );
  vi.stubGlobal('URL', {
    ...URL,
    createObjectURL: vi.fn(() => 'blob:mock'),
    revokeObjectURL: vi.fn(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CoachingReportDashboardPage', () => {
  it('menampilkan ringkasan pembinaan, beralih antar-tab laporan, dan mengekspor Excel', async () => {
    render(
      <MemoryRouter>
        <CoachingReportDashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Dashboard Laporan Pembinaan' })).toBeInTheDocument();
    expect(await screen.findByText('Pembinaan Penerbit Jabodetabek')).toBeInTheDocument();
    expect(screen.getByTestId('summary-total_activities')).toHaveTextContent('5');
    expect(screen.getByTestId('summary-avg_post_score')).toHaveTextContent('88,2');

    fireEvent.click(screen.getByRole('button', { name: 'Peserta & Evaluasi Pembinaan' }));
    expect(await screen.findByText('PT Pustaka Quran')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Kehadiran'), { target: { value: 'HADIR' } });
    await waitFor(() => expect(reportApi.getDashboardReport).toHaveBeenLastCalledWith(
      'coaching-participants',
      expect.objectContaining({ status: 'HADIR', page: 1 })
    ));

    fireEvent.click(screen.getByRole('button', { name: 'Ekspor Excel' }));
    await waitFor(() => expect(reportApi.downloadDashboardReport).toHaveBeenCalledWith(
      'coaching-participants',
      'xlsx',
      expect.objectContaining({ status: 'HADIR' })
    ));
  });
});

describe('SupervisionReportDashboardPage', () => {
  it('menampilkan ringkasan pengawasan, berpindah ke tab Temuan Pengawasan, dan memuat kolom Nama Penerbit', async () => {
    render(
      <MemoryRouter>
        <SupervisionReportDashboardPage />
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Dashboard Laporan Pengawasan' })).toBeInTheDocument();
    expect(await screen.findByText('Pengawasan Peredaran Jawa Barat')).toBeInTheDocument();
    expect(screen.getByTestId('summary-critical_findings')).toHaveTextContent('2');
    expect(screen.getByTestId('summary-approved_sanctions')).toHaveTextContent('1');

    fireEvent.click(screen.getByRole('button', { name: 'Temuan Pengawasan' }));
    expect(await screen.findByText('TM-0002/LPMQ/XII/2026')).toBeInTheDocument();
    expect(screen.getByText('CV Cahaya Quran')).toBeInTheDocument();
    expect(screen.getByText('Tidak menanggapi')).toBeInTheDocument();
  });
});
