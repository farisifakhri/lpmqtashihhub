import React, { useState } from 'react';
import {
  PackageCheck,
  BookOpen,
  MapPin,
  Printer,
  Truck,
  CheckCircle2,
  Download,
  Send,
  AlertCircle,
  Upload,
  FileText,
  ArrowUp,
  Loader2,
} from 'lucide-react';
import { fileApi } from '@/api/file.api';
import { registrationApi } from '@/api/registration.api';
import { tashihApi } from '@/api/tashih.api';
import { Button } from '@/components/ui/Button';
import { formatRegistrationStatus } from '@/lib/glossary';
import { registrationNoLabel } from '@/lib/registration-number';
import { storedFileName } from '@/lib/stored-file-name';

// Koreksi resi keluar setelah tercatat: nomor resi kerap salah ketik atau diganti kurir,
// dan tetap dapat diperbaiki meski tahapannya sudah selesai.
function OutgoingDispatchEditor({ data, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [form, setForm] = useState({
    outgoing_courier: data.outgoing_courier || '',
    outgoing_tracking_no: data.outgoing_tracking_no || '',
    outgoing_notes: data.outgoing_notes || '',
  });

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      await tashihApi.recordOutgoingDispatch(data.id, {
        outgoing_courier: form.outgoing_courier.trim(),
        outgoing_tracking_no: form.outgoing_tracking_no.trim(),
        outgoing_notes: form.outgoing_notes.trim() || undefined,
        // Tanggal kirim asli dipertahankan; koreksi ini hanya untuk kurir, resi, dan catatan.
        ...(data.outgoing_dispatch_date ? { outgoing_dispatch_date: data.outgoing_dispatch_date } : {}),
      });
      setEditing(false);
      onSaved?.();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan perubahan nomor resi.');
    } finally {
      setSaving(false);
    }
  };

  if (!editing) {
    return (
      <div className="flex justify-end">
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
          Perbaiki Nomor Resi
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} aria-label="Perbaiki resi keluar" className="space-y-3 rounded-lg border border-civic-infoLine/70 bg-white p-3.5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="outgoing-courier" className="mb-1 block text-xs font-bold text-ink">Kurir / Ekspedisi</label>
          <input id="outgoing-courier" type="text" required maxLength={100}
            className="w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-sm text-ink"
            value={form.outgoing_courier}
            onChange={(e) => setForm({ ...form, outgoing_courier: e.target.value })} />
        </div>
        <div>
          <label htmlFor="outgoing-tracking-no" className="mb-1 block text-xs font-bold text-ink">Nomor Resi</label>
          <input id="outgoing-tracking-no" type="text" required maxLength={100}
            className="w-full rounded-lg border border-line-strong bg-white px-3 py-2 font-mono text-sm text-ink"
            value={form.outgoing_tracking_no}
            onChange={(e) => setForm({ ...form, outgoing_tracking_no: e.target.value })} />
        </div>
      </div>
      <div>
        <label htmlFor="outgoing-notes" className="mb-1 block text-xs font-bold text-ink">Catatan (opsional)</label>
        <input id="outgoing-notes" type="text" maxLength={1000}
          className="w-full rounded-lg border border-line-strong bg-white px-3 py-2 text-sm text-ink"
          value={form.outgoing_notes}
          onChange={(e) => setForm({ ...form, outgoing_notes: e.target.value })} />
      </div>
      {error && <p className="text-xs text-civic-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(false)}>Batal</Button>
        <Button type="submit" size="sm" disabled={saving}>{saving ? 'Menyimpan…' : 'Simpan Perubahan'}</Button>
      </div>
    </form>
  );
}

// Varian label mengikuti tahap pengajuan, sama seperti pilihan awal di ShippingLabelDialog.
export const labelVariant = (registration) => {
  if (registration?.revision_kind === 'NASKAH_DUMI') return 'dumi';
  if (registration?.status === 'REVISION_REQUIRED' || registration?.revision_source === 'TASHIH_REVISION' || registration?.revision_round > 0) return 'perbaikan';
  return 'perdana';
};

export function PublisherPhysicalMasterTab({
  data,
  onOutgoingDispatchSaved,
  volumeCount,
  setVolumeCount,
  busy,
  savePhysical,
  physicalFormError,
  actionLoading,
  showPhysicalReceipt,
  dispatchData,
  setDispatchData,
  handleDispatch,
  dispatchError,
  setShowShippingLabel,
}) {
  const [downloadedSession, setDownloadedSession] = useState(false);
  const isLabelDownloaded = Boolean(
    data?.foreign_metadata?.shipping_label_downloaded_at || downloadedSession
  );
  const [uploadingRecap, setUploadingRecap] = useState(false);
  const [recapFileName, setRecapFileName] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState('');

  const [dragOver, setDragOver] = useState(false);

  // Putaran perbaikan = nomor surat hasil sidang terakhir; rekap per putaran disimpan backend dengan nomor yang sama.
  const returnLetter = (data?.official_documents || [])
    .filter((d) => d.document_type === 'REVISION_RETURN_LETTER')
    .sort((a, b) => (b.version || 0) - (a.version || 0))[0];
  const recapRound = returnLetter?.content_snapshot?.revision_round || returnLetter?.version || data?.revision_round || 1;
  const currentRecap = (data?.publisher_revision_recaps || []).find((r) => r.round_number === recapRound);
  const recapName = recapFileName || currentRecap?.recap_file?.file_name || (currentRecap ? 'Berkas rekapitulasi' : '');
  const hasRecap = Boolean(recapFileName || currentRecap || dispatchData?.recap_file_id);
  const recapFileId = dispatchData?.recap_file_id || currentRecap?.recap_file_id;
  const scrollToRecapCard = () => document.getElementById('kartu-rekap-perbaikan')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

  const handleRecapUpload = async (e) => {
    const file = e.target.files?.[0] || e.dataTransfer?.files?.[0];
    if (e.target?.value !== undefined) e.target.value = '';
    if (!file) return;
    setUploadingRecap(true);
    setUploadError('');
    setUploadSuccessMsg('');
    try {
      const res = await fileApi.upload(file);
      const fileId = res?.data?.id || res?.id;
      setDispatchData({ ...dispatchData, recap_file_id: fileId });
      setRecapFileName(file.name);
      if (['REVISION_REQUIRED', 'WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION'].includes(data?.status) && data?.id) {
        await registrationApi.uploadPublisherRevisionRecap(data.id, { recap_file_id: fileId });
        setUploadSuccessMsg('Berkas rekapitulasi perbaikan berhasil diunggah dan disimpan ke sistem.');
      }
    } catch (err) {
      setUploadError(err.message || 'Gagal mengunggah berkas rekapitulasi perbaikan.');
    } finally {
      setUploadingRecap(false);
    }
  };

  const handleOpenShippingLabel = () => {
    setDownloadedSession(true);
    if (setShowShippingLabel) {
      setShowShippingLabel(true);
    }
  };

  // Penerbit langsung mengunduh PDF label dari formulir pengiriman, tanpa membuka pratinjau.
  const [labelDownloading, setLabelDownloading] = useState(false);
  const [labelError, setLabelError] = useState('');
  const handleDownloadLabel = async () => {
    setLabelDownloading(true);
    setLabelError('');
    try {
      const variant = labelVariant(data);
      const safeRegNo = (data.registration_no || data.id).replace(/[^a-zA-Z0-9_-]/g, '-');
      const prefix = variant === 'dumi' ? 'Label-Pengiriman-Dumi' : variant === 'perbaikan' ? 'Label-Pengiriman-Perbaikan' : 'Label-Pengiriman';
      await registrationApi.downloadShippingLabelPdf(data.id, `${prefix}-${safeRegNo}.pdf`, variant === 'perdana' ? undefined : variant);
      setDownloadedSession(true);
    } catch (err) {
      setLabelError(err.message || 'Gagal mengunduh label pengiriman.');
    } finally {
      setLabelDownloading(false);
    }
  };

  const isRevisionRequired = ['REVISION_REQUIRED', 'WAITING_DISTRIBUTOR_RECEIPT', 'WAITING_DISTRIBUTION'].includes(data?.status);
  // Sama dengan status yang diizinkan backend declarePhysicalMaster; tetap terbuka setelah pengajuan dikirim.
  const canDeclareVolume = ['DRAFT', 'READY_FOR_VERIFICATION', 'REVISION_REQUIRED'].includes(data?.status)
    && data.physical_master_intake?.status !== 'RECEIVED';
  const canDispatchPhysical = ['READY_FOR_VERIFICATION', 'REVISION_REQUIRED'].includes(data?.status);

  return (
    <div className="space-y-6">
      {/* Petunjuk & Alamat Kantor Penerimaan LPMQ */}
      <section className="rounded-xl border border-line bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-3">
          <div>
            <h2 className="font-bold text-ink text-sm flex items-center gap-2">
              <PackageCheck className="w-4 h-4 text-brand-800" />
              Petunjuk & Ketentuan Master Fisik
            </h2>
            <p className="text-xs text-ink-muted mt-0.5">
              Sesuai SOP LPMQ Kemenag RI, pemeriksaan fisik naskah memerlukan master fisik lengkap.
            </p>
          </div>
          <span className={`text-xs font-bold px-2.5 py-1 rounded-md border ${
            data.physical_master_intake?.status === 'RECEIVED'
              ? 'bg-brand-100 text-brand-800 border-brand-200'
              : data.physical_dispatch_status === 'DISPATCHED'
                ? 'bg-civic-infoSoft text-civic-info border-civic-infoLine'
                : 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
          }`}>
            {data.physical_master_intake?.status === 'RECEIVED'
              ? 'Master Fisik Diterima LPMQ'
              : data.physical_dispatch_status === 'DISPATCHED'
                ? 'Berkas Dikirim · Menunggu Penerimaan'
                : 'Menunggu Pengiriman Berkas Fisik'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="p-4 bg-canvas rounded-xl border border-line space-y-2">
            <p className="font-bold text-ink flex items-center gap-1.5">
              <BookOpen className="w-4 h-4 text-brand-700" />
              Ketentuan Master Fisik:
            </p>
            <ul className="list-disc list-inside space-y-1 text-ink-muted leading-relaxed text-xs">
              <li>Dicetak pada kertas ukuran <strong>A4</strong> dengan resolusi tinggi dan jelas.</li>
              <li>Naskah wajib dijilid rapi <strong>per juz</strong> (total 30 jilid).</li>
              <li>Mencantumkan lembar tanda terima/nomor registrasi: <strong className="font-mono text-ink">{data.registration_no || 'terbit setelah permohonan dikirim'}</strong>.</li>
              <li>Pastikan kondisi fisik rapi, tidak ada halaman hilang atau tinta buram.</li>
            </ul>
          </div>

          <div className="p-4 bg-canvas rounded-xl border border-line space-y-2">
            <p className="font-bold text-ink flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-brand-700" />
              Alamat Penyerahan / Pengiriman:
            </p>
            <div className="text-ink-muted space-y-1 text-xs leading-relaxed">
              <p className="font-bold text-ink">Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ)</p>
              <p>Gedung Bayt Al-Qur'an & Museum Istiqlal, Jl. Raya TMII Pintu I</p>
              <p>Kel. Pinang Ranti, Kec. Makasar, Jakarta Timur 13560</p>
              <p className="pt-1 text-ink">Jam Layanan: Senin – Kamis 07.30 – 16.00 WIB, Jumat 07.30 – 16.30 WIB</p>
              <p>Istirahat: Senin – Kamis 12.00 – 13.00, Jumat 11.30 – 13.00</p>
            </div>
          </div>
        </div>
      </section>

      {/* Resi Keluar Distributor: Informasi Naskah Fisik Dikirim Kembali ke Penerbit (B-07) */}
      {data.outgoing_tracking_no && (
        <section className="rounded-xl border border-civic-infoLine bg-civic-infoSoft/70 p-5 space-y-3 shadow-2xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-civic-infoLine pb-3">
            <div className="flex items-center gap-2.5">
              <Truck className="w-5 h-5 text-civic-info shrink-0" />
              <div>
                <h2 className="font-bold text-ink text-sm">
                  Pengembalian Naskah Fisik oleh LPMQ (Resi Keluar)
                </h2>
                <p className="text-xs text-ink-muted">
                  Tim Distributor telah mengirimkan naskah fisik beserta risalah catatan hasil tashih ke alamat Anda.
                </p>
              </div>
            </div>
            <span className="text-xs font-bold px-2.5 py-1 rounded-md bg-white border border-civic-infoLine text-civic-info">
              Dalam Pengiriman Kembali
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-white p-3.5 rounded-lg border border-civic-infoLine/70 text-xs">
            <div>
              <span className="text-ink-muted block text-[11px]">Kurir / Ekspedisi:</span>
              <strong className="text-ink font-semibold">{data.outgoing_courier || 'Ekspedisi LPMQ'}</strong>
            </div>
            <div>
              <span className="text-ink-muted block text-[11px]">Nomor Resi:</span>
              <strong className="text-brand-800 font-mono font-bold">{data.outgoing_tracking_no}</strong>
            </div>
            <div>
              <span className="text-ink-muted block text-[11px]">Tanggal Kirim:</span>
              <span className="text-ink font-medium">
                {data.outgoing_dispatch_date
                  ? new Date(data.outgoing_dispatch_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
                  : 'Tercatat di Sistem'}
              </span>
            </div>
          </div>

          {data.outgoing_notes && (
            <div className="p-3 bg-white rounded-lg border border-civic-infoLine/60 text-xs text-ink-muted">
              <span className="font-bold text-ink">Catatan Petugas: </span>
              <span>{data.outgoing_notes}</span>
            </div>
          )}

          <OutgoingDispatchEditor data={data} onSaved={onOutgoingDispatchSaved} />
        </section>
      )}

      {/* Satu-satunya tempat unggah rekapitulasi perbaikan (B-16/B-17): bisa kapan saja selama putaran perbaikan berjalan. */}
      {isRevisionRequired && returnLetter && (
        <section
          id="kartu-rekap-perbaikan"
          aria-label="Rekapitulasi perbaikan penerbit"
          className={`scroll-mt-24 rounded-2xl border bg-white p-5 shadow-2xs transition-colors ${hasRecap ? 'border-brand-200' : 'border-civic-warningLine'}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${hasRecap ? 'bg-brand-800 text-white' : 'bg-civic-warningSoft text-civic-warning'}`}>
                <FileText className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-ink">Rekapitulasi Perbaikan Penerbit</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Daftar butir koreksi sidang yang sudah Anda perbaiki untuk {data?.revision_kind === 'NASKAH_DUMI' ? 'Naskah Dumi' : 'Naskah Perbaikan'} · Perbaikan Ke-{recapRound}
                </p>
              </div>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold ${hasRecap ? 'border-brand-200 bg-brand-50 text-brand-800' : 'border-civic-warningLine bg-civic-warningSoft text-civic-warning'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${hasRecap ? 'bg-brand-700' : 'bg-civic-warning animate-pulse motion-reduce:animate-none'}`} />
              {hasRecap ? 'Tersimpan' : 'Wajib diunggah'}
            </span>
          </div>

          <div className="mt-4">
            {hasRecap && !uploadingRecap ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-canvas p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <CheckCircle2 className="h-5 w-5 shrink-0 text-brand-700" />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink" title={recapName}>{recapName}</p>
                    <p className="text-[11px] text-ink-muted">
                      Perbaikan Ke-{recapRound}{currentRecap?.created_at ? ` · diunggah ${new Date(currentRecap.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {recapFileId && (
                    <button
                      type="button"
                      onClick={() => fileApi.downloadPrivateFile(recapFileId, recapFileName || storedFileName(currentRecap?.recap_file, `Rekap-Perbaikan-Ke-${recapRound}`)).catch((err) => setUploadError(err.message || 'Gagal mengunduh berkas.'))}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 py-1.5 text-xs font-semibold text-ink transition-colors hover:bg-surface-subtle focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                    >
                      <Download className="h-3.5 w-3.5" /> Unduh
                    </button>
                  )}
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-brand-300 bg-white px-3 py-1.5 text-xs font-semibold text-brand-900 transition-colors hover:bg-brand-50 focus-within:ring-2 focus-within:ring-brand-700">
                    <Upload className="h-3.5 w-3.5 text-brand-700" /> Ganti berkas
                    <input type="file" onChange={handleRecapUpload} disabled={busy || uploadingRecap} accept=".pdf,.doc,.docx" className="sr-only" />
                  </label>
                </div>
              </div>
            ) : (
              <label
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy && !uploadingRecap) handleRecapUpload(e); }}
                className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-6 text-center transition-colors focus-within:ring-2 focus-within:ring-brand-700 ${dragOver ? 'border-brand-700 bg-brand-50' : 'border-line-strong bg-canvas hover:border-brand-300 hover:bg-brand-50/40'}`}
              >
                {uploadingRecap
                  ? <Loader2 className="h-6 w-6 animate-spin text-brand-700 motion-reduce:animate-none" />
                  : <Upload className="h-6 w-6 text-brand-700" />}
                <span className="text-xs font-semibold text-ink">
                  {uploadingRecap ? 'Mengunggah & menyimpan…' : 'Tarik berkas ke sini atau klik untuk memilih'}
                </span>
                <span className="text-[11px] text-ink-muted">PDF atau Word · bisa diunggah sebelum maupun sesudah master fisik diterima LPMQ</span>
                <input type="file" onChange={handleRecapUpload} disabled={busy || uploadingRecap} accept=".pdf,.doc,.docx" className="sr-only" />
              </label>
            )}
            {uploadSuccessMsg && <p role="status" className="mt-2 text-xs font-semibold text-brand-800">{uploadSuccessMsg}</p>}
            {uploadError && <p role="alert" className="mt-2 text-xs text-civic-danger">{uploadError}</p>}
          </div>
        </section>
      )}

      <div className="grid lg:grid-cols-2 gap-6 items-stretch">
        {/* Form 1: Pernyataan Jumlah Jilid Master Fisik */}
        <section className="rounded-xl border border-line bg-white p-5 space-y-4 shadow-2xs h-full flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-line pb-3">
              <h3 className="font-bold text-ink text-sm flex items-center gap-2">
                <PackageCheck className="w-4 h-4 text-brand-800" />
                Pernyataan Jumlah Jilid Fisik
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Deklarasikan jumlah jilid master fisik yang diserahkan ke LPMQ.
              </p>
            </div>

            <div className="p-3 bg-canvas rounded-lg border border-line text-xs space-y-1">
              <p className="text-ink">
                Status Saat Ini: <strong>{data.physical_master_intake
                  ? `${data.physical_master_intake.volume_count} Jilid · ${
                      data.physical_master_intake.status === 'RECEIVED'
                        ? 'Telah Diterima LPMQ'
                        : 'Menunggu Verifikasi LPMQ'
                    }`
                  : 'Belum disimpan'}</strong>
              </p>
              {!data.physical_master_intake && canDeclareVolume && (
                <p className="text-xs text-ink-muted">
                  Isi jumlah jilid di bawah lalu simpan. Jumlah ini juga otomatis tercatat saat Anda mengonfirmasi pengiriman.
                </p>
              )}
              {data.physical_master_intake?.received_at && (
                <p className="text-xs text-ink-muted">
                  Diterima LPMQ pada: {new Date(data.physical_master_intake.received_at).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' })} WIB
                </p>
              )}
            </div>

            {canDeclareVolume ? (
              <form onSubmit={savePhysical} className="space-y-3">
                <div>
                  <label htmlFor="publisher-master-count" className="block text-xs font-bold text-ink mb-1">
                    Jumlah jilid master fisik
                  </label>
                  <input
                    id="publisher-master-count"
                    type="number"
                    min="1"
                    max="100"
                    required
                    disabled={busy}
                    value={volumeCount}
                    onChange={(event) => setVolumeCount(event.target.value)}
                    className="w-full rounded-lg border border-line-strong p-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-700/20"
                  />
                </div>
                {physicalFormError && (
                  <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-xs text-civic-danger">
                    {physicalFormError}
                  </p>
                )}
                <Button type="submit" variant="outline" size="sm" disabled={busy} className="text-xs">
                  {busy ? 'Menyimpan...' : 'Simpan pernyataan fisik'}
                </Button>
              </form>
            ) : null}
          </div>

          {data.physical_master_intake?.status === 'RECEIVED' && (
            <div className="pt-3 border-t border-line mt-auto">
              <Button type="button" variant="outline" size="sm" onClick={showPhysicalReceipt} disabled={actionLoading} className="text-xs font-bold text-brand-800">
                <Printer className="w-3.5 h-3.5 mr-1.5 text-brand-700" />
                Lihat / Cetak PDF Tanda Terima Fisik
              </Button>
            </div>
          )}
        </section>

        {/* Form 2: Konfirmasi Pengiriman Berkas Fisik (U-09: Syarat Unduh Label Terlebih Dahulu) */}
        <section id="form-kirim-naskah" className="scroll-mt-6 rounded-xl border border-line bg-white p-5 space-y-4 shadow-2xs h-full flex flex-col justify-between">
          <div className="space-y-4">
            <div className="border-b border-line pb-3">
              <h3 className="font-bold text-ink text-sm flex items-center gap-2">
                <Truck className="w-4 h-4 text-brand-800" />
                {data?.status === 'REVISION_REQUIRED' || data?.revision_source === 'TASHIH_REVISION' ? `Konfirmasi Pengiriman Naskah ${data?.revision_kind === 'NASKAH_DUMI' ? 'Dumi Final' : 'Perbaikan'} (Resi Masuk)` : 'Konfirmasi Pengiriman Berkas Fisik'}
              </h3>
              <p className="text-xs text-ink-muted mt-0.5">
                Catat kurir dan nomor resi pengiriman untuk memudahkan pelacakan berkas.
              </p>
            </div>

            {data.physical_master_intake?.status === 'RECEIVED' || data.physical_dispatch_status === 'DISPATCHED' ? (
              <div className="p-4 bg-brand-50/50 rounded-xl border border-brand-100 text-xs text-ink space-y-2.5">
                <p className="font-bold text-brand-900 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />
                  Konfirmasi Pengiriman Tercatat di Sistem
                </p>
                <div className="text-xs text-ink space-y-1">
                  <p>Metode Pengantaran: <strong>{data.dispatch_courier || 'Antar Langsung ke LPMQ'}</strong></p>
                  {data.dispatch_tracking_no && (
                    <p>Nomor Resi / Keterangan: <strong className="font-mono text-brand-800">{data.dispatch_tracking_no}</strong></p>
                  )}
                  {data.dispatch_date && (
                    <p className="text-ink-muted text-xs">Tanggal Kirim: {new Date(data.dispatch_date).toLocaleDateString('id-ID')}</p>
                  )}
                </div>
                <p className="text-xs text-civic-info font-medium bg-white p-2.5 rounded-lg border border-line">
                  {data.physical_master_intake?.status === 'RECEIVED'
                    ? '✅ Berkas master fisik telah diterima LPMQ dan diverifikasi kelengkapannya.'
                    : '⏳ Berkas dalam proses pengantaran. Petugas LPMQ akan mengonfirmasi saat paket tiba di TMII.'}
                </p>
                <div className="pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleOpenShippingLabel}
                    className="text-xs font-bold text-brand-800 border-brand-300 hover:bg-brand-50"
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5 text-brand-700" />
                    Unduh Label Pengiriman
                  </Button>
                </div>
              </div>
            ) : canDispatchPhysical ? (
              <form onSubmit={handleDispatch} className="space-y-3">
                {/* Notice U-09: Syarat Unduh Label Sebelum Kirim */}
                {!isLabelDownloaded ? (
                  <div className="p-3 rounded-lg bg-civic-warningSoft border border-civic-warningLine text-xs text-civic-warning flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-civic-warning" />
                    <div className="space-y-1">
                      <p className="font-bold">Wajib Unduh Label Pengiriman Terlebih Dahulu:</p>
                      <p className="leading-relaxed">
                        Silakan unduh dan cetak <strong>Label Pengiriman</strong> untuk ditempelkan pada paket naskah fisik sebelum mengonfirmasi pengiriman ke LPMQ.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg bg-brand-50 border border-brand-200 text-xs text-brand-900 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />
                    <span>Label pengiriman telah diunduh. Anda dapat melanjutkan konfirmasi pengiriman di bawah ini.</span>
                  </div>
                )}

                {data.status === 'REVISION_REQUIRED' && returnLetter && (
                  <div className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs ${hasRecap ? 'border-brand-200 bg-brand-50/60' : 'border-civic-warningLine bg-civic-warningSoft'}`}>
                    <div className="flex min-w-0 items-center gap-2">
                      {hasRecap
                        ? <CheckCircle2 className="h-4 w-4 shrink-0 text-brand-700" />
                        : <AlertCircle className="h-4 w-4 shrink-0 text-civic-warning" />}
                      <div className="min-w-0">
                        <p className="font-bold text-ink">Berkas Rekapitulasi Perbaikan Penerbit</p>
                        <p className={`truncate ${hasRecap ? 'text-brand-800' : 'text-civic-warning'}`}>
                          {hasRecap ? recapName : 'Belum diunggah — wajib sebelum konfirmasi pengiriman'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={scrollToRecapCard}
                      className="inline-flex items-center gap-1 font-bold text-brand-800 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 rounded"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                      {hasRecap ? 'Lihat' : 'Unggah'}
                    </button>
                  </div>
                )}

                {/* Ekspedisi dipilih setelah berkas rekapitulasi diunggah, tepat sebelum keterangan/resi */}
                <div>
                  <label htmlFor="dispatch-courier" className="block text-xs font-bold text-ink mb-1">
                    Metode Pengantaran / Ekspedisi
                  </label>
                  <select
                    id="dispatch-courier"
                    disabled={busy}
                    value={dispatchData.courier}
                    onChange={(e) => {
                      const courier = e.target.value;
                      const current = dispatchData.tracking_no.trim();
                      // Antar langsung tidak punya resi: keterangan otomatis "-"; pindah ke kurir mengosongkannya untuk diisi resi.
                      const tracking_no = courier === 'LOKET_LPMQ' ? (current || '-') : (current === '-' ? '' : dispatchData.tracking_no);
                      setDispatchData({ ...dispatchData, courier, tracking_no });
                    }}
                    className="w-full rounded-lg border border-line-strong p-2 text-xs bg-white"
                  >
                    <option value="LOKET_LPMQ">Antar Langsung ke LPMQ TMII</option>
                    <option value="JNE">JNE Express</option>
                    <option value="POS_INDONESIA">Pos Indonesia</option>
                    <option value="TIKI">TIKI</option>
                    <option value="SICEPAT">SiCepat</option>
                    <option value="LAINNYA">Kurir / Ekspedisi Lainnya</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="dispatch-tracking-no" className="block text-xs font-bold text-ink mb-1">
                    {dispatchData.courier === 'LOKET_LPMQ' ? 'Keterangan Tanda Kirim (wajib)' : 'Nomor Resi Pengiriman (wajib)'}
                  </label>
                  <input
                    id="dispatch-tracking-no"
                    type="text"
                    disabled={busy}
                    required
                    value={dispatchData.tracking_no}
                    onChange={(e) => setDispatchData({ ...dispatchData, tracking_no: e.target.value })}
                    placeholder={dispatchData.courier === 'LOKET_LPMQ' ? 'Contoh: Diserahkan Staf PT' : 'Contoh: JNE12345678'}
                    className="w-full rounded-lg border border-line-strong p-2 text-xs bg-white"
                  />
                  {dispatchData.courier !== 'LOKET_LPMQ' && (
                    <p className="mt-1 text-xs text-ink-muted">Nomor resi menjadi bukti pengiriman; LPMQ baru dapat menjadwalkan sidang setelah naskah tercatat terkirim.</p>
                  )}
                </div>
                {dispatchError && (
                  <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-xs text-civic-danger">
                    {dispatchError}
                  </p>
                )}
                {labelError && (
                  <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-xs text-civic-danger">
                    {labelError}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2.5 pt-2">
                  <Button
                    type="button"
                    variant={isLabelDownloaded ? 'outline' : 'primary'}
                    size="sm"
                    onClick={handleDownloadLabel}
                    disabled={labelDownloading}
                    className={`text-xs font-bold w-full sm:w-auto ${
                      isLabelDownloaded
                        ? 'text-brand-800 border-brand-300 hover:bg-brand-50'
                        : 'bg-brand-700 hover:bg-brand-800 text-white'
                    }`}
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5 text-current" />
                    {labelDownloading ? 'Mengunduh Label...' : isLabelDownloaded ? 'Unduh Ulang Label Pengiriman' : 'Unduh Label Pengiriman'}
                  </Button>
                  <Button
                    type="submit"
                    disabled={busy || !isLabelDownloaded || uploadingRecap || (data.status === 'REVISION_REQUIRED' && !dispatchData.recap_file_id && !data.publisher_revision_recaps?.length)}
                    variant={isLabelDownloaded && (!isRevisionRequired || dispatchData.recap_file_id || data.publisher_revision_recaps?.length) ? 'primary' : 'outline'}
                    size="sm"
                    title={!isLabelDownloaded ? 'Unduh label pengiriman terlebih dahulu' : (data.status === 'REVISION_REQUIRED' && !dispatchData.recap_file_id && !data.publisher_revision_recaps?.length) ? 'Unggah berkas rekapitulasi perbaikan terlebih dahulu' : ''}
                    className={`text-xs font-bold w-full sm:w-auto ${
                      !isLabelDownloaded || (data.status === 'REVISION_REQUIRED' && !dispatchData.recap_file_id && !data.publisher_revision_recaps?.length) ? 'opacity-50 cursor-not-allowed bg-surface-subtle text-ink-muted' : ''
                    }`}
                  >
                    <Send className="w-3.5 h-3.5 mr-1.5" />
                    {busy ? 'Mengirim...' : 'Konfirmasi Pengiriman ke LPMQ'}
                  </Button>
                </div>
              </form>
            ) : (
              <div role="status" className="rounded-lg border border-civic-warningLine bg-civic-warningSoft p-3 text-xs text-civic-warning">
                Konfirmasi pengiriman resi tidak tersedia pada tahap ini. Formulir pengiriman hanya dapat digunakan saat pengajuan menunggu penugasan verifikator atau memerlukan perbaikan. Status saat ini: <strong>{formatRegistrationStatus(data?.status)}</strong>. Jika ini pengajuan baru dan master fisik belum dikirim, hubungi Admin Internal untuk memeriksa riwayat status sebelum proses dilanjutkan.
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
