import test from 'node:test';
import assert from 'node:assert/strict';
import { prisma } from '../../src/config/database.js';
import { getVerificationPerformanceReport } from '../../src/services/verification-report.service.js';

test('verification report stops SLA duration and overdue count at Head approval', async () => {
  const completedAt = new Date('2026-03-10T12:00:00Z');
  const assignedAt = new Date('2026-03-10T09:00:00Z');
  const originals = {
    registration: prisma.registration.findMany,
    verificationAssignment: prisma.verificationAssignment.findMany,
    paymentRecord: prisma.paymentRecord.findMany,
    physicalManuscriptHandover: prisma.physicalManuscriptHandover.findMany,
  };

  try {
    prisma.registration.findMany = async () => [];
    prisma.verificationAssignment.findMany = async () => [
      {
        status: 'READY_TO_SEND',
        decision: 'PASSED',
        assigned_at: assignedAt,
        completed_at: completedAt,
        due_at: new Date('2026-03-09T12:00:00Z'),
      },
      {
        status: 'IN_PROGRESS',
        decision: null,
        assigned_at: assignedAt,
        completed_at: null,
        due_at: new Date('2026-03-09T12:00:00Z'),
      },
    ];
    prisma.paymentRecord.findMany = async () => [];
    prisma.physicalManuscriptHandover.findMany = async () => [];

    const report = await getVerificationPerformanceReport({}, { roles: ['SUPERADMIN'] });

    assert.equal(report.summary.avg_duration_hours, 3);
    assert.equal(report.summary.overdue_assignments, 1);
  } finally {
    prisma.registration.findMany = originals.registration;
    prisma.verificationAssignment.findMany = originals.verificationAssignment;
    prisma.paymentRecord.findMany = originals.paymentRecord;
    prisma.physicalManuscriptHandover.findMany = originals.physicalManuscriptHandover;
  }
});
