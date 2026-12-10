import React from 'react';
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { AssignmentHistoryAccordion } from './AssignmentHistoryAccordion';
import { getAssignmentHistory } from '../distribution-view-model';

// Riwayat Penugasan memakai keterangan pekan yang sama dengan kartu Anggota Sidang.
describe('AssignmentHistoryAccordion', () => {
  it('menampilkan pekan rotasi tim inti pada tiap iterasi', () => {
    const history = getAssignmentHistory({
      assignments: [
        { id: 'a1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', period: '2026-12-1', created_at: '2026-12-01T03:00:00Z', assignee: { name: 'Pentashih A' }, reviews: [{ completed_at: '2026-12-04T03:00:00Z' }] },
        { id: 'a2', iteration: 2, stage: 'REVISION', status: 'IN_PROGRESS', period: '2026-12-2', created_at: '2026-12-09T03:00:00Z', assignee: { name: 'Pentashih B' }, reviews: [] },
      ],
    });
    render(<AssignmentHistoryAccordion history={history} isExpanded onToggle={() => {}} />);
    expect(screen.getByText('Pekan 2 · Desember 2026')).toBeInTheDocument();
    expect(screen.getByText('Pekan 1 · Desember 2026')).toBeInTheDocument();
  });
});
