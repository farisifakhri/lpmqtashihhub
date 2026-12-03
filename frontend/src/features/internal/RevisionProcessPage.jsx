import React from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { RevisionInPublisherPanel } from '@/features/distribution/components/RevisionInPublisherPanel';

// Admin Internal: naskah yang sudah dikembalikan ke penerbit dan sedang diperbaiki,
// berada di antara Sidang Pentashihan dan Pengesahan & Terbit STT.
export const RevisionProcessPage = () => (
  <div className="space-y-6">
    <PageHeader
      breadcrumbs={[{ label: 'Alur Pentashihan' }, { label: 'Proses Perbaikan' }]}
      title="Proses Perbaikan"
      subtitle="Naskah yang sudah dikembalikan ke penerbit untuk diperbaiki, beserta status pengiriman naskah perbaikannya."
    />
    <RevisionInPublisherPanel />
  </div>
);

export default RevisionProcessPage;
