import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Eye,
  Download,
  Printer,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Clock,
  AlertTriangle,
  ArrowDown,
} from 'lucide-react';
import { fileApi } from '@/api/file.api';
import { Button } from '@/components/ui/Button';
import { DocumentArchive } from '@/components/common/DocumentArchive';
import { PrintingReportSection } from './PrintingReportSection';
import { PublisherSurveyDialog, SURVEY_COMPLETED_EVENT } from '@/features/registrations/PublisherSurveyDialog';
import { showToast } from '@/components/ui/toast';
import { publisherSurveyApi } from '@/api/publisher-survey.api';
import { registrationNoLabel } from '@/lib/registration-number';

export function isReturnedForRevision(data) {
  if (data?.status !== 'REVISION_REQUIRED') return false;
  if (data.revision_source === 'TASHIH_REVISION') return true;
  if (data.revision_source === 'PHYSICAL_MASTER' || data.physical_master_intake?.status === 'RETURNED') return false;
  return (data.official_documents || []).some((d) => d.document_type === 'REVISION_RETURN_LETTER')
    || (Array.isArray(data.assignments) && data.assignments.length > 0);
}

export function PublisherOfficialDocsTab({
  data,
  setPreviewFile,
  setShowReceipt,
}) {
  const issuedStt = data.official_documents?.find(
    (d) => d.document_type === 'SURAT_TANDA_TASHIH' && d.status === 'ISSUED'
  );
  // Banner & laporan cetak hanya setelah dokumen STT benar-benar terbit (ditandatangani), bukan sekadar dari status pengajuan.
  const isSttIssued = Boolean(issuedStt);
  // Naskah dikembalikan dari sidang tashih untuk perbaikan (bukan revisi berkas verifikasi).
  const returnedForRevision = isReturnedForRevision(data);
  const archiveSection = (
    <section className="rounded-xl border border-line bg-white p-5 space-y-4 shadow-2xs">
      <DocumentArchive registrationId={data.id} focusReturnLetter={returnedForRevision} />
    </section>
  );
  return (
    <div className="space-y-6">
      {/* Naskah dikembalikan untuk perbaikan: Surat Pengembalian & tinjauannya tampil paling atas */}
      {returnedForRevision && archiveSection}

      {/* Bagian 1: Dokumen Permohonan Penerbit */}
      <section className="rounded-xl border border-line bg-white p-5 space-y-4 shadow-2xs">
        <div className="border-b border-line pb-3">
          <h2 className="font-bold text-ink text-sm flex items-center gap-2">
            <FileText className="w-4 h-4 text-brand-800" />
            Dokumen Permohonan & Kelengkapan Penerbit
          </h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Berkas resmi yang diunggah penerbit saat permohonan tanda tashih.
          </p>
        </div>

        <div className="grid gap-3">
          {/* Surat Permohonan Tanda Tashih */}
          {data.foreign_metadata?.surat_permohonan_file_id ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-brand-50 border border-brand-100 text-brand-800 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">Surat Permohonan Tanda Tashih</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Surat permohonan resmi berkop penerbit yang diajukan ke Kepala LPMQ.
                  </p>
                  <span className="inline-block mt-1 font-mono text-xs text-brand-800 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded">
                    Dokumen Resmi Penerbit
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewFile({ id: data.foreign_metadata.surat_permohonan_file_id, name: `Surat-Permohonan-${data.registration_no}.pdf` })}
                  className="text-xs"
                >
                  <Eye className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Lihat Berkas
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileApi.downloadPrivateFile(data.foreign_metadata.surat_permohonan_file_id, `Surat-Permohonan-${data.registration_no}.pdf`)}
                  className="text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Unduh
                </Button>
              </div>
            </div>
          ) : null}

          {/* Surat Pernyataan Perubahan */}
          {data.foreign_metadata?.surat_pernyataan_perubahan_file_id && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-surface-subtle border border-line text-ink shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">Surat Pernyataan Perubahan</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Surat pernyataan resmi perubahan data naskah atau identitas penerbit.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewFile({ id: data.foreign_metadata.surat_pernyataan_perubahan_file_id, name: `Surat-Pernyataan-${data.registration_no}.pdf` })}
                  className="text-xs"
                >
                  <Eye className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Lihat Berkas
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileApi.downloadPrivateFile(data.foreign_metadata.surat_pernyataan_perubahan_file_id, `Surat-Pernyataan-${data.registration_no}.pdf`)}
                  className="text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Unduh
                </Button>
              </div>
            </div>
          )}

          {/* Bukti Tashih Asal (Luar Negeri) */}
          {data.foreign_metadata?.bukti_tashih_file_id && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-4">
              <div className="flex items-start gap-3">
                <div className="p-2 rounded-lg bg-civic-infoSoft border border-civic-infoLine text-civic-info shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-ink">Bukti Tashih Lembaga Asal</p>
                  <p className="text-xs text-ink-muted mt-0.5">
                    Sertifikat / bukti tashih dari lembaga pentashih luar negeri asal mushaf.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPreviewFile({ id: data.foreign_metadata.bukti_tashih_file_id, name: `Bukti-Tashih-Asal-${data.registration_no}.pdf` })}
                  className="text-xs"
                >
                  <Eye className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Lihat Berkas
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fileApi.downloadPrivateFile(data.foreign_metadata.bukti_tashih_file_id, `Bukti-Tashih-Asal-${data.registration_no}.pdf`)}
                  className="text-xs"
                >
                  <Download className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Unduh
                </Button>
              </div>
            </div>
          )}

          {!data.foreign_metadata?.surat_permohonan_file_id && !data.foreign_metadata?.surat_pernyataan_perubahan_file_id && !data.foreign_metadata?.bukti_tashih_file_id && (
            <p className="text-xs text-ink-muted italic p-3 bg-canvas rounded-lg">
              Tidak ada dokumen lampiran khusus pada permohonan ini.
            </p>
          )}
        </div>
      </section>

      {/* Bagian 2: Bukti Pendaftaran Card */}
      <section className="rounded-xl border border-line bg-white p-5 space-y-3 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
          <div>
            <h2 className="font-bold text-ink text-sm flex items-center gap-2">
              <Printer className="w-4 h-4 text-brand-800" />
              Bukti Pendaftaran Resmi (Tanda Terima)
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Tanda terima pendaftaran permohonan tashih dengan kode QR verifikasi resmi LPMQ.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowReceipt(true)}
            className="text-xs font-bold text-brand-800 border-brand-300 hover:bg-brand-50"
          >
            <Printer className="h-3.5 w-3.5 mr-1.5 text-brand-700" />
            Buka Tanda Terima & Unduh PDF
          </Button>
        </div>
        <div className="p-3 bg-canvas rounded-lg border border-line text-xs space-y-1">
          <p className="text-ink">Nomor Registrasi: <strong className="font-mono text-brand-800">{registrationNoLabel(data)}</strong></p>
          <p className="text-ink-muted text-xs">Dapat dicetak sebagai bukti penyerahan saat datang langsung ke LPMQ TMII.</p>
        </div>
      </section>

      {/* Bagian 3: Surat Tanda Tashih & Arsip Penetapan LPMQ (Cukup satu tampilan arsip dokumen resmi) */}
      {!returnedForRevision && archiveSection}
      {/* Bagian 4: Laporan Realisasi Pencetakan & Penyerahan 5 Eksemplar (U-16 / B-10) */}
      {isSttIssued && (
        <div id="printing-report-section" className="scroll-mt-20">
          <PrintingReportSection registrationId={data.id} registrationNo={data.registration_no} isPublisher={true} />
        </div>
      )}

    </div>
  );
}

// Banner STT terbit + pop-up survei. Ditampilkan paling atas halaman detail supaya langsung terlihat penerbit.
export function SttIssuedBanner({ data, handleTabChange }) {
  const issuedStt = data.official_documents?.find(
    (d) => d.document_type === 'SURAT_TANDA_TASHIH' && d.status === 'ISSUED'
  );
  const isSttIssued = Boolean(issuedStt);
  const [surveyOpen, setSurveyOpen] = useState(false);
  // Rincian STT (nomor, tanggal) baru tampil setelah seluruh survei terisi; anggap terkunci sampai terbukti tidak.
  const [surveyLocked, setSurveyLocked] = useState(true);
  useEffect(() => {
    if (!issuedStt) return undefined;
    let active = true;
    publisherSurveyApi.listForRegistration(data.id)
      .then((res) => { if (active) setSurveyLocked((res.data || []).some((s) => !s.answered)); })
      .catch(() => { if (active) setSurveyLocked(false); }); // backend tetap menegakkan gerbang survei
    return () => { active = false; };
  }, [data.id, issuedStt?.id]);

  // Survei bisa juga diselesaikan dari arsip dokumen di bawah banner ini.
  useEffect(() => {
    const unlock = (e) => { if (e.detail === data.id) setSurveyLocked(false); };
    window.addEventListener(SURVEY_COMPLETED_EVENT, unlock);
    return () => window.removeEventListener(SURVEY_COMPLETED_EVENT, unlock);
  }, [data.id]);

  // Backend menolak unduhan STT (409) selama survei belum terisi; tampilkan pop-up survei lalu ulangi unduhan.
  const downloadStt = () => fileApi.downloadDocument(issuedStt.id, `${issuedStt.document_no || 'STT-LPMQ'}.pdf`)
    .catch((err) => (err.status === 409 && /survei/i.test(err.message) ? setSurveyOpen(true) : showToast(err.message, 'danger')));

  // Laporan cetak hanya tampil di sub-tab Dokumen Resmi (atau Semua); pindah dulu ke sana, baru gulir.
  const scrollToPrintingReport = () => {
    handleTabChange?.('dokumen', 'official');
    setTimeout(() => {
      document.getElementById('printing-report-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  const downloadLabel = (bentuk) => fileApi.downloadSttLabel(issuedStt.id, bentuk).catch((err) => showToast(err.message, 'danger'));

  const revokedStt = !isSttIssued && data.official_documents?.find((d) => d.document_type === 'SURAT_TANDA_TASHIH' && d.status === 'REVOKED');
  if (revokedStt) {
    const alasan = revokedStt.content_snapshot?.revocation?.reason;
    return (
      <div role="alert" className="rounded-2xl border border-civic-dangerLine bg-civic-dangerSoft p-5 flex items-start gap-3">
        <AlertTriangle className="w-5 h-5 text-civic-danger shrink-0 mt-0.5" />
        <div className="space-y-1 text-xs text-ink">
          <h2 className="text-sm font-bold text-civic-danger">Surat Tanda Tashih {revokedStt.document_no} dicabut oleh LPMQ</h2>
          {alasan && <p>Alasan: {alasan}</p>}
          <p>QR di STT dan di cover mushaf sekarang menampilkan "TIDAK BERLAKU (DICABUT)". STT ini tidak dapat diperpanjang. Hentikan pencetakan dan hubungi LPMQ.</p>
        </div>
      </div>
    );
  }
  if (!isSttIssued) return null;
  if (issuedStt.valid_until && new Date(issuedStt.valid_until) < new Date()) {
    const berakhir = new Date(issuedStt.valid_until).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });
    return (
      <div className="rounded-2xl border border-civic-warningLine bg-civic-warningSoft p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Clock className="w-5 h-5 text-civic-warning shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs text-ink">
            <h2 className="text-sm font-bold text-civic-warning">Masa berlaku Surat Tanda Tashih berakhir {berakhir}</h2>
            <p>Cetakan sebelum tanggal {berakhir} tetap sah. Untuk mencetak lagi, ajukan ulang mushaf ini untuk perpanjangan tanda tashih.</p>
          </div>
        </div>
        <Link to={`/publisher/new-registration?perpanjangan=${encodeURIComponent(data.registration_no || '')}`} className="shrink-0">
          <Button variant="primary" size="md" className="font-bold">Ajukan Perpanjangan</Button>
        </Link>
      </div>
    );
  }
  return (
    <>
      {/* Banner Ucapan Selamat & Download STT Resmi (Paket B-18) */}
        <div className="rounded-2xl border border-civic-successLine bg-civic-successSoft/30 p-6 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="p-3 bg-brand-fill text-white rounded-xl shadow-xs shrink-0 mt-0.5">
                <Sparkles className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-bold bg-civic-successSoft text-civic-success border border-civic-successLine">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Surat Tanda Tashih Resmi Diterbitkan
                </div>
                <h2 className="text-lg font-black text-ink">
                  Selamat! Naskah Anda Telah Resmi Memperoleh Tanda Tashih
                </h2>
                <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
                  Mushaf Al-Qur'an ini telah dinyatakan sah dan memenuhi standar tashih LPMQ Kementerian Agama Republik Indonesia. Dokumen tanda tashih resmi telah dilengkapi kode QR verifikasi publik dan berkekuatan hukum penuh.
                </p>
              </div>
            </div>

            {issuedStt && (
              <Button
                variant="primary"
                size="md"
                onClick={surveyLocked ? () => setSurveyOpen(true) : downloadStt}
                className="font-bold shrink-0 shadow-xs flex items-center gap-2"
              >
                <ShieldCheck className="w-4 h-4 text-brand-100" />
                <span>{surveyLocked ? 'Isi Survei untuk Membuka Surat Tanda Tashih' : 'Unduh Surat Tanda Tashih Resmi (PDF)'}</span>
              </Button>
            )}
          </div>

          {issuedStt && surveyLocked && (
            <p className="pt-3 border-t border-civic-successLine text-xs text-ink-muted">
              Isi survei kepuasan layanan terlebih dahulu untuk melihat dan mengunduh Surat Tanda Tashih.
            </p>
          )}

          {issuedStt && !surveyLocked && (
            <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-civic-successLine text-xs text-ink-muted">
              <div>
                Nomor Dokumen: <strong className="font-mono text-ink">{issuedStt.document_no}</strong>
              </div>
              <span>•</span>
              <div>
                Tanggal Terbit: <strong className="text-ink">{issuedStt.issued_at ? new Date(issuedStt.issued_at).toLocaleDateString('id-ID') : '-'}</strong>
              </div>
              <span>•</span>
              <div>
                Masa Berlaku: <strong className="text-ink">{issuedStt.valid_until ? new Date(issuedStt.valid_until).toLocaleDateString('id-ID') : '3 Tahun'}</strong>
              </div>
            </div>
          )}

          {!surveyLocked && (
            <div className="p-4 bg-white/80 border border-line rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div>
                <h3 className="text-ink font-bold">Label Tashih untuk Cover Mushaf</h3>
                <p className="text-ink-muted mt-0.5 max-w-xl">
                  Pilih salah satu bentuk, lalu cetak pada mushaf. Tersedia satu halaman per ukuran mushaf; cocokkan kodenya dengan STT.
                  Ukuran file adalah ukuran terkecil: boleh diperbesar, jangan diperkecil agar QR tetap terbaca.
                </p>
              </div>
              <div className="flex flex-col gap-2 shrink-0">
                <Button variant="outline" size="sm" onClick={() => downloadLabel('portrait')} className="text-xs font-semibold">
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Tegak, untuk punggung (22 × 32 mm)
                </Button>
                <Button variant="outline" size="sm" onClick={() => downloadLabel('landscape')} className="text-xs font-semibold">
                  <Download className="w-3.5 h-3.5 mr-1" />
                  Mendatar, untuk pojok cover depan (42 × 22 mm)
                </Button>
              </div>
            </div>
          )}

          {/* Kartu Peringatan Kewajiban 5 Eksemplar Fisik (Batas Waktu: 30 Hari Kalender) */}
          <div className="p-4 bg-white/80 border border-civic-warningLine rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              <Clock className="w-4 h-4 text-civic-warning shrink-0 mt-0.5" />
              <div>
                <strong className="text-ink font-bold block">
                  Kewajiban Pengiriman 5 Eksemplar Fisik (Batas Waktu: 30 Hari Kalender)
                </strong>
                <span className="text-ink-muted text-2xs block mt-0.5">
                  Penerbit wajib mengirimkan 5 eksemplar cetak fisik hasil penerbitan dan mengisi pelaporan realisasi oplah ke LPMQ dalam waktu 30 hari kalender sejak Surat Tanda Tashih terbit.
                </span>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={scrollToPrintingReport}
              className="text-xs font-semibold text-civic-warning border-civic-warningLine hover:bg-civic-warningSoft shrink-0"
            >
              <ArrowDown className="w-3.5 h-3.5 mr-1" />
              Isi Laporan Cetak
            </Button>
          </div>
        </div>

      <PublisherSurveyDialog
        registrationId={data.id}
        isOpen={surveyOpen}
        onClose={() => setSurveyOpen(false)}
        stt={issuedStt}
        dumiLetter={data.official_documents?.find((d) => d.document_type === 'DUMMY_RESULT_LETTER' && d.status === 'ISSUED')}
        onCompleted={() => setSurveyLocked(false)}
      />
    </>
  );
}
