import React, { useState, useEffect, useRef } from 'react';
import { registrationApi } from '@/api/registration.api';
import { tashihApi } from '@/api/tashih.api';
import { fileApi } from '@/api/file.api';
import { showToast } from '@/components/ui/toast';

// Berkas privat butuh header token, jadi tidak bisa lewat <a href> biasa
const downloadFile = (id, name) => fileApi.downloadPrivateFile(id, name)
  .catch((err) => showToast(err.message || 'Gagal mengunduh berkas.', 'error'));
import { Button } from '@/components/ui/Button';
import {
  CheckCircle2,
  Truck,
  Download,
  AlertTriangle,
  AlertCircle,
  X,
  Send,
  Users,
  FileText,
  Clock,
  Info,
  ShieldCheck,
  Check,
  CalendarPlus,
  Undo2,
} from 'lucide-react';
import { clsx } from 'clsx';
import { useAuth } from '@/features/auth/AuthContext';
import { PemarafPicker, pemarafSelectionValid } from '@/components/common/PemarafPicker';
import { checkIsPemaraf } from '@/lib/roles';
import { ReturnDistributionForm } from './ReturnDistributionForm';
import { layananLabel } from '@/lib/glossary';
import { assignmentPeriodInfo } from './distribution-view-model';
import { storedFileName, fileSizeLabel } from '@/lib/stored-file-name';

// Data lama menyimpan id berkas di dalam catatan; data baru di kolom recap_file_id hasil telaah.
const recapFileIdOf = (review) => review?.recap_file_id || review?.notes?.match(/\[RECAP_FILE:([a-f0-9-]+)\]/i)?.[1] || null;
const hasRecap = (review) => Boolean(recapFileIdOf(review) || review?.recap_link);

// Rekapan persis seperti yang dikirim pentashih: berkas dengan nama aslinya dan/atau tautannya.
const PentashihRecap = ({ review, name = 'Pentashih', canDownload }) => {
  const fileId = recapFileIdOf(review);
  const fileName = storedFileName(review?.recap_file, `Rekap-Internal-${name}`);
  const actionClass = 'inline-flex max-w-full items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-50 border border-brand-200 text-brand-900 text-xs font-semibold hover:bg-brand-100 transition-colors shadow-2xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700';
  return (
    <>
      {fileId && (
        <div className="pt-1.5 flex flex-wrap items-center gap-2">
          {canDownload ? (
            <button type="button" onClick={() => downloadFile(fileId, fileName)} aria-label={`Unduh Berkas Rekapan Internal (${name}): ${fileName}`} className={actionClass}>
              <Download className="w-3.5 h-3.5 shrink-0 text-brand-700" />
              <span className="truncate">{fileName}</span>
            </button>
          ) : (
            <span className="text-xs font-semibold text-ink break-all">{fileName}</span>
          )}
          <span className="text-2xs text-ink-muted">{['Rekapan pentashih', fileSizeLabel(review?.recap_file?.file_size), 'Kerahasiaan Internal'].filter(Boolean).join(' · ')}</span>
        </div>
      )}
      {/^https:\/\//i.test(review?.recap_link || '') && (
        <div className="pt-1.5">
          <a href={review.recap_link} target="_blank" rel="noopener noreferrer" className={actionClass}>
            <FileText className="w-3.5 h-3.5 shrink-0 text-brand-700" />
            <span>Buka Tautan Rekapan Internal ({name})</span>
          </a>
        </div>
      )}
    </>
  );
};

export function groupJuzItems(items = [], generalNote = '') {
  if (!items || items.length === 0) return [];

  const cleanGen = (generalNote || '').trim();
  const sorted = [...items].sort((a, b) => a.juz_number - b.juz_number);

  const groups = [];
  let currentGroup = null;

  for (const item of sorted) {
    const rawNote = (item.notes || '').trim();
    const hasUniqueNote = rawNote.length > 0 && rawNote !== cleanGen;
    const noteText = hasUniqueNote ? rawNote : '';

    if (hasUniqueNote) {
      if (currentGroup) {
        groups.push(currentGroup);
        currentGroup = null;
      }
      groups.push({
        from: item.juz_number,
        to: item.juz_number,
        result: item.result,
        note: noteText,
        isRange: false,
      });
    } else {
      if (
        currentGroup &&
        currentGroup.result === item.result &&
        item.juz_number === currentGroup.to + 1
      ) {
        currentGroup.to = item.juz_number;
        currentGroup.isRange = true;
      } else {
        if (currentGroup) {
          groups.push(currentGroup);
        }
        currentGroup = {
          from: item.juz_number,
          to: item.juz_number,
          result: item.result,
          note: '',
          isRange: false,
        };
      }
    }
  }

  if (currentGroup) {
    groups.push(currentGroup);
  }

  return groups;
}

export const DistributorReviewDialog = ({ registrationId, onClose, onSuccess, onAddWeek, canAddWeek }) => {
  const { currentUser } = useAuth();
  const userRoles = Array.isArray(currentUser?.roles)
    ? currentUser.roles
    : currentUser?.role
    ? [currentUser.role]
    : [];
  // Sama dengan aturan akses berkas rekapan di server; pemaraf dan Kepala hanya melihat nama berkasnya.
  const canReadRecap = ['DISTRIBUTOR', 'SUPERADMIN', 'ADMIN_INTERNAL'].some((role) => userRoles.includes(role) || currentUser?.role === role);
  const canDecide = userRoles.includes('DISTRIBUTOR') || userRoles.includes('SUPERADMIN') || currentUser?.role === 'DISTRIBUTOR' || currentUser?.role === 'SUPERADMIN';

  const [registration, setRegistration] = useState(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Form decision state
  const [decision, setDecision] = useState('PASSED'); // 'PASSED' | 'REVISION_REQUIRED'
  const [confirmOverride, setConfirmOverride] = useState(false);
  // Dua langkah: tinjau hasil sidang ("Selesai"), lalu tindak lanjut: Kirim ke Pemaraf (keputusan + catatan + Pemaraf) atau Sidang Kembali.
  const [step, setStep] = useState('DECISION'); // 'DECISION' | 'NEXT'
  const [nextRoute, setNextRoute] = useState(null); // 'PEMARAF' bila memilih kirim
  const [distributorNotes, setDistributorNotes] = useState('');
  // Pemaraf: keputusan distributor ditahan sampai diparaf (hanya bila sudah ada akun Pemaraf aktif)
  const [parafState, setParafState] = useState({ gate_active: false, pending: null });
  const [pemarafIds, setPemarafIds] = useState([]);
  const [pemarafAvailable, setPemarafAvailable] = useState(null);
  const [outgoingCourier, setOutgoingCourier] = useState('');
  const [outgoingTrackingNo, setOutgoingTrackingNo] = useState('');
  const [outgoingNotes, setOutgoingNotes] = useState('');
  const [labelLoading, setLabelLoading] = useState(false);
  // Alamat tujuan label terisi otomatis dari data penerbit; petugas cukup menyesuaikan bila perlu.
  const [manualAddress, setManualAddress] = useState('');

  const autoAddressInfo = registration?.publisher_shipping_address;
  const publisherAddress = (autoAddressInfo?.address || registration?.publisher?.address || '').trim();
  const publisherAddressSource = autoAddressInfo?.source_label || (publisherAddress ? 'Profil penerbit' : null);

  // Label pengiriman naskah perbaikan/dumi kembali ke penerbit. Varian dikirim eksplisit:
  // keputusan REVISION_REQUIRED belum tersimpan saat tombol ditekan, sehingga tebakan server
  // masih bisa jatuh ke 'perdana' dan membalik arah pengirim/penerima pada label.
  const handleDownloadLabel = async () => {
    const address = manualAddress.trim();
    if (!address) {
      showToast('Isi alamat tujuan penerbit terlebih dahulu.', 'error');
      return;
    }
    // Alamat otomatis tidak perlu dikirim; server mengambilnya dari data penerbit yang sama.
    const addressOverride = address !== publisherAddress ? address : undefined;

    setLabelLoading(true);
    try {
      const variant = toDummy || currentAssignments[0]?.stage === 'DUMMY' ? 'dumi' : 'perbaikan';
      const prefix = variant === 'dumi' ? 'Label-Pengiriman-Dumi' : 'Label-Pengiriman-Perbaikan';
      await registrationApi.downloadShippingLabelPdf(registrationId, `${prefix}.pdf`, variant, addressOverride);
    } catch (err) {
      showToast(err.message || 'Gagal mengunduh label pengiriman.', 'error');
    } finally {
      setLabelLoading(false);
    }
  };

  const handleDecisionChange = (val) => {
    setDecision(val);
    setConfirmOverride(false);
    setError(null);
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    registrationApi
      .getDetail(registrationId)
      .then((res) => {
        if (!active) return;
        const reg = res.data;
        setRegistration(reg);
        setManualAddress((reg.publisher_shipping_address?.address || reg.publisher?.address || '').trim());

        // Cari iterasi terakhir
        const assignments = reg.assignments || [];
        const maxIter = assignments.reduce((max, a) => Math.max(max, a.iteration || 1), 1);
        const currentAssignments = assignments.filter((a) => (a.iteration || 1) === maxIter);

        // Jika ada pentashih yang minta revisi, default ke REVISION_REQUIRED
        const hasRevision = currentAssignments.some((a) =>
          a.reviews?.some((r) => r.result === 'REVISION_REQUIRED')
        );

        if (hasRevision) {
          setDecision('REVISION_REQUIRED');
        } else {
          setDecision('PASSED');
        }
        setConfirmOverride(false);
        // Jangan auto-fill catatan reviu dari pentashih agar distributor leluasa mengisi catatan sendiri (opsional)
        setDistributorNotes('');
      })
      .catch((err) => {
        if (active) setError(err.message || 'Gagal memuat rincian naskah sidang.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [registrationId]);

  useEffect(() => {
    let active = true;
    tashihApi.getDistributionParaf(registrationId)
      .then((res) => {
        if (active && res?.data) setParafState(res.data);
      })
      .catch(() => {}); // tanpa data paraf, dialog tetap berjalan dengan alur lama
    return () => { active = false; };
  }, [registrationId]);

  const pendingParaf = parafState.pending;
  const parafSigners = pendingParaf?.signers || [];
  const parafRequired = pendingParaf?.required || 1;
  const alreadyParafed = parafSigners.some((signer) => signer.id === currentUser?.id);
  // Hanya Pemaraf yang ditunjuk distributor yang memaraf (urutan bebas); lalu Kepala LPMQ mengesahkan.
  const isPemaraf = checkIsPemaraf(currentUser);
  const awaitingHead = Boolean(pendingParaf?.awaiting_head);
  const assignedToMe = !pendingParaf?.assigned || pendingParaf.assigned.includes(currentUser?.id);
  const canParaf = Boolean(pendingParaf) && !awaitingHead && isPemaraf && !alreadyParafed && assignedToMe;
  const canHeadApprove = awaitingHead && !isPemaraf && userRoles.includes('KEPALA_LPMQ');
  // D1-14: Pemaraf ditunjuk (sebelum paraf lengkap) atau Kepala LPMQ (sebelum pengesahan) dapat mengembalikan keputusan.
  const canReturn = Boolean(pendingParaf) && (isPemaraf ? !awaitingHead && assignedToMe : userRoles.includes('KEPALA_LPMQ'));
  const [returning, setReturning] = useState(false);

  const handleHeadApprove = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await tashihApi.headApproveDistribution(registrationId);
      onSuccess?.();
    } catch (err) {
      setError(err.message || 'Gagal mengesahkan keputusan sidang.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleParaf = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await tashihApi.parafDistribution(registrationId);
      onSuccess?.();
    } catch (err) {
      setError(err.message || 'Gagal membubuhkan paraf.');
    } finally {
      setSubmitting(false);
    }
  };

  // Evaluasi kelayakan submit
  const previousRevLetters = React.useMemo(() => {
    return (registration?.official_documents || [])
      .filter((doc) => doc.document_type === 'REVISION_RETURN_LETTER')
      .sort((a, b) => (b.version || 0) - (a.version || 0));
  }, [registration]);

  const currentAssignments = React.useMemo(() => {
    if (!registration?.assignments) return [];
    const maxIter = registration.assignments.reduce((max, a) => Math.max(max, a.iteration || 1), 1);
    // "Tambah Pekan" menambah penugasan di iterasi yang sama; urutkan per pekan agar terbaca kronologis.
    return registration.assignments
      .filter((a) => (a.iteration || 1) === maxIter)
      .sort((x, y) => assignmentPeriodInfo(x).sort - assignmentPeriodInfo(y).sort);
  }, [registration]);

  // Lolos telaah pada tahap awal/perbaikan = naskah dikirim kembali ke penerbit untuk dicetak sebagai dumi.
  const toDummy = decision === 'PASSED' && currentAssignments[0]?.stage !== 'DUMMY';
  // Dumi lolos: naskah fisik dumi tetap dikirim kembali ke penerbit, jadi label & resi keluar juga tersedia.
  const passDummy = decision === 'PASSED' && currentAssignments[0]?.stage === 'DUMMY';
  const sendsBack = decision === 'REVISION_REQUIRED' || toDummy || passDummy;

  // B-19b: penugasan yang dilepas (REVOKED) tidak lagi menjadi syarat kelengkapan sidang
  const activeAssignments = currentAssignments.filter((a) => a.status !== 'REVOKED');

  // Rekapan Keseluruhan (TEAM) mewakili seluruh kelompok: anggota lainnya dianggap selesai dan hasilnya digugurkan.
  const teamRecapIds = new Set(activeAssignments
    .filter((a) => a.team_id && a.reviews?.some((r) => r.recap_scope === 'TEAM'))
    .map((a) => a.team_id));
  const allCompleted =
    activeAssignments.length > 0 &&
    activeAssignments.every((a) => a.status === 'COMPLETED' && (a.reviews?.length > 0 || teamRecapIds.has(a.team_id)));

  const hasRevisionRequested = activeAssignments.some((a) =>
    (!teamRecapIds.has(a.team_id) || a.reviews?.some((r) => r.recap_scope === 'TEAM')) &&
    a.reviews?.some((r) => r.result === 'REVISION_REQUIRED')
  );

  // B-06: Verifikasi dokumen rekap telaah internal
  const hasTeamRecap = activeAssignments.some(
    (a) => hasRecap(a.reviews?.[0])
  );

  const canContinue = Boolean(onAddWeek && registration) && (!canAddWeek || canAddWeek(registration));
  const sendLabel = parafState.gate_active ? 'Kirim ke Pemaraf' : 'Simpan Keputusan Distributor';

  const handleSubmit = async (e) => {
    e.preventDefault();
    // Enter di kolom isian tidak boleh mengirim keputusan sebelum jalur Kirim ke Pemaraf dipilih.
    if (!registration || step !== 'NEXT' || nextRoute !== 'PEMARAF') return;

    if (distributorNotes.trim().length > 10000) {
      setError('Catatan keputusan distributor maksimal 10000 karakter.');
      return;
    }

    // Alur konfirmasi dua langkah bila masih ada pentashih yang belum selesai
    if (!allCompleted && !confirmOverride) {
      setConfirmOverride(true);
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await tashihApi.approveDistribution(registrationId, {
        result: decision,
        notes: distributorNotes.trim(),
        outgoing_courier: sendsBack && outgoingCourier.trim() ? outgoingCourier.trim() : undefined,
        outgoing_tracking_no: sendsBack && outgoingTrackingNo.trim() ? outgoingTrackingNo.trim() : undefined,
        outgoing_notes: decision === 'REVISION_REQUIRED' && outgoingNotes.trim() ? outgoingNotes.trim() : undefined,
        pemaraf_ids: pemarafAvailable && pemarafIds.length ? pemarafIds : undefined,
        forceOverride: !allCompleted ? true : undefined,
        allowIncompleteAssignments: !allCompleted ? true : undefined,
      });

      onSuccess?.();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan keputusan reviu distributor.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-ink/60 backdrop-blur-xs p-4 sm:p-6 flex items-center justify-center overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="distributor-review-title"
    >
      <div className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-line overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header Modal */}
        <div className="p-5 border-b border-line flex items-center justify-between gap-4 bg-canvas/80">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-brand-700 text-white flex items-center justify-center shadow-xs">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <h3 id="distributor-review-title" className="text-base font-bold text-ink">
                Reviu Hasil Sidang Pentashihan (Distributor)
              </h3>
              <p className="text-xs text-ink-muted">
                Kompilasi rekomendasi tim pentashih sebelum penetapan STT atau revisi
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-strong/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Modal */}
        <form onSubmit={handleSubmit} className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
          {loading ? (
            <div className="py-12 text-center text-ink-muted text-xs font-semibold">
              Memuat data telaah tim pentashih...
            </div>
          ) : registration && step === 'NEXT' ? (
            <div className="space-y-4">
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-ink mb-2">Tindak Lanjut Sidang</p>
                <div className={clsx('grid grid-cols-1 gap-3', canContinue && 'sm:grid-cols-2')}>
                  <button
                    type="button"
                    aria-pressed={nextRoute === 'PEMARAF'}
                    onClick={() => setNextRoute('PEMARAF')}
                    className={clsx(
                      'text-left rounded-xl border-2 p-4 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700',
                      nextRoute === 'PEMARAF' ? 'border-brand-700 bg-brand-50' : 'border-line bg-white hover:border-brand-200'
                    )}
                  >
                    <span className="flex items-center gap-2 text-sm font-bold text-ink">
                      <Send className="w-4 h-4 text-brand-700 shrink-0" aria-hidden="true" />
                      {sendLabel}
                    </span>
                    <span className="block text-xs text-ink-muted mt-1">
                      {parafState.gate_active ? 'Sidang diakhiri. Tetapkan keputusan dan catatan, pilih Pemaraf, lalu laporan diteruskan ke Kepala LPMQ.' : 'Sidang diakhiri. Tetapkan keputusan dan catatan, lalu simpan.'}
                    </span>
                  </button>
                  {canContinue && (
                    <button
                      type="button"
                      onClick={() => onAddWeek(registration)}
                      className="text-left rounded-xl border-2 border-line bg-white p-4 transition-colors hover:border-civic-infoLine hover:bg-civic-infoSoft/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700"
                    >
                      <span className="flex items-center gap-2 text-sm font-bold text-ink">
                        <CalendarPlus className="w-4 h-4 text-civic-info shrink-0" aria-hidden="true" />
                        Sidang Kembali
                      </span>
                      <span className="block text-xs text-ink-muted mt-1">
                        Tashih ulang: pilih bulan, pekan, dan pentashih seperti biasa. Keputusan ini belum dikirim; catatan perbaikan sebelumnya tetap berlaku.
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {nextRoute === 'PEMARAF' && (
                <div className="space-y-4 pt-2 border-t border-line">
                  <div>
                    <label className="block text-xs font-bold text-ink uppercase tracking-wider mb-2">
                      Keputusan Tindak Lanjut Distributor
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Opsi Lulus (STT jika DUMMY, atau Alihkan ke Tahap DUMMY jika INITIAL/REVISION) - B-16 */}
                      <label
                        className={clsx(
                          'p-3.5 rounded-xl border-2 transition-all flex items-start gap-3 cursor-pointer',
                          decision === 'PASSED'
                            ? 'border-brand-700 bg-brand-50/50'
                            : 'border-line hover:border-line-strong'
                        )}
                      >
                        <input
                          type="radio"
                          name="distributorDecision"
                          value="PASSED"
                          checked={decision === 'PASSED'}
                          onChange={(e) => handleDecisionChange(e.target.value)}
                          className="mt-0.5 text-brand-700 focus:ring-brand-700"
                        />
                        <div>
                          <div className="font-bold text-xs text-ink">
                            {currentAssignments[0]?.stage === 'DUMMY'
                              ? 'Surat Penerbitan STT'
                              : 'Loloskan Telaah & Alihkan ke Tahap Dumi'}
                          </div>
                          <div className="text-xs text-ink-muted mt-0.5 leading-snug">
                            {currentAssignments[0]?.stage === 'DUMMY'
                              ? <span>Naskah siap ditetapkan dan STT diterbitkan oleh Kepala LPMQ.</span>
                              : <span>Penerbit diminta mencetak & mengirimkan master dumi fisik.</span>}
                          </div>
                        </div>
                      </label>

                      {/* Opsi Perbaikan Penerbit */}
                      <label
                        className={clsx(
                          'p-3.5 rounded-xl border-2 transition-all cursor-pointer flex items-start gap-3',
                          decision === 'REVISION_REQUIRED'
                            ? 'border-civic-warning bg-civic-warningSoft/50'
                            : 'border-line hover:border-line-strong'
                        )}
                      >
                        <input
                          type="radio"
                          name="distributorDecision"
                          value="REVISION_REQUIRED"
                          checked={decision === 'REVISION_REQUIRED'}
                          onChange={(e) => handleDecisionChange(e.target.value)}
                          className="mt-0.5 text-civic-warning focus:ring-civic-warning"
                        />
                        <div>
                          <div className="font-bold text-xs text-ink">
                            Kembalikan ke Penerbit (Perbaikan)
                          </div>
                          <div className="text-xs text-ink-muted mt-0.5">
                            Penerbit memperbaiki master, lalu mengirim ulang.
                          </div>
                        </div>
                      </label>
                    </div>

                    {sendsBack && (
                      <div className="mt-3.5 p-3.5 rounded-xl border border-civic-warningLine bg-civic-warningSoft/30 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-ink">
                            {/* 'Iterasi' hanya untuk perbaikan; naskah lolos (lanjut dumi / dumi lulus) bukan iterasi perbaikan. */}{passDummy || toDummy ? 'Pengembalian' : 'Iterasi Pengembalian'}: <strong className="font-mono text-civic-warning">{passDummy ? 'Naskah Dumi (Lulus)' : toDummy ? 'Naskah Dumi' : `Perbaikan Ke-${(registration?.revision_round || 0) + 1}`}</strong>
                          </span>
                          <span className="text-xs text-brand-800 font-semibold px-2 py-0.5 rounded bg-brand-50 border border-brand-200">
                            {passDummy ? 'Surat Penerbitan Tanda Tashih Diparaf & Terbit Bersama STT' : 'Surat Hasil Tashih Otomatis Terbit'}
                          </span>
                        </div>

                        {/* Resi Keluar Pengembalian Naskah ke Penerbit (B-07) */}
                        <div className="p-3.5 rounded-lg bg-white border border-civic-warningLine/70 space-y-2.5">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-ink">
                            <Truck className="w-3.5 h-3.5 text-brand-800" />
                            <span>Pencatatan Resi Keluar ke Penerbit (Opsional)</span>
                          </div>
                          <p className="text-2xs text-ink-muted">
                            Catat kurir dan nomor resi pengiriman naskah fisik kembali ke penerbit.
                          </p>
                          <div
                            className={`rounded-lg border p-2.5 space-y-1.5 ${
                              publisherAddress ? 'border-line bg-surface-subtle/60' : 'border-civic-warningLine bg-civic-warningSoft/50'
                            }`}
                          >
                              <label
                                htmlFor="label-alamat-penerbit"
                                className="block text-2xs font-bold text-ink"
                              >
                                Alamat Tujuan Penerbit
                                <span className="font-normal text-ink-muted">
                                  {publisherAddress
                                    ? ` (otomatis dari ${publisherAddressSource.toLowerCase()}, bisa disesuaikan)`
                                    : ' (wajib, alamat penerbit belum terdata)'}
                                </span>
                              </label>
                              <textarea
                                id="label-alamat-penerbit"
                                rows={2}
                                value={manualAddress}
                                onChange={(e) => setManualAddress(e.target.value)}
                                placeholder="Contoh: Jl. Menara No. 25, Kauman, Kudus, Jawa Tengah 59315"
                                className="w-full rounded-lg border border-line p-2 text-xs bg-white"
                              />
                              <p className="text-2xs text-ink-muted">
                                Perubahan alamat di sini hanya dipakai untuk label yang diunduh sekarang dan tidak mengubah profil penerbit.
                              </p>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={labelLoading || !manualAddress.trim()}
                              onClick={handleDownloadLabel}
                              className="text-xs py-1.5"
                              icon={<Download className="w-3.5 h-3.5" />}
                            >
                              {labelLoading ? 'Menyiapkan...' : 'Buat & Unduh Label Pengiriman'}
                            </Button>
                            <span className="text-2xs text-ink-muted">
                              Berisi nama mushaf, nomor registrasi, dan jenis permintaan. Tempel pada paket naskah.
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div>
                              <label className="block text-2xs font-semibold text-ink mb-1">Kurir / Ekspedisi</label>
                              <input
                                type="text"
                                value={outgoingCourier}
                                onChange={(e) => setOutgoingCourier(e.target.value)}
                                placeholder="Contoh: POS Indonesia, JNE, TIKI, Antar Langsung"
                                className="w-full rounded-lg border border-line p-2 text-xs bg-canvas"
                              />
                            </div>
                            <div>
                              <label className="block text-2xs font-semibold text-ink mb-1">Nomor Resi Keluar</label>
                              <input
                                type="text"
                                value={outgoingTrackingNo}
                                onChange={(e) => setOutgoingTrackingNo(e.target.value)}
                                placeholder="Nomor resi bukti kirim"
                                className="w-full rounded-lg border border-line p-2 text-xs bg-canvas font-mono"
                              />
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {hasRevisionRequested && (
                      <p className="text-xs text-civic-warning mt-1.5 flex items-center gap-1">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {currentAssignments[0]?.stage === 'DUMMY'
                            ? 'Terdapat catatan perbaikan dari pentashih; Distributor tetap dapat merekomendasikan penetapan STT jika catatan bersifat minor.'
                            : 'Terdapat catatan perbaikan dari pentashih; Distributor tetap dapat meloloskan telaah ke tahap dumi jika catatan bersifat minor.'}
                        </span>
                      </p>
                    )}
                  </div>

                  {/* Catatan Keputusan / Surat Revisi */}
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-xs font-bold text-ink uppercase tracking-wider">
                        Catatan Keputusan Reviu Distributor
                      </label>
                      <span className="text-xs text-ink-muted">Opsional</span>
                    </div>
                    <textarea
                      rows={4}
                      value={distributorNotes}
                      maxLength={10000}
                      onChange={(e) => setDistributorNotes(e.target.value)}
                      placeholder="Tambahkan catatan keputusan atau arahan dari Distributor (opsional)..."
                      className="w-full p-3 text-xs bg-canvas/70 border border-line-strong rounded-xl outline-none focus:bg-white focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 transition-all font-mono leading-relaxed"
                    />
                    <p className="text-xs text-ink-muted mt-1">
                      Catatan ini dicantumkan langsung pada Surat Hasil Sidang (Dumi/Perbaikan) resmi LPMQ untuk penerbit.
                    </p>
                  </div>
                </div>
              )}
            </div>
          ) : registration ? (
            <>
              {/* Info Naskah */}
              <div className="p-4 rounded-xl bg-canvas border border-line space-y-1.5">
                <div className="font-mono text-xs font-bold text-brand-800">
                  {registration.registration_no}
                </div>
                <div className="font-bold text-sm text-ink">{registration.title}</div>
                <div className="text-xs text-ink-muted">
                  Penerbit: <strong>{registration.publisher?.legal_name}</strong> •{' '}
                  Layanan: <strong>{layananLabel(registration)}</strong>
                </div>
              </div>

              {/* Peringatan Wewenang Distributor bila pentashih belum selesai centang (Item 6) */}
              {!allCompleted && (
                <div className="p-3 rounded-xl bg-civic-warningSoft border border-civic-warningLine text-civic-warning text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-civic-warning shrink-0" />
                  <span>
                    Sebagian pentashih belum mengirim hasil telaah. Sebagai Distributor, Anda tetap berhak menyimpan keputusan sidang.
                  </span>
                </div>
              )}

              {/* Matriks Hasil Telaah Tiap Pentashih */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-ink-muted" />
                    <span>Telaah Anggota Tim Sidang ({currentAssignments.length} Pentashih)</span>
                  </label>
                  <span className="text-xs text-ink-muted">
                    Iterasi #{currentAssignments[0]?.iteration || 1}
                  </span>
                </div>

                <div className="space-y-2.5">
                  {currentAssignments.map((a) => {
                    const rev = a.reviews?.[0];
                    const isDone = a.status === 'COMPLETED' && rev;
                    const cleanNote = (rev?.notes || '').replace(/\[RECAP_FILE:[a-f0-9\-]+\]/gi, '').trim();

                    return (
                      <div
                        key={a.id}
                        className={clsx(
                          'p-3 rounded-xl border text-xs space-y-1.5 transition-all',
                          isDone
                            ? rev.result === 'PASSED'
                              ? 'border-brand-100 bg-brand-50/40'
                              : 'border-civic-warningLine bg-civic-warningSoft/40'
                            : 'border-line bg-canvas/50'
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-ink">
                              {a.assignee?.name || 'Pentashih'}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-2xs font-semibold text-ink-muted">
                              {assignmentPeriodInfo(a).label}
                            </span>
                          </div>

                          <div>
                            {isDone ? (
                              rev.result === 'PASSED' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-100 text-brand-800 font-bold text-xs border border-brand-100">
                                  <CheckCircle2 className="w-3 h-3" /> Lolos Bersih
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-civic-warningSoft text-civic-warning font-bold text-xs border border-civic-warningLine">
                                  <AlertTriangle className="w-3 h-3" /> Perlu Perbaikan
                                </span>
                              )
                            ) : a.status === 'REVOKED' ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-strong text-ink-muted font-semibold text-xs line-through">
                                <X className="w-3 h-3" /> Dilepas
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface-strong text-ink font-semibold text-xs">
                                <Clock className="w-3 h-3" /> Belum Selesai
                              </span>
                            )}
                          </div>
                        </div>

                        {a.status === 'REVOKED' ? (
                          <div className="text-xs text-ink-muted">
                            Penugasan dilepas{a.revocation_reason ? `: ${a.revocation_reason}` : '.'} Tidak dihitung dalam kelengkapan sidang.
                          </div>
                        ) : (
                          <>
                            {cleanNote ? (
                              <div className="space-y-1">
                                <span className="text-2xs font-bold text-ink-muted uppercase tracking-wider block">
                                  Catatan Umum Pentashih:
                                </span>
                                <div className="p-2.5 rounded-lg bg-white border border-line/80 text-xs text-ink font-mono whitespace-pre-line leading-relaxed">
                                  "{cleanNote}"
                                </div>
                              </div>
                            ) : isDone && (!a.juz_items || a.juz_items.length === 0) ? (
                              <div className="text-xs text-ink-muted italic">
                                Lolos tanpa catatan umum.
                              </div>
                            ) : !isDone ? (
                              <div className="text-xs text-ink-muted">
                                Menunggu input hasil sidang dari pentashih bersangkutan.
                              </div>
                            ) : null}

                            <PentashihRecap review={rev} name={a.assignee?.name} canDownload={canReadRecap} />

                            {a.juz_items?.length > 0 && (
                              <div className="space-y-1.5 pt-2 border-t border-line">
                                <span className="text-2xs font-bold text-ink-muted uppercase tracking-wider block">
                                  Rincian per Juz:
                                </span>
                                <div className="space-y-1">
                                  {groupJuzItems(a.juz_items, cleanNote).map((group, idx) => {
                                    const rangeLabel = group.from === group.to ? `Juz ${group.from}` : `Juz ${group.from}–${group.to}`;
                                    const statusLabel = group.result === 'PASSED'
                                      ? 'Selesai'
                                      : group.result === 'REVISION_REQUIRED'
                                        ? 'Perlu Perbaikan'
                                        : 'Menunggu Checklist';
                                    return (
                                      <div
                                        key={idx}
                                        className="text-xs text-ink flex flex-wrap items-baseline gap-1.5 bg-canvas/60 px-2 py-1 rounded border border-line/60"
                                      >
                                        <strong className="text-ink font-semibold">{rangeLabel}:</strong>
                                        <span className={clsx(
                                          'font-medium',
                                          group.result === 'PASSED' ? 'text-brand-800' : group.result === 'REVISION_REQUIRED' ? 'text-civic-warning' : 'text-ink-muted'
                                        )}>
                                          {statusLabel}
                                        </span>
                                        {group.note && (
                                          <span className="text-ink font-mono text-2xs break-words">
                                            — {group.note}
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Peringatan jika belum ada dokumen rekap internal (B-06) */}
              {allCompleted && !hasTeamRecap && (
                <div className="p-3.5 rounded-xl bg-civic-warningSoft border border-civic-warningLine text-civic-warning text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-civic-warning" />
                  <div>
                    <strong>Tanpa Berkas Rekapan:</strong> Seluruh pentashih telah mengirim hasil telaah tanpa mengunggah berkas rekap internal. Keputusan tetap dapat disimpan berdasarkan hasil dan catatan telaah.
                  </div>
                </div>
              )}

              {/* Pembandingan Catatan Sidang LPMQ vs Rekapitulasi Perbaikan Penerbit (B-07 & B-16) */}
              {(previousRevLetters.length > 0 || (registration?.publisher_revision_recaps && registration.publisher_revision_recaps.length > 0)) && (
                <div className="p-4 rounded-xl border border-civic-warningLine bg-civic-warningSoft space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-ink uppercase tracking-wider flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-civic-warning" />
                      Komparasi Catatan Sidang & Rekapitulasi Perbaikan Penerbit
                    </span>
                    <span className="text-2xs text-civic-warning font-medium">Bahan Verifikasi Komparatif</span>
                  </div>
                  <div className="space-y-3">
                    {previousRevLetters.map((doc) => {
                      const roundNum = doc.content_snapshot?.revision_round || doc.version || 1;
                      const pubRecap = (registration?.publisher_revision_recaps || []).find((r) => r.round_number === roundNum);
                      const distributorNotes = (doc.content_snapshot?.notes || '').trim();
                      // Temuan diambil dari hasil sidang iterasi yang menghasilkan surat ini, jadi selalu sesuai sidangnya.
                      const findings = (registration?.assignments || [])
                        .filter((a) => (a.iteration || 1) === roundNum && a.status !== 'REVOKED')
                        .sort((x, y) => assignmentPeriodInfo(x).sort - assignmentPeriodInfo(y).sort)
                        .map((a) => {
                          const rev = a.reviews?.[0];
                          return {
                            id: a.id,
                            name: a.assignee?.name || 'Pentashih',
                            period: assignmentPeriodInfo(a).label,
                            review: rev,
                            result: rev?.result,
                            note: (rev?.notes || '').replace(/\[RECAP_FILE:[a-f0-9-]+\]/gi, '').trim(),
                            juz: (a.juz_items || []).filter((j) => j.result === 'REVISION_REQUIRED' || j.notes?.trim()),
                          };
                        })
                        .filter((f) => f.result === 'REVISION_REQUIRED' || f.note || f.juz.length || hasRecap(f.review));
                      return (
                        <div key={doc.id} className="p-3 bg-white rounded-lg border border-civic-warningLine text-xs space-y-2">
                          <div className="flex items-center justify-between font-semibold text-ink border-b border-line pb-1.5">
                            <span>Iterasi #{roundNum} • {doc.content_snapshot?.revision_kind === 'NASKAH_DUMI' ? 'Naskah Dumi' : 'Naskah Perbaikan'}</span>
                            <span className="text-2xs text-ink-muted">{doc.content_snapshot?.distributor_name || 'Distributor'}</span>
                          </div>
                          <div className="space-y-1.5">
                            <span className="text-2xs text-ink-muted block font-semibold">1. Temuan Sidang Pentashih (Iterasi #{roundNum}):</span>
                            {findings.length === 0 ? (
                              <p className="text-2xs text-ink-muted italic">Tidak ada temuan perbaikan yang tercatat pada sidang iterasi ini.</p>
                            ) : (
                              <ul className="space-y-1.5">
                                {findings.map((f) => (
                                  <li key={f.id} className="p-2 rounded border border-line bg-canvas space-y-1">
                                    <div className="flex flex-wrap items-center justify-between gap-1">
                                      <span className="font-semibold text-ink">{f.name}</span>
                                      <span className="text-2xs text-ink-muted">{f.result === 'PASSED' ? 'Lolos' : 'Perlu Perbaikan'} · {f.period}</span>
                                    </div>
                                    {f.juz.map((j) => (
                                      <div key={j.id || j.juz_number} className="text-2xs">
                                        <span className="font-semibold text-civic-warning">Juz {j.juz_number}:</span>{' '}
                                        <span className="text-ink">{j.notes?.trim() || 'Perlu perbaikan (tanpa catatan)'}</span>
                                      </div>
                                    ))}
                                    {f.note && (
                                      <p className="text-2xs text-ink whitespace-pre-line">Catatan umum: {f.note}</p>
                                    )}
                                    <PentashihRecap review={f.review} name={f.name} canDownload={canReadRecap} />
                                  </li>
                                ))}
                              </ul>
                            )}
                            {distributorNotes && (
                              <div>
                                <span className="text-2xs text-ink-muted block mb-1 font-semibold">Arahan Koreksi Distributor:</span>
                                <p className="text-ink text-2xs bg-canvas p-2 rounded border border-line whitespace-pre-line">{distributorNotes}</p>
                              </div>
                            )}
                          </div>
                          <div className="pt-1.5 space-y-1.5 border-t border-line/60">
                            <span className="text-2xs text-ink-muted font-semibold block">2. Dokumen Rekap Perbaikan Penerbit:</span>
                            {pubRecap?.recap_file_id ? (() => {
                              const name = storedFileName(pubRecap.recap_file, `Rekap-Revisi-Penerbit-Iterasi-${roundNum}`);
                              const meta = [
                                (name.split('.').pop() || '').toUpperCase(),
                                fileSizeLabel(pubRecap.recap_file?.file_size),
                                pubRecap.created_at && `diunggah ${new Date(pubRecap.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })}`,
                              ].filter(Boolean).join(' · ');
                              return (
                                <div className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg border border-line bg-canvas">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-white">
                                      <FileText className="h-4 w-4" />
                                    </div>
                                    <div className="min-w-0">
                                      <p className="truncate font-semibold text-ink" title={name}>{name}</p>
                                      {meta && <p className="text-2xs text-ink-muted">{meta}</p>}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => downloadFile(pubRecap.recap_file_id, name)}
                                    aria-label={`Unduh Rekap Revisi Penerbit (Iterasi #${roundNum})`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-brand-800 text-white text-xs font-semibold hover:bg-brand-900 transition-colors shadow-2xs cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-700 focus-visible:ring-offset-2"
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                    <span>Unduh</span>
                                  </button>
                                </div>
                              );
                            })() : (
                              <span className="text-xs text-civic-warning italic">Penerbit belum mengunggah berkas rekapitulasi untuk iterasi ini</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {pendingParaf && (
                <div className="p-3.5 rounded-xl bg-civic-infoSoft border border-civic-infoLine text-xs text-ink space-y-2">
                  <div className="font-bold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-civic-info" />
                    <span>{awaitingHead
                      ? `Paraf lengkap (${parafSigners.length}/${parafRequired}) — menunggu pengesahan Kepala LPMQ`
                      : `Menunggu paraf Pemaraf (${parafSigners.length}/${parafRequired})`}</span>
                  </div>
                  {parafSigners.length > 0 && (
                    <div>Sudah memaraf: <strong>{parafSigners.map((signer) => signer.name || 'Pemaraf').join(', ')}</strong></div>
                  )}
                  {alreadyParafed && !awaitingHead && (
                    <div className="text-civic-info">Anda sudah membubuhkan paraf. Menunggu paraf Pemaraf lainnya.</div>
                  )}
                  {isPemaraf && !assignedToMe && !awaitingHead && (
                    <div className="text-civic-info">Anda tidak ditunjuk sebagai Pemaraf untuk keputusan ini.</div>
                  )}
                  <div>
                    Keputusan {pendingParaf.requested_by?.name || 'distributor'}:{' '}
                    <strong>{pendingParaf.decision?.result !== 'PASSED'
                      ? 'Kembalikan ke penerbit (perbaikan)'
                      : currentAssignments[0]?.stage === 'DUMMY'
                        ? 'Lolos dumi — rekomendasikan penetapan STT'
                        : 'Lolos telaah — lanjut ke tahap Dumi (penerbit kirim naskah dumi)'}</strong>
                  </div>
                  <p className="font-mono whitespace-pre-line bg-white border border-line rounded p-2">{pendingParaf.decision?.notes}</p>
                  {canParaf && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleParaf}
                      disabled={submitting}
                      className="bg-brand-700 hover:bg-brand-800 text-white font-bold"
                      icon={<Check className="w-3.5 h-3.5" />}
                    >
                      {submitting ? 'Menyimpan...' : 'Bubuhkan Paraf'}
                    </Button>
                  )}
                  {canHeadApprove && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={handleHeadApprove}
                      disabled={submitting}
                      className="bg-brand-700 hover:bg-brand-800 text-white font-bold"
                      icon={<ShieldCheck className="w-3.5 h-3.5" />}
                    >
                      {submitting ? 'Memproses...' : 'Sahkan Keputusan Sidang'}
                    </Button>
                  )}
                  {canReturn && (returning ? (
                    <ReturnDistributionForm registrationId={registrationId} onCancel={() => setReturning(false)} onReturned={() => onSuccess?.()} />
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setReturning(true)}
                      disabled={submitting}
                      className="text-civic-danger"
                      icon={<Undo2 className="w-3.5 h-3.5" />}
                    >
                      Kembalikan ke Distributor
                    </Button>
                  ))}
                </div>
              )}

              {!canDecide && (
                <div className="p-3.5 rounded-xl bg-canvas border border-line text-ink text-xs flex items-center gap-2 mt-2">
                  <ShieldCheck className="w-4 h-4 text-brand-700 shrink-0" />
                  <span>Mode Pratinjau: Pengambilan keputusan reviu merupakan wewenang Distributor.</span>
                </div>
              )}
            </>
          ) : null}

          {canDecide && step === 'NEXT' && nextRoute === 'PEMARAF' && parafState.gate_active && (
            <PemarafPicker value={pemarafIds} onChange={setPemarafIds} onAvailability={setPemarafAvailable} disabled={submitting} />
          )}

          {/* Peringatan Konfirmasi Override Dua Langkah */}
          {confirmOverride && !allCompleted && (
            <div role="alert" className="p-3.5 rounded-xl bg-civic-warningSoft border border-civic-warningLine text-civic-warning text-xs flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-civic-warning" />
              <div>
                <strong>Konfirmasi Penyimpanan Sidang Belum Selesai:</strong> Masih ada penugasan pentashih yang belum selesai atau belum memiliki hasil sidang. Klik <strong>&quot;Lanjutkan Menyimpan&quot;</strong> untuk tetap melanjutkan penyimpanan keputusan.
              </div>
            </div>
          )}

          {/* Footer Actions */}
          {error && (
            <div role="alert" className="p-3.5 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-civic-danger" />
              <div>{error}</div>
            </div>
          )}

          <div className="pt-4 border-t border-line flex items-center justify-end gap-2.5">
            {step === 'NEXT' ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => { setStep('DECISION'); setNextRoute(null); setConfirmOverride(false); }} disabled={submitting}>
                  Kembali
                </Button>
                {nextRoute === 'PEMARAF' && (
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    disabled={submitting || (parafState.gate_active && !pemarafSelectionValid(pemarafAvailable, pemarafIds))}
                    className="bg-brand-700 hover:bg-brand-800 text-white font-bold"
                    icon={<Send className="w-3.5 h-3.5" />}
                  >
                    {submitting ? 'Menyimpan...' : confirmOverride && !allCompleted ? 'Lanjutkan Menyimpan' : sendLabel}
                  </Button>
                )}
              </>
            ) : (
              <>
                <Button type="button" variant="outline" size="sm" onClick={onClose} disabled={submitting}>
                  {canDecide ? 'Batal' : 'Tutup'}
                </Button>
                {canDecide && (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => { setError(null); setStep('NEXT'); }}
                    disabled={Boolean(pendingParaf)}
                    className="bg-brand-700 hover:bg-brand-800 text-white font-bold"
                    icon={<Check className="w-3.5 h-3.5" />}
                  >
                    Selesai
                  </Button>
                )}
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};

export default DistributorReviewDialog;
