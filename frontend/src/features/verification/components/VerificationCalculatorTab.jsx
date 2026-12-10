import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Calculator,
  RotateCcw,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  Trash2,
  Layers,
  Clock,
  Coins,
  Check,
  Save,
  Ruler,
  Eye,
} from 'lucide-react';
import {
  ITEM_DASAR_MAP,
  ITEM_TAMBAHAN_MAP,
  calculateItemTarifAndSla,
  calculateRegistrationSummary,
  normalizeVariants,
  MEDIA_GROUP,
  SLA_INITIAL_CAP_DAYS,
} from '@/lib/item-calculator';
import { verificationApi } from '@/api/verification.api';
import { masterApi } from '@/api/master.api';
import { PnbpBreakdown } from '@/components/verification/PnbpBreakdown';

const formatUkuranLabel = (ukuran) => {
  const raw = typeof ukuran === 'string' ? ukuran.trim() : '';
  if (!raw) return 'Ukuran tidak dicantumkan';
  return /\bcm\b/i.test(raw) ? raw : `${raw} cm`;
};

const extractRegistrationVariants = (registration, manuscript, idx = 0) => {
  const direct = normalizeVariants(manuscript?.variants);
  if (direct.length > 0) return direct;

  if (idx === 0) {
    const fromMeta = normalizeVariants(
      registration?.foreign_metadata?.sizes ||
      registration?.mushaf_details?.sizes ||
      registration?.variants
    );
    if (fromMeta.length > 0) return fromMeta;
  }

  const snapList = registration?.fee_sla_snapshot?.manuscripts;
  const snapMatch = Array.isArray(snapList)
    ? snapList.find((sm) => manuscript?.id && sm.manuscript_id === manuscript.id) || snapList[idx]
    : null;
  return normalizeVariants(snapMatch?.variants);
};

const extractItemRecords = (items = []) =>
  (Array.isArray(items) ? items : [])
    .map((item) => ({
      code: item?.item?.code || item?.code,
      role: item?.role || item?.item?.role,
    }))
    .filter((item) => item.code);

<<<<<<< HEAD
const resolveSnapshotItemOverrides = (snapMs) => {
  if (!snapMs) return { dasar: null, tambahan: null };
  const snapItems = extractItemRecords(snapMs.items);
  const snapCodes = snapItems.map((item) => item.code);
  const dasar =
    typeof snapMs.dasar === 'string' && snapMs.dasar
      ? snapMs.dasar
      : (
          snapItems.find((item) => item.role === 'DASAR')?.code ||
          snapCodes.find((code) => ITEM_DASAR_MAP[code]) ||
          null
        );
  const tambahan = Array.isArray(snapMs.tambahan)
    ? snapMs.tambahan.filter((code) => typeof code === 'string' && code)
    : snapCodes.length > 0
      ? snapItems
          .filter((item) => item.role === 'TAMBAHAN' || ITEM_TAMBAHAN_MAP[item.code])
          .map((item) => item.code)
      : null;
  return { dasar, tambahan };
=======
// Kode item -> nomor kelompok Data Induk (1 jenis naskah, 2 media, 3 fitur tambahan).
// Urutan sumber: Data Induk, item pada pendaftaran, item pada snapshot, tabel bawaan. Item yang ditambahkan
// admin (kodenya tidak ada di tabel bawaan) dikenali dari Data Induk atau dari item pendaftaran/snapshot.
const TAMBAHAN_GROUP = 3;
const groupFromRecord = (rec) => {
  const group = rec?.item?.group_number ?? rec?.group_number;
  if (group !== null && group !== undefined) return Number(group);
  return (rec?.item?.role ?? rec?.role) === 'TAMBAHAN' ? TAMBAHAN_GROUP : null;
};
const buildItemGroups = (registration, masterItems = []) => {
  const groups = new Map();
  const put = (code, group) => {
    if (code && group !== null && group !== undefined && !groups.has(code)) groups.set(code, Number(group));
  };
  const putRecords = (items) => (Array.isArray(items) ? items : []).forEach((it) => put(it?.item?.code || it?.code, groupFromRecord(it)));
  masterItems.forEach((item) => put(item?.code, item?.group_number));
  (registration?.manuscripts || []).forEach((ms) => putRecords(ms?.items));
  (registration?.fee_sla_snapshot?.manuscripts || []).forEach((ms) => putRecords(ms?.items));
  putRecords(registration?.fee_sla_snapshot?.items);
  Object.values(ITEM_DASAR_MAP).forEach((item) => put(item.code, item.group_number));
  Object.values(ITEM_TAMBAHAN_MAP).forEach((item) => put(item.code, TAMBAHAN_GROUP));
  return groups;
>>>>>>> 74724a28b07f567a1d952d312e5958837d54f49b
};

// Kelompok 1 (jenis naskah) menentukan tarif & SLA; kelompok 2 (media) dipilih terpisah dan tidak bertarif.
const isMediaCode = (code, groups) => Boolean(code) && groups.get(code) === MEDIA_GROUP;
const isJenisNaskahCode = (code, groups) => Boolean(code) && groups.get(code) === 1;
const isTambahanCode = (code, groups) => Boolean(code) && groups.get(code) === TAMBAHAN_GROUP;

const findSnapshotManuscript = (registration, manuscriptId, idx) => {
  const list = registration?.fee_sla_snapshot?.manuscripts;
  if (!Array.isArray(list)) return null;
  return list.find((sm) => manuscriptId && (sm.manuscript_id === manuscriptId || sm.id === manuscriptId)) || list[idx] || null;
};

// Jenis naskah pengganti bila item dasar tersimpan ternyata media (data dari sebelum media dipisah):
// item pada pendaftaran, lalu item pada snapshot, lalu 30 Juz.
const fallbackJenisNaskah = (registration, manuscriptId, idx, groups) => {
  const regList = registration?.manuscripts || [];
  const regMs = regList.find((rm) => manuscriptId && rm.id === manuscriptId) || regList[idx];
  const snapMs = findSnapshotManuscript(registration, manuscriptId, idx);
  const snapTopItems = idx === 0 ? (registration?.fee_sla_snapshot?.items || []).filter((i) => i?.role === 'DASAR') : [];
  return [regMs?.items, snapMs?.items, snapTopItems]
    .map((items) => extractItemCodes(items).find((c) => isJenisNaskahCode(c, groups)))
    .find(Boolean) || 'JUZ30';
};

const separateMedia = (manuscript, idx, registration, groups) => {
  if (!isMediaCode(manuscript.dasar, groups)) return manuscript;
  return {
    ...manuscript,
    dasar: fallbackJenisNaskah(registration, manuscript.id, idx, groups),
    media: manuscript.media || manuscript.dasar,
  };
};

const resolveSnapshotItemOverrides = (snapMs, groups) => {
  if (!snapMs) return { dasar: null, media: undefined, tambahan: null };
  const snapCodes = extractItemCodes(snapMs.items);
  // Kode dasar yang belum dikenal tetap dibawa: bisa jadi media dari Data Induk (lihat separateMedia).
  const dasar = snapMs.dasar
    || snapCodes.find((c) => isJenisNaskahCode(c, groups))
    || (snapMs.items || []).find((it) => it?.role === 'DASAR')?.code
    || null;
  // Fitur tersimpan dipertahankan walau belum dikenal tabel bawaan (item baru dari admin); yang jelas bukan fitur dibuang.
  const tambahan = Array.isArray(snapMs.tambahan)
    ? snapMs.tambahan.filter((c) => c && !isJenisNaskahCode(c, groups) && !isMediaCode(c, groups))
    : snapCodes.length > 0
      ? snapCodes.filter((c) => isTambahanCode(c, groups))
      : null;
  // undefined = snapshot lama yang belum menyimpan media; null = verifikator tidak memilih media.
  const media = Object.prototype.hasOwnProperty.call(snapMs, 'media') ? snapMs.media || null : undefined;
  return { dasar, media, tambahan };
};

const buildManuscriptsFromRegistration = (registration, options = {}) => {
  const groups = options.groups || buildItemGroups(registration);
  return collectManuscripts(registration, options, groups)
    .map((m, idx) => separateMedia(m, idx, registration, groups));
};

const collectManuscripts = (registration, { useSavedOverrides = true } = {}, groups) => {
  const isVerifierSaved =
    useSavedOverrides && registration?.fee_sla_snapshot?.source === 'VERIFIKATOR_CALCULATION';
  const snapManuscripts = Array.isArray(registration?.fee_sla_snapshot?.manuscripts)
    ? registration.fee_sla_snapshot.manuscripts
    : [];

  if (registration?.manuscripts && registration.manuscripts.length > 0 && !isVerifierSaved) {
    return registration.manuscripts.map((m, idx) => {
<<<<<<< HEAD
      const itemRecords = extractItemRecords(m.items);
      const dasarCode =
        itemRecords.find((item) => item.role === 'DASAR')?.code ||
        itemRecords.find((item) => ITEM_DASAR_MAP[item.code])?.code ||
        'JUZ30';
      const tambahanCodes = itemRecords
        .filter((item) => item.code !== dasarCode && (item.role === 'TAMBAHAN' || ITEM_TAMBAHAN_MAP[item.code]))
        .map((item) => item.code);
=======
      const itemCodes = extractItemCodes(m.items);
      const dasarCode = itemCodes.find((c) => isJenisNaskahCode(c, groups)) || 'JUZ30';
      const mediaCode = itemCodes.find((c) => isMediaCode(c, groups)) || null;
      const tambahanCodes = itemCodes.filter((c) => isTambahanCode(c, groups));
>>>>>>> 74724a28b07f567a1d952d312e5958837d54f49b
      const variants = extractRegistrationVariants(registration, m, idx);
      return {
        id: m.id || `m-${idx + 1}`,
        title: m.title || `Naskah ${idx + 1}`,
        dasar: dasarCode,
        media: mediaCode,
        tambahan: tambahanCodes,
        variants,
        variantCount: Math.max(1, variants.length),
      };
    });
  }

  if (isVerifierSaved && registration?.manuscripts?.length > 0) {
    return registration.manuscripts.map((m, idx) => {
      const itemRecords = extractItemRecords(m.items);
      const itemCodes = itemRecords.map((item) => item.code);
      const snapMs = snapManuscripts.find((sm) => sm.manuscript_id && sm.manuscript_id === m.id) || snapManuscripts[idx];
<<<<<<< HEAD
      const { dasar: snapDasar, tambahan: snapTambahan } = resolveSnapshotItemOverrides(snapMs);
      const dasarFromItems =
        itemRecords.find((item) => item.role === 'DASAR')?.code ||
        itemCodes.find((code) => ITEM_DASAR_MAP[code]);
      const tambahanFromItems = itemRecords
        .filter((item) => item.code !== dasarFromItems && (item.role === 'TAMBAHAN' || ITEM_TAMBAHAN_MAP[item.code]))
        .map((item) => item.code);
=======
      const { dasar: snapDasar, media: snapMedia, tambahan: snapTambahan } = resolveSnapshotItemOverrides(snapMs, groups);
      const dasarFromItems = itemCodes.find((c) => isJenisNaskahCode(c, groups));
      const mediaFromItems = itemCodes.find((c) => isMediaCode(c, groups)) || null;
      const tambahanFromItems = itemCodes.filter((c) => isTambahanCode(c, groups));
>>>>>>> 74724a28b07f567a1d952d312e5958837d54f49b

      const variants = extractRegistrationVariants(registration, m, idx);
      const savedCount = Number(snapMs?.variant_count);
      const variantCount = Number.isInteger(savedCount) && savedCount >= 1
        ? savedCount
        : Math.max(1, variants.length);

      return {
        id: m.id || snapMs?.manuscript_id || `m-${idx + 1}`,
        title: snapMs?.title || m.title || `Naskah ${idx + 1}`,
        dasar: snapDasar || dasarFromItems || 'JUZ30',
        media: snapMedia === undefined ? mediaFromItems : snapMedia,
        tambahan: snapTambahan ?? tambahanFromItems,
        variants,
        variantCount,
      };
    });
  }

  if (snapManuscripts.length > 0) {
    return snapManuscripts.map((sm, idx) => {
      const { dasar: snapDasar, media: snapMedia, tambahan: snapTambahan } = resolveSnapshotItemOverrides(sm, groups);
      const variants = normalizeVariants(
        sm.variants?.length
          ? sm.variants
          : idx === 0
            ? (registration?.foreign_metadata?.sizes || registration?.mushaf_details?.sizes || [])
            : []
      );
      const savedCount = Number(sm.variant_count);
      const variantCount = Number.isInteger(savedCount) && savedCount >= 1
        ? savedCount
        : Math.max(1, variants.length);
      return {
        id: sm.manuscript_id || sm.id || `m-${idx + 1}`,
        title: sm.title || `Naskah ${idx + 1}`,
        dasar: snapDasar || 'JUZ30',
        media: snapMedia || null,
        tambahan: snapTambahan || [],
        variants,
        variantCount,
      };
    });
  }

  const snapshotItems = registration?.fee_sla_snapshot?.items || [];
  const dasarFromSnap = snapshotItems.find((i) => i.role === 'DASAR')?.code || 'JUZ30';
  const mediaFromSnap = snapshotItems.find((i) => isMediaCode(i.code, groups))?.code || null;
  const tambahanFromSnap = snapshotItems.filter((i) => i.role === 'TAMBAHAN').map((i) => i.code);
  const variants = extractRegistrationVariants(registration, null, 0);

  return [
    {
      id: 'm-1',
      title: registration?.title || "Mushaf Al-Qur'an 30 Juz",
      dasar: dasarFromSnap,
      media: mediaFromSnap,
      tambahan: tambahanFromSnap,
      variants,
      variantCount: Math.max(1, variants.length),
    },
  ];
};

export const VerificationCalculatorTab = ({
  registration = null,
  assignmentId = null,
  onFeeSaved = null,
  isReadOnly = false,
  onUnsavedChange = null,
}) => {
  // Mode perpanjangan yang tersimpan di snapshot verifikator menang atas jenis pengajuan.
  const initialIsExtension = Boolean(
    registration?.fee_sla_snapshot?.is_extension ?? (registration?.registration_type === 'EXTENSION')
  );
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
  const masterDasarOptions = useMemo(
    () => {
      const active = masterItems
        .filter((item) => item.status === 'ACTIVE' && item.role === 'DASAR')
        .sort((a, b) => (a.group_number - b.group_number) || ((a.sort_order ?? 0) - (b.sort_order ?? 0)));
      if (active.length === 0) {
        return Object.values(ITEM_DASAR_MAP).map((item) => ({
          id: item.code,
          code: item.code,
          name: item.name,
          group_number: item.group_number,
          fee: item.fee,
          sla_initial: item.sla_initial,
          sla_revision: item.sla_revision,
          sla_dummy: item.sla_dummy,
        }));
      }
      return active.map((item) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        group_number: item.group_number,
        fee: Number(item.fee_per_unit) * (Number(item.unit_fee_rate) || 1),
        sla_initial: Number(item.duration_initial),
        sla_revision: Number(item.duration_revision),
        sla_dummy: Number(item.duration_dummy),
      }));
    },
    [masterItems]
  );
  const kelompok1Options = masterDasarOptions.filter((item) => item.group_number === 1);
  const kelompok2Options = masterDasarOptions.filter((item) => item.group_number === 2);
  const tambahanOptions = useMemo(
    () => {
      const active = masterItems
        .filter((item) => item.status === 'ACTIVE' && item.role === 'TAMBAHAN')
        .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
      if (active.length === 0) {
        return Object.values(ITEM_TAMBAHAN_MAP).map((item) => ({
          id: item.code,
          code: item.code,
          name: item.name,
          group_number: item.group_number,
          fee: item.fee,
          delta_initial: item.delta_initial,
          delta_revision: item.delta_revision,
          delta_dummy: item.delta_dummy,
          covers_item_code: item.covers_item_code || null,
          legacy: Boolean(item.legacy),
          sla_initial: item.delta_initial,
        }));
      }
      return active.map((item) => ({
        id: item.id,
        code: item.code,
        name: item.name,
        group_number: item.group_number,
        fee: Number(item.fee_per_unit) * (Number(item.unit_fee_rate) || 1),
        delta_initial: Number(item.duration_initial),
        delta_revision: Number(item.duration_revision),
        delta_dummy: Number(item.duration_dummy),
        covers_item_code: item.covers_item_code || null,
        legacy: false,
        sla_initial: Number(item.duration_initial),
      }));
    },
    [masterItems]
  );

  const isPaymentLocked = useMemo(() => {
    return (registration?.payment_records || []).some(
      (p) =>
        !['CANCELLED', 'EXPIRED'].includes(p.status) &&
        !(p.status === 'UNPAID' && registration?.status === 'IN_VERIFICATION')
    );
  }, [registration]);
  // Selain verifikator yang ditugaskan hanya melihat; setelah tagihan PNBP terbit kalkulasi juga tidak bisa diubah.
  const isLocked = isReadOnly || isPaymentLocked;

  const itemGroups = useMemo(() => buildItemGroups(registration, masterItems), [registration, masterItems]);
  const itemName = (code) =>
    masterItems.find((item) => item.code === code)?.name || ITEM_DASAR_MAP[code]?.name || code;

  const initialManuscripts = useMemo(
    () => buildManuscriptsFromRegistration(registration, { useSavedOverrides: true }),
    [registration]
  );

  const [simulatedManuscripts, setSimulatedManuscripts] = useState(initialManuscripts);
  const prevRegIdRef = useRef(registration?.id ?? null);
  // Isi kalkulator terakhir yang sudah tersimpan; perubahan dari sini disimpan otomatis.
  const payloadKey = JSON.stringify({ m: simulatedManuscripts, e: isExtension });
  const savedPayloadRef = useRef(payloadKey);
  const failedPayloadRef = useRef(null); // isi yang gagal disimpan; tidak dicoba ulang otomatis

  useEffect(() => {
    const nextRegId = registration?.id ?? null;
    if (nextRegId !== prevRegIdRef.current) {
      prevRegIdRef.current = nextRegId;
      const nextManuscripts = buildManuscriptsFromRegistration(registration, { useSavedOverrides: true, groups: itemGroups });
      const nextExtension = Boolean(
        registration?.fee_sla_snapshot?.is_extension ?? (registration?.registration_type === 'EXTENSION')
      );
      setSimulatedManuscripts(nextManuscripts);
      setIsExtension(nextExtension);
      savedPayloadRef.current = JSON.stringify({ m: nextManuscripts, e: nextExtension });
      failedPayloadRef.current = null;
    }
  }, [registration]);

  // Setelah Data Induk termuat, media yang tersimpan sebagai item dasar (data lama) dipindah ke pilihan media.
  // Bukan perubahan dari verifikator, jadi tidak memicu simpan otomatis; selisih tarif tetap ditandai belum disimpan.
  useEffect(() => {
    setSimulatedManuscripts((prev) => {
      const next = prev.map((m, idx) => separateMedia(m, idx, registration, itemGroups));
      if (next.every((m, idx) => m === prev[idx])) return prev;
      if (savedPayloadRef.current === JSON.stringify({ m: prev, e: isExtension })) {
        savedPayloadRef.current = JSON.stringify({ m: next, e: isExtension });
      }
      return next;
    });
  }, [itemGroups]);

  // Reset to registration actual data (membaca data asli pendaftaran termasuk ukuran & oplah)
  const handleResetToRegistration = () => {
    if (isLocked) return;
    setSimulatedManuscripts(buildManuscriptsFromRegistration(registration, { useSavedOverrides: false, groups: itemGroups }));
    setIsExtension(registration?.registration_type === 'EXTENSION' || false);
  };

  // Add a new manuscript simulation row (up to 20)
  const handleAddManuscript = () => {
    if (isLocked) return;
    if (simulatedManuscripts.length >= 20) return;
    const nextIdx = simulatedManuscripts.length + 1;
    setSimulatedManuscripts([
      ...simulatedManuscripts,
      {
        id: `m-${Date.now()}-${nextIdx}`,
        title: `Naskah Mushaf ${nextIdx}`,
        dasar: 'JUZ30',
        media: null,
        tambahan: [],
        variants: [],
        variantCount: 1,
      },
    ]);
  };

  // Remove a manuscript simulation row
  const handleRemoveManuscript = (index) => {
    if (isLocked) return;
    if (simulatedManuscripts.length <= 1) return;
    setSimulatedManuscripts(simulatedManuscripts.filter((_, idx) => idx !== index));
  };

  // Update item dasar
  const handleUpdateDasar = (index, dasarCode) => {
    if (isLocked) return;
    const next = [...simulatedManuscripts];
    next[index] = { ...next[index], dasar: dasarCode };
    setSimulatedManuscripts(next);
  };

  // Pilih media (kelompok 2); klik media yang sama untuk membatalkannya.
  const handleSelectMedia = (index, mediaCode) => {
    if (isLocked) return;
    const next = [...simulatedManuscripts];
    next[index] = { ...next[index], media: next[index].media === mediaCode ? null : mediaCode };
    setSimulatedManuscripts(next);
  };

  // Toggle item tambahan
  const handleToggleTambahan = (index, itemCode) => {
    if (isLocked) return;
    const next = [...simulatedManuscripts];
    const currentList = next[index].tambahan || [];
    const exists = currentList.includes(itemCode);
    const updated = exists ? currentList.filter((c) => c !== itemCode) : [...currentList, itemCode];
    next[index] = { ...next[index], tambahan: updated };
    setSimulatedManuscripts(next);
  };

  // Update variant/size multiplier count
  const handleUpdateVariantCount = (index, rawValue) => {
    if (isLocked) return;
    const parsed = Math.max(1, Math.min(100, Math.trunc(Number(rawValue)) || 1));
    const next = [...simulatedManuscripts];
    next[index] = { ...next[index], variantCount: parsed };
    setSimulatedManuscripts(next);
  };

  // Calculate per-manuscript results (termasuk pengali ukuran & oplah)
  const manuscriptResults = useMemo(() => {
    return simulatedManuscripts.map((m) => {
      const allCodes = [m.dasar, m.media, ...(m.tambahan || [])].filter(Boolean);
      const variantCount = Math.max(1, Math.trunc(Number(m.variantCount)) || 1);
      const calc = calculateItemTarifAndSla(allCodes, {
        isExtensionOrTambahOplah: isExtension,
        variantCount,
        masterItems,
      });
      return {
        ...m,
        variantCount,
        calc,
      };
    });
  }, [simulatedManuscripts, isExtension, masterItems]);

  // Aggregate registration summary
  const summary = useMemo(() => {
    return calculateRegistrationSummary(manuscriptResults.map((r) => r.calc));
  }, [manuscriptResults]);

  // Ringkasan sumber ukuran & oplah dari seluruh naskah
  const allRegisteredVariants = useMemo(() => {
    return simulatedManuscripts.flatMap((m, mIdx) =>
      (m.variants || []).map((v) => ({
        ...v,
        manuscriptTitle: m.title || `Naskah ${mIdx + 1}`,
      }))
    );
  }, [simulatedManuscripts]);

  const totalRegisteredOplah = useMemo(() => {
    return allRegisteredVariants.reduce((sum, v) => sum + (Number(v.oplah) || 0), 0);
  }, [allRegisteredVariants]);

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
          media: m.media || null,
          tambahan: m.tambahan || [],
          variants: (m.variants || []).map((v) => ({
            ukuran: v.ukuran || '',
            oplah: Math.max(0, Math.trunc(Number(v.oplah) || 0)),
          })),
          variant_count: Math.max(1, Math.trunc(Number(m.variantCount)) || 1),
        })),
      };

      const res = await verificationApi.saveFeeCalculation(assignmentId, payload);
      savedPayloadRef.current = requestKey;
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 4000);
      const savedSnapshot = res?.data?.fee_sla_snapshot || res?.data?.snapshot;
      const updatedPayment = res?.data?.payment || null;
      if (onFeeSaved && savedSnapshot) {
        if (updatedPayment) {
          onFeeSaved(savedSnapshot, updatedPayment);
        } else {
          onFeeSaved(savedSnapshot);
        }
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
    const layananDisplay = manuscriptResults.length === 1
      ? manuscriptResults[0].calc.layanan_display
      : `${manuscriptResults.length} Naskah: ${manuscriptResults.map((m) => m.title).join(', ')}`;
    return {
      service_name: layananDisplay || registration?.title || "Mushaf Al-Qur'an",
      layanan_display: layananDisplay || `${manuscriptResults.length} Naskah`,
      base_fee: summary.totalFee,
      unit_fee_total: summary.unitFeeTotal,
      total_variant_count: summary.totalVariantCount,
      addons_fee: 0,
      total_fee: summary.totalFee,
      sla_initial_days: summary.effectiveSlaInitialDays,
      sla_initial_pure: summary.pureSlaInitialDays,
      working_days: summary.effectiveSlaInitialDays,
      sla_revision_days: summary.slaRevisionDays,
      sla_dummy_days: summary.slaDummyDays,
      is_extension: isExtension,
      manuscripts: manuscriptResults.map((m, idx) => ({
        seq_number: idx + 1,
        title: m.title,
        dasar: m.dasar,
        media: m.media || null,
        media_name: m.media ? itemName(m.media) : null,
        tambahan: m.tambahan,
        unit_fee: m.calc.unitFee,
        variant_count: m.calc.variantCount,
        fee: m.calc.fee,
        sla_initial: m.calc.effectiveSlaInitial,
        sla_initial_pure: m.calc.pureSlaInitial,
        sla_revision: m.calc.slaRevision,
        sla_dummy: m.calc.slaDummy,
        items: m.calc.items,
        variants: m.variants || [],
      })),
    };
  }, [manuscriptResults, summary, registration, isExtension, masterItems]);

  const formatRupiah = (val) =>
    new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(val);

  // Satu pilihan per kelompok. Media hanya menampilkan nama karena tidak ikut dihitung.
  const renderChoiceGroup = ({ label, hint, options, selected, onSelect, isMedia = false }) => options.length > 0 && (
    <div className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
        <span className="block text-xs font-bold text-ink">{label}</span>
        {hint && <span className="text-[11px] text-ink-muted">{hint}</span>}
      </div>
      <div role="group" aria-label={label} className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
        {options.map((option) => (
          <button
            key={option.id}
            type="button"
            aria-label={option.name}
            aria-pressed={selected === option.code}
            disabled={isLocked}
            onClick={() => onSelect(option.code)}
            className={`text-left p-2.5 rounded-xl border text-xs transition-all ${isLocked ? 'cursor-default' : 'cursor-pointer'} ${selected === option.code
              ? 'border-brand-700 bg-white font-bold text-brand-950 shadow-2xs ring-1 ring-brand-700'
              : `border-line bg-white/70 text-ink ${isLocked ? '' : 'hover:bg-white'}`
              }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold">{option.name}</span>
              {selected === option.code && (
                <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
              )}
            </div>
            {!isMedia && (
              <div className="text-[11px] text-ink-muted mt-1">
                {formatRupiah(option.fee)} • {option.sla_initial} HK
              </div>
            )}
          </button>
        ))}
      </div>
    </div>
  );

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
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold shadow-2xs transition-all ${isPaymentLocked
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

          {registration && !isLocked && (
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
              disabled={isLocked}
              aria-pressed={!isExtension}
              className={`px-2.5 py-1 rounded-md transition-all disabled:cursor-default ${!isExtension
                ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                : 'text-ink-muted enabled:hover:text-ink'
                }`}
            >
              Perdana
            </button>
            <button
              type="button"
              onClick={() => setIsExtension(true)}
              disabled={isLocked}
              aria-pressed={isExtension}
              className={`px-2.5 py-1 rounded-md transition-all disabled:cursor-default ${isExtension
                ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                : 'text-ink-muted enabled:hover:text-ink'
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

      {isReadOnly && (
        <div role="note" className="flex items-center gap-2 p-3 bg-canvas border border-line rounded-xl text-xs text-ink-muted font-medium">
          <Eye className="w-4 h-4 shrink-0" />
          <span>Mode lihat saja: kalkulasi hanya dapat diubah oleh verifikator yang ditugaskan.</span>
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
          <p data-testid="summary-tanda-tashih-label" className="text-xs font-semibold text-brand-800">
            {summary.totalVariantCount} Tanda Tashih (per ukuran naskah)
          </p>
          {summary.totalVariantCount > 1 && (
            <p data-testid="summary-fee-multiplier-detail" className="text-[11px] font-mono text-ink-muted">
              {manuscriptResults.length === 1
                ? `${summary.totalVariantCount} ukuran × ${formatRupiah(manuscriptResults[0].calc.unitFee)}`
                : `${summary.totalVariantCount} total ukuran • Tarif/ukuran ${formatRupiah(summary.unitFeeTotal)}`}
            </p>
          )}
        </div>

        <div
          data-testid="card-sla-initial"
          className={`space-y-1 rounded-xl p-3 border transition-all ${
            !isExtension
              ? 'border-brand-700 bg-white shadow-2xs ring-1 ring-brand-700'
              : 'border-line bg-white/70'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
              <Clock className="w-4 h-4 text-brand-700 shrink-0" />
              <span>SLA Perdana</span>
            </div>
            {!isExtension && (
              <span
                data-testid="active-sla-badge-initial"
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-100 text-brand-900 border border-brand-200 shrink-0"
              >
                Acuan Aktif
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-initial" className="text-xl font-black text-ink">{summary.pureSlaInitial}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          {summary.pureSlaInitial === SLA_INITIAL_CAP_DAYS ? (
            <p className="text-xs font-semibold text-civic-warning">
              (Maksimal 60 HK per aturan)
            </p>
          ) : (
            <p className="text-xs text-ink-muted">Maksimal 60 HK</p>
          )}
        </div>

        <div
          data-testid="card-sla-revision"
          className="space-y-1 rounded-xl p-3 border border-line bg-white/70"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
            <Clock className="w-4 h-4 text-brand-700 shrink-0" />
            <span>SLA Revisi</span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-revision" className="text-xl font-black text-ink">{summary.slaRevision}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          <p className="text-xs text-ink-muted">Tanpa batas plafon</p>
        </div>

        <div
          data-testid="card-sla-dummy"
          className={`space-y-1 rounded-xl p-3 border transition-all ${
            isExtension
              ? 'border-brand-700 bg-white shadow-2xs ring-1 ring-brand-700'
              : 'border-line bg-white/70'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-ink uppercase tracking-wider">
              <Clock className="w-4 h-4 text-brand-700 shrink-0" />
              <span>SLA Dumi / Perpanjangan</span>
            </div>
            {isExtension && (
              <span
                data-testid="active-sla-badge-dummy"
                className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand-100 text-brand-900 border border-brand-200 shrink-0"
              >
                Acuan Aktif
              </span>
            )}
          </div>
          <div className="flex items-baseline gap-1.5">
            <span data-testid="summary-sla-dummy" className="text-xl font-black text-ink">{summary.slaDummy}</span>
            <span className="text-xs font-bold text-ink-muted">Hari Kerja (HK)</span>
          </div>
          <p className="text-xs text-ink-muted">Tanpa batas plafon</p>
        </div>
      </div>

      {/* Ringkasan Sumber Ukuran (cm) & Oplah dari Data Mushaf */}
      {allRegisteredVariants.length > 0 && (
        <div
          data-testid="registered-variants-summary"
          className="rounded-xl border border-brand-200 bg-canvas p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Ruler className="w-4 h-4 text-brand-700 shrink-0" />
              <span>Daftar Ukuran (cm) &amp; Oplah (Data Mushaf)</span>
            </div>
            <span
              data-testid="registered-variants-totals"
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-brand-100 text-brand-900 border border-brand-200"
            >
              {allRegisteredVariants.length} Ukuran &bull; Total Oplah: {totalRegisteredOplah.toLocaleString('id-ID')} eks
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {allRegisteredVariants.map((v, vIdx) => (
              <div
                key={`${v.ukuran}-${vIdx}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-line text-xs"
              >
                <span className="font-semibold text-ink truncate">
                  {vIdx + 1}. {formatUkuranLabel(v.ukuran)}
                </span>
                <span className="font-mono font-bold text-brand-800 shrink-0">
                  {Number(v.oplah || 0).toLocaleString('id-ID')} eks
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Manuscripts List */}
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-2">
            <Layers className="w-4 h-4 text-brand-700" />
            <span>Daftar Naskah Simulasi ({simulatedManuscripts.length}/20)</span>
          </h3>
          {!isLocked && simulatedManuscripts.length < 20 && (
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
                    disabled={isLocked}
                    className="w-full sm:max-w-md text-xs sm:text-sm font-bold text-ink bg-white px-2.5 py-1 rounded-md border border-line focus:outline-none focus:ring-1 focus:ring-brand-700 disabled:bg-transparent disabled:border-transparent disabled:px-0"
                    placeholder={`Nama Naskah ${idx + 1}`}
                  />
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-brand-900 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-md">
                    {formatRupiah(calc.fee)} • {calc.effectiveSlaInitial} HK ({isExtension ? 'Perpanjangan' : 'Perdana'})
                  </span>

                  {!isLocked && simulatedManuscripts.length > 1 && (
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

<<<<<<< HEAD
              {/* Item Dasar Selector: dikelompokkan dari master data */}
              <div
                role="radiogroup"
                aria-label={`Item dasar naskah ${idx + 1}`}
                className="space-y-3"
              >
                <p className="text-[11px] text-ink-muted">
                  Pilih satu item dasar untuk naskah ini.
                </p>
                {[
                  ["1. Mushaf Al-Qur'an dan Bacaan Lainnya", kelompok1Options],
                  ['2. Media Digital & Audio Visual', kelompok2Options],
                ].map(([label, options]) => options.length > 0 && (
                  <fieldset key={label} className="space-y-2">
                    <legend className="text-xs font-bold text-ink">{label}</legend>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {options.map((dasar) => {
                        const selected = m.dasar === dasar.code;
                        return (
                          <label
                            key={dasar.id}
                            className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs transition-all cursor-pointer ${
                              selected
                                ? 'border-brand-700 bg-white font-bold text-brand-950 shadow-2xs ring-1 ring-brand-700'
                                : 'border-line bg-white/70 hover:bg-white text-ink'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`dasar-${m.id}`}
                              value={dasar.code}
                              aria-label={dasar.name}
                              checked={selected}
                              onChange={() => handleUpdateDasar(idx, dasar.code)}
                              className="peer sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border peer-focus-visible:ring-2 peer-focus-visible:ring-brand-700 ${
                                selected
                                  ? 'border-brand-700 bg-brand-700 text-white'
                                  : 'border-line-strong bg-white'
                              }`}
                            >
                              {selected && <Check className="h-3 w-3" />}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block font-semibold">{dasar.name}</span>
                              <span className="mt-1 block text-[11px] text-ink-muted">
                                {formatRupiah(dasar.fee)} • {dasar.sla_initial} HK
                              </span>
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  </fieldset>
                ))}
              </div>
=======
              {/* 1. Jenis naskah (Data Induk kelompok 1): menentukan tarif & SLA */}
              {renderChoiceGroup({
                label: "1. Mushaf Al-Qur'an dan Bacaan Lainnya",
                options: kelompok1Options,
                selected: m.dasar,
                onSelect: (code) => handleUpdateDasar(idx, code),
              })}
>>>>>>> 74724a28b07f567a1d952d312e5958837d54f49b

              {/* 2. Fitur / konten tambahan (Data Induk kelompok 3) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-bold text-ink">
                    2. Fitur / Konten Tambahan Naskah:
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
                        className={`flex items-start gap-2 p-2.5 rounded-xl border text-xs transition-all ${isLocked ? 'cursor-default' : 'cursor-pointer'} ${isSelected
                          ? 'border-brand-700 bg-white font-bold text-brand-950 shadow-2xs'
                          : `border-line bg-white/70 text-ink ${isLocked ? '' : 'hover:bg-white'}`
                          }`}
                      >
                        <input
                          type="checkbox"
                          aria-label={tamb.name}
                          checked={isSelected}
                          onChange={() => handleToggleTambahan(idx, tamb.code)}
                          disabled={isLocked}
                          className="mt-0.5 rounded border-line text-brand-700 focus:ring-brand-700 cursor-pointer disabled:cursor-default"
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

              {/* 3. Media penerbitan (Data Induk kelompok 2): tidak memengaruhi tarif & SLA */}
              {renderChoiceGroup({
                label: '3. Media Penerbitan',
                hint: isLocked
                  ? 'Tidak memengaruhi tarif PNBP & SLA.'
                  : 'Tidak memengaruhi tarif PNBP & SLA. Opsional; klik lagi untuk membatalkan.',
                options: kelompok2Options,
                selected: m.media,
                onSelect: (code) => handleSelectMedia(idx, code),
                isMedia: true,
              })}

              {/* 4. Pengali Ukuran (cm) & Oplah */}
              <div className="rounded-xl border border-line bg-white p-3.5 space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-0.5">
                    <label
                      htmlFor={`variant-count-${idx}`}
                      className="block text-xs font-bold text-ink"
                    >
                      4. Pengali Ukuran (cm) &amp; Oplah:
                    </label>
                    <p className="text-[11px] text-ink-muted">
                      {m.variants?.length > 0
                        ? `${m.variants.length} varian ukuran terdaftar (Total Oplah: ${m.variants.reduce((s, v) => s + (Number(v.oplah) || 0), 0).toLocaleString('id-ID')} eks)`
                        : 'Belum ada rincian ukuran & oplah dari pendaftaran (pengali bawaan: 1 ukuran).'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="inline-flex items-center rounded-lg border border-line bg-canvas p-0.5">
                      <button
                        type="button"
                        onClick={() => handleUpdateVariantCount(idx, m.variantCount - 1)}
                        disabled={isLocked || m.variantCount <= 1}
                        aria-label={`Kurangi jumlah ukuran naskah ${idx + 1}`}
                        className="p-1.5 rounded-md text-ink hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        id={`variant-count-${idx}`}
                        type="number"
                        min={1}
                        max={100}
                        value={m.variantCount}
                        onChange={(e) => handleUpdateVariantCount(idx, e.target.value)}
                        disabled={isLocked}
                        aria-label={`Jumlah ukuran naskah ${idx + 1}`}
                        className="w-12 text-center text-xs font-mono font-bold text-ink bg-transparent focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleUpdateVariantCount(idx, m.variantCount + 1)}
                        disabled={isLocked || m.variantCount >= 100}
                        aria-label={`Tambah jumlah ukuran naskah ${idx + 1}`}
                        className="p-1.5 rounded-md text-ink hover:bg-white disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {!isLocked && m.variants?.length > 0 && m.variantCount !== m.variants.length && (
                      <button
                        type="button"
                        onClick={() => handleUpdateVariantCount(idx, m.variants.length)}
                        className="text-[11px] font-semibold text-brand-800 hover:text-brand-900 underline cursor-pointer"
                      >
                        Sesuai data ({m.variants.length})
                      </button>
                    )}

                    <span className="text-xs font-mono font-bold text-brand-900 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-md">
                      {m.variantCount} &times; {formatRupiah(calc.unitFee)} = {formatRupiah(calc.fee)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Result Line */}
              <div className="p-2.5 rounded-lg bg-white border border-line flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-ink-muted font-medium">
                  Label Layanan: <strong className="text-ink">{calc.layananDisplay}</strong>
                </span>
                <span className="text-ink-muted font-medium">
                  Rincian: <strong className="text-ink">{calc.items.length} item &times; {calc.variantCount} ukuran</strong> • Perdana: <strong className={!isExtension ? 'text-brand-900' : 'text-ink'}>{calc.pureSlaInitial} HK</strong> • Revisi: <strong>{calc.slaRevision} HK</strong> • Dumi/Perpanjangan: <strong className={isExtension ? 'text-brand-900' : 'text-ink'}>{calc.slaDummy} HK</strong>
                  {isExtension ? (
                    <> • Acuan Aktif: <strong className="text-brand-900">{calc.effectiveSlaInitial} HK</strong></>
                  ) : null}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Rincian Komponen PnbpBreakdown */}
      <div className="pt-2">
        <PnbpBreakdown feeSlaSnapshot={summarySnapshot} registration={registration} />
      </div>
    </div>
  );
};

export default VerificationCalculatorTab;

