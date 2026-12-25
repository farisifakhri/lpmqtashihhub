import React, { useState } from 'react';
import {
  Ban,
  FileText,
  FolderArchive,
  Download,
  ExternalLink,
  Printer,
  Truck,
  CheckCircle2,
  Clock,
  FileCheck2,
  ClipboardCheck,
} from 'lucide-react';
import { clsx } from 'clsx';
import { fileApi } from '@/api/file.api';
import { documentationApi } from '@/api/documentation.api';
import { ConfirmationSummaryDialog } from '@/components/common/ConfirmationSummaryDialog';
import { showToast } from '@/components/ui/toast';
import { sttParafProgress } from '@/lib/stt-paraf';
import { latestManuscriptFiles } from '@/lib/manuscript-files';
import { formatDocumentType, formatDocumentStatus, formatFileType, formatPhysicalCondition } from '@/lib/glossary';

const DOC_STATUS_CLASS = {
  ISSUED: 'bg-civic-successSoft text-civic-success border-civic-successLine',
  SIGNED: 'bg-brand-50 text-brand-800 border-brand-200',
  APPROVED: 'bg-civic-infoSoft text-civic-info border-civic-infoLine',
  DRAFT: 'bg-surface-subtle text-ink-muted border-line',
  REVOKED: 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine',
};

const safeFilename = (prefix, docNo, fallbackId) =>
  `${prefix}-${docNo || fallbackId}.pdf`.replace(/[\\/:*?"<>|]/g, '-');

/**
 * Menampilkan dokumen resmi, dokumen verifikasi, berkas pemohon, dan laporan cetak
 * dalam kelompok yang rapi dan mudah ditelusuri oleh Dokumentator.
 * `onRevoked` hanya diisi untuk Kepala LPMQ; tanpa itu tombol Cabut STT tidak tampil.
 */
export const DokumentatorDocumentsPanel = ({ detail, onRevoked = null }) => {
  const [revokeDoc, setRevokeDoc] = useState(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revokeError, setRevokeError] = useState('');
  const [revoking, setRevoking] = useState(false);

  const openRevoke = (doc) => { setRevokeReason(''); setRevokeError(''); setRevokeDoc(doc); };
  const confirmRevoke = async () => {
    setRevoking(true);
    setRevokeError('');
    try {
      await documentationApi.revokeStt(revokeDoc.id, revokeReason.trim());
      showToast(`STT ${revokeDoc.document_no} dicabut.`, 'success');
      setRevokeDoc(null);
      await onRevoked();
    } catch (err) {
      setRevokeError(err.message || 'STT gagal dicabut.');
    } finally {
      setRevoking(false);
    }
  };

  const officialDocs = detail?.official_documents || [];
  const verificationDocs = detail?.verification_documents || [];
  const manuscriptFiles = latestManuscriptFiles(detail?.manuscript_files);
  const printingReports = detail?.printing_reports || [];
  const printingSummary = detail?.printing_summary || null;
  const regNo = detail?.registration?.registration_no || 'NASKAH';

  const totalDocuments = officialDocs.length + verificationDocs.length + manuscriptFiles.length;

  const openOfficialPdf = (doc) => {
    fileApi.viewOfficialDocument(doc.id).catch((err) => {
      showToast(err.message || 'Gagal membuka PDF dokumen resmi.', 'error');
    });
  };

  const downloadOfficialPdf = (doc) => {
    fileApi.downloadDocument(doc.id, safeFilename(doc.document_type || 'Dokumen-Resmi', doc.document_no, doc.id)).catch((err) => {
      showToast(err.message || 'Gagal mengunduh PDF dokumen resmi.', 'error');
    });
  };

  const openVerificationPdf = (doc) => {
    fileApi.viewVerificationDocument(doc.id).catch((err) => {
      showToast(err.message || 'Gagal membuka PDF dokumen verifikasi.', 'error');
    });
  };

  const downloadVerificationPdf = (doc) => {
    fileApi.downloadVerificationDocument(doc.id, safeFilename(doc.document_type || 'Dokumen-Verifikasi', doc.document_no, doc.id)).catch((err) => {
      showToast(err.message || 'Gagal mengunduh PDF dokumen verifikasi.', 'error');
    });
  };

  return (
    <div className="bg-surface rounded-xl shadow-sm border border-line overflow-hidden">
      <ConfirmationSummaryDialog
        isOpen={Boolean(revokeDoc)}
        onClose={() => setRevokeDoc(null)}
        onConfirm={confirmRevoke}
        title="Cabut Surat Tanda Tashih"
        description="Pastikan nomor STT dan alasannya benar sebelum mencabut."
        summaryItems={[
          { label: 'Nomor STT', value: revokeDoc?.document_no },
          { label: 'Naskah', value: detail?.registration?.title },
          { label: 'Penerbit', value: detail?.publisher?.legal_name },
        ]}
        irreversibleConsequence="STT tidak dapat diaktifkan kembali dan mushaf ini tidak dapat diperpanjang. Siapa pun yang memindai QR di STT atau di cover mushaf akan melihat pesan TIDAK BERLAKU (DICABUT). Penerbit menerima pemberitahuan beserta alasannya."
        confirmLabel={revoking ? 'Mencabut…' : 'Cabut STT'}
        confirmVariant="danger"
        loading={revoking}
        confirmDisabled={revokeReason.trim().length < 10}
        errorMessage={revokeError}
      >
        <label className="block text-xs font-semibold text-ink">
          Alasan pencabutan (minimal 10 karakter)
          <textarea
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            rows={3}
            maxLength={1000}
            className="mt-1.5 w-full text-xs font-normal p-2.5 border border-line-strong rounded-lg focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 outline-none"
          />
        </label>
      </ConfirmationSummaryDialog>
      <div className="bg-surface-subtle/75 px-5 py-3.5 border-b border-line flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FolderArchive className="w-4 h-4 text-brand-fg shrink-0" />
          <h3 className="font-bold text-sm text-ink truncate">
            Kumpulan Dokumen Resmi & Berkas Naskah
          </h3>
        </div>
        <span className="shrink-0 text-xs text-ink-muted font-medium px-2.5 py-0.5 rounded-full bg-surface border border-line">
          {totalDocuments} Dokumen
        </span>
      </div>

      <div className="p-5 space-y-5">
        {/* 1. Penerimaan Master Fisik */}
        {detail?.physical_intake && (
          <div className="p-3.5 bg-surface-subtle border border-line rounded-xl text-xs space-y-1.5">
            <div className="font-semibold text-ink flex flex-wrap items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5">
                <ClipboardCheck className="w-3.5 h-3.5 text-brand-fg" />
                Tanda Terima Master Fisik
              </span>
              <span className="font-mono text-ink-muted">{detail.physical_intake.receipt_no}</span>
            </div>
            <div className="text-ink-muted flex flex-wrap gap-x-4 gap-y-1">
              <span>Kondisi: <strong className="text-ink">{formatPhysicalCondition(detail.physical_intake.condition)}</strong></span>
              <span>Jumlah Jilid: <strong className="text-ink">{detail.physical_intake.volume_count}</strong></span>
              <span>Diterima: <strong className="text-ink">{new Date(detail.physical_intake.received_at).toLocaleDateString('id-ID')}</strong></span>
            </div>
          </div>
        )}

        {/* 2. Dokumen Resmi & Surat Keputusan (STT & Berita Acara) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-ink uppercase tracking-wider flex items-center gap-1.5">
              <FileCheck2 className="w-3.5 h-3.5 text-brand-fg" />
              Dokumen Resmi & Surat Tanda Tashih
            </h4>
            <span className="text-2xs text-ink-muted">{officialDocs.length} berkas</span>
          </div>

          {officialDocs.length > 0 ? (
            <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
              {officialDocs.map((doc) => {
                const isStt = doc.document_type === 'SURAT_TANDA_TASHIH';
                const tuWorkflow = doc.content_snapshot?.tu_workflow;
                const paraf = isStt ? sttParafProgress(tuWorkflow) : null;

                return (
                  <div key={doc.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-surface-subtle/60 text-xs transition-colors">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileText className="w-4 h-4 text-brand-fg shrink-0 mt-0.5" />
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-ink">{formatDocumentType(doc.document_type, doc.content_snapshot)}</span>
                          <span className={clsx('px-2 py-0.5 rounded-full border text-2xs font-semibold', DOC_STATUS_CLASS[doc.status] || DOC_STATUS_CLASS.DRAFT)}>
                            {formatDocumentStatus(doc.status)}
                          </span>
                          {isStt && doc.status === 'DRAFT' && tuWorkflow?.submitted_at && (
                            <span className="px-2 py-0.5 rounded-full border bg-civic-warningSoft text-civic-warning border-civic-warningLine text-2xs font-semibold">
                              {paraf?.complete ? 'Siap TTD Kepala' : `Paraf ${paraf?.done ?? 0}/${paraf?.required ?? 1}`}
                            </span>
                          )}
                        </div>
                        <div className="text-ink-muted font-mono text-2xs truncate">
                          {doc.document_no} · Versi {doc.version}
                          {doc.issued_at ? ` · Terbit ${new Date(doc.issued_at).toLocaleDateString('id-ID')}` : ''}
                        </div>
                        {doc.status === 'REVOKED' && doc.content_snapshot?.revocation && (
                          <p className="text-civic-danger text-2xs">
                            Dicabut {new Date(doc.content_snapshot.revocation.revoked_at).toLocaleDateString('id-ID')} oleh {doc.content_snapshot.revocation.revoked_by?.name}. Alasan: {doc.content_snapshot.revocation.reason}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openOfficialPdf(doc)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-fg bg-brand-50 rounded-lg hover:bg-brand-100 transition-colors cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        Lihat PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadOfficialPdf(doc)}
                        title="Unduh PDF"
                        aria-label={`Unduh PDF ${formatDocumentType(doc.document_type, doc.content_snapshot)}`}
                        className="inline-flex items-center justify-center p-1.5 text-ink-muted hover:text-brand-fg rounded-lg border border-line hover:bg-surface-subtle transition-colors cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      {onRevoked && isStt && doc.status === 'ISSUED' && (
                        <button
                          type="button"
                          onClick={() => openRevoke(doc)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-civic-danger rounded-lg border border-civic-dangerLine hover:bg-civic-dangerSoft transition-colors cursor-pointer"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          Cabut STT
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-xl border border-dashed border-line">
              Belum ada dokumen resmi (Berita Acara atau STT) yang diterbitkan untuk naskah ini.
            </div>
          )}
        </section>

        {/* 3. Dokumen Verifikasi Berkas */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-ink uppercase tracking-wider">
              Dokumen Verifikasi Berkas
            </h4>
            <span className="text-2xs text-ink-muted">{verificationDocs.length} berkas</span>
          </div>

          {verificationDocs.length > 0 ? (
            <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
              {verificationDocs.map((doc) => (
                <div key={doc.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-surface-subtle/60 text-xs transition-colors">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <FileText className="w-4 h-4 text-civic-info shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-ink">{formatDocumentType(doc.document_type, doc.content_snapshot)}</span>
                        <span className={clsx('px-2 py-0.5 rounded-full border text-2xs font-semibold', DOC_STATUS_CLASS[doc.status] || DOC_STATUS_CLASS.DRAFT)}>
                          {formatDocumentStatus(doc.status)}
                        </span>
                      </div>
                      <div className="text-ink-muted font-mono text-2xs truncate">
                        {doc.document_no || 'Belum bernomor'} · Versi {doc.version}
                        {doc.created_by?.name ? ` · ${doc.created_by.name}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => openVerificationPdf(doc)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-brand-fg bg-brand-50 rounded-lg hover:bg-brand-100 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Lihat PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadVerificationPdf(doc)}
                      title="Unduh PDF"
                      aria-label={`Unduh PDF ${formatDocumentType(doc.document_type, doc.content_snapshot)}`}
                      className="inline-flex items-center justify-center p-1.5 text-ink-muted hover:text-brand-fg rounded-lg border border-line hover:bg-surface-subtle transition-colors cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-xl border border-dashed border-line">
              Belum ada dokumen verifikasi tercatat pada detail ini.
            </div>
          )}
        </section>

        {/* 4. Berkas Naskah Digital Pemohon */}
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-ink uppercase tracking-wider">
              Berkas Naskah Digital Pemohon
            </h4>
            <span className="text-2xs text-ink-muted">{manuscriptFiles.length} berkas terbaru</span>
          </div>

          {manuscriptFiles.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {manuscriptFiles.map((file) => {
                const fileType = file.type || file.file_type || 'DOKUMEN';
                const friendlyName = formatFileType(fileType);
                const ext = file.mime_type?.includes('png') ? 'png' : file.mime_type?.includes('jpeg') ? 'jpg' : 'pdf';
                const filename = `${regNo}-${fileType}-v${file.version || 1}.${ext}`;

                return (
                  <div key={file.id} className="p-2.5 border border-line rounded-xl flex items-center justify-between gap-2 hover:bg-surface-subtle/60 text-xs transition-colors">
                    <div className="min-w-0">
                      <div className="font-medium text-ink truncate" title={friendlyName}>
                        {friendlyName}
                      </div>
                      <div className="text-ink-muted text-2xs truncate">
                        Versi {file.version || 1} · {file.file_size ? `${Math.round(file.file_size / 1024)} KB` : 'Berkas Digital'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileApi.viewPrivateFile(file.file_id).catch((err) => showToast(err.message || 'Gagal membuka berkas.', 'error'))}
                        className="text-ink-muted hover:text-brand-fg p-1.5 rounded-lg cursor-pointer"
                        title="Lihat Berkas"
                        aria-label={`Lihat berkas ${friendlyName}`}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => fileApi.downloadPrivateFile(file.file_id, filename).catch((err) => showToast(err.message || 'Gagal mengunduh berkas.', 'error'))}
                        className="text-ink-muted hover:text-brand-fg p-1.5 rounded-lg cursor-pointer"
                        title="Unduh Berkas"
                        aria-label={`Unduh berkas ${friendlyName}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-xl border border-dashed border-line">
              Tidak ada berkas digital terlampir.
            </div>
          )}
        </section>

        {/* 5. Laporan Pencetakan & Pengiriman 5 Eksemplar Penerbit */}
        {(printingSummary || printingReports.length > 0) && (
          <section className="space-y-2 pt-2 border-t border-line">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-ink uppercase tracking-wider flex items-center gap-1.5">
                <Printer className="w-3.5 h-3.5 text-brand-fg" />
                Laporan Cetak & Pengiriman 5 Eksemplar Penerbit
              </h4>
              {printingSummary?.exemplar_received_by_lpmq ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-civic-successSoft text-civic-success border-civic-successLine text-2xs font-semibold">
                  <CheckCircle2 className="w-3 h-3" />
                  5 Eksemplar Diterima LPMQ
                </span>
              ) : printingSummary?.has_delivered_exemplars ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-civic-infoSoft text-civic-info border-civic-infoLine text-2xs font-semibold">
                  <Truck className="w-3 h-3" />
                  Dikirim Penerbit (Menunggu Verifikasi)
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border bg-surface-subtle text-ink-muted border-line text-2xs font-semibold">
                  <Clock className="w-3 h-3" />
                  Belum Ada Pengiriman
                </span>
              )}
            </div>

            {printingReports.length > 0 ? (
              <div className="divide-y divide-line border border-line rounded-xl overflow-hidden">
                {printingReports.map((report) => (
                  <div key={report.id} className="p-3 text-xs space-y-1 bg-surface">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-ink">
                        Cetak Kloter #{report.batch_no} · {Number(report.oplah_printed || 0).toLocaleString('id-ID')} Eksemplar
                      </span>
                      <span className="text-2xs text-ink-muted">
                        {report.print_date ? new Date(report.print_date).toLocaleDateString('id-ID') : '-'}
                      </span>
                    </div>
                    <div className="text-ink-muted flex flex-wrap gap-x-3 gap-y-0.5 text-2xs">
                      <span>Percetakan: <strong className="text-ink">{report.printer_name}</strong> ({report.printer_location})</span>
                      {report.exemplar_sent && (
                        <span className="text-civic-info font-semibold">
                          Resi 5 Eksemplar: {report.exemplar_tracking_no || 'Sudah dikirim'}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-xs text-ink-muted italic p-3 bg-surface-subtle rounded-xl border border-dashed border-line">
                Penerbit belum mengirimkan laporan pencetakan atau resi pengiriman 5 eksemplar fisik.
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};

export default DokumentatorDocumentsPanel;
