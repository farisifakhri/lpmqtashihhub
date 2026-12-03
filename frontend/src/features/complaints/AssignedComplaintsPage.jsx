import React from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { ComplaintManagement } from './ComplaintManagement';

/** Menu Pengaduan penindaklanjut: pentashih menangani kesalahan cetak; verifikator, distributor, dan dokumentator menangani pelayanan. */
export function AssignedComplaintsPage() {
  const { currentUser } = useAuth();
  const role = currentUser?.activeRole || currentUser?.role;
  return <ComplaintManagement type={role === 'PENTASHIH' ? 'KESALAHAN_CETAK' : 'PELAYANAN'} assigned />;
}

export default AssignedComplaintsPage;
