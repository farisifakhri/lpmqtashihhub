import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calculator,
  RotateCcw,
  Sparkles,
  Info,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Trash2,
  Layers,
  Clock,
  Coins,
  Save,
} from 'lucide-react';
import {
  ITEM_DASAR_MAP,
  ITEM_TAMBAHAN_MAP,
  calculateItemTarifAndSla,
  calculateRegistrationSummary,
  applyMasterItem,
  SLA_INITIAL_CAP_DAYS,
} from '@/lib/item-calculator';
import { verificationApi } from '@/api/verification.api';
import { masterApi } from '@/api/master.api';
import { PnbpBreakdown } from '@/components/verification/PnbpBreakdown';

export const VerificationCalculatorTab = ({
  registration = null,
  assignmentId = null,
  onFeeSaved = null,
  isReadOnly = false,
  onUnsavedChange = null,
}) => {
  // Mode perpanjangan yang tersimpan di snapshot verifikator menang atas jenis pengajuan.
  const initialIsExtension =
    registration?.fee_sla_snapshot?.is_extension ?? registration?.registration_type === 'EXTENSION';
  const [isExtension, setIsExtension] = useState(initialIsExtension);
  const [savingFee, setSavingFee] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState(null);
  // Tarif & SLA item dari Data Induk; server menghitung ulang dengan sumber yang sama saat menyimpan.
  const [masterItems, setMasterItems] = useState([]);
  useEffect(() => {
    let active = true;
    masterApi.getJenisNaskahItems()
      .then((res) => { if (active && Array.isArray(res?.data)) setMasterItems(res.data); })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const masterByCode = useMemo(() => new Map(masterItems.map((it) => [it.code, it])), [masterItems]);
  const dasarOptions = Object.values(ITEM_DASAR_MAP).map((it) => applyMasterItem(it, masterByCode.get(it.code)));
  const tambahanOptions = Object.values(ITEM_TAMBAHAN_MAP).map((it) => applyMasterItem(it, masterByCode.get(it.code)));

  const isPaymentLocked = useMemo(() => {
    return (registration?.payment_records || []).some(
      (p) => !['CANCELLED', 'EXPIRED'].includes(p.status)
    );
  }, [registration]);

  // Initial manuscripts simulation state
  const initialManuscripts = useMemo(() => {
    // Detail verifikasi tidak menyertakan registration.manuscripts; snapshot tarif menyimpan rincian per naskah
    // (items snapshot dikosongkan bila lebih dari 1 naskah).
    // Hasil simpanan verifikator adalah dasar billing, jadi didahulukan atas item asli penerbit.
    const snap = registration?.fee_sla_snapshot;
    const savedByVerifier = snap?.source === 'VERIFIKATOR_CALCULATION' && snap?.manuscripts?.length;
    const sourceManuscripts = !savedByVerifier && registration?.manuscripts?.length
      ? registration.manuscripts
      : snap?.manuscripts;
    if (sourceManuscripts?.length > 0) {
      return sourceManuscripts.map((m, idx) => {
        const itemCodes = (m.items || []).map((it) => it.item?.code || it.code).filter(Boolean);
        const dasarCode = itemCodes.find((c) => ITEM_DASAR_MAP[c]) || 'JUZ30';
        const tambahanCodes = itemCodes.filter((c) => ITEM_TAMBAHAN_MAP[c]);
        return {
          id: m.id || `m-${idx + 1}`,
          title: m.title || `Naskah ${idx + 1}`,
          dasar: dasarCode,
          tambahan: tambahanCodes,
        };
      });
    }

    // Fallback from fee_sla_snapshot or default 30 Juz
    const snapshotItems = registration?.fee_sla_snapshot?.items || [];
    const dasarFromSnap = snapshotItems.find((i) => i.role === 'DASAR')?.code || 'JUZ30';
    const tambahanFromSnap = snapshotItems.filter((i) => i.role === 'TAMBAHAN').map((i) => i.code);

    return [
      {
        id: 'm-1',
        title: registration?.title || "Mushaf Al-Qur'an 30 Juz",
        dasar: dasarFromSnap,
        tambahan: tambahanFromSnap,
      },
    ];
  }, [registration]);

  const [simulatedManuscripts, setSimulatedManuscripts] = useState(initialManuscripts);
  // Isi kalkulator terakhir yang sudah tersimpan; perubahan dari sini disimpan otomatis.
  const payloadKey = JSON.stringify({ m: simulatedManuscripts, e: isExtension });
  const savedPayloadRef = useRef(payloadKey);
  const failedPayloadRef = useRef(null); // isi yang gagal disimpan; tidak dicoba ulang otomatis

  // Reset to registration actual data
  const handleResetToRegistration = () => {
    setSimulatedManuscripts(initialManuscripts);
    setIsExtension(initialIsExtension);
  };

  // Add a new manuscript simulation row (up to 20)
  const handleAddManuscript = () => {
    if (simulatedManuscripts.length >= 20) return;
    const nextIdx = simulatedManuscripts.length + 1;
    setSimulatedManuscripts([
      ...simulatedManuscripts,
      {
        id: `m-${Date.now()}-${nextIdx}`,
        title: `Naskah Mushaf ${nextIdx}`,
        dasar: 'JUZ30',
        tambahan: [],
      },
    ]);
  };

  // Remove a manuscript simulation row
  const handleRemoveManuscript = (index) => {
    if (simulatedManuscripts.length <= 1) return;
    setSimulatedManuscripts(simulatedManuscripts.filter((_, idx) => idx !== index));
  };

  // Update item dasar
  const handleUpdateDasar = (index, dasarCode) => {
    const next = [...simulatedManuscripts];
    next[index] = { ...next[index], dasar: dasarCode };
    setSimulatedManuscripts(next);
  };

  // Toggle item tambahan
  const handleToggleTambahan = (index, itemCode) => {
    const next = [...simulatedManuscripts];
    const currentList = next[index].tambahan || [];
    const exists = currentList.includes(itemCode);
    const updated = exists ? currentList.filter((c) => c !== itemCode) : [...currentList, itemCode];
    next[index] = { ...next[index], tambahan: updated };
    setSimulatedManuscripts(next);
  };

  // Calculate per-manuscript results
  const manuscriptResults = useMemo(() => {
    return simulatedManuscripts.map((m) => {
      const allCodes = [m.dasar, ...(m.tambahan || [])];
      const calc = calculateItemTarifAndSla(allCodes, { isExtensionOrTambahOplah: isExtension, masterItems });
      return {
        ...m,
        calc,
      };
    });
  }, [simulatedManuscripts, isExtension, masterItems]);

  // Aggregate registration summary
  const summary = useMemo(() => {
    return calculateRegistrationSummary(manuscriptResults.map((r) => r.calc));
  }, [manuscriptResults]);

  // Billing SIMPONI memakai snapshot tersimpan; tandai bila angka kalkulator berbeda darinya.
  const savedSnap = registration?.fee_sla_snapshot;
  const hasUnsavedFee = Boolean(assignmentId) && !isPaymentLocked && !isReadOnly && (
    savedSnap?.total_fee == null ||
    Number(savedSnap.total_fee) !== summary.totalFee ||
    Number(savedSnap.sla_initial_days) !== summary.slaInitialDays
  );

  useEffect(() => {
    onUnsavedChange?.(hasUnsavedFee);
  }, [hasUnsavedFee, onUnsavedChange]);

  const handleSaveFee = async () => {
    if (!assignmentId || isPaymentLocked || isReadOnly) return;
    const requestKey = payloadKey;
    setSavingFee(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      const payload = {
        is_extension: isExtension,
        manuscripts: simulatedManuscripts.map((m, idx) => ({
          id: m.id,
          title: m.title || `Naskah ${idx + 1}`,
          dasar: m.dasar,
          tambahan: m.tambahan || [],
          variants: m.variants || [],
        })),
      };

      const res = await verificationApi.saveFeeCalculation(assignmentId, payload);
      savedPayloadRef.current = requestKey;
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
      if (onFeeSaved && res?.data?.fee_sla_snapshot) {
        onFeeSaved(res.data.fee_sla_snapshot);
      }
    } catch (err) {
      failedPayloadRef.current = requestKey;
      setSaveError(err.message || 'Gagal menyimpan kalkulasi tarif.');
    } finally {
      setSavingFee(false);
    }
  };

  // Simpan otomatis (jeda singkat) agar nominal billing SIMPONI selalu mengikuti kalkulator.
  // Satu permintaan pada satu waktu; perubahan selama menyimpan dikirim setelah permintaan selesai.
  const autoSavePending = Boolean(assignmentId) && !isPaymentLocked && !isReadOnly
    && payloadKey !== savedPayloadRef.current && payloadKey !== failedPayloadRef.current;
  useEffect(() => {
    if (!autoSavePending || savingFee) return undefined;
    const timer = setTimeout(handleSaveFee, 700);
    return () => clearTimeout(timer);
  }, [autoSavePending, payloadKey, savingFee]);

  const summarySnapshot = useMemo(() => {
    return {
      service_name: registration?.title || "Mushaf Al-Qur'an",
      layanan_display: `${manuscriptResults.length} Naskah`,
      base_fee: summary.totalFee,
      total_fee: summary.totalFee,
      sla_initial_days: summary.slaInitialDays,
      sla_revision_days: summary.slaRevisionDays,
      sla_dummy_days: summary.slaDummyDays,
      manuscripts: manuscriptResults.map((m, idx) => ({
        seq_number: idx + 1,
        title: m.title,
        dasar: m.dasar,
        tambahan: m.tambahan,
        fee: m.calc.fee,
        sla_initial: m.calc.slaInitial,
        items: m.calc.items,
        variants: m.variants || [],
      })),
    };
  }, [manuscriptResults, summary, registration]);

  const formatRupiah = (val) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);

  return (
    <div className="bg-white rounded-2xl border border-line p-5 sm:p-7 shadow-xs space-y-6 animate-fadeIn">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-line">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 flex items-center justify-center shrink-0">
            <Calculator className="w-5 h-5 text-brand-700" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold text-ink">
              Kalkulator PNBP & Acuan Waktu Layanan (SLA)
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted">
              Acuan simulasi tarif dan SLA berbasis item naskah sesuai PP No. 59 Tahun 2020.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {assignmentId && !isReadOnly && (
            <button
              type="button"
              onClick={handleSaveFee}
              disabled={savingFee || isPaymentLocked}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-all ${
                isPaymentLocked
                  ? 'bg-canvas text-ink-muted border border-line cursor-not-allowed'
                  : saveSuccess
                  ? 'bg-civic-success text-white'
                  : 'bg-brand-900 text-white hover:bg-brand-800'
              }`}
              title={
                isPaymentLocked
                  ? 'Kalkulasi tarif telah terkunci karena tagihan PNBP sudah diterbitkan'
                  : 'Simpan hasil kalkulasi ini ke data pengajuan'
              }
            >
              {savingFee ? (
                <span>Menyimpan...</span>
              ) : saveSuccess ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tersimpan ke Pengajuan</span>
                </>
              ) : (
                <>
                  <Save className="w-3.5 h-3.5" />
                  <span>Terapkan ke Pengajuan</span>
                </>
              )}
            </button>
          )}

          {registration && (
            <button
              type="button"
              onClick={handleResetToRegistration}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line text-xs font-semibold text-ink-muted hover:text-brand-800 hover:bg-canvas transition-colors"
              title="Isi kalkulator dengan data naskah aktual dari pengajuan ini"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Muat Data Pengajuan</span>
            </button>
          )}

          <div className="inline-flex items-center bg-canvas border border-line rounded-lg p-0.5 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setIsExtension(false)}
              className={`px-2.5 py-1 rounded-md transition-all ${
                !isExtension
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Perdana
            </button>
            <button
              type="button"
              onClick={() => setIsExtension(true)}
              className={`px-2.5 py-1 rounded-md transition-all ${
                isExtension
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Perpanjangan / Tambah Oplah
            </button>
          </div>
        </div>
      </div>

      {hasUnsavedFee && !autoSavePending && !savingFee && (
        <div role="status" className="flex items-center gap-2 p-3 bg-civic-warningSoft border border-civic-warningLine rounded-xl text-xs text-civic-warning font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Kalkulasi belum disimpan. Nominal billing SIMPONI masih{' '}
            {savedSnap?.total_fee == null ? 'belum ditetapkan' : formatRupiah(Number(savedSnap.total_fee))}
            {' '}— simpan kalkulasi agar sesuai dengan {formatRupiah(summary.totalFee)}.
          </span>
        </div>
      )}

      {saveError && (
        <div className="p-3 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl text-xs text-civic-danger">
          {saveError}
        </div>
      )}

      {isPaymentLocked && (
        <div className="flex items-center gap-2 p-3 bg-civic-warningSoft border border-civic-warningLine rounded-xl text-xs text-civic-warning font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>Kalkulasi tarif terkunci karena tagihan PNBP resmi telah diterbitkan atau pembayaran sedang diproses.</span>
        </div>
      )}

      {/* Summary Highlight Card */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-brand-50/50 border border-brand-200">
        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-brand-900 uppercase tracking-wider">
            <Coins className="w-4 h-4 text-brand-700" />
            <span>Total Tarif PNBP</span>
          </div>
          <p data-testid="summary-total-fee" className="text-xl font-black text-brand-950">
            {formatRupiah(summary.totalFee)}
          </p>
          <p className="text-xs text-brand-700">
            {simulatedManuscripts.length} Tanda Tashih (per ukuran naskah)
          </p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
            <Clock className="w-4 h-4 text-brand-700" />
            <span>SLA Perdana</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-initial" className="text-xl font-black text-ink">{summary.slaInitial}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          {summary.slaInitial === SLA_INITIAL_CAP_DAYS && (
            <p className="text-xs font-semibold text-civic-warning">
              (Maksimal 60 HK per aturan)
            </p>
          )}
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
            <Clock className="w-4 h-4 text-brand-700" />
            <span>SLA Revisi</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-revision" className="text-xl font-black text-ink">{summary.slaRevision}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          <p className="text-xs text-ink-muted">Tanpa batas plafon</p>
        </div>

        <div className="space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
            <Clock className="w-4 h-4 text-brand-700" />
            <span>SLA Dumi / Perpanjangan</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-dummy" className="text-xl font-black text-ink">{summary.slaDummy}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          <p className="text-xs text-ink-muted">Tanpa batas plafon</p>
        </div>
      </div>

      {/* Manuscripts List */}
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-700" />
            <span>Daftar Naskah Simulasi ({simulatedManuscripts.length}/20)</span>
          </h3>
          {simulatedManuscripts.length < 20 && (
            <button
              type="button"
              onClick={handleAddManuscript}
              className="inline-flex items-center gap-1 text-xs font-bold text-brand-800 hover:text-brand-900 bg-brand-50 hover:bg-brand-100 border border-brand-200 px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tambah Naskah</span>
            </button>
          )}
        </div>

        {manuscriptResults.map((m, idx) => {
          const calc = m.calc;
          const hasAbsorbedTerjemah = calc.items.some((i) => i.code === 'TERJEMAH' && i.is_covered);

          return (
            <div
              key={m.id}
              className="rounded-xl border border-line bg-canvas p-4 sm:p-5 space-y-4 shadow-2xs"
            >
              {/* Manuscript Top Row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-line">
                <div className="flex flex-1 min-w-0 items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-brand-100 text-brand-900 font-bold text-xs flex items-center justify-center shrink-0">
                    {idx + 1}
                  </span>
                  <input
                    type="text"
                    value={m.title}
                    onChange={(e) => {
                      const next = [...simulatedManuscripts];
                      next[idx] = { ...next[idx], title: e.target.value };
                      setSimulatedManuscripts(next);
                    }}
                    aria-label={`Nama naskah ${idx + 1}`}
                    className="w-full sm:max-w-md text-xs sm:text-sm font-bold text-ink bg-white px-2.5 py-1 rounded-md border border-line focus:outline-none focus:ring-1 focus:ring-brand-700"
                    placeholder={`Nama Naskah ${idx + 1}`}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-brand-900 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-md">
                    {formatRupiah(calc.fee)} • {calc.slaInitial} HK
                  </span>

                  {simulatedManuscripts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveManuscript(idx)}
                      className="p-1 rounded-md text-ink-muted hover:text-civic-danger hover:bg-civic-dangerSoft transition-colors"
                      title="Hapus naskah ini dari simulasi"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Item Dasar Selector (Kelompok 1 & 2) */}
              <div className="space-y-2">
                <label className="block text-xs font-bold text-ink">
                  1. Item Dasar (Kelompok 1 & 2 — Pilih tepat satu):
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {dasarOptions.map((dasar) => (
                    <button
                      key={dasar.code}
                      type="button"
                      aria-label={dasar.name}
                      onClick={() => handleUpdateDasar(idx, dasar.code)}
                      className={`text-left p-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                        m.dasar === dasar.code
                          ? 'border-brand-700 bg-white font-bold text-brand-950 shadow-2xs ring-1 ring-brand-700'
                          : 'border-line bg-white/70 hover:bg-white text-ink'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold">{dasar.name}</span>
                        {m.dasar === dasar.code && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                        )}
                      </div>
                      <div className="text-[11px] text-ink-muted mt-1">
                        {formatRupiah(dasar.fee)} • {dasar.sla_initial} HK
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Item Tambahan Selector (Kelompok 3) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-ink">
                    2. Item Tambahan (Kelompok 3 — Pilih materi terkait):
                  </label>
                  {hasAbsorbedTerjemah && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-900 bg-brand-50 border border-brand-200 px-2 py-0.5 rounded-md">
                      <Sparkles className="w-3 h-3 text-brand-700" />
                      Terjemah diserap (Rp 0 & 0 HK) oleh Perkata/Tafsir
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                  {tambahanOptions.filter((tamb) => !tamb.legacy || (m.tambahan || []).includes(tamb.code)).map((tamb) => {
                    const isSelected = (m.tambahan || []).includes(tamb.code);
                    const isCoveredByOther =
                      tamb.code === 'TERJEMAH' &&
                      ((m.tambahan || []).includes('PERKATA') || (m.tambahan || []).includes('TAFSIR'));

                    return (
                      <label
                        key={tamb.code}
                        className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs cursor-pointer transition-all ${
                          isSelected
                            ? 'border-brand-700 bg-white font-bold text-brand-950 shadow-2xs'
                            : 'border-line bg-white/70 hover:bg-white text-ink'
                        }`}
                      >
                        <input
                          type="checkbox"
                          aria-label={tamb.name}
                          checked={isSelected}
                          onChange={() => handleToggleTambahan(idx, tamb.code)}
                          className="mt-0.5 rounded border-line text-brand-700 focus:ring-brand-700 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate">{tamb.name}</span>
                            {isCoveredByOther && (
                              <span className="text-[10px] bg-civic-warningSoft text-civic-warning px-1 rounded font-normal">
                                Absorpsi
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-ink-muted">
                            +{formatRupiah(isCoveredByOther ? 0 : tamb.fee)} • +{isCoveredByOther ? 0 : tamb.delta_initial} HK
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Result Line */}
              <div className="p-2.5 rounded-lg bg-white border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-muted font-medium">
                  Label Layanan: <strong className="text-ink">{calc.layananDisplay}</strong>
                </span>
                <span className="text-ink-muted font-medium">
                  Rincian: <strong className="text-ink">{calc.items.length} item</strong> • Perdana: <strong className="text-brand-900">{calc.slaInitial} HK</strong> • Revisi: <strong>{calc.slaRevision} HK</strong> • Dumi: <strong>{calc.slaDummy} HK</strong>
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Rincian Komponen PnbpBreakdown */}
      <div className="pt-2">
        <PnbpBreakdown feeSlaSnapshot={summarySnapshot} />
      </div>
    </div>
  );
};

export default VerificationCalculatorTab;

