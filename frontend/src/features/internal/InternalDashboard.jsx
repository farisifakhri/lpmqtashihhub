import React from 'react';
import { Navigate } from 'react-router-dom';
import { UnifiedDashboard } from '@/features/dashboard/UnifiedDashboard';
import { useAuth } from '@/features/auth/AuthContext';

export const InternalDashboard = () => {
  const { currentUser } = useAuth();
  // Pemaraf tidak memiliki menu Kendali Operasional; beranda internalnya Antrean Paraf.
  if (currentUser?.role === 'PEMARAF') return <Navigate to="/internal/paraf" replace />;
  return <UnifiedDashboard />;
};

export default InternalDashboard;
