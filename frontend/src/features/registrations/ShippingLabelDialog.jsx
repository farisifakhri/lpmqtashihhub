import React, { useRef, useEffect, useState } from 'react';
import { Printer, Download, X, Package, MapPin, Building2, Phone, Mail, FileText, CheckCircle2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { registrationApi } from '@/api/registration.api';
import kemenagLogo from '@/assets/kemenag.png';
import lpmqLogo from '@/assets/lpmq.png';
import { layananLabel } from '@/lib/glossary';

export const ShippingLabelDialog = ({ isOpen = true, onClose, registration }) => {
  const printRef = useRef(null);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);
  const defaultVariant = registration?.revision_kind === 'NASKAH_DUMI'
    ? 'dumi'
    : (registration?.status === 'REVISION_REQUIRED' || registration?.revision_source === 'TASHIH_REVISION' || (registration?.revision_round && registration.revision_round > 0)
      ? 'perbaikan'
      : 'perdana');
  const [selectedVariant, setSelectedVariant] = useState(defaultVariant);
  // Alamat tujuan diisi di sini bila profil penerbit belum memuatnya; tidak mengubah profil.
  const [manualAddress, setManualAddress] = useState('');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !registration) return null;

  const meta = registration.foreign_metadata || {};
  const publisher = registration.publisher || {};
  const regNo = registration.registration_no || 'REG-PENDING';
  const namaMushaf = registration.title || meta.nama_mushaf || meta.judul_mushaf || "Mushaf Al-Qur'an Standar Indonesia";
  const publisherName = publisher.legal_name || publisher.brand_name || publisher.name || meta.nama_penerbit || meta.nama_pemohon || 'Penerbit Terdaftar';
  const storedAddress = publisher.address || publisher.legal_address || meta.alamat_penerbit || meta.alamat || '';
  const publisherAddress = storedAddress || manualAddress.trim() || '[ALAMAT PENERBIT BELUM TERDATA — ISI MANUAL]';
  const pjNama = meta.penanggung_jawab_produk || meta.nama_pj || meta.contact_person || publisher.legal_name || 'Penanggung Jawab Produk';
  const pjWa = meta.penanggung_jawab_wa || meta.no_telp || meta.no_wa || meta.telepon || publisher.phone || publisher.contact_phone || '-';
  const pjEmail = meta.penanggung_jawab_email || meta.email || publisher.email || publisher.contact_email || '-';
  const volumeCount = registration.physical_master_intake?.volume_count || registration.physical_volume_count || (registration.physical_master?.volume_count) || 30;
  const jenisMushaf = layananLabel(registration, meta.jenis_mushaf || "Mushaf Al-Qur'an Standar Usmani");
  const kategori = registration.service_type?.category?.name || meta.kategori_pendaftaran || registration.registration_category || 'Tanda Tashih Baru';

  // Arah kiriman mengikuti varian, sama seperti renderShippingLabelPdf di backend:
  // naskah perbaikan/dumi dipulangkan LPMQ -> penerbit, pendaftaran perdana penerbit -> LPMQ.
  const isOutgoingToPublisher = selectedVariant === 'perbaikan' || selectedVariant === 'dumi';

  const lpmqParty = (
    <>
      <p className="font-semibold">
        Lajnah Pentashihan Mushaf Al-Qur’an Kementerian Agama Republik Indonesia
      </p>
      <p>Layanan Permohonan Tanda Tashih</p>
      <p>Gedung Bayt Al-Qur'an & Museum Istiqlal Jalan Raya TMII Pintu I Jakarta Timur 13560</p>
      <p className="text-ink-muted print:text-black">Telp: (021) 8416468 – 8416466</p>
    </>
  );

  const publisherParty = (
    <>
      <p className="font-bold uppercase text-ink">{publisherName}</p>
      <p className="text-ink">{publisherAddress}</p>
      <div className="pt-1 text-xs space-y-0.5">
        {pjNama && pjNama !== publisherName && (
          <p className="text-ink-muted print:text-black">U.p.: <strong className="text-ink">{pjNama}</strong></p>
        )}
        <p className="font-mono text-ink">Telp/WA: <strong>{pjWa}</strong></p>
        {pjEmail && pjEmail !== '-' && (
          <p className="text-ink-muted print:text-black text-xs">Email: {pjEmail}</p>
        )}
      </div>
    </>
  );

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = async () => {
    setDownloading(true);
    setError(null);
    try {
      const safeRegNo = (registration.registration_no || registration.id).replace(/[^a-zA-Z0-9_-]/g, '-');
      const roundSuffix = (selectedVariant === 'dumi' || selectedVariant === 'perbaikan') && registration.revision_round ? `-Iterasi-${registration.revision_round}` : '';
      const prefix = selectedVariant === 'dumi'
        ? 'Label-Pengiriman-Dumi'
        : (selectedVariant === 'perbaikan' ? 'Label-Pengiriman-Perbaikan' : 'Label-Pengiriman');
      const filename = `${prefix}-${safeRegNo}${roundSuffix}.pdf`;
      const addressArg = storedAddress ? undefined : manualAddress.trim() || undefined;
      if (selectedVariant && selectedVariant !== 'perdana') {
        await registrationApi.downloadShippingLabelPdf(registration.id, filename, selectedVariant, addressArg);
      } else {
        await registrationApi.downloadShippingLabelPdf(registration.id, filename, undefined, addressArg);
      }
    } catch (err) {
      setError(err.message || 'Gagal mengunduh label pengiriman PDF.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shipping-label-title"
      className="fixed inset-0 z-50 bg-ink/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn print:p-0 print:bg-white print:static"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-2xl border border-line flex flex-col max-h-[92vh] overflow-hidden print:max-h-none print:shadow-none print:border-none print:w-full">
        {/* Header Toolbar (Hidden during print) */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-line bg-surface-subtle print:hidden">
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-brand-700" />
            <div>
              <h2 id="shipping-label-title" className="text-sm font-bold text-ink">
                {isOutgoingToPublisher
                  ? 'Label Pengiriman Naskah dari LPMQ ke Penerbit'
                  : 'Label Pengiriman Master Fisik ke LPMQ'}
              </h2>
              <p className="text-xs text-ink-muted">Format A4 resmi Kementerian Agama RI</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={downloading}
              icon={<Download className="w-4 h-4 text-brand-700" />}
              className="text-xs font-semibold text-brand-800 border-brand-300 hover:bg-brand-50"
            >
              {downloading ? 'Mengunduh...' : 'Unduh Label PDF'}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handlePrint}
              icon={<Printer className="w-4 h-4" />}
              className="text-xs font-bold"
            >
              Cetak Label
            </Button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition-colors cursor-pointer"
              aria-label="Tutup dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Variant Selector Tabs (Hidden during print) */}
        <div className="px-5 py-2.5 bg-canvas border-b border-line flex flex-wrap items-center justify-between gap-2 text-xs print:hidden">
          <span className="font-semibold text-ink-muted">Pilih Varian Label:</span>
          <div className="inline-flex rounded-lg border border-line bg-white p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setSelectedVariant('perdana')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedVariant === 'perdana'
                  ? 'bg-brand-800 text-white font-bold'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Master Fisik Pendaftaran
            </button>
            <button
              type="button"
              onClick={() => setSelectedVariant('perbaikan')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedVariant === 'perbaikan'
                  ? 'bg-civic-warning text-white font-bold'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Naskah Perbaikan (Koreksi)
            </button>
            <button
              type="button"
              onClick={() => setSelectedVariant('dumi')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer ${
                selectedVariant === 'dumi'
                  ? 'bg-brand-700 text-white font-bold'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Naskah Dumi Final
            </button>
          </div>
        </div>

        {error && (
          <div className="px-5 py-2.5 bg-civic-dangerSoft border-b border-civic-dangerLine text-civic-danger text-xs flex items-center gap-2 print:hidden">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Printable Label Area */}
        <div className="p-6 overflow-y-auto space-y-4 print:p-0 print:overflow-visible">
          {!storedAddress && (
            <div className="rounded-lg border border-civic-warningLine bg-civic-warningSoft/50 p-3 space-y-1.5 print:hidden">
              <label htmlFor="label-alamat-manual" className="block text-xs font-bold text-ink">
                Alamat Penerbit
                <span className="font-normal text-ink-muted"> (belum terdata pada profil — isi manual)</span>
              </label>
              <textarea
                id="label-alamat-manual"
                rows={2}
                value={manualAddress}
                onChange={(event) => setManualAddress(event.target.value)}
                placeholder="Contoh: Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah 59315"
                className="w-full rounded-lg border border-line p-2 text-xs bg-white"
              />
              <p className="text-[11px] text-ink-muted">
                Alamat ini hanya dipakai untuk label ini dan tidak mengubah profil penerbit.
              </p>
            </div>
          )}
          {/* Label Container styled like a shipping package label */}
          <div
            ref={printRef}
            className="border-2 border-black p-6 sm:p-8 bg-white space-y-6 print:border-2 print:border-black print:p-6"
          >
            {/* Header: Logo & Centered Title */}
            <div className="flex items-center justify-between gap-4 pb-3 border-b-2 border-black">
              <img
                src={kemenagLogo}
                alt="Logo Kemenag RI"
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain shrink-0"
              />
              <div className="text-center flex-1 space-y-1">
                <h3 className="text-sm sm:text-base font-bold text-ink uppercase tracking-wide">
                  Sistem Informasi Layanan Pentashihan Mushaf Al-Qur'an
                </h3>
                <h4 className="text-xs sm:text-sm font-bold text-ink uppercase tracking-wide">
                  Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ)
                </h4>
                <p className="text-xs sm:text-xs text-ink font-medium">
                  Badan Moderasi Beragama dan Pengembangan SDM — Kementerian Agama RI
                </p>
                <div className="pt-1">
                  <span className="inline-block px-3 py-1 bg-black text-white text-xs sm:text-sm font-bold tracking-wider uppercase rounded">
                    {selectedVariant === 'dumi'
                      ? 'Pengiriman Naskah Fisik Dumi (Mock-up Cetak Akhir)'
                      : (selectedVariant === 'perbaikan'
                        ? `Pengiriman Naskah Fisik Perbaikan (Iterasi #${registration?.revision_round || 1})`
                        : 'Label Pengiriman Master Fisik Naskah A4')}
                  </span>
                </div>
              </div>
              <img
                src={lpmqLogo}
                alt="Logo Tashih LPMQ"
                className="w-20 h-20 sm:w-24 sm:h-24 object-contain shrink-0 rounded"
              />
            </div>

            {/* Official Table: Penerima, Pengirim, Detail Barang */}
            <table className="w-full border-collapse border border-black text-xs text-ink font-sans">
              <tbody>
                {/* Penerima */}
                <tr className="border border-black">
                  <td className="w-32 sm:w-36 p-3 sm:p-4 font-semibold align-top border-r border-black bg-surface-subtle/50">
                    Penerima
                  </td>
                  <td className="p-3 sm:p-4 leading-relaxed">
                    {isOutgoingToPublisher ? publisherParty : lpmqParty}
                  </td>
                </tr>

                {/* Pengirim */}
                <tr className="border border-black">
                  <td className="p-3 sm:p-4 font-semibold align-top border-r border-black bg-surface-subtle/50">
                    Pengirim
                  </td>
                  <td className="p-3 sm:p-4 leading-relaxed">
                    {isOutgoingToPublisher ? lpmqParty : publisherParty}
                  </td>
                </tr>

                {/* Detail Barang */}
                <tr className="border border-black">
                  <td className="p-3 sm:p-4 font-semibold align-top border-r border-black bg-surface-subtle/50">
                    Detail barang
                  </td>
                  <td className="p-3 sm:p-4 leading-relaxed space-y-1">
                    <p className="font-bold text-ink">
                      {selectedVariant === 'dumi'
                        ? 'Naskah Dumi Cetak Akhir (Model / Mock-up Mushaf)'
                        : (selectedVariant === 'perbaikan'
                          ? 'Naskah Fisik Perbaikan (Koreksi Lafazh, Rasm & Tanda Baca)'
                          : 'Mushaf Al-Qur’an')}
                    </p>
                    <p>
                      No. Pendaftaran: <strong className="font-mono text-brand-800">{regNo}</strong>
                      {selectedVariant !== 'perdana' && (
                        <span className="ml-2 font-sans font-bold text-brand-900">
                          • Iterasi Ke-{registration?.revision_round || 1}
                        </span>
                      )}
                    </p>
                    <p>
                      Nama mushaf: <strong className="text-ink">{namaMushaf}</strong>
                    </p>
                    <p className="font-medium text-ink pt-0.5">
                      Jumlah: <strong className="text-brand-900">{selectedVariant === 'dumi' ? `${volumeCount || 1} Eksemplar Dumi Lengkap` : `${volumeCount} Jilid / Juz`}</strong> {selectedVariant === 'dumi' ? '(Sesuai Ketentuan Sidang)' : selectedVariant === 'perbaikan' ? '(Naskah Perbaikan Dilengkapi Koreksi)' : '(Master Naskah Fisik A4 per juz)'}
                    </p>
                  </td>
                </tr>
              </tbody>
            </table>

            {/* Catatan Bawah */}
            <div className="pt-2 text-xs text-ink-muted flex items-center justify-between border-t border-line print:border-black">
              <span>* Tempelkan label ini secara jelas pada bagian luar kardus atau paket pengiriman fisik naskah.</span>
              <span className="font-mono font-bold text-ink">LPMQ Kemenag RI</span>
            </div>
          </div>

          <div className="text-center print:hidden">
            <p className="text-xs text-ink-muted">
              {isOutgoingToPublisher
                ? 'Gunting atau tempelkan label ini di paket naskah yang dikembalikan LPMQ kepada penerbit.'
                : 'Gunting atau tempelkan label ini di paket pengiriman master naskah ke LPMQ TMII.'}
            </p>
          </div>
        </div>

        {/* Footer (Hidden during print) */}
        <div className="px-5 py-3 border-t border-line bg-surface-subtle flex flex-wrap items-center justify-between gap-2 print:hidden">
          <p className="text-xs text-ink-muted hidden sm:block">
            Label siap dicetak atau diunduh sebagai berkas PDF resmi.
          </p>
          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <Button type="button" variant="outline" size="sm" onClick={onClose} className="text-xs">
              Tutup
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleDownload}
              disabled={downloading}
              icon={<Download className="w-3.5 h-3.5 text-brand-700" />}
              className="text-xs font-semibold text-brand-800 border-brand-300 hover:bg-brand-50"
            >
              {downloading ? 'Mengunduh...' : 'Unduh Label PDF'}
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              onClick={handlePrint}
              icon={<Printer className="w-3.5 h-3.5" />}
              className="text-xs font-bold"
            >
              Cetak Label Pengiriman
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ShippingLabelDialog;
