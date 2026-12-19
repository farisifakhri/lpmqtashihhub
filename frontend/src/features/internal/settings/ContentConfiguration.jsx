import React from 'react';
import { useAuth } from '@/features/auth/AuthContext';
import { JenisNaskahItemSettings } from './JenisNaskahItemSettings';
import { formatRole } from '@/lib/glossary';

export const ContentConfiguration = () => {
  const { currentUser } = useAuth();

  return (
    <div className="space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold px-2 py-0.5 rounded bg-brand-100 text-brand-700">
            Peran: {formatRole(currentUser?.role || currentUser?.roles?.[0] || 'SUPERADMIN')}
          </span>
          <span className="text-xs text-ink-muted">Master Data & Konfigurasi</span>
        </div>
        <h1 className="text-2xl font-bold text-ink mt-1">Konfigurasi Konten Layanan Tashih</h1>
        <p className="text-sm text-ink-muted">
          Kelola item jenis naskah, tarif PNBP, dan SLA pada satu sumber master data.
        </p>
      </div>

      <JenisNaskahItemSettings />
    </div>
  );
};

export default ContentConfiguration;
