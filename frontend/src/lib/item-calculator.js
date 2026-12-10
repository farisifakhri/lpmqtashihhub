/**
 * Mesin Hitung Tarif dan SLA Berbasis Item (B-01 §4, Sesi 0b & Sesi 3)
 *
 * Fungsi murni (pure function) untuk perhitungan PNBP dan SLA per naskah dan akumulasi pengajuan.
 * Mengacu pada dokumen spesifikasi B-01 (v5, 21 Okt 2026):
 * - Tabel 4.1: Item Dasar (Kelompok 1 & 2)
 * - Tabel 4.2: Item Tambahan (Kelompok 3)
 * - Aturan Hitung §4.3: Plafon SLA perdana 60 HK, absorpsi Terjemah oleh Perkata & Tafsir.
 */

export const SLA_INITIAL_CAP_DAYS = 60;

// "3. Tafsir" -> "Tafsir": nomor kelompok internal Data Induk tidak sama dengan urutan tampilan di formulir.
export const jenisNaskahName = (value) => String(value ?? '').replace(/^[123]\.\s*/, '');
export const UNIT_FEE_RATE = 500000;

// Tabel 4.1: Item Dasar (Kelompok 1 & 2, tepat satu per naskah)
export const ITEM_DASAR_MAP = {
  JUZ30: {
    code: 'JUZ30',
    name: "Al-Qur'an 30 Juz",
    group_number: 1,
    role: 'DASAR',
    fee: 1000000,
    sla_initial: 15,
    sla_revision: 7,
    sla_dummy: 3,
    service_kind: 'CETAK',
    service_type_name: "Mushaf Al-Qur'an 30 Juz",
  },
  YASIN: {
    code: 'YASIN',
    name: 'Surah Yasin dan Bacaan Tahlil',
    group_number: 1,
    role: 'DASAR',
    fee: 500000,
    sla_initial: 5,
    sla_revision: 2,
    sla_dummy: 1,
    service_kind: 'CETAK',
    service_type_name: 'Surah Yasin dan Bacaan Tahlil',
  },
  AMMA: {
    code: 'AMMA',
    name: "Juz 'Amma dan Terjemahnya",
    group_number: 1,
    role: 'DASAR',
    fee: 500000,
    sla_initial: 5,
    sla_revision: 2,
    sla_dummy: 1,
    service_kind: 'CETAK',
    service_type_name: "Juz 'Amma dan Terjemahnya",
  },
  MAJMU: {
    code: 'MAJMU',
    name: "Majmu' Syarif",
    group_number: 1,
    role: 'DASAR',
    fee: 500000,
    sla_initial: 5,
    sla_revision: 2,
    sla_dummy: 1,
    service_kind: 'CETAK',
    service_type_name: "Majmu' Syarif",
  },
  KALIGRAFI: {
    code: 'KALIGRAFI',
    name: 'Kaligrafi',
    group_number: 1,
    role: 'DASAR',
    fee: 500000,
    sla_initial: 3,
    sla_revision: 2,
    sla_dummy: 1,
    service_kind: 'CETAK',
    service_type_name: 'Kaligrafi',
  },
  METODE: {
    code: 'METODE',
    name: "Metode Baca Tulis Al-Qur'an",
    group_number: 1,
    role: 'DASAR',
    fee: 500000,
    sla_initial: 15,
    sla_revision: 7,
    sla_dummy: 3,
    service_kind: 'CETAK',
    service_type_name: "Metode Baca Tulis Al-Qur'an",
  },
  AV: {
    code: 'AV',
    name: 'Audio/Visual',
    group_number: 2,
    role: 'DASAR',
    fee: 1000000,
    sla_initial: 30,
    sla_revision: 15,
    sla_dummy: 7,
    service_kind: 'AUDIO_VISUAL',
    service_type_name: "Al-Qur'an Audio/Visual",
  },
  DIGITAL: {
    code: 'DIGITAL',
    name: 'Digital',
    group_number: 2,
    role: 'DASAR',
    fee: 1000000,
    sla_initial: 15,
    sla_revision: 7,
    sla_dummy: 3,
    service_kind: 'DIGITAL',
    service_type_name: "Mushaf Al-Qur'an Digital",
  },
  BRAILLE: {
    code: 'BRAILLE',
    name: 'Mushaf Standar Braille',
    group_number: 1,
    role: 'DASAR',
    fee: 0,
    sla_initial: 60,
    sla_revision: 30,
    sla_dummy: 15,
    service_kind: 'BRAILLE',
    service_type_name: "Mushaf Al-Qur'an Braille",
  },
};

// Tabel 4.2: Item Tambahan (Kelompok 3, boleh lebih dari satu)
export const ITEM_TAMBAHAN_MAP = {
  TERJEMAH: {
    code: 'TERJEMAH',
    name: 'Terjemah',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  TRANSLITERASI: {
    code: 'TRANSLITERASI',
    name: 'Transliterasi',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  TAJWID_WARNA: {
    code: 'TAJWID_WARNA',
    name: 'Tajwid Warna',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  TAJWID_KODE: {
    code: 'TAJWID_KODE',
    name: 'Kode Tajwid',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  // Item lama sebelum dipisah: tetap dihitung untuk data lama, disembunyikan dari pilihan baru.
  TAJWID: {
    code: 'TAJWID',
    name: 'Tajwid Warna / Kode Tajwid',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
    legacy: true,
  },
  WAQAF: {
    code: 'WAQAF',
    name: "Waqaf Ibtida'",
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  QIRAAT: {
    code: 'QIRAAT',
    name: 'Qiraat',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 1,
    fee: 500000,
    delta_initial: 7,
    delta_revision: 5,
    delta_dummy: 4,
    covers_item_code: null,
  },
  PERKATA: {
    code: 'PERKATA',
    name: 'Terjemah/Transliterasi Perkata',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 2,
    fee: 1000000,
    delta_initial: 30,
    delta_revision: 15,
    delta_dummy: 9,
    covers_item_code: 'TERJEMAH',
  },
  TAFSIR: {
    code: 'TAFSIR',
    name: 'Tafsir',
    group_number: 3,
    role: 'TAMBAHAN',
    unit_count: 2,
    fee: 1000000,
    delta_initial: 30,
    delta_revision: 15,
    delta_dummy: 9,
    covers_item_code: 'TERJEMAH',
  },
};

/**
 * Menormalkan daftar varian ukuran (cm) & oplah dari pendaftaran atau kalkulator.
 * Mendukung bentuk `{ ukuran, oplah }` maupun `{ panjang_cm, lebar_cm, oplah }`.
 * Baris kosong disaring keluar.
 */
export function normalizeVariants(variants = []) {
  if (!Array.isArray(variants)) return [];
  return variants
    .map((v) => {
      if (!v || typeof v !== 'object') return null;
      const rawUkuran = typeof v.ukuran === 'string'
        ? v.ukuran.trim()
        : (v.panjang_cm !== undefined && v.lebar_cm !== undefined && String(v.panjang_cm).trim() && String(v.lebar_cm).trim())
          ? `${String(v.panjang_cm).trim()} x ${String(v.lebar_cm).trim()}`
          : '';
      const rawOplah = Number(v.oplah);
      const oplah = Number.isFinite(rawOplah) && rawOplah >= 0 ? Math.trunc(rawOplah) : 0;
      if (!rawUkuran && oplah <= 0) return null;
      return { ukuran: rawUkuran, oplah };
    })
    .filter(Boolean);
}

/**
 * Menimpa tarif & SLA item bawaan dengan nilai master Data Induk (bila ada).
 * Tarif = fee_per_unit x unit_fee_rate; durasi mutlak untuk DASAR, tambahan (+HK) untuk TAMBAHAN.
 */
export function applyMasterItem(base, rec) {
  if (!base || !rec) return base;
  const num = (value, fallback) => (value === null || value === undefined || !Number.isFinite(Number(value)) ? fallback : Number(value));
  const fee = num(rec.fee_per_unit, NaN) * num(rec.unit_fee_rate, 1);
  const durations = base.role === 'DASAR'
    ? {
        sla_initial: num(rec.duration_initial, base.sla_initial),
        sla_revision: num(rec.duration_revision, base.sla_revision),
        sla_dummy: num(rec.duration_dummy, base.sla_dummy),
      }
    : {
        delta_initial: num(rec.duration_initial, base.delta_initial),
        delta_revision: num(rec.duration_revision, base.delta_revision),
        delta_dummy: num(rec.duration_dummy, base.delta_dummy),
        covers_item_code: rec.covers_item_code === undefined ? base.covers_item_code : rec.covers_item_code,
      };
  return { ...base, name: rec.name || base.name, fee: Number.isFinite(fee) ? fee : base.fee, ...durations };
}

/**
 * Menghitung tarif dan SLA naskah berdasarkan daftar kode item.
 */
export const MEDIA_GROUP = 2;

// Item yang ditambahkan admin di Data Induk (kodenya tidak ada di tabel bawaan) dihitung langsung dari parameternya.
function itemFromMaster(rec) {
  const num = (value) => (Number.isFinite(Number(value)) ? Number(value) : 0);
  return {
    code: rec.code,
    name: rec.name,
    group_number: rec.group_number,
    role: rec.role,
    fee: num(rec.fee_per_unit) * (num(rec.unit_fee_rate) || 1),
    sla_initial: num(rec.duration_initial),
    sla_revision: num(rec.duration_revision),
    sla_dummy: num(rec.duration_dummy),
    delta_initial: num(rec.duration_initial),
    delta_revision: num(rec.duration_revision),
    delta_dummy: num(rec.duration_dummy),
    service_kind: rec.service_kind,
    covers_item_code: rec.covers_item_code || null,
  };
}

export function calculateItemTarifAndSla(itemCodesOrObjects = [], options = {}) {
  const list = Array.isArray(itemCodesOrObjects) ? itemCodesOrObjects : [];
  const codes = list
    .map((it) => (typeof it === 'string' ? it.trim().toUpperCase() : it?.code?.trim()?.toUpperCase()))
    .filter(Boolean);

  // Nilai master Data Induk (jenis_naskah_items) menang atas tabel bawaan di atas.
  const master = new Map();
  for (const rec of [...(options?.masterItems || []), ...list]) {
    if (rec && typeof rec === 'object' && rec.code && rec.duration_initial !== undefined) {
      master.set(rec.code.trim().toUpperCase(), rec);
    }
  }

  let dasarItem = null;
  let mediaItem = null; // jenis layanan (Digital/AV) tetap dari media walau tarif/SLA dari kelompok 1
  const tambahanItems = [];

  for (const code of codes) {
    // Kelompok 2 (media: Audio/Visual, Digital, Cetak, Audio) tidak bertarif/ber-SLA; tarif & SLA ikut item kelompok 1/3.
    if ((master.get(code)?.group_number ?? ITEM_DASAR_MAP[code]?.group_number) === MEDIA_GROUP) {
      const kind = master.get(code)?.service_kind ?? ITEM_DASAR_MAP[code]?.service_kind;
      if (!mediaItem && kind && kind !== 'CETAK') mediaItem = { service_kind: kind, service_type_name: ITEM_DASAR_MAP[code]?.service_type_name };
      continue;
    }
    if (ITEM_DASAR_MAP[code]) {
      if (!dasarItem) {
        dasarItem = applyMasterItem(ITEM_DASAR_MAP[code], master.get(code));
      }
    } else if (ITEM_TAMBAHAN_MAP[code]) {
      tambahanItems.push(applyMasterItem(ITEM_TAMBAHAN_MAP[code], master.get(code)));
    } else if (master.get(code)) {
      const masterItem = itemFromMaster(master.get(code));
      if (masterItem.role === 'DASAR') {
        if (!dasarItem) dasarItem = masterItem;
      } else {
        tambahanItems.push(masterItem);
      }
    }
  }

  if (!dasarItem) {
    dasarItem = applyMasterItem(ITEM_DASAR_MAP.JUZ30, master.get('JUZ30'));
  }

  // Cek absorpsi (PERKATA atau TAFSIR mengabaikan TERJEMAH)
  const coveredCodes = new Set();
  for (const tamb of tambahanItems) {
    if (tamb.covers_item_code) {
      coveredCodes.add(tamb.covers_item_code);
    }
  }

  let unitFee = dasarItem.fee;
  let rawInitialSla = dasarItem.sla_initial;
  let slaRevision = dasarItem.sla_revision;
  let slaDummy = dasarItem.sla_dummy;

  const itemDetails = [
    {
      code: dasarItem.code,
      name: dasarItem.name,
      role: 'DASAR',
      fee: dasarItem.fee,
      is_covered: false,
      delta_initial: dasarItem.sla_initial,
      delta_revision: dasarItem.sla_revision,
      delta_dummy: dasarItem.sla_dummy,
    },
  ];

  for (const tamb of tambahanItems) {
    const isCovered = coveredCodes.has(tamb.code);
    const itemFee = isCovered ? 0 : tamb.fee;
    const deltaInit = isCovered ? 0 : tamb.delta_initial;
    const deltaRev = isCovered ? 0 : tamb.delta_revision;
    const deltaDum = isCovered ? 0 : tamb.delta_dummy;

    unitFee += itemFee;
    rawInitialSla += deltaInit;
    slaRevision += deltaRev;
    slaDummy += deltaDum;

    itemDetails.push({
      code: tamb.code,
      name: tamb.name,
      role: 'TAMBAHAN',
      fee: itemFee,
      is_covered: isCovered,
      delta_initial: deltaInit,
      delta_revision: deltaRev,
      delta_dummy: deltaDum,
    });
  }

  const parsedExplicitCount = Number(options?.variantCount);
  const variantCount = Number.isInteger(parsedExplicitCount) && parsedExplicitCount >= 1
    ? parsedExplicitCount
    : Array.isArray(options?.variants)
      ? Math.max(1, normalizeVariants(options.variants).length)
      : 1;
  const totalFee = unitFee * variantCount;

  const pureSlaInitial = Math.min(SLA_INITIAL_CAP_DAYS, rawInitialSla);
  const isExtension = Boolean(options?.isExtensionOrTambahOplah);
  const effectiveSlaInitial = isExtension ? slaDummy : pureSlaInitial;

  const activeTambahanNames = itemDetails
    .filter((d) => d.role === 'TAMBAHAN' && !d.is_covered)
    .map((d) => d.name);

  const layananDisplay =
    activeTambahanNames.length > 0
      ? `${dasarItem.name} (+ ${activeTambahanNames.join(', ')})`
      : dasarItem.name;

  return {
    dasar_code: dasarItem.code,
    dasar_name: dasarItem.name,
    service_kind: mediaItem?.service_kind || dasarItem.service_kind,
    service_type_name: mediaItem?.service_type_name || dasarItem.service_type_name,
    layanan_display: layananDisplay,
    layananDisplay,
    unit_fee: unitFee,
    unitFee,
    variant_count: variantCount,
    variantCount,
    fee: totalFee,
    sla_initial: effectiveSlaInitial,
    slaInitial: effectiveSlaInitial,
    sla_initial_pure: pureSlaInitial,
    pureSlaInitial,
    effective_sla_initial: effectiveSlaInitial,
    effectiveSlaInitial,
    raw_sla_initial: rawInitialSla,
    rawSlaInitial: rawInitialSla,
    sla_revision: slaRevision,
    slaRevision,
    sla_dummy: slaDummy,
    slaDummy,
    is_extension: isExtension,
    is_capped: rawInitialSla > SLA_INITIAL_CAP_DAYS,
    items: itemDetails,
  };
}

/**
 * Agregasi total tarif dan SLA pengajuan (multi-naskah).
 */
export function calculateRegistrationSummary(manuscriptCalculations = []) {
  const mList = Array.isArray(manuscriptCalculations) ? manuscriptCalculations : [];

  const totalFee = mList.reduce((sum, m) => sum + (Number(m.fee) || 0), 0);
  const unitFeeTotal = mList.reduce((sum, m) => sum + (Number(m.unit_fee ?? m.unitFee ?? m.fee) || 0), 0);
  const totalVariantCount = mList.reduce((sum, m) => {
    const rawCount = Number(m.variant_count ?? m.variantCount);
    const count = Number.isInteger(rawCount) && rawCount >= 1
      ? rawCount
      : Array.isArray(m.variants) && normalizeVariants(m.variants).length > 0
        ? normalizeVariants(m.variants).length
        : 1;
    return sum + count;
  }, 0);
  const maxSlaInitial = mList.length > 0
    ? Math.max(...mList.map((m) => m.effective_sla_initial ?? m.effectiveSlaInitial ?? m.sla_initial ?? m.slaInitial ?? 0))
    : 0;
  const maxPureSlaInitial = mList.length > 0
    ? Math.max(...mList.map((m) => m.sla_initial_pure ?? m.pureSlaInitial ?? m.sla_initial ?? m.slaInitial ?? 0))
    : 0;
  const maxSlaRevision = mList.length > 0 ? Math.max(...mList.map((m) => m.sla_revision ?? m.slaRevision ?? 0)) : 0;
  const maxSlaDummy = mList.length > 0 ? Math.max(...mList.map((m) => m.sla_dummy ?? m.slaDummy ?? 0)) : 0;

  return {
    total_fee: totalFee,
    totalFee,
    unit_fee_total: unitFeeTotal,
    unitFeeTotal,
    total_variant_count: totalVariantCount,
    totalVariantCount,
    sla_initial: maxSlaInitial,
    slaInitial: maxSlaInitial,
    slaInitialDays: maxSlaInitial,
    sla_initial_pure: maxPureSlaInitial,
    pureSlaInitial: maxPureSlaInitial,
    pureSlaInitialDays: maxPureSlaInitial,
    effective_sla_initial: maxSlaInitial,
    effectiveSlaInitial: maxSlaInitial,
    effectiveSlaInitialDays: maxSlaInitial,
    sla_revision: maxSlaRevision,
    slaRevision: maxSlaRevision,
    slaRevisionDays: maxSlaRevision,
    sla_dummy: maxSlaDummy,
    slaDummy: maxSlaDummy,
    slaDummyDays: maxSlaDummy,
    manuscript_count: mList.length,
    is_multi: mList.length > 1,
  };
}

/**
 * Normalisasi pilihan form lama (jenis_naskah, jenis_mushaf, registration_type)
 * menjadi daftar kode item resmi B-01 (§4.1 & §4.2)
 *
 * Menghindari tebakan teks parsial pada nama item.
 *
 * @param {Array<string>} jenisNaskahList - Pilihan checklist form
 * @param {object} [metadata]
 * @returns {Array<string>} Daftar kode item (misal ['JUZ30', 'WAQAF', 'PERKATA', 'TAJWID'])
 */
export function normalizeLegacyToItemCodes(jenisNaskahList = [], metadata = {}) {
  const list = Array.isArray(jenisNaskahList) ? jenisNaskahList : [];
  const textJoined = list.join(' ').toLowerCase();

  const jenisMushaf = (metadata?.jenis_mushaf || '').toLowerCase();

  const itemCodes = new Set();
  const masterItems = metadata?.masterItems || [];
  // Jenis naskah (kelompok 1) dari Data Induk; media (kelompok 2) juga berperan DASAR tapi tidak menentukan tarif.
  const masterJenisCodes = [];

  for (const raw of list) {
    if (typeof raw !== 'string') continue;
    const rawName = raw.replace(/^[123]\.\s*/, '').trim().toLowerCase();
    const matched = masterItems.find((item) => item.id === raw)
      || masterItems.find((item) => item.name?.trim().toLowerCase() === rawName)
      || masterItems.find((item) => item.name && raw.toLowerCase().includes(item.name.trim().toLowerCase()));
    if (matched?.code) {
      itemCodes.add(matched.code);
      const group = matched.group_number ?? (matched.role === 'DASAR' ? 1 : null);
      if (Number(group) === 1) masterJenisCodes.push(matched.code);
    }
  }

  // 1. Tentukan satu Item Dasar secara deterministik; Data Induk menang bila jenis naskah sudah dipilih.
  //    Mushaf Braille selalu memakai item BRAILLE (menggantikan jenis naskah lain agar hanya satu yang dihitung).
  if (masterJenisCodes.length > 0 && !jenisMushaf.includes('braille')) {
    // item dasar sudah dari Data Induk
  } else if (jenisMushaf.includes('braille') || textJoined.includes('braille')) {
    masterJenisCodes.forEach((code) => itemCodes.delete(code));
    itemCodes.add('BRAILLE');
  } else if (textJoined.includes('audio/visual') || textJoined.includes('audio visual') || textJoined.includes('rekaman')) {
    itemCodes.add('AV');
  } else if (textJoined.includes('2. digital') || (textJoined.includes('digital') && !textJoined.includes('cetak'))) {
    itemCodes.add('DIGITAL');
  } else if (textJoined.includes('surah yasin') || textJoined.includes('yasin')) {
    itemCodes.add('YASIN');
  } else if (textJoined.includes("majmu' syarif") || textJoined.includes('majmu')) {
    itemCodes.add('MAJMU');
  } else if (textJoined.includes('kaligrafi')) {
    itemCodes.add('KALIGRAFI');
  } else if (textJoined.includes('metode baca tulis')) {
    itemCodes.add('METODE');
  } else if (
    textJoined.includes("1. juz 'amma") ||
    textJoined.includes('1. juz-juz pilihan') ||
    (textJoined.includes('juz') && !textJoined.includes('30 juz') && !textJoined.includes('30'))
  ) {
    itemCodes.add('AMMA');
  } else {
    // Default utama cetak adalah 30 Juz
    itemCodes.add('JUZ30');
  }

  // 2. Tentukan Item Tambahan (Kelompok 3)
  for (const raw of list) {
    if (!raw || typeof raw !== 'string') continue;
    const lower = raw.toLowerCase();

    if (lower.includes('perkata')) {
      itemCodes.add('PERKATA');
    } else if (lower.includes('tafsir')) {
      itemCodes.add('TAFSIR');
    } else if (lower.includes('terjemah') && !lower.includes("juz 'amma dan terjemahnya")) {
      itemCodes.add('TERJEMAH');
    } else if (lower.includes('transliterasi')) {
      itemCodes.add('TRANSLITERASI');
    } else if (lower.includes('tajwid warna') && lower.includes('kode tajwid')) {
      itemCodes.add('TAJWID');
    } else if (lower.includes('tajwid warna')) {
      itemCodes.add('TAJWID_WARNA');
    } else if (lower.includes('kode tajwid')) {
      itemCodes.add('TAJWID_KODE');
    } else if (lower.includes('tajwid')) {
      itemCodes.add('TAJWID');
    } else if (lower.includes('waqaf') || lower.includes('ibtida')) {
      itemCodes.add('WAQAF');
    } else if (lower.includes('qiraat') || lower.includes("qira'at") || lower.includes('qiroat')) {
      itemCodes.add('QIRAAT');
    }
  }

  return Array.from(itemCodes);
}

