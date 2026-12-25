import React from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Send,
  CheckCircle2,
  Printer,
  AlertTriangle,
  Clock,
  CreditCard,
  BookOpen,
  Truck,
  Download,
  ArrowDown,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { fileApi } from '@/api/file.api';
import { showToast } from '@/components/ui/toast';
import { formatDocumentType } from '@/lib/glossary';

// Surat terbaru = versi tertinggi, tie-break created_at terbaru.
const latestReturnLetter = (documents = []) => documents
  .filter((d) => d.document_type === 'REVISION_RETURN_LETTER')
  .sort((a, b) => (b.version || 0) - (a.version || 0) || new Date(b.created_at || 0) - new Date(a.created_at || 0))[0];

const tanggal = (value) => (value
  ? new Date(value).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
  : '-');

// Surat hasil sidang baru terbit setelah keputusan sidang final, jadi selalu sudah bertanda tangan:
// oleh Kepala LPMQ bila keputusan disahkan lewat paraf (pemaraf_name terisi), selain itu a.n. Kepala oleh distributor.
// Sama dengan blok tanda tangan di PDF surat (tashih-letter-pdf.service.js).
const letterSignature = (letter) => {
  const snap = letter.content_snapshot || {};
  const signed = (letter.signatories || []).find((s) => s.signing_status === 'SIGNED');
  if (signed) return { by: signed.name_position_snapshot || signed.signer?.name || 'Kepala LPMQ', at: signed.signed_at || letter.issued_at };
  const at = letter.issued_at || snap.created_at || letter.created_at;
  if (snap.pemaraf_name || !snap.distributor_name) return { by: snap.kepala_name || 'Kepala LPMQ', at };
  return { by: `a.n. Kepala LPMQ oleh ${snap.distributor_name}`, at };
};

// Pindah ke seksi tab Dokumen & Berkas lalu gulir ke bagiannya (tab sudah aktif pun tetap bergulir).
const scrollToSection = (handleTabChange, sub, ids) => {
  handleTabChange('dokumen', sub);
  setTimeout(() => {
    const el = ids.map((id) => document.getElementById(id)).find(Boolean);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 50);
};

export function PublisherStatusAlerts({
  data,
  action,
  editable,
  revision,
  revisionNote,
  tashihRevision = false,
  requiredFiles,
  actionLoading,
  showPhysicalReceipt,
  handleTabChange,
}) {
  const returnLetter = latestReturnLetter(data.official_documents);
  const returnLetterSignature = returnLetter ? letterSignature(returnLetter) : null;
  // Judul surat mengikuti tahap sidang yang baru selesai (Naskah Awal / Perbaikan / Dumi).
  const returnKind = returnLetter?.content_snapshot?.revision_kind || data.revision_kind;
  const returnLetterName = formatDocumentType('REVISION_RETURN_LETTER', returnLetter?.content_snapshot || returnKind);
  const returnRound = returnLetter?.content_snapshot?.revision_round || returnLetter?.version || data.revision_round || 1;
  const goToDispatchForm = () => scrollToSection(handleTabChange, 'physical', ['form-kirim-naskah', 'section-physical-master']);
  // Revisi hasil sidang dikirim lewat naskah fisik; revisi verifikasi lewat unggah berkas digital lalu ajukan ulang.
  const goToRevisionAction = () => (tashihRevision
    ? goToDispatchForm()
    : scrollToSection(handleTabChange, 'digital', ['section-digital-files']));
  const downloadReturnLetter = () => {
    fileApi.downloadDocument(returnLetter.id, `${returnLetter.document_no || 'Surat-Pengembalian'}.pdf`)
      .catch((err) => showToast(err.message || 'Surat tidak dapat diunduh.', 'danger'));
  };

  return (
    <>
      {/* 1. Hero Next Action Card (Langkah Anda Saat Ini - DRAFT) */}
      {data.status === 'DRAFT' && (
        <section className="rounded-xl border border-brand-200 bg-brand-50/70 p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-200/80 pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-brand-800 text-white flex items-center justify-center shrink-0">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-ink text-sm">
                  Langkah Anda Saat Ini: Lengkapi Berkas Naskah & Ajukan
                </h2>
                <p className="text-xs text-ink-muted">
                  Naskah berstatus Draf. Unggah berkas digital wajib di bawah ini sebelum mengirim permohonan ke LPMQ.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-white border border-brand-200 text-brand-800 shadow-2xs">
              Menunggu Berkas Penerbit
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${
                data.manuscript_files?.some((f) => f.type === 'COVER')
                  ? 'bg-brand-50 text-brand-800 border-brand-100'
                  : 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
              }`}>
                {data.manuscript_files?.some((f) => f.type === 'COVER') ? '✓ Sampul Terunggah' : '⚠️ Sampul Belum Diunggah'}
              </span>
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium ${
                data.manuscript_files?.some((f) => f.type === 'SAMPLE_PAGE_1_5')
                  ? 'bg-brand-50 text-brand-800 border-brand-100'
                  : 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
              }`}>
                {data.manuscript_files?.some((f) => f.type === 'SAMPLE_PAGE_1_5') ? '✓ Sampel Hal 1–3 Terunggah' : '⚠️ Sampel Hal 1–3 Belum Diunggah'}
              </span>
            </div>

            <p className="text-xs text-ink-muted">
              {requiredFiles
                ? 'Berkas wajib lengkap. Silakan kirimkan permohonan pada formulir di bawah.'
                : 'Lengkapi berkas wajib di tab di bawah untuk mengirimkan permohonan.'}
            </p>
          </div>
        </section>
      )}

      {/* 2. Tahapan Wajib Pengiriman Berkas Fisik (READY_FOR_VERIFICATION) */}
      {data.status === 'READY_FOR_VERIFICATION' && (
        <section className="rounded-xl border border-civic-warningLine bg-civic-warningSoft/60 p-5 space-y-3.5 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-civic-warningLine pb-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-civic-warning text-white flex items-center justify-center shrink-0">
                <Send className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-bold text-ink text-sm">
                  Tahapan Pengiriman Berkas Fisik ke LPMQ
                </h2>
                <p className="text-xs text-ink-muted">
                  Proses verifikasi resmi oleh verifikator LPMQ dimulai setelah naskah master fisik diterima di LPMQ.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
                data.physical_master_intake?.status === 'RECEIVED' || data.physical_dispatch_status === 'DISPATCHED'
                  ? 'bg-brand-100 text-brand-800 border-brand-100'
                  : 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
              }`}>
                {data.physical_master_intake?.status === 'RECEIVED'
                  ? 'Master Fisik Diterima LPMQ · Menunggu Penugasan'
                  : data.physical_dispatch_status === 'DISPATCHED'
                    ? 'Berkas Dikirim · Menunggu Penerimaan LPMQ'
                    : 'Menunggu Pengiriman Berkas Fisik'}
              </span>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  handleTabChange('dokumen', 'physical');
                  setTimeout(() => {
                    const el = document.getElementById('section-physical-master');
                    if (el) el.scrollIntoView({ behavior: 'smooth' });
                  }, 50);
                }}
                className="text-xs font-bold"
              >
                Lihat Penyerahan Berkas Fisik
              </Button>
            </div>
          </div>

          <div className="p-4 bg-white rounded-xl border border-civic-warningLine text-xs text-ink space-y-2">
            <p className="font-bold text-brand-800 flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-brand-700" />
              {data.physical_master_intake?.status === 'RECEIVED'
                ? 'Master Fisik Diterima LPMQ'
                : data.physical_dispatch_status === 'DISPATCHED'
                  ? 'Konfirmasi Pengiriman Berkas Tercatat di Sistem'
                  : 'Petunjuk Pengiriman Master Fisik'}
            </p>
            <p className="text-ink-muted leading-relaxed">
              {data.physical_master_intake?.status === 'RECEIVED'
                ? 'Master fisik telah diterima LPMQ. Langkah berikutnya: petugas menugaskan verifikator untuk memulai pemeriksaan naskah.'
                : 'Langkah berikutnya: petugas LPMQ menerima dan memeriksa master fisik yang dikirimkan. Silakan cek bagian Penyerahan Berkas Fisik di bawah untuk memeriksa status atau mengisi nomor resi pengiriman.'}
            </p>
            {data.physical_master_intake?.status === 'RECEIVED' && (
              <Button type="button" variant="outline" size="sm" onClick={showPhysicalReceipt} disabled={actionLoading} className="text-xs">
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Lihat / Cetak PDF Tanda Terima Fisik
              </Button>
            )}
          </div>
        </section>
      )}

      {/* 3. Revision Callout Box */}
      {revision && (
        <section className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-5 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-4 flex-wrap md:flex-nowrap border-b border-civic-warningLine/70 pb-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-civic-warning shrink-0" />
              <h2 className="font-bold text-civic-warning text-sm">Catatan perbaikan</h2>
            </div>
            <button
              type="button"
              onClick={goToRevisionAction}
              title={tashihRevision ? 'Ke formulir kirim naskah fisik perbaikan' : 'Ke bagian unggah berkas perbaikan'}
              className="group inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 bg-civic-warning hover:bg-civic-warning/90 active:bg-civic-warning/80 text-white font-semibold text-xs md:text-sm shadow-sm hover:shadow-md active:scale-[0.98] border border-civic-warning whitespace-nowrap cursor-pointer transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-civic-warning"
            >
              <span>Perlu Revisi Penerbit</span>
              <ArrowDown className="w-3.5 h-3.5 shrink-0 transition-transform duration-150 group-hover:translate-y-0.5" aria-hidden="true" />
            </button>
          </div>
          <p className="text-xs text-civic-warning whitespace-pre-wrap break-words leading-relaxed pl-7">
            {revisionNote ||
              'Petugas meminta perbaikan. Hubungi pengelola layanan bila rincian belum tersedia.'}
          </p>
          <p className="text-xs text-civic-warning font-medium pl-7">
            {tashihRevision
              ? 'Kirim naskah fisik perbaikan melalui bagian Master Fisik & Resi. Setelah diterima Admin, naskah diteruskan ke Distributor.'
              : 'Unggah versi terbaru tanpa menghapus riwayat berkas, kemudian ajukan ulang pada bagian Kirim Permohonan di bawah.'}
          </p>
        </section>
      )}

      {/* 4. In Verification Callout */}
      {['IN_VERIFICATION', 'VERIFICATION_ASSIGNED', 'WAITING_VERIFICATION_APPROVAL'].includes(data.status) && (
        <section className="rounded-xl border border-civic-infoLine bg-civic-infoSoft/60 p-5 space-y-2 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <Clock className="w-5 h-5 text-civic-info shrink-0" />
            <div>
              <h2 className="font-bold text-ink text-sm">Sedang Dalam Pemeriksaan Verifikator LPMQ</h2>
              <p className="text-xs text-ink-muted">
                Tim verifikator LPMQ sedang menelaah kelengkapan administrasi dan fisik naskah Anda. Anda akan diberitahu jika diperlukan perbaikan berkas atau saat penetapan biaya PNBP diterbitkan.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 5. Awaiting Payment Callout */}
      {['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'VERIFICATION_APPROVED'].includes(data.status) && (
        <section className="rounded-xl border border-brand-200 bg-brand-50/70 p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-brand-200/80 pb-3">
            <div className="flex items-center gap-2.5">
              <CreditCard className="w-5 h-5 text-brand-800 shrink-0" />
              <div>
                <h2 className="font-bold text-ink text-sm">
                  {data.status === 'PAYMENT_VERIFICATION'
                    ? 'Bukti Pembayaran Sedang Diverifikasi'
                    : 'Verifikasi Disetujui: Menunggu Pembayaran PNBP'}
                </h2>
                <p className="text-xs text-ink-muted">
                  {data.status === 'PAYMENT_VERIFICATION'
                    ? 'Bukti transfer pembayaran PNBP Anda telah dikirim dan sedang menunggu verifikasi oleh petugas keuangan LPMQ.'
                    : 'Surat Ketetapan Tarif PNBP telah disetujui. Silakan selesaikan pembayaran agar naskah dapat dijadwalkan untuk sidang pentashihan.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Link
                to={`/publisher/billing?registration_id=${data.id}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-800 hover:bg-brand-900 text-white text-xs font-bold transition-colors shadow-2xs"
              >
                <CreditCard className="w-3.5 h-3.5" />
                {data.status === 'PAYMENT_VERIFICATION' ? 'Lihat Status Tagihan' : 'Konfirmasi Pembayaran'}
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* 6. Tashih in progress Callout */}
      {['TASHIH_IN_PROGRESS', 'WAITING_DISTRIBUTION', 'WAITING_DISTRIBUTOR_RECEIPT'].includes(data.status) && (
        <section className="rounded-xl border border-brand-200 bg-brand-50/50 p-5 space-y-3 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-brand-800 shrink-0" />
            <div>
              <h2 className="font-bold text-ink text-sm">Naskah Sedang Dalam Proses Pentashihan</h2>
              <p className="text-xs text-ink-muted">
                Tim Pentashih LPMQ sedang melakukan penelaahan detail setiap juz, teks ayat, harakat, dan tanda baca naskah Al-Qur'an. Anda dapat memantau riwayat telaah pada tab Riwayat Proses.
              </p>
            </div>
          </div>

          {/* Durasi & Batas Waktu Naskah Awal */}
          <div className="p-3 bg-white rounded-lg border border-brand-100 text-xs space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-ink-muted font-medium">Estimasi Target Penyelesaian Naskah Awal:</span>
              <strong className="text-brand-900 font-mono">
                {data.initial_deadline
                  ? new Date(data.initial_deadline).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                  : data.sla_deadline
                  ? new Date(data.sla_deadline).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                  : `${data.service_type?.sla_days || 30} Hari Kerja (Dihitung H+1 Pembayaran)`}
              </strong>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed italic border-t border-line/60 pt-1.5">
              <strong>Catatan:</strong> Informasi durasi di atas merupakan estimasi penyelesaian naskah awal. Apabila pada proses pentashihan ditemukan koreksi yang memerlukan perbaikan oleh penerbit, batas waktu perbaikan akan dicantumkan secara khusus pada Surat Hasil Tashih resmi.
            </p>
          </div>
        </section>
      )}

      {/* 6a. Surat Hasil Sidang (dumi/perbaikan): kotak tersendiri */}
      {['REVISION_REQUIRED', 'WAITING_PUBLISHER_REVISION'].includes(data.status) && returnLetter && (
        <section
          aria-label={returnLetterName}
          className="rounded-xl border border-brand-200 bg-white p-5 space-y-3 shadow-2xs"
        >
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line pb-3">
            <div className="flex items-start gap-2.5">
              <FileText className="w-5 h-5 text-brand-800 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-bold text-ink text-sm">{returnLetterName}</h2>
                <p className="text-xs text-ink-muted">
                  Surat resmi berisi catatan hasil sidang pentashihan yang harus diperbaiki penerbit.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={downloadReturnLetter}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-brand-800 hover:bg-brand-900 text-white text-xs font-bold transition-colors shadow-2xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Unduh {returnLetterName}
              </button>
              <button
                type="button"
                onClick={() => scrollToSection(handleTabChange, 'official', ['section-official-docs'])}
                className="text-brand-800 hover:underline font-bold text-xs cursor-pointer"
              >
                Lihat di tab Dokumen &rarr;
              </button>
            </div>
          </div>
          <dl className="grid gap-x-6 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-4 text-xs">
            <div>
              <dt className="text-ink-muted">Nomor surat</dt>
              <dd className="font-mono font-semibold text-ink break-all">{returnLetter.document_no || '-'}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Perbaikan</dt>
              <dd className="font-semibold text-ink">
                Ke-{returnRound} ·{' '}
                {returnLetter.content_snapshot?.revision_kind === 'NASKAH_DUMI' ? 'Naskah Dumi' : 'Naskah Perbaikan'}
              </dd>
            </div>
            <div>
              <dt className="text-ink-muted">Tanggal surat</dt>
              <dd className="font-semibold text-ink">{tanggal(returnLetter.issued_at || returnLetter.created_at)}</dd>
            </div>
            <div>
              <dt className="text-ink-muted">Tanda tangan</dt>
              <dd className="font-semibold text-civic-success">
                Ditandatangani {returnLetterSignature.by}{returnLetterSignature.at ? ` · ${tanggal(returnLetterSignature.at)}` : ''}
              </dd>
            </div>
          </dl>
        </section>
      )}

      {/* 6b. Revision Required from Tashih (R-08, BR-24). Pengembalian dari verifikasi/master fisik punya panelnya sendiri. */}
      {['REVISION_REQUIRED', 'WAITING_PUBLISHER_REVISION'].includes(data.status)
        && (data.revision_source === 'TASHIH_REVISION' || (!data.revision_source && returnLetter)) && (
        <section className="rounded-xl border border-civic-warningLine bg-civic-warningSoft/70 p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-civic-warningLine pb-3">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-civic-warning shrink-0" />
              <div>
                <h2 className="font-bold text-ink text-sm">
                  Pengembalian Naskah: Perbaikan Ke-{returnRound} ({returnKind === 'NASKAH_DUMI' ? 'Naskah Dumi' : 'Naskah Perbaikan'})
                </h2>
                <p className="text-xs text-ink-muted">
                  LPMQ telah menerbitkan {returnLetterName}. Silakan lakukan perbaikan naskah sesuai catatan pada surat tersebut.
                </p>
              </div>
            </div>
            {/* Langsung ke formulir pengiriman di bawah: unduh label, unggah rekap, konfirmasi kirim */}
            <button
              type="button"
              onClick={goToDispatchForm}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-civic-warning hover:bg-civic-warning/90 text-white text-xs font-bold transition-colors shadow-2xs cursor-pointer"
            >
              <ArrowDown className="w-3.5 h-3.5" />
              Unduh Label & Kirim Naskah
            </button>
          </div>
          {data.outgoing_tracking_no && (
            <div className="p-3 bg-white/90 rounded-lg border border-civic-warningLine flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <Truck className="w-4 h-4 text-brand-800 shrink-0" />
                <span>
                  Resi Pengembalian Fisik dari LPMQ: <strong className="font-mono text-brand-900">{data.outgoing_tracking_no}</strong> ({data.outgoing_courier || 'Ekspedisi'})
                </span>
              </div>
              <button
                type="button"
                onClick={() => scrollToSection(handleTabChange, 'physical', ['section-physical-master'])}
                className="text-brand-800 hover:underline font-bold text-xs cursor-pointer"
              >
                Lihat Detail Pengiriman &rarr;
              </button>
            </div>
          )}
          <div className="p-3 bg-white rounded-lg border border-civic-warningLine/70 text-xs space-y-1">
            <p className="font-semibold text-civic-warning">
              Tenggat Waktu Perbaikan: Mengikuti tanggal yang tercantum pada {returnLetterName}.
            </p>
            <p className="text-xs text-ink-muted">
              Setelah naskah diperbaiki, serahkan kembali master naskah perbaikan untuk pemeriksaan siklus berikutnya.
            </p>
          </div>
        </section>
      )}

      {data.status === 'REJECTED' && (
        <section
          role="status"
          aria-label="Permohonan ditolak"
          className="rounded-xl border border-civic-dangerLine bg-civic-dangerSoft/60 p-5 space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-civic-danger shrink-0 mt-0.5" />
            <div>
              <h2 className="font-bold text-ink text-sm">Permohonan Ditolak pada Verifikasi Awal</h2>
              <p className="text-xs text-ink-muted mt-1">
                Permohonan ini tidak dapat diajukan ulang. Baca surat penolakan dan Berita Acara pada tab Dokumen & Berkas sebelum membuat permohonan baru.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => handleTabChange('dokumen', 'official')}
            className="text-xs font-bold text-brand-800 hover:underline cursor-pointer"
          >
            Lihat surat penolakan dan Berita Acara
          </button>
        </section>
      )}

      {action && !editable && (
        <Link
          to={action.path}
          className="inline-flex rounded-xl bg-brand-800 hover:bg-brand-900 text-white px-4 py-2.5 text-xs font-bold shadow-xs transition-colors"
        >
          {action.label}
        </Link>
      )}
    </>
  );
}
