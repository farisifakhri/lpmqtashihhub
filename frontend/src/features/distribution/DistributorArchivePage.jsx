import React from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { AssignmentHistoryPanel } from './components/AssignmentHistoryPanel';

// Naskah distributor yang sudah sampai tahap pengarsipan: keluar dari antrean kerja, hanya untuk dilihat.
export const DistributorArchivePage = () => (
  <div className="max-w-7xl mx-auto space-y-6 pb-20">
    <PageHeader
      title="Riwayat Naskah Selesai"
      subtitle="Naskah yang sudah sampai tahap pengarsipan. Halaman ini hanya untuk dilihat; naskah yang masih berjalan tetap di menu Penugasan Tim Sidang."
      breadcrumbs={[
        { label: 'Portal Petugas', href: '/internal' },
        { label: 'Distribusi Sidang' },
        { label: 'Riwayat Naskah Selesai' },
      ]}
    />
    <AssignmentHistoryPanel
      segment="DISTRIBUTION_ARCHIVE"
      title="Naskah Selesai"
      description="Rekam jejak sidang naskah yang sudah masuk pengarsipan: iterasi, anggota pentashih, dan hasilnya."
      emptyText="Naskah muncul di sini setelah sampai tahap pengarsipan."
    />
  </div>
);
