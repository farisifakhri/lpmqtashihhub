import React from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { PageHeader } from '@/components/ui/PageHeader';
import { ComplaintManagement } from './ComplaintManagement';

/** Menu Pengaduan penindaklanjut: pentashih menangani kesalahan cetak; verifikator, distributor, dan dokumentator menangani pelayanan. */
export function AssignedComplaintsPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.activeRole || currentUser?.role;
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <PageHeader title="Pengaduan" subtitle="Pengaduan yang ditugaskan kepada Anda untuk ditindaklanjuti." />
      <ComplaintManagement type={role === 'PENTASHIH' ? 'KESALAHAN_CETAK' : 'PELAYANAN'} assigned />
    </div>
  );
}

export default AssignedComplaintsPage;
