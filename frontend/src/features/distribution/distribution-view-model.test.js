import { describe, it, expect } from 'vitest';
import { getAssignmentHistory, sortByNewestAssignment } from './distribution-view-model';

describe('getAssignmentHistory', () => {
  it('mengelompokkan per iterasi dengan iterasi terbaru di atas', () => {
    const history = getAssignmentHistory({
      assignments: [
        { id: 'a1', iteration: 1, stage: 'INITIAL', status: 'COMPLETED', created_at: '2026-11-01T00:00:00Z', assignee: { name: 'A' }, reviews: [{ completed_at: '2026-11-05T00:00:00Z' }] },
        { id: 'a2', iteration: 1, stage: 'INITIAL', status: 'REVOKED', created_at: '2026-11-01T00:00:00Z', assignee: { name: 'B' }, reviews: [] },
        { id: 'a3', iteration: 2, stage: 'REVISION', status: 'ASSIGNED', created_at: '2026-11-10T00:00:00Z', assignee: { name: 'C' }, reviews: [] },
      ],
    });

    expect(history.map((entry) => entry.iteration)).toEqual([2, 1]);
    expect(history[0]).toMatchObject({ stage: 'REVISION', totalMembers: 1, completedMembers: 0 });
    expect(history[1]).toMatchObject({ totalMembers: 1, completedMembers: 1, revokedMembers: 1 });
    expect(history[1].finishedAt).toBe('2026-11-05T00:00:00.000Z');
  });

  it('mengembalikan daftar kosong bila belum ada penugasan', () => {
    expect(getAssignmentHistory({})).toEqual([]);
  });
});

describe('sortByNewestAssignment', () => {
  it('menaikkan penugasan terbaru ke atas', () => {
    const lama = { id: 'r1', assignments: [{ iteration: 1, created_at: '2026-11-01T00:00:00Z' }] };
    const baru = { id: 'r2', assignments: [{ iteration: 1, created_at: '2026-11-20T00:00:00Z' }] };
    const iterasiTinggi = { id: 'r3', assignments: [{ iteration: 3, created_at: '2026-11-02T00:00:00Z' }] };

    expect(sortByNewestAssignment([lama, baru, iterasiTinggi]).map((r) => r.id)).toEqual(['r3', 'r2', 'r1']);
  });

  it('memakai stage_entered_at bila belum ada penugasan sama sekali', () => {
    const a = { id: 'a', assignments: [], stage_entered_at: '2026-11-01T00:00:00Z' };
    const b = { id: 'b', assignments: [], stage_entered_at: '2026-11-09T00:00:00Z' };
    expect(sortByNewestAssignment([a, b]).map((r) => r.id)).toEqual(['b', 'a']);
  });
});
