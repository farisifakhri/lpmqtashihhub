import React from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { JenisNaskahItemSettings } from './JenisNaskahItemSettings';
import { formatRole } from '@/lib/glossary';
import { PageHeader } from '@/components/ui/PageHeader';

export const ContentConfiguration = () => {
  const { currentUser } = useAuth();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Konfigurasi Konten Layanan Tashih"
        subtitle="Kelola item jenis naskah, tarif PNBP, dan SLA pada satu sumber master data."
        badges={(
          <span className="rounded bg-brand-100 px-2 py-0.5 text-xs font-semibold text-brand-700">
            Peran: {formatRole(currentUser?.role || currentUser?.roles?.[0] || 'SUPERADMIN')}
          </span>
        )}
      />

      <JenisNaskahItemSettings />
    </div>
  );
};

export default ContentConfiguration;
