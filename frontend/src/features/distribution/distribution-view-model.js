// Presentation data only. The server validates who may assign and review.
export function getReviewProgress(registration) {
  const assignments = registration.assignments || [];
  const iteration = assignments.reduce((max, item) => Math.max(max, item.iteration || 1), 1);
  const currentAssignments = assignments.filter((item) => (item.iteration || 1) === iteration);
  const activeAssignments = currentAssignments.filter((item) => item.status !== 'REVOKED');
  const totalMembers = activeAssignments.length;
  const completedMembers = activeAssignments.filter(
    (item) => item.status === 'COMPLETED' && item.reviews?.length > 0
  ).length;
  const hasRevoked = currentAssignments.some((item) => item.status === 'REVOKED');
  return {
    iteration,
    currentAssignments,
    activeAssignments,
    totalMembers,
    completedMembers,
    hasRevoked,
    isReadyToReview: totalMembers > 0 && completedMembers === totalMembers,
  };
}

// Riwayat penugasan per iterasi, iterasi terbaru lebih dulu (iterasi berjalan ikut disertakan).
export function getAssignmentHistory(registration) {
  const assignments = registration.assignments || [];
  const byIteration = new Map();
  for (const item of assignments) {
    const iteration = item.iteration || 1;
    if (!byIteration.has(iteration)) byIteration.set(iteration, []);
    byIteration.get(iteration).push(item);
  }
  return [...byIteration.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([iteration, items]) => {
      const stage = items[0]?.stage || null;
      const startedAt = items.reduce((min, item) => {
        const value = item.created_at ? new Date(item.created_at).getTime() : null;
        return value && (!min || value < min) ? value : min;
      }, null);
      const finishedAt = items.reduce((max, item) => {
        const value = item.reviews?.[0]?.completed_at ? new Date(item.reviews[0].completed_at).getTime() : null;
        return value && (!max || value > max) ? value : max;
      }, null);
      const active = items.filter((item) => item.status !== 'REVOKED');
      return {
        iteration,
        stage,
        items,
        startedAt: startedAt ? new Date(startedAt).toISOString() : null,
        finishedAt: finishedAt ? new Date(finishedAt).toISOString() : null,
        totalMembers: active.length,
        completedMembers: active.filter((item) => item.status === 'COMPLETED' && item.reviews?.length > 0).length,
        revokedMembers: items.filter((item) => item.status === 'REVOKED').length,
      };
    });
}

// Penugasan terbaru di atas: iterasi tertinggi, lalu penugasan terakhir dibuat.
export function sortByNewestAssignment(registrations = []) {
  const key = (reg) => {
    const assignments = reg.assignments || [];
    const iteration = assignments.reduce((max, item) => Math.max(max, item.iteration || 1), 0);
    const createdAt = assignments.reduce((max, item) => {
      const value = item.created_at ? new Date(item.created_at).getTime() : 0;
      return value > max ? value : max;
    }, 0);
    const enteredAt = reg.stage_entered_at ? new Date(reg.stage_entered_at).getTime() : 0;
    return [iteration, createdAt, enteredAt];
  };
  return [...registrations].sort((a, b) => {
    const ka = key(a);
    const kb = key(b);
    for (let i = 0; i < ka.length; i += 1) {
      if (kb[i] !== ka[i]) return kb[i] - ka[i];
    }
    return 0;
  });
}

// Jenis penugasan yang disarankan untuk naskah (nilai bawaan server di createAssignments).
export function getAssignmentStage(registration) {
  const letter = (registration?.official_documents || [])
    .filter((doc) => doc.document_type === 'REVISION_RETURN_LETTER')
    .sort((a, b) => (b.version || 0) - (a.version || 0))[0];
  const isDummy = letter?.content_snapshot?.revision_kind === 'NASKAH_DUMI' || registration?.revision_kind === 'NASKAH_DUMI';
  const stage = isDummy
    ? 'DUMMY'
    : registration?.assignments?.length > 0
    ? 'REVISION'
    : registration?.registration_type === 'EXTENSION'
    ? 'DUMMY'
    : 'INITIAL';
  return { stage };
}
