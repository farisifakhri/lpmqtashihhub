import React, { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { ShieldCheck, CheckCircle2, Award, Calendar, Building2, ArrowLeft, AlertTriangle, Clock, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { publicApi } from '@/api/public.api';
import { LetterCompare } from './LetterDiffReport';

const API_BASE = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';

const TONES = {
  success: { box: 'bg-brand-50 border-brand-100', icon: 'text-brand-700', title: 'text-brand-900', text: 'text-brand-fg', Icon: CheckCircle2 },
  warning: { box: 'bg-civic-warningSoft border-civic-warningLine', icon: 'text-civic-warning', title: 'text-civic-warning', text: 'text-ink', Icon: Clock },
  danger: { box: 'bg-civic-dangerSoft border-civic-dangerLine', icon: 'text-civic-danger', title: 'text-civic-danger', text: 'text-ink-muted', Icon: AlertTriangle },
};

// QR yang sama tercetak di STT dan di cover mushaf, jadi pesannya ditujukan juga untuk pembeli mushaf.
// Lewat masa berlaku hanya mengakhiri izin cetak; mushaf yang sudah tercetak tidak dicap tidak sah.
const statusBanner = (doc, showCover) => {
  if (doc.isStt && doc.isValid) {
    return { tone: 'success', title: 'MUSHAF TERDAFTAR', text: `Mushaf ini terdaftar. Cocokkan ${showCover ? 'cover' : 'judul, penerbit, dan kode'} dengan mushaf di tangan Anda.` };
  }
  if (doc.isStt && doc.status === 'EXPIRED') {
    return { tone: 'warning', title: 'TELAH DITASHIH', text: `Mushaf ini telah ditashih. Izin cetaknya sudah berakhir. Cetakan sebelum tanggal ${doc.validUntilLong} tetap sah.` };
  }
  if (doc.isStt && doc.status === 'REVOKED') {
    return { tone: 'danger', title: 'TIDAK BERLAKU (DICABUT)', text: 'Surat Tanda Tashih mushaf ini telah dicabut oleh LPMQ.' };
  }
  return doc.isValid
    ? { tone: 'success', title: 'DOKUMEN RESMI TERCATAT & TERVERIFIKASI', text: "Dokumen sah dan tercatat dalam pangkalan data Lajnah Pentashihan Mushaf Al-Qur'an Kemenag RI." }
    : { tone: 'danger', title: `DOKUMEN TERCATAT TETAPI TIDAK BERLAKU (${doc.status === 'REVOKED' ? 'DICABUT' : 'KEDALUWARSA'})`, text: 'Dokumen ini pernah diterbitkan LPMQ, tetapi saat ini tidak lagi berlaku.' };
};

const StatusBanner = ({ tone, title, text }) => {
  const { box, icon, title: titleClass, text: textClass, Icon } = TONES[tone];
  return (
    <div className={`my-6 p-4 rounded-lg border flex items-center gap-3 ${box}`}>
      <Icon className={`w-6 h-6 flex-shrink-0 ${icon}`} />
      <div>
        <h2 className={`text-sm font-bold ${titleClass}`}>{title}</h2>
        <p className={`text-xs ${textClass}`}>{text}</p>
      </div>
    </div>
  );
};

const CARD_TONES = {
  success: { line: 'border-civic-success', head: 'bg-civic-successSoft text-civic-success' },
  warning: { line: 'border-civicGold-500', head: 'bg-civicGold-100 text-civicGold-700' },
  danger: { line: 'border-civic-danger', head: 'bg-civic-dangerSoft text-civic-danger' },
};

// Kartu hasil pindai QR STT/label cover: status dan pembanding mushaf langsung terlihat tanpa menggulir.
const SttStatusCard = ({ doc, banner, coverUrl, onCoverError }) => {
  const { line, head } = CARD_TONES[banner.tone];
  // STT lama belum berkode per ukuran; labelnya memuat nomor STT.
  const codes = doc.volumes.length
    ? doc.volumes.flatMap(({ kode, ukuran }) => [['Ukuran', ukuran], ['Kode', kode]])
    : [['Nomor STT', doc.documentNumber]];
  return (
    <section className={`bg-white rounded-xl shadow-lg border-2 overflow-hidden ${line}`}>
      <div className={`px-4 py-3.5 sm:px-6 ${head}`}>
        <h2 className="text-lg font-bold text-inherit">{banner.title}</h2>
        <p className="text-sm mt-0.5">{banner.text}</p>
      </div>
      <div className="p-4 sm:p-6 flex items-start gap-4">
        {coverUrl && (
          <img src={coverUrl} alt={`Cover ${doc.mushafTitle}`} onError={onCoverError} className="w-28 sm:w-36 shrink-0 rounded-md border border-line object-contain" />
        )}
        <dl className="min-w-0 flex-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
          {[['Judul', doc.mushafTitle], ['Penerbit', doc.publisherName], ...codes].map(([label, value], i) => (
            <React.Fragment key={i}>
              <dt className="text-ink-muted">{label}</dt>
              <dd className="font-semibold text-ink break-words min-w-0">{value}</dd>
            </React.Fragment>
          ))}
        </dl>
      </div>
    </section>
  );
};

export const PublicDocumentVerification = () => {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  const [original, setOriginal] = useState(null);
  const [originalError, setOriginalError] = useState('');
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    const checkToken = async () => {
      setLoading(true);
      setError(null);

      try {
        const res = await publicApi.verifyDocument(token);
        const d = res?.data;
        // Tanpa data dari server dokumen tidak boleh ditampilkan sebagai sah.
        if (!d) throw new Error('Dokumen resmi tidak ditemukan atau token tidak valid');
        setDoc({
          isStt: d.document_type === 'SURAT_TANDA_TASHIH',
          volumes: d.volumes || [],
          // Kode yang tercetak di label: per ukuran, atau nomor STT pada STT lama.
          label: { token: token.toLowerCase(), codes: d.volumes?.length ? d.volumes.map(({ kode }) => kode) : [d.document_no] },
          coverAvailable: Boolean(d.cover_available),
          documentNumber: d.document_no,
          documentTitle: d.document_type === 'BERITA_ACARA_TASHIH' ? 'BERITA ACARA TASHIH' : "SURAT TANDA TASHIH MUSHAF AL-QUR'AN",
          mushafTitle: d.title,
          publisherName: d.publisher_name,
          mushafCategory: d.service_name,
          signedBy: d.signed_by || 'Kepala LPMQ Kemenag RI',
          signedTitle: 'Kepala Lajnah Pentashihan Mushaf Al-Qur’an',
          signedDate: d.issued_at ? new Date(d.issued_at).toLocaleDateString('id-ID') : '—',
          validUntil: d.valid_until ? new Date(d.valid_until).toLocaleDateString('id-ID') : null,
          validUntilLong: d.valid_until ? new Date(d.valid_until).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' }) : null,
          status: d.status,
          isValid: d.is_valid,
          originalAvailable: d.original_file_available,
        });
      } catch (err) {
        setError(err.message || 'Dokumen resmi tidak ditemukan atau token tidak valid.');
      } finally {
        setLoading(false);
      }
    };

    checkToken();
  }, [token]);

  // STT asli hanya dimuat sebagai pembanding unggahan; halaman ini tidak menampilkan atau menawarkan unduhannya.
  useEffect(() => {
    setOriginal(null);
    setOriginalError('');
    if (!doc?.originalAvailable) return undefined;
    let cancelled = false;
    publicApi.getOriginalSttFile(token)
      .then((blob) => { if (!cancelled) setOriginal(blob); })
      .catch((err) => { if (!cancelled) setOriginalError(err.message); });
    return () => { cancelled = true; };
  }, [token, doc?.originalAvailable]);

  const showCover = doc?.coverAvailable && !coverFailed;
  const banner = doc && statusBanner(doc, showCover);

  return (
    <div className="min-h-screen bg-surface-subtle py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* Back navigation */}
        <div>
          <Link to="/">
            <Button variant="ghost" size="sm" icon={<ArrowLeft className="w-4 h-4" />}>
              Kembali ke Portal LPMQ
            </Button>
          </Link>
        </div>

        {loading ? (
          <div className="bg-white rounded-xl p-12 text-center shadow-lg">
            <RefreshCw className="w-8 h-8 animate-spin mx-auto text-brand-700 mb-3" />
            <p className="text-sm font-semibold text-ink">
              Memverifikasi Keabsahan Dokumen...
            </p>
            <p className="text-xs text-ink-muted mt-1">
              Menghubungi pangkalan data sertifikat digital LPMQ
            </p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-xl shadow-lg border-2 border-civic-dangerLine p-8 text-center space-y-4">
            <div className="w-14 h-14 rounded-full bg-civic-dangerSoft text-civic-danger flex items-center justify-center mx-auto">
              <AlertTriangle className="w-8 h-8" />
            </div>
            <h2 className="text-lg font-bold text-ink">
              Dokumen Tidak Ditemukan / Tidak Valid
            </h2>
            <p className="text-sm text-ink-muted max-w-md mx-auto">
              {error}. Pastikan QR Code yang Anda pindai berasal dari dokumen fisik resmi yang diterbitkan oleh LPMQ Kementerian Agama RI.
            </p>
          </div>
        ) : (
          <>
          {doc.isStt && (
            <SttStatusCard
              doc={doc}
              banner={banner}
              coverUrl={showCover && `${API_BASE}/public/verify-document/${encodeURIComponent(token)}/cover`}
              onCoverError={() => setCoverFailed(true)}
            />
          )}
          {/* Certificate Card */}
          <div className="bg-white rounded-xl shadow-lg border-4 border-civicGold-700 p-8 sm:p-12 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-32 h-32 bg-brand-100 rounded-bl-full -z-0 opacity-50" />

            {/* Kop Dokumen Resmi Kemenag */}
            <div className="text-center pb-6 border-b-2 border-ink relative z-10">
              <div className="w-16 h-16 mx-auto mb-2 text-brand-700">
                <ShieldCheck className="w-full h-full" />
              </div>
              <p className="text-xs tracking-widest uppercase font-bold text-ink-muted">
                KEMENTERIAN AGAMA REPUBLIK INDONESIA
              </p>
              <p className="text-sm tracking-wider uppercase font-bold text-ink">
                BADAN MODERASI BERAGAMA DAN PENGEMBANGAN SUMBER DAYA MANUSIA
              </p>
              <h1 className="text-lg sm:text-xl font-bold text-brand-fg tracking-wide mt-1">
                LAJNAH PENTASHIHAN MUSHAF AL-QUR'AN
              </h1>
              <p className="text-xs text-ink-muted mt-1">
                Gedung Bayt Al-Qur'an & Museum Istiqlal, TMII, Jakarta Timur
              </p>
            </div>

            {/* Status Keabsahan Banner; untuk STT sudah ada di kartu status di atas */}
            {!doc.isStt && <StatusBanner {...banner} />}

            {/* Detail Surat Tanda Tashih */}
            <div className="mt-4 space-y-4 text-sm relative z-10">
              <div className="text-center py-2">
                <span className="text-xs uppercase tracking-widest text-ink-muted font-semibold block">
                  {doc?.documentTitle}
                </span>
                <span className="font-mono text-base font-bold text-ink block mt-0.5">
                  Nomor: {doc?.documentNumber}
                </span>
              </div>

              <div className="bg-canvas rounded-lg p-5 border border-line space-y-3">
                <div className="flex items-start justify-between border-b border-line pb-2.5">
                  <span className="text-ink-muted text-xs">Judul Naskah Mushaf:</span>
                  <span className="font-semibold text-ink text-right max-w-sm">
                    {doc?.mushafTitle}
                  </span>
                </div>

                <div className="flex items-center justify-between border-b border-line pb-2.5">
                  <span className="text-ink-muted text-xs">Penerbit:</span>
                  <span className="font-semibold text-ink flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-ink-muted" />
                    {doc?.publisherName}
                  </span>
                </div>

                <div className="flex items-center justify-between border-b border-line pb-2.5">
                  <span className="text-ink-muted text-xs">Jenis Layanan:</span>
                  <span className="font-medium text-ink">{doc?.mushafCategory}</span>
                </div>

                <div className="flex items-center justify-between border-b border-line pb-2.5">
                  <span className="text-ink-muted text-xs">Berlaku Sampai:</span>
                  <span className="font-medium text-ink">{doc?.validUntil || '—'}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-ink-muted text-xs">Tanggal Penetapan:</span>
                  <span className="font-medium text-ink flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-ink-muted" />
                    {doc?.signedDate}
                  </span>
                </div>
              </div>

              {/* Otoritas Penandatangan */}
              <div className="mt-8 pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-center sm:text-left">
                  <p className="text-xs text-ink-muted">Ditetapkan secara elektronik oleh:</p>
                  <p className="text-sm font-bold text-ink mt-1">{doc?.signedBy}</p>
                  <p className="text-xs text-ink-muted">{doc?.signedTitle}</p>
                </div>

                <div className="text-center sm:text-right">
                  {doc?.isValid && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded bg-civicGold-100 border border-civicGold-700 text-civicGold-700 text-xs font-semibold">
                      <Award className="w-4 h-4" />
                      <span>Dokumen Asli Terdaftar</span>
                    </div>
                  )}
                  <p className="text-xs font-mono text-ink-muted mt-1">
                    Token: {token}
                  </p>
                </div>
              </div>
            </div>
          </div>
          </>
        )}

        {original && (
          <div className="bg-white rounded-xl shadow-lg border border-line p-5 sm:p-6 space-y-6">
            <p className="text-sm text-ink-muted">
              Yang berlaku adalah isi STT asli di arsip LPMQ. Unggah surat atau label tashih yang Anda pegang untuk mencocokkannya.
            </p>
            <LetterCompare original={original} stt={doc.label} />
          </div>
        )}
        {originalError && <p role="alert" className="rounded-lg border border-civic-dangerLine bg-civic-dangerSoft p-3 text-sm text-civic-danger">{originalError}</p>}

        {/* Footer info */}
        <p className="text-center text-xs text-ink-muted">
          Sistem Verifikasi Dokumen Publik — Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) &copy; 2026
        </p>
      </div>
    </div>
  );
};

export default PublicDocumentVerification;
