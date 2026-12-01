import React, { useEffect, useState } from 'react';
import { History, FileText, ExternalLink, Download, X, CheckCircle2, QrCode } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { TashihLoader } from '@/components/ui/TashihLoader';
import { documentationApi } from '@/api/documentation.api';
import { fileApi } from '@/api/file.api';
import { publicApi } from '@/api/public.api';
import { showToast } from '@/components/ui/toast';
import { formatDocumentType, formatDocumentStatus, formatRegistrationStatus } from '@/lib/glossary';

const AUDIT_ACTION_LABELS = {
  CREATE_DOCUMENT_DRAFT: 'Draf dokumen resmi disusun',
  REQUEST_STT_FROM_ADMIN: 'Permohonan penerbitan STT diajukan',
  SEND_STT_DRAFT_TO_DISTRIBUTOR: 'Draf STT diteruskan ke koordinator',
  SUBMIT_STT_TO_PEMARAF: 'Draf STT dikirim ke Pemaraf',
  PARAF_STT: 'Paraf Pemaraf pada STT dibubuhkan',
  REASSIGN_STT_PEMARAF: 'Pemaraf STT ditunjuk ulang',
  OVERRIDE_PARAF_EMERGENCY: 'Dispensasi paraf darurat STT dicatat',
  SIGN_OFFICIAL_DOCUMENT: 'Surat Tanda Tashih (STT) disahkan & terbit',
  RECORD_DOCUMENTATION_ARCHIVE: 'Arsip & penerimaan 5 eksemplar diperbarui',
  CREATE_PRINTING_REPORT: 'Laporan pencetakan penerbit diterima',
};

const formatDateTimeWib = (iso) => {
  if (!iso) return '-';
  return `${new Date(iso).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB`;
};

/**
 * Modal riwayat terstruktur bagi Dokumentator: menyajikan seluruh dokumen resmi/verifikasi
 * serta ringkasan kronologi tahapan proses dalam bahasa operasional LPMQ.
 */
export const DokumentatorHistoryModal = ({ registration, initialDetail = null, onClose }) => {
  const [detail, setDetail] = useState(
    initialDetail?.registration?.id === registration?.id ? initialDetail : null
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!registration?.id) return undefined;
    if (initialDetail?.registration?.id === registration.id) {
      setDetail(initialDetail);
      return undefined;
    }

    let active = true;
    setLoading(true);
    documentationApi.getDocumentationDetail(registration.id)
      .then((res) => {
        if (active) setDetail(res.data || null);
      })
      .catch(() => {
        if (active) setDetail(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [registration?.id, initialDetail]);

  if (!registration) return null;

  const officialDocs = detail?.official_documents || registration.official_documents || [];
  const verificationDocs = detail?.verification_documents || [];
  const statusHistories = detail?.status_histories || [];
  const auditLogs = (detail?.audit_logs || []).filter((item) => AUDIT_ACTION_LABELS[item.action]);

  const timelineEntries = [
    ...statusHistories.map((h) => ({
      id: `status-${h.id}`,
      at: h.changed_at,
      title: formatRegistrationStatus(h.to_status),
      actor: h.actor?.name || 'Petugas LPMQ',
      notes: h.notes || null,
    })),
    ...auditLogs.map((a) => ({
      id: `audit-${a.id}`,
      at: a.created_at,
      title: AUDIT_ACTION_LABELS[a.action],
      actor: a.actor?.name || 'Petugas LPMQ',
      notes: a.document_no ? `Nomor: ${a.document_no}${a.notes ? ` · ${a.notes}` : ''}` : a.notes,
    })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at));

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dokumentator-history-title"
        className="bg-surface rounded-xl max-w-2xl w-full p-6 space-y-4 shadow-xl border border-line max-h-[85vh] flex flex-col"
      >
        <div className="flex items-center justify-between border-b border-line pb-3">
          <div id="dokumentator-history-title" className="flex items-center gap-2 text-ink font-bold text-sm">
            <History className="w-5 h-5 text-brand-fg" />
            Riwayat Dokumen Resmi & Tahapan Naskah
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup riwayat"
            className="text-ink-muted hover:text-ink p-1 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-canvas border border-line rounded-lg text-xs space-y-1">
          <p>Nomor Registrasi: <strong className="font-mono text-ink">{registration.registration_no}</strong></p>
          <p>Judul: <strong className="text-ink">{registration.title}</strong></p>
        </div>

        <div className="overflow-y-auto space-y-5 flex-1 pr-1 text-xs">
          {loading ? (
            <div className="py-8 flex justify-center">
              <TashihLoader size="sm" label="Memuat dokumen & riwayat..." />
            </div>
          ) : (
            <>
              {/* Daftar Dokumen Resmi */}
              <div className="space-y-2">
                <h5 className="font-bold text-ink uppercase tracking-wider text-[11px]">
                  Dokumen Resmi (STT & Berita Acara)
                </h5>
                {officialDocs.length > 0 ? (
                  <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                    {officialDocs.map((doc) => (
                      <div key={doc.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-canvas">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-brand-fg shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-ink truncate">{doc.document_no || `DOC-${doc.id.slice(0, 6)}`}</div>
                            <div className="text-[11px] text-ink-muted">
                              {formatDocumentType(doc.document_type)} · Versi {doc.version} · {formatDocumentStatus(doc.status)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => fileApi.viewOfficialDocument(doc.id).catch((err) => showToast(err.message || 'Gagal membuka PDF.', 'error'))}
                            className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded border border-line text-brand-800 font-semibold hover:bg-brand-50 cursor-pointer"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Lihat PDF
                          </button>
                          <button
                            type="button"
                            onClick={() => fileApi.downloadDocument(doc.id, `${doc.document_no || doc.document_type}.pdf`).catch((err) => showToast(err.message || 'Gagal mengunduh PDF.', 'error'))}
                            title="Unduh PDF"
                            aria-label={`Unduh PDF ${doc.document_no || doc.document_type}`}
                            className="p-1 rounded border border-line text-ink-muted hover:text-brand-fg hover:bg-surface-subtle cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                          {doc.document_type === 'SURAT_TANDA_TASHIH' && doc.status === 'ISSUED' && doc.qr_token && (
                            <>
                              <a
                                href={`/verify-documents/${doc.qr_token}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded border border-line text-ink font-semibold hover:bg-surface-subtle"
                              >
                                <QrCode className="w-3 h-3 text-brand-700" />
                                Verifikasi QR
                              </a>
                              <button
                                type="button"
                                onClick={() => publicApi.downloadDocumentQr(doc.qr_token, `QR-${doc.document_no || 'STT'}.png`).catch((err) => showToast(err.message || 'Gagal mengunduh QR Code.', 'error'))}
                                aria-label={`Unduh QR Code ${doc.document_no || 'STT'}`}
                                className="text-[11px] px-2 py-1 rounded border border-line text-ink-muted font-semibold hover:text-brand-fg hover:bg-surface-subtle cursor-pointer"
                              >
                                QR PNG
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-ink-muted italic p-3 bg-canvas rounded-lg">
                    Belum ada dokumen resmi yang diterbitkan untuk naskah ini.
                  </p>
                )}
              </div>

              {/* Daftar Dokumen Verifikasi */}
              {verificationDocs.length > 0 && (
                <div className="space-y-2">
                  <h5 className="font-bold text-ink uppercase tracking-wider text-[11px]">
                    Dokumen Verifikasi
                  </h5>
                  <div className="divide-y divide-line border border-line rounded-lg overflow-hidden">
                    {verificationDocs.map((doc) => (
                      <div key={doc.id} className="p-2.5 flex items-center justify-between gap-2 hover:bg-canvas">
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-civic-info shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-ink truncate">{doc.document_no || formatDocumentType(doc.document_type)}</div>
                            <div className="text-[11px] text-ink-muted">
                              {formatDocumentType(doc.document_type)} · Versi {doc.version} · {formatDocumentStatus(doc.status)}
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => fileApi.viewVerificationDocument(doc.id).catch((err) => showToast(err.message || 'Gagal membuka PDF.', 'error'))}
                          className="inline-flex items-center gap-1 text-[11px] px-2.5 py-1 rounded border border-line text-brand-800 font-semibold hover:bg-brand-50 shrink-0 cursor-pointer"
                        >
                          <ExternalLink className="w-3 h-3" />
                          Lihat PDF
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Linimasa Tahapan & Catatan Dokumentasi */}
              <div className="space-y-2">
                <h5 className="font-bold text-ink uppercase tracking-wider text-[11px]">
                  Linimasa Tahapan & Pengesahan
                </h5>
                {timelineEntries.length > 0 ? (
                  <ol className="space-y-3 border-l-2 border-brand-100 pl-4 ml-1">
                    {timelineEntries.map((item) => (
                      <li key={item.id} className="relative space-y-0.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-brand-fg bg-surface rounded-full absolute -left-[23px] top-0.5" />
                        <div className="font-semibold text-ink">{item.title}</div>
                        <div className="text-[11px] text-ink-muted">
                          {formatDateTimeWib(item.at)} · {item.actor}
                        </div>
                        {item.notes && (
                          <p className="text-ink-muted break-words">{item.notes}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                ) : (
                  <p className="text-ink-muted italic p-3 bg-canvas rounded-lg">
                    Belum ada catatan tahapan yang tersedia untuk permohonan ini.
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <div className="flex justify-end pt-2 border-t border-line">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DokumentatorHistoryModal;
