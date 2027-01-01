import React, { useState } from 'react';
import { BookOpen, X, AlertCircle, AlertTriangle, FileText, Download, Info, Send, Upload, CheckCircle2 } from 'lucide-react';
import { clsx } from 'clsx';
import { Button } from '@/components/ui/Button';
import { fileApi } from '@/api/file.api';
import { storedFileName } from '@/lib/stored-file-name';
import { showToast } from '@/components/ui/toast';
import { formatFileType, layananLabel } from '@/lib/glossary';
import { formatJuzCoverage } from '../utils/formatJuzCoverage';
import { latestManuscriptFiles } from '@/lib/manuscript-files';

const RECAP_MAX_BYTES = 2 * 1024 * 1024;

export const ReviewForm = ({
  selectedAssignment, reviewResult, setReviewResult, reviewNotes, setReviewNotes,
  submitting, modalError, closeReviewModal, handleReviewSubmit, getStageLabel,
  recapFileId, setRecapFileId, recapLink = '', setRecapLink, recapScope = 'SELF', setRecapScope,
  juzItems, setJuzItems,
}) => {
  const [uploadingRecap, setUploadingRecap] = useState(false);
  const [recapFileName, setRecapFileName] = useState('');
  const [uploadError, setUploadError] = useState('');

  // Satu juz perlu perbaikan berarti naskah perlu perbaikan; opsi "Lolos" dikunci.
  const juzNeedsRevision = (juzItems || []).some((j) => j.result === 'REVISION_REQUIRED');

  const handleMarkAllPassed = () => {
    if (!setJuzItems) return;
    setJuzItems((prev) =>
      prev.map((item) => ({
        ...item,
        result: 'PASSED',
      }))
    );
  };

  const handleMarkAllRevision = () => {
    if (!setJuzItems) return;
    setJuzItems((prev) =>
      prev.map((item) => ({
        ...item,
        result: 'REVISION_REQUIRED',
      }))
    );
    setReviewResult?.('REVISION_REQUIRED');
  };

  const handleUpdateJuzItem = (index, updates) => {
    if (!setJuzItems) return;
    setJuzItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], ...updates };
      return copy;
    });
    if (updates.result === 'REVISION_REQUIRED') setReviewResult?.('REVISION_REQUIRED');
  };

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > RECAP_MAX_BYTES) {
      setUploadError('Ukuran berkas rekapan maksimal 2 MB. Untuk berkas lebih besar, tempel tautan.');
      event.target.value = '';
      return;
    }
    setUploadingRecap(true);
    setUploadError('');
    try {
      const response = await fileApi.upload(file, { fieldLabel: 'Berkas Rekapan Telaah' });
      const uploadedId = response?.data?.id || response?.id;
      if (setRecapFileId) {
        setRecapFileId(uploadedId);
      }
      setRecapFileName(file.name);
    } catch (err) {
      setUploadError(err.message || 'Gagal mengunggah berkas rekapan.');
    } finally {
      setUploadingRecap(false);
    }
  };

  const previousRevLetters = (selectedAssignment?.registration?.official_documents || [])
    .filter((doc) => doc.document_type === 'REVISION_RETURN_LETTER')
    .sort((a, b) => (b.version || 0) - (a.version || 0));

  const juzRangeText = formatJuzCoverage({
    juzItems: selectedAssignment?.juz_items,
    juzFrom: selectedAssignment?.juz_from,
    juzTo: selectedAssignment?.juz_to,
  });

  return (
<>
      {selectedAssignment && (
        <div
          className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-xs p-4 sm:p-6 flex items-center justify-center overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="review-modal-title"
        >
          <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-line overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="p-5 border-b border-line flex items-center justify-between gap-4 bg-canvas/80">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-brand-700 text-white flex items-center justify-center shadow-xs">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="review-modal-title" className="text-base font-bold text-ink">
                    Lembar Telaah Sidang Pentashihan
                  </h3>
                  <p className="text-xs text-ink-muted">
                    {selectedAssignment.registration?.registration_no} •{' '}
                    {getStageLabel(selectedAssignment.stage)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeReviewModal}
                disabled={submitting}
                aria-label="Tutup modal"
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-strong/60 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body Form */}
            <form onSubmit={handleReviewSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              {/* Catatan Sidang Iterasi Sebelumnya & Dokumen Rekap Revisi Penerbit (B-07 & B-16) */}
              {previousRevLetters.length > 0 && (
                <div className="p-3.5 rounded-xl border border-civic-warningLine bg-civic-warningSoft space-y-2.5 text-xs">
                  <div className="flex items-center justify-between font-bold text-ink">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 text-civic-warning shrink-0" />
                      <span>Catatan Sidang Iterasi Sebelumnya ({previousRevLetters[0].content_snapshot?.revision_kind === 'NASKAH_DUMI' ? 'Naskah Dumi' : 'Naskah Perbaikan'})</span>
                    </div>
                    <span className="text-2xs text-civic-warning font-semibold">Bahan Komparasi Sidang</span>
                  </div>
                  <div className="bg-white p-3 rounded-lg border border-civic-warningLine text-ink leading-relaxed space-y-2">
                    <p className="font-semibold text-ink-muted text-2xs">
                      Iterasi #{previousRevLetters[0].content_snapshot?.revision_round || previousRevLetters[0].version || 1} • Oleh: {previousRevLetters[0].content_snapshot?.distributor_name || 'Distributor'}
                    </p>
                    <p className="whitespace-pre-line text-xs font-mono bg-canvas p-2 rounded border border-line">
                      {previousRevLetters[0].content_snapshot?.notes || '-'}
                    </p>
                    {/* Berkas Rekap Hasil Perbaikan Penerbit (B-16) */}
                    {(() => {
                      const roundNum = previousRevLetters[0].content_snapshot?.revision_round || previousRevLetters[0].version || 1;
                      const pubRecap = (selectedAssignment?.registration?.publisher_revision_recaps || []).find((r) => r.round_number === roundNum);
                      if (pubRecap?.recap_file_id) {
                        return (
                          <div className="pt-2 border-t border-line flex flex-wrap items-center justify-between gap-2">
                            <span className="text-2xs text-ink-muted font-semibold">Tindak Lanjut Butir Perbaikan Penerbit:</span>
                            <button
                              type="button"
                              onClick={() => fileApi.downloadPrivateFile(pubRecap.recap_file_id, storedFileName(pubRecap.recap_file, `Rekap-Revisi-Penerbit-Iterasi-${roundNum}`))
                                .catch((err) => showToast(err.message || 'Gagal mengunduh berkas.', 'error'))}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-50 border border-brand-200 text-brand-900 text-xs font-semibold hover:bg-brand-100 transition-colors shadow-2xs cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-brand-700" />
                              <span>Unduh Rekap Revisi Penerbit (Iterasi #{roundNum})</span>
                            </button>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                </div>
              )}

              {/* Rincian Naskah */}
              <div className="p-4 rounded-xl bg-canvas border border-line space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                  <div className="min-w-0 font-bold text-sm text-ink">
                    {selectedAssignment.registration?.title}
                  </div>
                  {juzRangeText && (
                    <span className="max-w-full sm:max-w-[55%] px-2.5 py-1 rounded-md bg-brand-50 border border-brand-200 text-brand-900 font-bold text-xs whitespace-normal break-words leading-snug sm:text-right sm:shrink-0">
                      {juzRangeText}
                    </span>
                  )}
                </div>
                <div className="text-xs text-ink-muted flex flex-wrap gap-y-1 gap-x-3">
                  <span>Penerbit: <strong>{selectedAssignment.registration?.publisher?.legal_name}</strong></span>
                  <span>•</span>
                  <span>Layanan: <strong>{layananLabel(selectedAssignment.registration)}</strong></span>
                </div>
              </div>

              {/* Berkas Digital Master Mushaf */}
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                  Berkas Master Mushaf Digital
                </label>
                {(() => {
                  // Satu kartu per jenis berkas (COVER, SAMPLE_PAGE_1_5, ...), versi terbaru saja —
                  // data mentah bisa punya duplikat yang mengaburkan daftar.
                  const daftar = latestManuscriptFiles(selectedAssignment.registration?.manuscript_files);
                  return daftar.length ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {daftar.map((file) => (
                        <button
                          type="button"
                          key={file.id}
                          onClick={() => fileApi.downloadPrivateFile(file.file_id, formatFileType(file.type)).catch((error) => showToast(error.message, 'error'))}
                          className="p-2.5 rounded-lg border border-line bg-white hover:border-brand-700 hover:bg-brand-50/30 transition-all flex items-center justify-between text-xs group text-left cursor-pointer"
                        >
                          <div className="flex items-center gap-2 truncate">
                            <FileText className="w-4 h-4 text-brand-700 shrink-0" />
                            <span className="font-medium text-ink group-hover:text-brand-800 truncate">
                              {formatFileType(file.type)}
                            </span>
                          </div>
                          <Download className="w-3.5 h-3.5 text-ink-muted group-hover:text-brand-700 shrink-0 ml-1" />
                        </button>
                      ))}
                    </div>
                  ) : (
                  <div className="p-3 rounded-lg bg-civic-warningSoft border border-civic-warningLine text-civic-warning text-xs">
                    Berkas digital belum diunggah atau naskah diperiksa melalui master fisik cetak A4.
                  </div>
                  );
                })()}
              </div>

              {/* Cakupan Rekapitulasi: Kelompok (TEAM) vs Mandiri (SELF) - B-15 */}
              {selectedAssignment?.team_id || selectedAssignment?.team ? (
                <div className="space-y-2.5 p-3.5 rounded-xl border border-brand-200/80 bg-brand-50/20">
                  <div className="flex items-center justify-between">
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                      Cakupan Rekapitulasi Sidang
                    </label>
                    <span className="text-2xs font-semibold text-brand-800">
                      Tim: {selectedAssignment.team?.name || 'Kelompok Aktif'}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={clsx(
                        'p-3 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-2.5 bg-white',
                        recapScope === 'TEAM'
                          ? 'border-brand-700 ring-2 ring-brand-700/10 shadow-xs'
                          : 'border-line hover:border-line-strong'
                      )}
                    >
                      <input
                        type="radio"
                        name="recapScope"
                        value="TEAM"
                        checked={recapScope === 'TEAM'}
                        onChange={(e) => setRecapScope && setRecapScope(e.target.value)}
                        className="mt-0.5 text-brand-700 focus:ring-brand-700"
                      />
                      <div>
                        <div className="font-bold text-xs text-ink">Rekapan Keseluruhan (Kelompok)</div>
                        <div className="text-2xs text-ink-muted mt-0.5 leading-snug">
                          Mewakili seluruh anggota kelompok. Proses anggota lain digugurkan dan hasil kelompok mengikuti rekapan ini.
                        </div>
                      </div>
                    </label>

                    <label
                      className={clsx(
                        'p-3 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-2.5 bg-white',
                        recapScope === 'SELF'
                          ? 'border-brand-700 ring-2 ring-brand-700/10 shadow-xs'
                          : 'border-line hover:border-line-strong'
                      )}
                    >
                      <input
                        type="radio"
                        name="recapScope"
                        value="SELF"
                        checked={recapScope === 'SELF'}
                        onChange={(e) => setRecapScope && setRecapScope(e.target.value)}
                        className="mt-0.5 text-brand-700 focus:ring-brand-700"
                      />
                      <div>
                        <div className="font-bold text-xs text-ink">Hanya Rekapan Saya</div>
                        <div className="text-2xs text-ink-muted mt-0.5 leading-snug">
                          Hanya bagian juz saya. Anggota kelompok lain tetap mengirim hasil telaah masing-masing.
                        </div>
                      </div>
                    </label>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl border border-line bg-canvas text-xs text-ink-muted flex items-center justify-between">
                  <span>Penugasan Sidang Mandiri (Individu)</span>
                  <span className="font-semibold text-brand-800">Rekapan Perorangan</span>
                </div>
              )}

              {/* Berkas Rekapan Internal Pentashih */}
              <div className="space-y-2 p-3.5 rounded-xl border border-line bg-surface">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                      Berkas Rekapan Hasil Telaah Internal
                    </label>
                    <span className="px-2 py-0.5 rounded-full text-2xs font-bold bg-surface-subtle text-ink-muted border border-line">
                      Opsional
                    </span>
                  </div>
                  <span className="text-xs text-ink-muted">Gambar (JPG/PNG) / PDF / Word (maks. 2 MB) atau tautan</span>
                </div>
                <div className="flex items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-line-strong bg-white hover:bg-surface-subtle cursor-pointer text-xs font-semibold text-ink shadow-2xs">
                    <Upload className="w-3.5 h-3.5 text-brand-700" />
                    <span>{uploadingRecap ? 'Mengunggah…' : recapFileId ? 'Ganti Berkas Rekapan' : 'Pilih Berkas Rekapan'}</span>
                    <input
                      type="file"
                      onChange={handleFileUpload}
                      disabled={uploadingRecap}
                      accept=".pdf,.doc,.docx,.png,.jpg,.jpeg,.webp,image/*" className="sr-only"
                    />
                  </label>
                  {recapFileName ? (
                    <span className="text-xs text-brand-800 font-medium inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                      {recapFileName}
                    </span>
                  ) : recapFileId ? (
                    <span className="text-xs text-brand-800 font-medium inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                      Berkas rekapan sidang kelompok telah tersedia
                    </span>
                  ) : (
                    <span className="text-xs text-ink-muted italic">Belum ada berkas rekapan (opsional, hasil telaah tetap bisa dikirim)</span>
                  )}
                </div>
                <div>
                  <label htmlFor="recap-link" className="block text-xs text-ink-muted mb-1">
                    Atau tempel tautan rekapan (mis. Google Drive, harus https://)
                  </label>
                  <input
                    id="recap-link"
                    type="url"
                    inputMode="url"
                    maxLength={1000}
                    value={recapLink || ''}
                    onChange={(e) => setRecapLink?.(e.target.value)}
                    placeholder="https://drive.google.com/..."
                    className="w-full px-3 py-2 rounded-lg border border-line-strong bg-white text-xs text-ink focus:outline-none focus:ring-2 focus:ring-brand-500"
                  />
                </div>
                {uploadError && <p className="text-xs text-civic-danger">{uploadError}</p>}
              </div>

              {/* Pilihan Rekomendasi / Keputusan Sidang */}
              <div>
                <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                  Rekomendasi Hasil Sidang
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label
                    className={clsx(
                      'p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3',
                      reviewResult === 'PASSED'
                        ? 'border-brand-700 bg-brand-50/50'
                        : 'border-line hover:border-line-strong'
                    )}
                  >
                    <input
                      type="radio"
                      name="reviewResult"
                      value="PASSED"
                      checked={reviewResult === 'PASSED'}
                      onChange={(e) => setReviewResult(e.target.value)}
                      disabled={juzNeedsRevision}
                      className="mt-0.5 text-brand-700 focus:ring-brand-700"
                    />
                    <div>
                      <div className="font-bold text-xs text-ink">Lolos Tanpa Catatan (Bersih)</div>
                      <div className="text-xs text-ink-muted mt-0.5">
                        Teks Al-Qur'an bersih, rasm usmani dan harakat telah sesuai standar.
                      </div>
                      {juzNeedsRevision && (
                        <div className="text-xs text-civic-warning font-medium mt-1">
                          Tidak tersedia: ada juz yang ditandai Perlu Perbaikan.
                        </div>
                      )}
                    </div>
                  </label>

                  <label
                    className={clsx(
                      'p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3',
                      reviewResult === 'REVISION_REQUIRED'
                        ? 'border-civic-warning bg-civic-warningSoft/50'
                        : 'border-line hover:border-line-strong'
                    )}
                  >
                    <input
                      type="radio"
                      name="reviewResult"
                      value="REVISION_REQUIRED"
                      checked={reviewResult === 'REVISION_REQUIRED'}
                      onChange={(e) => setReviewResult(e.target.value)}
                      
                      className="mt-0.5 text-civic-warning focus:ring-civic-warning"
                    />
                    <div>
                      <div className="font-bold text-xs text-ink">Perlu Perbaikan Naskah</div>
                      <div className="text-xs text-ink-muted mt-0.5">
                        Terdapat kesalahan rasm, harakat, ayat, atau waqaf yang wajib diperbaiki penerbit.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Catatan Umum Pentashih */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                    Catatan Umum Pentashih
                  </label>
                  <span className="text-xs text-ink-muted">Opsional</span>
                </div>
                <textarea
                  rows={4}
                  value={reviewNotes}
                  maxLength={10000}
                  onChange={(e) => setReviewNotes(e.target.value)}
                  placeholder="Ringkasan umum hasil telaah naskah (opsional)..."
                  className="w-full p-3 text-xs bg-canvas/70 border border-line-strong rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 transition-all font-mono leading-relaxed"
                />
                <p className="text-xs text-ink-muted mt-1 flex items-center gap-1">
                  <Info className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                  <span>
                    Catatan ringkasan keseluruhan tugas telaah. Bersifat opsional jika tidak ada temuan khusus.
                  </span>
                </p>
              </div>

              {/* Rincian Hasil per Juz (Opsional) */}
              {juzItems && juzItems.length > 0 && (
                <div className="space-y-3 p-3.5 rounded-xl border border-line bg-surface">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                          Rincian Hasil per Juz
                        </label>
                        <span className="text-xs text-ink-muted">Opsional</span>
                      </div>
                      <p className="text-2xs text-ink-muted mt-0.5">
                        Tentukan status dan catatan spesifik untuk masing-masing juz yang ditugaskan.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleMarkAllPassed}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md border border-brand-200 bg-brand-50 text-brand-900 hover:bg-brand-100 transition-colors cursor-pointer"
                      >
                        Tandai Semua Lolos
                      </button>
                      <button
                        type="button"
                        onClick={handleMarkAllRevision}
                        className="px-2.5 py-1 text-xs font-semibold rounded-md border border-civic-warningLine bg-civic-warningSoft text-civic-warning hover:bg-civic-warningSoft/80 transition-colors cursor-pointer"
                      >
                        Tandai Semua Perlu Perbaikan
                      </button>
                    </div>
                  </div>

                  <div className="space-y-2.5 max-h-60 overflow-y-auto overscroll-contain pr-1">
                    {juzItems.map((item, index) => (
                      <div
                        key={item.juz_number}
                        className="p-2.5 rounded-lg border border-line bg-white space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-ink">Juz {item.juz_number}</span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleUpdateJuzItem(index, { result: 'PASSED' })}
                              className={clsx(
                                'px-2 py-0.5 rounded text-2xs font-semibold border transition-colors cursor-pointer',
                                item.result === 'PASSED'
                                  ? 'bg-brand-100 text-brand-800 border-brand-200'
                                  : 'bg-canvas text-ink-muted border-line hover:text-ink'
                              )}
                            >
                              Lolos
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateJuzItem(index, { result: 'REVISION_REQUIRED' })}
                              className={clsx(
                                'px-2 py-0.5 rounded text-2xs font-semibold border transition-colors cursor-pointer',
                                item.result === 'REVISION_REQUIRED'
                                  ? 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
                                  : 'bg-canvas text-ink-muted border-line hover:text-ink'
                              )}
                            >
                              Perlu Perbaikan
                            </button>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={item.notes || ''}
                          onChange={(e) => handleUpdateJuzItem(index, { notes: e.target.value })}
                          placeholder={`Catatan temuan khusus Juz ${item.juz_number} (opsional)...`}
                          className="w-full p-2 text-xs bg-canvas rounded border border-line font-mono outline-none focus:bg-white focus:border-brand-700 transition-colors"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Modal Actions */}
              {modalError && (
                <div className="p-3.5 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs flex items-start gap-2" role="alert">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-civic-danger" />
                  <div>{modalError}</div>
                </div>
              )}

              <div className="pt-4 border-t border-line flex items-center justify-end gap-2.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeReviewModal}
                  disabled={submitting}
                >
                  Tutup
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  disabled={submitting || uploadingRecap || (selectedAssignment.status === 'COMPLETED' && selectedAssignment.reviews?.length > 0 && selectedAssignment.registration?.status !== 'REVISION_REQUIRED')}
                  className="bg-brand-700 hover:bg-brand-800 text-white font-bold"
                  icon={<Send className="w-3.5 h-3.5" />}
                >
                  {submitting
                    ? 'Menyimpan...'
                    : (selectedAssignment.status === 'COMPLETED' && selectedAssignment.reviews?.length > 0 && selectedAssignment.registration?.status !== 'REVISION_REQUIRED')
                    ? 'Hasil Sidang Telah Dikunci'
                    : (selectedAssignment.reviews?.length > 0 ? 'Simpan Pembaruan Telaah' : 'Kirim Hasil Telaah')}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
