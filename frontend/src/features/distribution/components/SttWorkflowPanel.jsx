import React, { useMemo, useState } from 'react';
import {
  FileCheck2,
  RefreshCw,
  Building2,
  CheckCircle2,
  Clock,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  FileText,
  UserCheck,
  Sparkles,
  Search,
  X,
} from 'lucide-react';
import { clsx } from 'clsx';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/Button';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { documentationApi } from '@/api/documentation.api';
import { fileApi } from '@/api/file.api';
import { sttParafProgress } from '@/lib/stt-paraf';
import { matchesSearchQuery } from '@/lib/search';
import { showToast } from '@/components/ui/toast';
import { PemarafSubmitDialog } from '@/components/common/PemarafPicker';
import { layananLabel } from '@/lib/glossary';

export const SttWorkflowPanel = ({
  distLoading,
  readyRegistrations,
  fetchDistributionData,
  // Hanya distributor yang menyusun dan mengajukan STT; Admin / Super Admin / Kepala hanya memantau di sini.
  canAct = true,
}) => {
  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [sttSubmitTarget, setSttSubmitTarget] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredRegistrations = useMemo(() => {
    const list = Array.isArray(readyRegistrations) ? readyRegistrations : [];
    if (!searchQuery.trim()) return list;
    return list.filter((reg) =>
      matchesSearchQuery(searchQuery, [
        reg.registration_no,
        reg.title,
        reg.status,
        reg.publisher?.legal_name,
        reg.publisher?.brand_name,
        reg.service_type?.name,
        reg.fee_sla_snapshot?.service_name,
        ...(reg.manuscripts || []).map((item) => item.title),
        ...(reg.official_documents || []).flatMap((doc) => [doc.document_no, doc.status]),
        ...(reg.physical_handovers || []).map((handover) => handover.receipt_no),
      ])
    );
  }, [readyRegistrations, searchQuery]);

  const handleSubmitToTu = async (regId, documentId, pemarafIds = []) => {
    setActionLoadingId(regId);
    try {
      await documentationApi.submitToTu(documentId, pemarafIds.length ? { pemaraf_ids: pemarafIds } : {});
      setSttSubmitTarget(null);
      showToast('Draf STT berhasil diteruskan ke Pemaraf untuk dibubuhi paraf, lalu ditandatangani Kepala LPMQ.', 'success');
      await fetchDistributionData();
    } catch (err) {
      showToast(err.message || 'Gagal mengirimkan draf STT ke Pemaraf.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-line/90 shadow-xs overflow-hidden">
      <PemarafSubmitDialog
        isOpen={Boolean(sttSubmitTarget)}
        onClose={() => setSttSubmitTarget(null)}
        onConfirm={(ids) => handleSubmitToTu(...sttSubmitTarget.args, ids)}
        title="Kirim Draf STT ke Pemaraf"
        description="Tunjuk Pemaraf yang akan memaraf draf STT ini. Setelah seluruh Pemaraf yang ditunjuk memaraf, STT diteruskan ke Kepala LPMQ untuk disahkan."
        objectName={sttSubmitTarget?.label}
        loading={Boolean(actionLoadingId)}
      />
      {/* Panel Header */}
      <div className="p-5 sm:p-6 border-b border-line flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <FileCheck2 className="w-5 h-5 text-brand-700" />
            Monitoring Penetapan STT & Alur Pengesahan
          </h3>
          <p className="text-xs text-ink-muted mt-0.5">
            Pantau status penetapan Surat Tanda Tashih (STT) naskah lolos sidang: penyusunan draf oleh Dokumentator, paraf oleh Pemaraf, dan pengesahan TTE Kepala LPMQ.
          </p>
        </div>
        <div className="flex w-full sm:w-auto items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:w-72 sm:flex-none">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-muted pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari pengajuan STT dan TU"
              placeholder="Cari nomor registrasi, STT, judul, atau penerbit..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="w-full rounded-xl border border-line bg-white py-2 pl-9 pr-8 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Hapus pencarian STT"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={fetchDistributionData}
            disabled={distLoading}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${distLoading ? 'animate-spin' : ''}`} />}
          >
            Segarkan
          </Button>
        </div>
      </div>

      {distLoading ? (
        <div className="py-16 text-center text-ink-muted">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto mb-2 text-brand-700" />
          <p className="text-xs font-semibold">Memuat naskah siap STT...</p>
        </div>
      ) : (!readyRegistrations || readyRegistrations.length === 0) ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <FileCheck2 className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-ink">Belum ada naskah yang siap diajukan STT</p>
          <p className="text-xs text-ink-muted mt-1">
            Naskah yang telah menyelesaikan seluruh tahapan sidang pentashihan dan dinyatakan lolos akan tampil di sini.
          </p>
        </div>
      ) : filteredRegistrations.length === 0 ? (
        <div className="py-16 text-center text-ink-muted max-w-sm mx-auto">
          <div className="w-12 h-12 rounded-full bg-surface-subtle text-ink-muted flex items-center justify-center mx-auto mb-2.5">
            <Search className="w-6 h-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-bold text-ink">Tidak ada pengajuan STT yang cocok</p>
          <p className="text-xs text-ink-muted mt-1">
            Coba kata kunci nomor registrasi, nomor STT, judul mushaf, atau nama penerbit lainnya.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-line">
          {filteredRegistrations.map((reg) => {
            const docs = reg.official_documents || [];
            const sttDoc = docs.find((d) => d.document_type === 'SURAT_TANDA_TASHIH') || null;
            const tuWorkflow = sttDoc?.content_snapshot?.tu_workflow || null;
            // submitted_at tetap ada setelah diparaf (status berubah ke PARAF_COMPLETED)
            const isSubmittedToTu = Boolean(tuWorkflow?.submitted_at);
            const paraf = sttParafProgress(tuWorkflow); // seluruh Pemaraf wajib memaraf, urutan bebas
            const isIssued = reg.status === 'STT_ISSUED' || sttDoc?.status === 'ISSUED';

            return (
              <div
                key={reg.id}
                className="p-5 sm:p-6 hover:bg-canvas/60 transition-colors space-y-4"
              >
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-brand-800 bg-brand-50 px-2 py-0.5 rounded-md border border-brand-100">
                        {reg.registration_no}
                      </span>
                      <StatusBadge status={reg.status} size="xs" />
                      {sttDoc?.status === 'REVOKED' ? (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-md bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">STT Dicabut</span>
                      ) : isIssued && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-2 py-0.5 rounded-md bg-civic-successSoft text-civic-success border border-civic-successLine">
                          <CheckCircle2 className="w-3.5 h-3.5 text-civic-success" />
                          STT Resmi Diterbitkan
                        </span>
                      )}
                    </div>

                    <h4 className="text-base font-bold text-ink line-clamp-1">
                      {reg.title}
                    </h4>
                    <p className="text-xs text-ink-muted">
                      <span className="font-semibold text-ink">
                        {reg.publisher?.legal_name || 'Penerbit Terdaftar'}
                      </span>
                      {' • '}
                      <span>{layananLabel(reg)}</span>
                    </p>
                  </div>

                  {/* Action Buttons for Distributor */}
                  <div className="flex flex-wrap items-center gap-2">
                    {/* 1. Distributor menyusun draf STT di halaman Pengesahan & Dokumen Tashih */}
                    {canAct && !sttDoc && reg.status === 'READY_FOR_STT' && (
                      <Link
                        to={`/internal/documents?id=${encodeURIComponent(reg.id)}`}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-fill hover:bg-brand-fill-hover text-white font-bold text-xs shadow-xs"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Buat Draf STT
                      </Link>
                    )}

                    {/* 2. Submit to TU */}
                    {canAct && sttDoc && sttDoc.status === 'DRAFT' && !isSubmittedToTu && (
                      <Button
                        variant="primary"
                        size="sm"
                        disabled={actionLoadingId === reg.id}
                        onClick={() => setSttSubmitTarget({ args: [reg.id, sttDoc.id], label: reg.registration_no || reg.title })}
                        className="bg-civic-info hover:opacity-90 text-white shadow-xs text-xs font-bold"
                        icon={<UserCheck className="w-3.5 h-3.5" />}
                      >
                        {actionLoadingId === reg.id ? 'Mengirim...' : 'Kirim ke Pemaraf untuk Pengesahan'}
                      </Button>
                    )}

                    {/* 3. Preview PDF */}
                    {sttDoc && (
                      <button
                        type="button"
                        onClick={() => fileApi.viewOfficialDocument(sttDoc.id).catch((err) => showToast(err.message || 'Gagal membuka PDF STT.', 'error'))}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line bg-surface hover:bg-surface-subtle text-ink font-semibold text-xs transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-ink-muted" />
                        {isIssued ? 'Pratinjau STT Resmi' : 'Pratinjau Draf STT'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Workflow Stepper Status Card */}
                <div className="bg-surface-subtle/50 rounded-xl p-4 border border-line text-xs grid grid-cols-1 sm:grid-cols-4 gap-3">
                  {/* Step 1: Sidang Selesai */}
                  <div className="flex items-start gap-2">
                    <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0 mt-0.5" />
                    <div>
                      <div className="font-bold text-ink">1. Pentashihan Selesai</div>
                      <div className="text-ink-muted text-2xs">Rekomendasi lolos telah disetujui</div>
                    </div>
                  </div>

                  {/* Step 2: Pengajuan ke Admin */}
                  <div className="flex items-start gap-2">
                    {sttDoc ? (
                      <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-civic-warning shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold text-ink">2. Draf STT oleh Distributor</div>
                      <div className="text-ink-muted text-2xs">
                        {sttDoc ? 'Draf STT per volume tersusun' : 'Belum disusun'}
                      </div>
                    </div>
                  </div>

                  {/* Step 3: Draf STT & Pengiriman ke TU */}
                  <div className="flex items-start gap-2">
                    {isSubmittedToTu ? (
                      <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0 mt-0.5" />
                    ) : sttDoc ? (
                      <Clock className="w-4 h-4 text-civic-info shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold text-ink">3. Penyerahan ke Pemaraf</div>
                      <div className="text-ink-muted text-2xs">
                        {isSubmittedToTu ? (paraf.complete ? 'Paraf lengkap, menunggu TTD Kepala' : `Menunggu paraf Pemaraf (${paraf.done}/${paraf.required})`) : sttDoc ? 'Draf siap dikirim ke Pemaraf' : 'Menunggu draf STT'}
                      </div>
                    </div>
                  </div>

                  {/* Step 4: Pengesahan & TTD Kepala */}
                  <div className="flex items-start gap-2">
                    {isIssued ? (
                      <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
                    )}
                    <div>
                      <div className="font-bold text-ink">4. Tanda Tangan Kepala</div>
                      <div className="text-ink-muted text-2xs">
                        {isIssued ? 'Resmi Diterbitkan' : 'Menunggu TTD Kepala'}
                      </div>
                    </div>
                  </div>
                </div>

                {/* TU Signatories Detail (if submitted to TU) */}
                {isSubmittedToTu && (
                  <div className="bg-civic-infoSoft border border-civic-infoLine rounded-xl p-3.5 text-xs text-ink">
                    <div className="font-bold flex items-center gap-1.5 mb-2">
                      <UserCheck className="w-4 h-4 text-civic-info" />
                      Status Paraf & Pengesahan:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="p-2 bg-white/80 rounded-lg border border-civic-infoLine flex items-center justify-between">
                        <span>Paraf Pemaraf:</span>
                        <span className={paraf.complete ? 'font-bold text-civic-success' : 'font-bold text-civic-warning'}>
                          {paraf.done > 0
                            ? `${paraf.complete ? '✓ ' : ''}${paraf.parafs.map((p) => p?.signed_by?.name || 'Pemaraf').join(', ')} (${paraf.done}/${paraf.required})`
                            : `Menunggu (0/${paraf.required})`}
                        </span>
                      </div>
                      <div className="p-2 bg-white/80 rounded-lg border border-civic-infoLine flex items-center justify-between">
                        <span>Kepala LPMQ (TTD Resmi):</span>
                        <span className="font-bold text-civic-success">
                          {isIssued ? '✓ Resmi Sah' : 'Menunggu'}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

    </div>
  );
};

export default SttWorkflowPanel;

