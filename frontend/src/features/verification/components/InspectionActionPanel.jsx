import React from 'react';
import { clsx } from 'clsx';
import { StickyActionBar } from '@/components/layout/StickyActionBar';
import { ConfirmationSummaryDialog } from '@/components/common/ConfirmationSummaryDialog';
import { Button } from '@/components/ui/Button';
import { PemarafPicker, pemarafSelectionValid } from '@/components/common/PemarafPicker';
import { Save, AlertTriangle, Send, CheckCircle2, AlertCircle, Printer } from 'lucide-react';

export const InspectionActionPanel = ({
  isInProgress, sesuaiCount, tidakBerlakuCount, isDirty, canHeadApprove, canHeadReturn,
  isHead, isPemaraf, canPemarafSign, alreadyParafed, parafInfo = {}, parafSatisfied = true,
  actionError = null, onDismissActionError,
  assignment, isSent, canVerifierWork, handleSaveDraft, actionLoading,
  setReturnModalOpen, handleOpenSubmitConfirm, setApproveConfirmOpen,
  canVerifierSend, handleSendDocument, isAllFullySigned,
  submitConfirmOpen, setSubmitConfirmOpen, handleConfirmSubmitToHead,
  registration, tidakSesuaiCount = 0, decision, approveConfirmOpen, handleConfirmApprove,
  resultDocumentNo, setResultDocumentNo,
  minutesDocumentNo, setMinutesDocumentNo,
  latestResultDoc, beritaAcaraDoc,
  approveModalError, setApproveModalError,
  showDocumentPdf,
  billingNo, billingFileId,
  totalChecklistCount = 8,
  submitModalError = null, setSubmitModalError,
  pemarafIds = [], setPemarafIds, pemarafAvailable = null, setPemarafAvailable,
}) => (
  <>
      {/* STICKY ACTION BAR FOR WORKSPACE */}
      <StickyActionBar
        errorMessage={actionError}
        onDismissError={onDismissActionError}
        statusMessage={
          isInProgress ? (
            <div className="flex items-center gap-2">
              <span className="font-semibold text-ink flex items-center gap-1.5">
                <span>Checklist: {sesuaiCount + tidakBerlakuCount}/{totalChecklistCount} Selesai</span>
                {tidakSesuaiCount > 0 && (
                  <span className="text-2xs font-bold px-1.5 py-0.2 rounded bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine">
                    {tidakSesuaiCount} Tidak Sesuai (Ditolak)
                  </span>
                )}
              </span>
              <span>·</span>
              <span className="text-ink-muted font-mono text-xs">
                {isDirty ? 'Ada perubahan belum disimpan' : 'Tersimpan otomatis'}
              </span>
            </div>
          ) : canPemarafSign ? (
            <span className="font-bold text-civic-info flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-civic-info shrink-0" />
              Menunggu Paraf Pemaraf (Draf Hasil Verifikasi)
            </span>
          ) : isPemaraf && alreadyParafed ? (
            <span className="font-bold text-civic-success flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0" />
              Anda sudah membubuhkan paraf. Menunggu paraf Pemaraf lainnya.
            </span>
          ) : !parafSatisfied && (isHead || assignment.status === 'WAITING_APPROVAL') ? (
            <span className="font-bold text-civic-warning flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-civic-warning shrink-0" />
              Menunggu Paraf Pemaraf ({parafInfo.signers?.length || 0}/{parafInfo.required || 1}) sebelum Pengesahan Kepala LPMQ
            </span>
          ) : canHeadApprove ? (
            <span className="font-bold text-civic-warning">
              {isPemaraf ? 'Surat Hasil Menunggu Paraf Anda' : 'Menunggu Persetujuan Draf oleh Kepala LPMQ'}
            </span>
          ) : assignment.status === 'WAITING_APPROVAL' ? (
            <span className="font-bold text-civic-warning">
              Draf Sedang Diperiksa Kepala LPMQ
            </span>
          ) : assignment.status === 'WAITING_SIGNATURE' ? (
            <span className="font-bold text-civic-info">
              Menunggu Penandatanganan Dokumen Resmi
            </span>
          ) : canVerifierSend && !isAllFullySigned ? (
            <span className="font-bold text-civic-warning flex items-center gap-1.5">
              <AlertCircle className="w-4 h-4 text-civic-warning shrink-0" />
              Draf Disetujui — Konfirmasi Tanda Tangan Internal Diperlukan Sebelum Kirim
            </span>
          ) : assignment.status === 'READY_TO_SEND' ? (
            <span className="font-bold text-brand-900">
              Dokumen Telah Lengkap Ditandatangani — Siap Dikirim ke Penerbit
            </span>
          ) : isSent ? (
            <span className="font-bold text-brand-900 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0" />
              Surat Resmi & Tagihan PNBP Telah Terkirim Otomatis
            </span>
          ) : null
        }
        secondaryActions={
          <>
            {showDocumentPdf && latestResultDoc?.id && (
              <Button
                type="button"
                variant="outline"
                onClick={() => showDocumentPdf(latestResultDoc.id, 'Surat Hasil')}
                className="text-xs text-brand-800 border-brand-300 hover:bg-brand-50"
              >
                <Printer className="w-3.5 h-3.5 mr-1 text-brand-700" />
                Pratinjau PDF Surat
              </Button>
            )}
            {canVerifierWork && (
              <Button
                variant="outline"
                onClick={handleSaveDraft}
                disabled={actionLoading}
                className="text-xs"
              >
                <Save className="w-3.5 h-3.5 mr-1" />
                {actionLoading ? 'Menyimpan...' : 'Simpan Draf Pemeriksaan'}
              </Button>
            )}
            {canHeadReturn && (
              <Button
                variant="outline"
                onClick={() => setReturnModalOpen(true)}
                disabled={actionLoading}
                className="text-xs text-civic-danger border-civic-dangerLine hover:bg-civic-dangerSoft"
              >
                <AlertTriangle className="w-3.5 h-3.5 mr-1 text-civic-danger" />
                Kembalikan Draf ke Verifikator
              </Button>
            )}
          </>
        }
        primaryAction={
          canVerifierWork ? (
            <div className="flex flex-col sm:flex-row items-end sm:items-center gap-2">
              {decision === 'PASSED' && (!billingNo?.trim() || !billingFileId) && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-civic-warning bg-civic-warningSoft border border-civic-warningLine shadow-2xs">
                  <AlertTriangle className="w-3.5 h-3.5 text-civic-warning shrink-0" />
                  <span>Kode Billing & Berkas PDF Belum Lengkap</span>
                </span>
              )}
              {decision === 'REJECTED' && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold text-civic-danger bg-civic-dangerSoft border border-civic-dangerLine shadow-2xs">
                  <AlertTriangle className="w-3.5 h-3.5 text-civic-danger shrink-0" />
                  <span>Keputusan verifikator: Ditolak</span>
                </span>
              )}
              <Button
                variant={decision === 'REJECTED' ? 'outline' : 'primary'}
                onClick={handleOpenSubmitConfirm}
                disabled={actionLoading}
                className={clsx(
                  "text-xs",
                  decision === 'REJECTED' && "border-civic-dangerLine text-civic-danger hover:bg-civic-dangerSoft font-bold"
                )}
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {actionLoading
                  ? 'Mengajukan...'
                  : decision === 'REJECTED'
                  ? 'Ajukan Penolakan ke Kepala LPMQ'
                  : 'Ajukan Draf ke Kepala LPMQ'}
              </Button>
            </div>
          ) : canPemarafSign ? (
            <Button
              variant="primary"
              onClick={() => {
                if (setApproveModalError) setApproveModalError(null);
                setApproveConfirmOpen(true);
              }}
              disabled={actionLoading}
              className="text-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              {actionLoading ? 'Memproses...' : 'Bubuhkan Paraf Surat Hasil'}
            </Button>
          ) : isHead && !parafSatisfied && assignment.status === 'WAITING_APPROVAL' ? (
            <Button
              variant="outline"
              disabled={true}
              className="text-xs opacity-60 cursor-not-allowed text-civic-warning border-civic-warningLine"
              title="Persetujuan Kepala LPMQ baru dapat dilakukan setelah seluruh Pemaraf membubuhkan paraf."
            >
              <AlertCircle className="w-3.5 h-3.5 mr-1.5 text-civic-warning" />
              Menunggu Paraf Pemaraf ({parafInfo.signers?.length || 0}/{parafInfo.required || 1})
            </Button>
          ) : canHeadApprove ? (
            <Button
              variant="primary"
              onClick={() => {
                if (setApproveModalError) setApproveModalError(null);
                setApproveConfirmOpen(true);
              }}
              disabled={actionLoading}
              className="text-xs"
            >
              <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
              {actionLoading ? 'Memproses...' : isPemaraf ? 'Setujui & Bubuhkan Paraf' : 'Setujui & Sahkan Surat Hasil'}
            </Button>
          ) : latestResultDoc?.status === 'EMAIL_FAILED' ? (
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                onClick={handleSendDocument}
                disabled={actionLoading}
                className="text-xs bg-civic-warning text-white hover:bg-civic-warning/90"
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                Kirim Ulang Surat ke Penerbit
              </Button>
            </div>
          ) : canVerifierSend ? (
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                onClick={handleSendDocument}
                disabled={actionLoading || !isAllFullySigned}
                className="text-xs"
                title={!isAllFullySigned ? 'Perlu konfirmasi tanda tangan internal sebelum dikirim ke penerbit' : undefined}
              >
                <Send className="w-3.5 h-3.5 mr-1.5" />
                {decision === 'REJECTED' ? 'Kirim Surat Penolakan ke Penerbit' : 'Kirim Surat Resmi ke Penerbit'}
              </Button>
            </div>
          ) : null
        }
      />

      {/* Confirmation Summary Dialog for Submitting Draft */}
      <ConfirmationSummaryDialog
        isOpen={submitConfirmOpen}
        onClose={() => {
          setSubmitModalError?.(null);
          setSubmitConfirmOpen(false);
        }}
        onConfirm={handleConfirmSubmitToHead}
        title={decision === 'PASSED' ? "Ajukan Draf Hasil Verifikasi" : "Ajukan Draf Penolakan Naskah"}
        description={decision === 'PASSED'
          ? "Periksa ringkasan hasil evaluasi berkas dan naskah sebelum diajukan secara resmi kepada Kepala LPMQ."
          : "Periksa catatan ketidaksesuaian sebelum draf surat penolakan diajukan kepada Kepala LPMQ untuk disahkan."}
        objectName={`Naskah: ${registration.title || '-'}`}
        nextActor="Kepala LPMQ"
        statusChange="Sedang diperiksa → Menunggu persetujuan Kepala LPMQ"
        irreversibleConsequence="Draf akan dikunci untuk penelaahan Kepala LPMQ dan tidak dapat diedit selama masa reviu."
        summaryItems={[
          { label: 'Nomor Registrasi', value: registration.registration_no || '-' },
          { label: 'Naskah Mushaf', value: registration.title || '-' },
          { label: 'Hasil Checklist', value: `${sesuaiCount} Sesuai, ${tidakSesuaiCount} Tidak Sesuai` },
          {
            label: 'Keputusan Verifikator',
            value: decision === 'PASSED' ? 'Lolos Verifikasi' : 'Naskah Ditolak',
          },
          ...(decision === 'PASSED'
            ? [
                { label: 'Kode Billing PNBP', value: billingNo || '-' },
                { label: 'Dokumen Billing (PDF)', value: billingFileId ? 'Terlampir (PDF)' : 'Belum diunggah' },
              ]
            : []),
        ]}
        impactMessage={
          decision === 'PASSED'
            ? 'Kode billing wajib terbit dan dicantumkan. Saat diajukan, Verifikator menandatangani isi draf secara internal sebelum Kepala LPMQ menyetujui.'
            : 'Surat penolakan dan Berita Acara akan dikirim kepada Kepala LPMQ untuk disahkan sebelum diteruskan kepada penerbit. Permohonan yang ditolak tidak dapat diajukan ulang; penerbit perlu membuat permohonan baru.'
        }
        confirmLabel={decision === 'PASSED' ? 'Ajukan Draf Lolos' : 'Ajukan Penolakan'}
        confirmVariant={decision === 'PASSED' ? 'primary' : 'gold'}
        loading={actionLoading}
        confirmDisabled={!pemarafSelectionValid(pemarafAvailable, pemarafIds)}
      >
        {submitConfirmOpen && setPemarafIds && (
          <div className="pt-2 border-t border-line">
            <PemarafPicker value={pemarafIds} onChange={setPemarafIds} onAvailability={setPemarafAvailable} disabled={actionLoading} />
          </div>
        )}
        {submitModalError && (
          <div className="mt-3 p-2.5 bg-civic-dangerSoft border border-civic-dangerLine rounded-lg text-xs text-civic-danger flex items-center gap-2" role="alert">
            <AlertCircle className="w-4 h-4 text-civic-danger shrink-0" />
            <span>{submitModalError}</span>
          </div>
        )}
      </ConfirmationSummaryDialog>

      {/* Confirmation Summary Dialog for Approving Draft (Kepala LPMQ / Pemaraf) */}
      <ConfirmationSummaryDialog
        isOpen={approveConfirmOpen}
        onClose={() => {
          if (setApproveModalError) setApproveModalError(null);
          setApproveConfirmOpen(false);
        }}
        onConfirm={handleConfirmApprove}
        title={canPemarafSign ? "Bubuhkan Paraf Dokumen Verifikasi" : decision === 'REJECTED' ? "Sahkan Surat Penolakan Naskah" : "Sahkan Surat Hasil Verifikasi"}
        description={canPemarafSign
          ? "Periksa draf hasil verifikasi sebelum membubuhkan paraf resmi. Setelah seluruh Pemaraf memaraf, dokumen akan diteruskan ke Kepala LPMQ untuk disahkan."
          : decision === 'REJECTED'
          ? "Periksa hasil checklist dan alasan penolakan. Setelah disahkan, surat penolakan dikirim kepada penerbit dan permohonan ditutup."
          : "Periksa tanda tangan internal Verifikator dan kode billing yang sudah dicatat, lalu tetapkan nomor resmi dan sahkan surat."}
        objectName={`Surat Hasil Verifikasi (${registration.registration_no || '-'})`}
        nextActor={canPemarafSign ? "Pemaraf / Kepala LPMQ" : decision === 'REJECTED' ? "Penerbit (Surat Penolakan)" : "Penerbit (Terkirim Otomatis)"}
        statusChange={canPemarafSign ? "Diajukan (paraf dicatat)" : "Diajukan → Disahkan dan terkirim otomatis ke penerbit"}
        irreversibleConsequence={canPemarafSign
          ? "Paraf Anda akan dicatat secara permanen pada log audit dan dokumen sistem."
          : decision === 'REJECTED'
          ? "Setelah disahkan, surat penolakan resmi akan dikirimkan kepada penerbit dan status permohonan menjadi Ditolak. Penerbit harus membuat permohonan baru."
          : "Setelah disahkan, surat hasil resmi dan tagihan PNBP akan langsung dikirimkan ke penerbit secara otomatis, nomor dokumen dikunci, dan tagihan PNBP resmi diterbitkan."}
        confirmLabel={canPemarafSign ? "Bubuhkan Paraf" : "Sahkan dan Terbitkan PDF"}
        confirmVariant="primary"
        loading={actionLoading}
        summaryItems={[
          { label: 'Nomor Registrasi', value: registration.registration_no || '-' },
          { label: 'Naskah Mushaf', value: registration.title || '-' },
          ...(latestResultDoc?.content_snapshot?.billing_no || billingNo
            ? [{ label: 'Kode Billing PNBP (Simponi)', value: latestResultDoc?.content_snapshot?.billing_no || billingNo }]
            : []),
          {
            label: 'Total Tagihan PNBP',
            value: Number(registration?.fee_sla_snapshot?.total_fee || 0) === 0
              ? 'Rp 0 (Bebas Tarif)'
              : `Rp ${Number(registration?.fee_sla_snapshot?.total_fee || 0).toLocaleString('id-ID')}`,
          },
        ]}
      >
        <div className="space-y-3 pt-2 border-t border-line text-xs">
          {approveModalError && (
            <div className="p-2.5 bg-civic-dangerSoft border border-civic-dangerLine rounded-lg text-xs text-civic-danger flex items-center gap-2" role="alert">
              <AlertCircle className="w-4 h-4 text-civic-danger shrink-0" />
              <span>{approveModalError}</span>
            </div>
          )}

          {!canPemarafSign && (
            <>
              <div className="p-3 bg-brand-50 border border-brand-200 rounded-lg text-brand-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-xs text-brand-800">
                  <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />
                  <span>Penomoran Resmi Diterbitkan Otomatis</span>
                </div>
                <p className="text-xs text-brand-700 leading-relaxed">
                  Sistem akan menerbitkan nomor surat hasil dan berita acara sekaligus sesuai standar tata naskah dinas LPMQ (contoh: <code>B-xxxx/LPMQ.01/TL.01/...</code> dan <code>BA-xxxx/LPMQ.01/TL.01/...</code>).
                </p>
              </div>

              <details className="group border border-line rounded-lg p-2.5 bg-surface-subtle">
                <summary className="font-semibold text-xs text-ink-muted cursor-pointer hover:text-ink flex items-center justify-between select-none">
                  <span>Ubah nomor secara manual (opsional / darurat)</span>
                  <span className="text-xs text-ink-muted group-open:rotate-180 transition-transform">▼</span>
                </summary>
                <div className="space-y-3 pt-2.5 mt-2 border-t border-line">
                  <div>
                    <label htmlFor="approve-result-doc-no" className="block font-medium text-ink mb-1">
                      Nomor Surat Hasil Verifikasi (Opsional)
                    </label>
                    <input
                      id="approve-result-doc-no"
                      type="text"
                      value={resultDocumentNo || ''}
                      onChange={(e) => {
                        setResultDocumentNo?.(e.target.value);
                        if (approveModalError) setApproveModalError?.(null);
                      }}
                      placeholder="Kosongkan untuk nomor otomatis (Contoh: B-0123/LPMQ.01/TL.01/X/2026)"
                      maxLength={191}
                      className="w-full p-2.5 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 font-mono text-ink bg-white"
                    />
                  </div>

                  {beritaAcaraDoc && (
                    <div>
                      <label htmlFor="approve-ba-doc-no" className="block font-medium text-ink mb-1">
                        Nomor Berita Acara Verifikasi (Opsional)
                      </label>
                      <input
                        id="approve-ba-doc-no"
                        type="text"
                        value={minutesDocumentNo || ''}
                        onChange={(e) => {
                          setMinutesDocumentNo?.(e.target.value);
                          if (approveModalError) setApproveModalError?.(null);
                        }}
                        placeholder="Kosongkan untuk nomor otomatis (Contoh: BA-0089/LPMQ.01/TL.01/X/2026)"
                        maxLength={191}
                        className="w-full p-2.5 rounded-lg border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 font-mono text-ink bg-white"
                      />
                    </div>
                  )}
                </div>
              </details>
            </>
          )}
        </div>
      </ConfirmationSummaryDialog>

  </>
);

export default InspectionActionPanel;
