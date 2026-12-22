import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate, Link, useSearchParams } from 'react-router-dom';
import { masterApi } from '@/api/master.api';
import { registrationApi } from '@/api/registration.api';
import { invalidateQueueCounts } from '@/api/queue.api';
import { fileApi } from '@/api/file.api';
import { useAuth } from '@/features/auth/AuthContext';
import { Button } from '@/components/ui/Button';
import { RegistrationReceiptDialog } from './RegistrationReceiptDialog';
import {
  RegistrationStepper,
  REGISTRATION_STEPS,
} from './steps/RegistrationStepper';
import { Step1MushafData } from './steps/Step1MushafData';
import { Step2JenisMateri, jenisNaskahLabel, isJenisNaskahUtama } from './steps/Step2JenisMateri';
import { Step3Berkas } from './steps/Step3Berkas';
import { Step4ReviewSubmit } from './steps/Step4ReviewSubmit';
import { normalizeLegacyToItemCodes } from '@/lib/item-calculator';
import { registrationNoLabel } from '@/lib/registration-number';
import {
  validateWhatsApp,
  validateEmail,
  normalizeWhatsApp,
  isValidOplah,
  validateSizeRows,
  validateHttpsUrl,
} from './steps/registration-validation';
import {
  BookOpen,
  Send,
  Save,
  AlertCircle,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Sparkles,
} from 'lucide-react';

// AUTOSAVE_KEY is computed per-user inside the component to prevent cross-user data leaks
const AUTOSAVE_KEY_PREFIX = 'lpmq_registration_autosave_v2';
const REQUIRED_FIELDS_MESSAGE =
  'Data belum lengkap. Silakan lengkapi seluruh bagian yang wajib diisi (*) sebelum melanjutkan.';

export const resolveMatchedServiceAndAddons = ({
  kategoriPendaftaran = 'Mushaf Baru',
  selectedJenisNaskah = [],
  jenisStandarMushaf = '',
  selectedMateriTambahan = [],
  serviceTypes = [],
  addons = [],
}) => {
  const activeServices = Array.isArray(serviceTypes)
    ? serviceTypes.filter((s) => s.status === 'ACTIVE' || !s.status)
    : [];
  const activeAddons = Array.isArray(addons)
    ? addons.filter((a) => a.status === 'ACTIVE' || !a.status)
    : [];

  const findByName = (keyword) =>
    activeServices.find((s) => s.name?.toLowerCase().includes(keyword.toLowerCase()));

  let matchedService = null;
  const isLuarNegeri =
    kategoriPendaftaran === 'Mushaf Luar Negeri' ||
    selectedJenisNaskah.includes("1. Mushaf Al-Qur'an Luar Negeri");
  const isAudioVisual = selectedJenisNaskah.some((j) => j.toLowerCase().includes('audio'));
  const isDigital = selectedJenisNaskah.includes('2. Digital');
  const isBraille =
    jenisStandarMushaf === 'Mushaf Standar Braille' ||
    selectedJenisNaskah.some((j) => j.toLowerCase().includes('braille'));
  const isIsyarat =
    jenisStandarMushaf === "Mushaf Al-Qur'an Isyarat" ||
    jenisStandarMushaf === 'Mushaf Standar Isyarat' ||
    selectedJenisNaskah.some((j) => j.toLowerCase().includes('isyarat'));
  const isTafsir = selectedJenisNaskah.includes('3. Tafsir');
  const isTerjemah = selectedJenisNaskah.includes('3. Terjemah');
  const isTransliterasi = selectedJenisNaskah.includes('3. Transliterasi');
  const isTajwidWarna = selectedJenisNaskah.includes('3. Tajwid Warna');
  const isJuzAmma = selectedJenisNaskah.includes("1. Juz 'Amma");
  const isJuzPilihan = selectedJenisNaskah.includes('1. Juz-juz pilihan');
  const isSurahYasin = selectedJenisNaskah.includes('1. Surah Yasin dan Bacaan Tahlil');
  const isMajmuSyarif = selectedJenisNaskah.includes("1. Majmu' Syarif/ Surah-surah pilihan");
  const isMetodeBaca = selectedJenisNaskah.includes("1. Metode Baca Tulis Al-Qur'an");
  const isKaligrafi = selectedJenisNaskah.includes('1. Kaligrafi');

  if (isLuarNegeri) {
    matchedService =
      findByName('Luar Negeri') ||
      findByName('LN') ||
      activeServices[activeServices.length - 1];
  } else if (isAudioVisual) {
    matchedService = findByName('Audio') || findByName('Rekaman');
  } else if (isDigital) {
    matchedService = findByName('Digital') || findByName('Elektronik');
  } else if (isBraille) {
    matchedService = findByName('Braille');
  } else if (isIsyarat) {
    matchedService = findByName('Isyarat');
  } else if (isTafsir) {
    matchedService = findByName('Tafsir');
  } else if (isTerjemah) {
    matchedService = findByName('Terjemah');
  } else if (isTransliterasi) {
    matchedService = findByName('Transliterasi');
  } else if (isTajwidWarna) {
    matchedService = findByName('Tajwid');
  } else if (isMajmuSyarif) {
    matchedService = findByName("Majmu'") || findByName('Syarif');
  } else if (isSurahYasin) {
    matchedService = findByName('Yasin') || findByName('Tahlil');
  } else if (isJuzAmma) {
    matchedService = findByName("'Amma") || findByName('Amma');
  } else if (isJuzPilihan) {
    matchedService = findByName('Pilihan');
  } else if (isMetodeBaca) {
    matchedService = findByName('Metode') || findByName('Baca Tulis');
  } else if (isKaligrafi) {
    matchedService = findByName('Kaligrafi');
  } else {
    matchedService =
      findByName('30 Juz') ||
      findByName('Cetak Standar') ||
      findByName('Reguler') ||
      activeServices[0];
  }

  if (!matchedService && activeServices.length > 0) {
    matchedService = activeServices[0];
  }

  const hasGroup3 = selectedJenisNaskah.some((j) => j.startsWith('3.'));
  const hasMateriTambahan = selectedMateriTambahan.length > 0;

  const matchedAddons = [];
  if (hasGroup3 && hasMateriTambahan) {
    const materiAddon =
      activeAddons.find(
        (a) =>
          a.code === 'ADD-MATERI' ||
          a.name?.toLowerCase().includes('materi') ||
          a.name?.toLowerCase().includes('suplemen')
      ) || activeAddons[0];
    if (materiAddon && !matchedAddons.some((a) => a.id === materiAddon.id)) {
      matchedAddons.push(materiAddon);
    }
  }

  const baseTarif = Number(matchedService?.base_fee || 0);
  const addonsTarif = matchedAddons.reduce((acc, curr) => acc + Number(curr.fee || 0), 0);
  const totalTarif = baseTarif + addonsTarif;

  const estimasiSlaHari =
    Number(matchedService?.duration_initial || 15) +
    (matchedAddons.length > 0 ? 3 : 0);

  return {
    matchedService,
    matchedAddons,
    baseTarif,
    addonsTarif,
    totalTarif,
    estimasiSlaHari,
    isLuarNegeri,
    isDigital,
    isAudioVisual,
  };
};

export const NewRegistrationPage = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get('draftId');
  const { currentUser } = useAuth();
  const AUTOSAVE_KEY = `${AUTOSAVE_KEY_PREFIX}_${currentUser?.id || 'guest'}`;

  // Navigation Steps
  const [currentStep, setCurrentStep] = useState(1);
  const [maxVisitedStep, setMaxVisitedStep] = useState(1);

  const pendingValidationFocusRef = useRef(null);
  const lastValidationErrorsRef = useRef({});

  useEffect(() => {
    if (pendingValidationFocusRef.current) {
      const errors = pendingValidationFocusRef.current;
      pendingValidationFocusRef.current = null;
      focusFirstInvalidElement(errors);
      return;
    }

    const scrollContainer = document.getElementById('main-content') || document.scrollingElement;
    if (scrollContainer) {
      scrollContainer.scrollTop = 0;
    }
  }, [currentStep]);

  // Master Data
  const [categories, setCategories] = useState([]);
  const [serviceTypes, setServiceTypes] = useState([]);
  const [addons, setAddons] = useState([]);
  const [jenisNaskahItems, setJenisNaskahItems] = useState([]);
  const [loadingMaster, setLoadingMaster] = useState(false);

  // Step 1: Identitas & Data Mushaf
  const [kategoriPendaftaran, setKategoriPendaftaran] = useState('Mushaf Baru');
  const [namaMushaf, setNamaMushaf] = useState('');
  const [namaPercetakan, setNamaPercetakan] = useState('');
  const [alamatPercetakan, setAlamatPercetakan] = useState('');
  const [rencanaPencetakan, setRencanaPencetakan] = useState('');
  const [penanggungJawabProduk, setPenanggungJawabProduk] = useState('');
  const [penanggungJawabWa, setPenanggungJawabWa] = useState('');
  const [penanggungJawabEmail, setPenanggungJawabEmail] = useState('');
  const [sizes, setSizes] = useState([{ ukuran: '', oplah: '' }]);
  const [additionalManuscripts, setAdditionalManuscripts] = useState([]);
  const [jenisStandarMushaf, setJenisStandarMushaf] = useState('Mushaf Standar Usmani');
  const [deskripsiMushaf, setDeskripsiMushaf] = useState('');

  // Perpanjangan fields
  const [noPendaftaranLama, setNoPendaftaranLama] = useState('');
  const [nomorKodeUkuranLama, setNomorKodeUkuranLama] = useState('');
  const [selectedPreviousRegId, setSelectedPreviousRegId] = useState('');
  const [previousRegistrations, setPreviousRegistrations] = useState([]);
  const [loadingPrevRegs, setLoadingPrevRegs] = useState(false);

  // Luar Negeri fields
  const [negaraAsalMushaf, setNegaraAsalMushaf] = useState('');
  const [penerbitAsalMushaf, setPenerbitAsalMushaf] = useState('');
  const [lembagaPentashihAsal, setLembagaPentashihAsal] = useState('');

  // Step 2: Jenis Naskah & Materi Tambahan
  const [selectedJenisNaskah, setSelectedJenisNaskah] = useState(["1. Al-Qur'an 30 Juz"]);
  const [selectedMateriTambahan, setSelectedMateriTambahan] = useState([]);
  const [penanggungJawabMateri, setPenanggungJawabMateri] = useState('');

  // Step 3: Berkas Persyaratan
  const [suratPermohonanFile, setSuratPermohonanFile] = useState(null);
  const [suratPermohonanFileId, setSuratPermohonanFileId] = useState(null);
  const [coverFile, setCoverFile] = useState(null);
  const [coverFileId, setCoverFileId] = useState(null);
  const [contohHalamanFile, setContohHalamanFile] = useState(null);
  const [contohHalamanFileId, setContohHalamanFileId] = useState(null);
  const [apkFile, setApkFile] = useState(null);
  const [apkFileId, setApkFileId] = useState(null);
  const [apkUrl, setApkUrl] = useState('');
  const [suratPernyataanFile, setSuratPernyataanFile] = useState(null);
  const [suratPernyataanFileId, setSuratPernyataanFileId] = useState(null);
  const [buktiTashihFile, setBuktiTashihFile] = useState(null);
  const [buktiTashihFileId, setBuktiTashihFileId] = useState(null);
  // Tashih internal penerbit: opsional untuk semua kategori; bukti PDF boleh dikirim bila sudah.
  const [sudahTashihInternal, setSudahTashihInternal] = useState(false);
  const [buktiTashihInternalFile, setBuktiTashihInternalFile] = useState(null);
  const [buktiTashihInternalFileId, setBuktiTashihInternalFileId] = useState(null);
  const [storedFiles, setStoredFiles] = useState({});

  // Validation & Feedback States
  const [fieldErrors, setFieldErrors] = useState({});
  const [namaMushafError, setNamaMushafError] = useState('');
  const [penanggungJawabError, setPenanggungJawabError] = useState('');
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState(false);
  const [createdReceipt, setCreatedReceipt] = useState(null);
  const [loadingDraft, setLoadingDraft] = useState(Boolean(draftId));
  const [showReceiptDialog, setShowReceiptDialog] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  // Autosave notification state
  const [hasAutosaveDraft, setHasAutosaveDraft] = useState(false);
  const isDirtyRef = useRef(false);
  const isSubmittingRef = useRef(false);

  useEffect(() => {
    if (!draftId) { setLoadingDraft(false); return; }
    let active = true;
    setLoadingDraft(true);
    registrationApi.getDetail(draftId).then((response) => {
      if (!active) return;
      const reg = response?.data;
      if (!reg || reg.status !== 'DRAFT') throw new Error('Permohonan ini bukan Draft yang dapat dilanjutkan.');
      const meta = reg.foreign_metadata || {};
      const attachmentRecords = [...(reg.manuscript_files || [])].sort((a, b) => (a.version || 0) - (b.version || 0));
      const attached = {};
      const attachedInfo = {};
      for (const file of attachmentRecords) {
        attached[file.type] = file.file_id;
        attachedInfo[file.type] = file.uploaded_file || reg.uploaded_files?.[file.file_id] || { id: file.file_id };
      }
      const infoFor = (type, key) => attachedInfo[type] || reg.uploaded_files?.[meta[key]] || null;
      const manus = [...(reg.manuscripts || [])].sort((a, b) => a.seq_number - b.seq_number);
      const primary = manus[0];
      setNamaMushaf(meta.nama_mushaf || primary?.title || reg.title || '');
      setNamaPercetakan(meta.nama_percetakan || '');
      setAlamatPercetakan(meta.alamat_percetakan || '');
      setRencanaPencetakan(meta.rencana_pencetakan || '');
      setPenanggungJawabProduk(meta.penanggung_jawab_produk || '');
      setPenanggungJawabWa(meta.penanggung_jawab_wa || '');
      setPenanggungJawabEmail(meta.penanggung_jawab_email || '');
      const restoredSizes = meta.sizes?.length
        ? meta.sizes
        : (primary?.variants || []).map(({ ukuran, oplah }) => ({ ukuran, oplah: String(oplah) }));
      setSizes(restoredSizes.length ? restoredSizes : [{ ukuran: '', oplah: '' }]);
      setJenisStandarMushaf(meta.jenis_mushaf || 'Mushaf Standar Usmani');
      setDeskripsiMushaf(meta.deskripsi_mushaf || '');
      setKategoriPendaftaran(meta.kategori_pendaftaran || (reg.registration_category === 'FOREIGN_MANUSCRIPT' ? 'Mushaf Luar Negeri' : reg.registration_category === 'EXTENSION' ? 'Perpanjangan' : 'Mushaf Baru'));
      setNoPendaftaranLama(meta.nomor_pendaftaran_lama || '');
      setNomorKodeUkuranLama(meta.nomor_kode_ukuran_lama || '');
      setSelectedPreviousRegId(reg.previous_registration_id || '');
      setNegaraAsalMushaf(meta.negara_asal_mushaf || meta.country_of_origin || '');
      setPenerbitAsalMushaf(meta.penerbit_asal_mushaf || meta.foreign_publisher_name || '');
      setLembagaPentashihAsal(meta.lembaga_pentashih_asal_mushaf || meta.foreign_tashih_institution || '');
      setSelectedJenisNaskah(meta.jenis_naskah?.length ? meta.jenis_naskah : (primary?.items?.map(item => item.item?.name && jenisNaskahLabel(item.item)).filter(Boolean) || []));
      setSelectedMateriTambahan(meta.materi_tambahan || []);
      setPenanggungJawabMateri(meta.penanggung_jawab_materi || meta.penanggung_jawab_materi_tambahan || '');
      setAdditionalManuscripts(manus.slice(1).map(m => {
        const itemCodes = m.items?.map(item => item.item?.code).filter(Boolean) || [];
        const dasar = m.items?.find(item => item.role === 'DASAR')?.item?.code || itemCodes[0] || 'JUZ30';
        return { id: m.id, title: m.title, itemDasar: dasar, itemsTambahan: itemCodes.filter(code => code !== dasar), variants: (m.variants || []).map(({ ukuran, oplah }) => ({ ukuran, oplah: String(oplah) })) };
      }));
      setSuratPermohonanFileId(attached.SURAT_PERMOHONAN || meta.surat_permohonan_file_id || null);
      setCoverFileId(attached.COVER || meta.cover_file_id || null);
      setContohHalamanFileId(attached.SAMPLE_PAGE_1_5 || primary?.files?.find(file => file.type === 'SAMPLE_PAGE_1_5')?.file_id || meta.contoh_halaman_file_id || null);
      setApkFileId(attached.APK || meta.apk_file_id || null);
      setApkUrl(reg.apk_url || meta.apk_url || '');
      setSuratPernyataanFileId(attached.SURAT_PERNYATAAN || meta.surat_pernyataan_file_id || meta.surat_pernyataan_perubahan_file_id || null);
      setBuktiTashihFileId(attached.FOREIGN_TASHIH_CERTIFICATE || meta.bukti_tashih_file_id || null);
      setBuktiTashihInternalFileId(attached.INTERNAL_TASHIH_PROOF || meta.bukti_tashih_internal_file_id || null);
      setSudahTashihInternal(Boolean(meta.sudah_tashih_internal || attached.INTERNAL_TASHIH_PROOF || meta.bukti_tashih_internal_file_id));
      setStoredFiles({
        ...attachedInfo,
        SURAT_PERMOHONAN: infoFor('SURAT_PERMOHONAN', 'surat_permohonan_file_id'),
        COVER: infoFor('COVER', 'cover_file_id'),
        SAMPLE_PAGE_1_5: infoFor('SAMPLE_PAGE_1_5', 'contoh_halaman_file_id'),
        APK: infoFor('APK', 'apk_file_id'),
        SURAT_PERNYATAAN: infoFor('SURAT_PERNYATAAN', 'surat_pernyataan_file_id') || reg.uploaded_files?.[meta.surat_pernyataan_perubahan_file_id],
        FOREIGN_TASHIH_CERTIFICATE: infoFor('FOREIGN_TASHIH_CERTIFICATE', 'bukti_tashih_file_id'),
        INTERNAL_TASHIH_PROOF: infoFor('INTERNAL_TASHIH_PROOF', 'bukti_tashih_internal_file_id'),
      });
      setCreatedReceipt({ id: reg.id, registration_no: reg.registration_no });
    }).catch(err => { if (active) setError(err.message || 'Draft gagal dimuat.'); })
      .finally(() => { if (active) setLoadingDraft(false); });
    return () => { active = false; };
  }, [draftId]);

  // Helper to clear a field error
  const clearFieldError = useCallback((fieldName) => {
    setFieldErrors((prev) => {
      if (!prev[fieldName]) return prev;
      const next = { ...prev };
      delete next[fieldName];
      return next;
    });
    if (fieldName === 'namaMushaf') setNamaMushafError('');
    if (fieldName === 'penanggungJawabProduk') setPenanggungJawabError('');
  }, []);

  // Fetch Master Data on mount
  useEffect(() => {
    const fetchMaster = async () => {
      setLoadingMaster(true);
      try {
        const [resCat, resSt, resAddon, resJenisItems] = await Promise.all([
          masterApi.getCategories(),
          masterApi.getServiceTypes(),
          masterApi.getAddons(),
          masterApi.getJenisNaskahItems(),
        ]);
        if (resCat?.data) setCategories(resCat.data);
        if (resSt?.data) setServiceTypes(resSt.data);
        if (resAddon?.data) setAddons(resAddon.data);
        if (resJenisItems?.data) setJenisNaskahItems(resJenisItems.data);
      } catch (err) {
        setError('Gagal memuat master data layanan: ' + err.message);
      } finally {
        setLoadingMaster(false);
      }
    };
    fetchMaster();
  }, []);

  // Draf/autosave lama bisa berisi UUID item atau label yang tidak ada di Data Induk aktif: ganti UUID jadi label
  // dan buang sisanya agar tidak ada pilihan tersembunyi (penyebab "30 Juz" + UUID ikut terkirim).
  useEffect(() => {
    const active = jenisNaskahItems.filter((item) => item.status === 'ACTIVE' || !item.status);
    if (!active.length) return;
    const byId = new Map(active.map((item) => [item.id, jenisNaskahLabel(item)]));
    const labels = new Set(byId.values());
    const next = [...new Set(selectedJenisNaskah.map((value) => byId.get(value) || value))].filter((value) => labels.has(value));
    if (next.length !== selectedJenisNaskah.length || next.some((value, i) => value !== selectedJenisNaskah[i])) {
      setSelectedJenisNaskah(next);
    }
  }, [jenisNaskahItems, selectedJenisNaskah]);

  // Check sessionStorage for autosaved draft on mount
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(AUTOSAVE_KEY) || sessionStorage.getItem('lpmq_registration_autosave_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.namaMushaf || parsed?.penanggungJawabProduk) {
          setHasAutosaveDraft(true);
        }
      }
    } catch { }
  }, [AUTOSAVE_KEY]);

  // Restore autosaved draft
  const handleRestoreAutosave = () => {
    try {
      const raw = sessionStorage.getItem(AUTOSAVE_KEY) || sessionStorage.getItem('lpmq_registration_autosave_v1');
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.namaMushaf) setNamaMushaf(data.namaMushaf);
      if (data.namaPercetakan) setNamaPercetakan(data.namaPercetakan);
      if (data.alamatPercetakan) setAlamatPercetakan(data.alamatPercetakan);
      if (data.rencanaPencetakan) setRencanaPencetakan(data.rencanaPencetakan);
      if (data.penanggungJawabProduk) setPenanggungJawabProduk(data.penanggungJawabProduk);
      if (data.penanggungJawabWa) setPenanggungJawabWa(data.penanggungJawabWa);
      if (data.penanggungJawabEmail) setPenanggungJawabEmail(data.penanggungJawabEmail);
      if (Array.isArray(data.sizes) && data.sizes.length > 0) setSizes(data.sizes);
      if (data.jenisStandarMushaf) setJenisStandarMushaf(data.jenisStandarMushaf);
      if (data.kategoriPendaftaran) setKategoriPendaftaran(data.kategoriPendaftaran);
      if (data.deskripsiMushaf) setDeskripsiMushaf(data.deskripsiMushaf);
      if (Array.isArray(data.selectedJenisNaskah)) setSelectedJenisNaskah(data.selectedJenisNaskah);
      if (Array.isArray(data.selectedMateriTambahan)) setSelectedMateriTambahan(data.selectedMateriTambahan);
      if (data.penanggungJawabMateri) setPenanggungJawabMateri(data.penanggungJawabMateri);
      if (data.noPendaftaranLama) setNoPendaftaranLama(data.noPendaftaranLama);
      if (data.nomorKodeUkuranLama) setNomorKodeUkuranLama(data.nomorKodeUkuranLama);
      if (data.negaraAsalMushaf) setNegaraAsalMushaf(data.negaraAsalMushaf);
      if (data.penerbitAsalMushaf) setPenerbitAsalMushaf(data.penerbitAsalMushaf);
      if (data.lembagaPentashihAsal) setLembagaPentashihAsal(data.lembagaPentashihAsal);
      if (data.apkUrl) setApkUrl(data.apkUrl);
      if (typeof data.sudahTashihInternal === 'boolean') setSudahTashihInternal(data.sudahTashihInternal);
      if (data.currentStep) setCurrentStep(data.currentStep);
      setHasAutosaveDraft(false);
      setSuccessMsg('Draf dari sesi sebelumnya berhasil dipulihkan.');
    } catch { }
  };

  const handleDiscardAutosave = () => {
    try {
      sessionStorage.removeItem(AUTOSAVE_KEY);
      sessionStorage.removeItem('lpmq_registration_autosave_v1');
    } catch { }
    setHasAutosaveDraft(false);
  };

  // Debounced Autosave to sessionStorage & mark dirty
  useEffect(() => {
    isDirtyRef.current = Boolean(
      namaMushaf.trim() ||
      penanggungJawabProduk.trim() ||
      namaPercetakan.trim() ||
      penanggungJawabWa.trim() ||
      suratPermohonanFile ||
      coverFile ||
      contohHalamanFile
    );

    const timer = setTimeout(() => {
      if (isDirtyRef.current && !isSubmittingRef.current) {
        try {
          const snapshot = {
            namaMushaf,
            namaPercetakan,
            alamatPercetakan,
            rencanaPencetakan,
            penanggungJawabProduk,
            penanggungJawabWa,
            penanggungJawabEmail,
            sizes,
            jenisStandarMushaf,
            kategoriPendaftaran,
            deskripsiMushaf,
            selectedJenisNaskah,
            selectedMateriTambahan,
            penanggungJawabMateri,
            noPendaftaranLama,
            nomorKodeUkuranLama,
            negaraAsalMushaf,
            penerbitAsalMushaf,
            lembagaPentashihAsal,
            apkUrl,
            sudahTashihInternal,
            currentStep,
            savedAt: new Date().toISOString(),
          };
          sessionStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snapshot));
        } catch { }
      }
    }, 800);

    return () => clearTimeout(timer);
  }, [
    namaMushaf,
    namaPercetakan,
    alamatPercetakan,
    rencanaPencetakan,
    penanggungJawabProduk,
    penanggungJawabWa,
    penanggungJawabEmail,
    sizes,
    jenisStandarMushaf,
    kategoriPendaftaran,
    deskripsiMushaf,
    selectedJenisNaskah,
    selectedMateriTambahan,
    penanggungJawabMateri,
    noPendaftaranLama,
    nomorKodeUkuranLama,
    negaraAsalMushaf,
    penerbitAsalMushaf,
    lembagaPentashihAsal,
    apkUrl,
    sudahTashihInternal,
    currentStep,
    suratPermohonanFile,
    coverFile,
    contohHalamanFile,
  ]);

  // Beforeunload warning if user tries to leave with unsaved input
  useEffect(() => {
    const handleBeforeUnload = (e) => {
      if (isDirtyRef.current && !isSubmittingRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);

  // Fetch previous registrations for Perpanjangan
  useEffect(() => {
    if (kategoriPendaftaran === 'Perpanjangan Tanda Tashih') {
      setLoadingPrevRegs(true);
      registrationApi
        .listRegistrations({ page: 1, limit: 100 })
        .then((res) => {
          if (res?.items) {
            setPreviousRegistrations(res.items);
          }
        })
        .catch(() => { })
        .finally(() => setLoadingPrevRegs(false));
    }
  }, [kategoriPendaftaran]);

  // Reactive calculation
  const calculation = useMemo(() => {
    return resolveMatchedServiceAndAddons({
      kategoriPendaftaran,
      selectedJenisNaskah,
      jenisStandarMushaf,
      selectedMateriTambahan,
      serviceTypes,
      addons,
    });
  }, [
    kategoriPendaftaran,
    selectedJenisNaskah,
    jenisStandarMushaf,
    selectedMateriTambahan,
    serviceTypes,
    addons,
  ]);

  // Samakan dengan validasi server (registration.service.js): nama item Data Induk bisa "Audio", "Mushaf Al-Qur'an Audio", dst.
  const hasMedia = (keyword, serviceKind) =>
    selectedJenisNaskah.some((label) => label.toLowerCase().includes(keyword)) ||
    jenisNaskahItems.some((item) => item.service_kind === serviceKind && selectedJenisNaskah.includes(jenisNaskahLabel(item)));
  const isDigital = hasMedia('digital', 'DIGITAL');
  const isAudioVisual = hasMedia('audio', 'AUDIO_VISUAL');
  const isPerpanjangan = kategoriPendaftaran === 'Perpanjangan Tanda Tashih';
  const isLuarNegeri =
    kategoriPendaftaran === 'Mushaf Luar Negeri' ||
    selectedJenisNaskah.includes("1. Mushaf Al-Qur'an Luar Negeri");

  // Dynamic Sizes handlers
  const handleAddSizeRow = () => {
    setSizes((prev) => [...prev, { ukuran: '', oplah: '' }]);
  };

  const handleRemoveSizeRow = (index) => {
    if (sizes.length <= 1) return;
    setSizes((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSizeChange = (index, field, value) => {
    setSizes((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
  };

  // Multi-Naskah (B-01) handlers
  const handleAddAdditionalManuscript = () => {
    if (additionalManuscripts.length >= 19) return;
    setAdditionalManuscripts((prev) => [
      ...prev,
      {
        id: String(Date.now()),
        title: '',
        itemDasar: 'JUZ30',
        itemsTambahan: [],
        variants: [{ ukuran: '', oplah: '' }],
      },
    ]);
    isDirtyRef.current = true;
  };

  const handleRemoveAdditionalManuscript = (index) => {
    setAdditionalManuscripts((prev) => prev.filter((_, idx) => idx !== index));
    isDirtyRef.current = true;
  };

  const handleUpdateAdditionalManuscript = (index, field, value) => {
    setAdditionalManuscripts((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      return next;
    });
    isDirtyRef.current = true;
  };

  const handleAddVariantToManuscript = (mIndex) => {
    setAdditionalManuscripts((prev) => {
      const next = [...prev];
      const curVars = next[mIndex]?.variants || [];
      if (curVars.length >= 10) return prev;
      next[mIndex] = {
        ...next[mIndex],
        variants: [...curVars, { ukuran: '', oplah: '' }],
      };
      return next;
    });
    isDirtyRef.current = true;
  };

  const handleRemoveVariantFromManuscript = (mIndex, vIndex) => {
    setAdditionalManuscripts((prev) => {
      const next = [...prev];
      const curVars = next[mIndex]?.variants || [];
      if (curVars.length <= 1) return prev;
      next[mIndex] = {
        ...next[mIndex],
        variants: curVars.filter((_, idx) => idx !== vIndex),
      };
      return next;
    });
    isDirtyRef.current = true;
  };

  const handleVariantChangeInManuscript = (mIndex, vIndex, field, value) => {
    setAdditionalManuscripts((prev) => {
      const next = [...prev];
      const curVars = [...(next[mIndex]?.variants || [])];
      curVars[vIndex] = { ...curVars[vIndex], [field]: value };
      next[mIndex] = { ...next[mIndex], variants: curVars };
      return next;
    });
    isDirtyRef.current = true;
  };


  // Toggle Checkbox Jenis Naskah. Bagian 1 (jenis naskah, penentu tarif & SLA) dan bagian media penerbitan ("2. ")
  // hanya satu pilihan; fitur tambahan boleh lebih dari satu.
  const toggleJenisNaskah = (item) => {
    clearFieldError('jenisNaskah');
    setSelectedJenisNaskah((prev) => {
      const willInclude = !prev.includes(item);
      const prefix = item.slice(0, 3);
      const singleChoice = prefix === '1. ' || prefix === '2. ';
      const kept = willInclude && singleChoice ? prev.filter((i) => !i.startsWith(prefix)) : prev;
      const next = willInclude ? [...kept, item] : prev.filter((i) => i !== item);
      const luarNegeri = "1. Mushaf Al-Qur'an Luar Negeri";
      if (next.includes(luarNegeri)) {
        setKategoriPendaftaran('Mushaf Luar Negeri');
      } else if (prev.includes(luarNegeri) && kategoriPendaftaran === 'Mushaf Luar Negeri') {
        setKategoriPendaftaran('Mushaf Baru');
      }
      return next;
    });
  };

  // Toggle Checkbox Materi Tambahan
  const toggleMateriTambahan = (item) => {
    setSelectedMateriTambahan((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    );
  };

  // Upload Single File Helper
  const uploadSingleFile = async (fileObj, fieldLabel, errorKey) => {
    if (!fileObj) return null;
    try {
      const uploaded = await fileApi.upload(fileObj, fieldLabel ? { fieldLabel } : undefined);
      return uploaded?.id || null;
    } catch (err) {
      const baseMsg = err?.message || 'Berkas belum dapat diproses.';
      const hasFileName = fileObj.name && baseMsg.includes(fileObj.name);
      const hasLabel = fieldLabel && baseMsg.includes(fieldLabel);
      const enrichedMsg = hasFileName || hasLabel || !fieldLabel
        ? baseMsg
        : `Berkas '${fieldLabel}' (${fileObj.name}) gagal diunggah: ${baseMsg}`;
      if (errorKey) {
        setFieldErrors((prev) => ({ ...prev, [errorKey]: enrichedMsg }));
      }
      throw new Error(enrichedMsg);
    }
  };

  // Focus helper for the first invalid input element
  const focusFirstInvalidElement = (errors) => {
    const fieldMapping = {
      kategoriPendaftaran: 'registration-category-select',
      namaMushaf: 'registration-mushaf-name',
      jenisStandarMushaf: 'registration-standard-select',
      penanggungJawabProduk: 'registration-product-owner',
      penanggungJawabWa: 'registration-pj-wa',
      penanggungJawabEmail: 'registration-pj-email',
      noPendaftaranLama: 'old-reg-no',
      negaraAsalMushaf: 'foreign-country-select',
      penerbitAsalMushaf: 'foreign-publisher',
      lembagaPentashihAsal: 'foreign-institution',
      jenisNaskah: 'registration-jenis-naskah',
      suratPermohonan: 'file-surat-permohonan',
      cover: 'file-cover',
      contohHalaman: 'file-contoh-halaman',
      apk: !isDigital || (!apkFile && !apkFileId) ? 'apk-download-url' : 'file-apk',
      suratPernyataan: 'file-surat-pernyataan',
      buktiTashih: 'file-bukti-tashih',
      buktiTashihInternal: 'file-bukti-tashih-internal',
    };

    for (const key of Object.keys(errors)) {
      if (key === 'sizes') {
        const sizeError = validateSizeRows(sizes);
        const invalidInput = sizeError
          ? document.getElementById(`registration-size-${sizeError.index}-${sizeError.field}`)
          : null;
        if (invalidInput) {
          if (typeof invalidInput.scrollIntoView === 'function') {
            invalidInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          invalidInput.focus();
          return;
        }
      }

      const id = fieldMapping[key];
      if (id) {
        const el = document.getElementById(id);
        if (el) {
          if (typeof el.scrollIntoView === 'function') {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
          if (typeof el.focus === 'function') {
            el.focus();
          }
          break;
        }
      }
    }
  };

  // Validation for Step 1
  const validateStep1 = () => {
    const errors = {};
    if (!['Mushaf Baru', 'Perpanjangan Tanda Tashih', 'Mushaf Luar Negeri'].includes(kategoriPendaftaran)) {
      errors.kategoriPendaftaran = 'Kategori pendaftaran wajib dipilih.';
    }
    if (isPerpanjangan && !noPendaftaranLama.trim()) {
      errors.noPendaftaranLama = 'Nomor pendaftaran mushaf lama wajib diisi.';
    }
    if (isLuarNegeri) {
      if (!negaraAsalMushaf.trim()) {
        errors.negaraAsalMushaf = 'Negara asal mushaf wajib dipilih.';
      }
      if (!penerbitAsalMushaf.trim()) {
        errors.penerbitAsalMushaf = 'Penerbit asal mushaf wajib diisi.';
      }
      if (!lembagaPentashihAsal.trim()) {
        errors.lembagaPentashihAsal = 'Lembaga pentashih asal mushaf wajib diisi.';
      }
    }
    if (namaMushaf.trim().length < 3) {
      errors.namaMushaf = 'Nama mushaf minimal 3 karakter.';
      setNamaMushafError('Nama mushaf minimal 3 karakter.');
    }
    if (!['Mushaf Standar Usmani', 'Mushaf Standar Bahriyyah', 'Mushaf Standar Braille', 'Mushaf Standar Isyarat'].includes(jenisStandarMushaf)) {
      errors.jenisStandarMushaf = 'Standar mushaf LPMQ wajib dipilih.';
    }
    if (!penanggungJawabProduk.trim()) {
      errors.penanggungJawabProduk = 'Nama penanggung jawab produk/mushaf wajib diisi.';
      setPenanggungJawabError('Nama penanggung jawab produk/mushaf wajib diisi.');
    }
    if (penanggungJawabWa.trim()) {
      const waError = validateWhatsApp(penanggungJawabWa);
      if (waError) errors.penanggungJawabWa = waError;
    }
    if (penanggungJawabEmail.trim()) {
      const emailError = validateEmail(penanggungJawabEmail.trim().toLowerCase());
      if (emailError) errors.penanggungJawabEmail = emailError;
    }
    const sizeError = validateSizeRows(sizes);
    if (sizeError) errors.sizes = sizeError.message;

    setFieldErrors(errors);
    lastValidationErrorsRef.current = errors;
    if (Object.keys(errors).length > 0) {
      return false;
    }
    return true;
  };

  // Validation for Step 2
  const validateStep2 = () => {
    const errors = {};
    if (!selectedJenisNaskah || selectedJenisNaskah.length === 0) {
      errors.jenisNaskah = 'Pilih minimal satu jenis naskah mushaf yang didaftarkan.';
    } else if (!selectedJenisNaskah.some(isJenisNaskahUtama)) {
      errors.jenisNaskah = "Pilih satu jenis naskah pada bagian 1. Mushaf Al-Qur'an dan Bacaan Lainnya.";
    }
    setFieldErrors((prev) => ({ ...prev, ...errors }));
    lastValidationErrorsRef.current = errors;
    if (Object.keys(errors).length > 0) {
      return false;
    }
    return true;
  };

  // Validation for Step 3
  const validateStep3 = () => {
    const errors = {};
    if (!suratPermohonanFile && !suratPermohonanFileId) {
      errors.suratPermohonan = 'Surat permohonan tanda tashih (PDF) wajib diunggah sebelum mengirim.';
    }
    if (!coverFile && !coverFileId) {
      errors.cover = 'Gambar cover/sampul mushaf wajib diunggah sebelum mengirim.';
    }
    if (!contohHalamanFile && !contohHalamanFileId) {
      errors.contohHalaman = 'Contoh halaman mushaf (Halaman 1–3) (PDF) wajib diunggah sebelum mengirim.';
    }
    if (isDigital && !apkFile && !apkFileId && !apkUrl.trim()) {
      errors.apk = 'File aplikasi mushaf digital (.apk) atau tautan unduhan cloud wajib disediakan.';
    } else if (isDigital && !apkFile && !apkFileId) {
      const urlError = validateHttpsUrl(apkUrl);
      if (urlError) errors.apk = urlError;
    } else if (!isDigital && isAudioVisual) {
      const urlError = apkUrl.trim() ? validateHttpsUrl(apkUrl) : 'Tautan naskah audio/visual wajib disediakan.';
      if (urlError) errors.apk = urlError;
    }
    if (isPerpanjangan && !suratPernyataanFile && !suratPernyataanFileId) {
      errors.suratPernyataan = 'Surat pernyataan tidak ada perubahan pada master naskah wajib diunggah.';
    }
    if (isLuarNegeri && !buktiTashihFile && !buktiTashihFileId) {
      errors.buktiTashih = 'Unggah bukti tanda tashih dari lembaga pentashih asal mushaf.';
    }

    setFieldErrors((prev) => ({ ...prev, ...errors }));
    lastValidationErrorsRef.current = errors;
    if (Object.keys(errors).length > 0) {
      return false;
    }
    return true;
  };

  const reportValidationFailure = (step) => {
    setError(REQUIRED_FIELDS_MESSAGE);
    if (currentStep !== step) {
      pendingValidationFocusRef.current = lastValidationErrorsRef.current;
      setCurrentStep(step);
    } else {
      focusFirstInvalidElement(lastValidationErrorsRef.current);
    }
  };

  // Move forward only after every preceding step passes validation.
  const handleGoToNextStep = (targetStep) => {
    setError('');
    if (targetStep === 2) {
      if (!validateStep1()) {
        reportValidationFailure(1);
        return;
      }
      setCurrentStep(2);
      setMaxVisitedStep((prev) => Math.max(prev, 2));
    } else if (targetStep === 3) {
      if (!validateStep1()) {
        reportValidationFailure(1);
        return;
      }
      if (!validateStep2()) {
        reportValidationFailure(2);
        return;
      }
      setCurrentStep(3);
      setMaxVisitedStep((prev) => Math.max(prev, 3));
    } else if (targetStep === 4) {
      if (!validateStep1()) {
        reportValidationFailure(1);
        return;
      }
      if (!validateStep2()) {
        reportValidationFailure(2);
        return;
      }
      if (!validateStep3()) {
        reportValidationFailure(3);
        return;
      }
      setCurrentStep(4);
      setMaxVisitedStep((prev) => Math.max(prev, 4));
    }
  };

  // Trigger modal confirmation
  const handleInitiateSubmit = () => {
    setError('');
    if (!validateStep1()) {
      reportValidationFailure(1);
      return;
    }
    if (!validateStep2()) {
      reportValidationFailure(2);
      return;
    }
    if (!validateStep3()) {
      reportValidationFailure(3);
      return;
    }

    setShowConfirmModal(true);
  };

  // Submit / Save Draft
  const executeSubmit = async (isDirectSubmit = false) => {
    setShowConfirmModal(false);
    setError('');
    setNamaMushafError('');
    setPenanggungJawabError('');
    setSuccessMsg('');

    if (isDirectSubmit) {
      if (!validateStep1()) {
        reportValidationFailure(1);
        return;
      }
      if (!validateStep2()) {
        reportValidationFailure(2);
        return;
      }
      if (!validateStep3()) {
        reportValidationFailure(3);
        return;
      }
    }

    // Minimal validation for draft
    if (namaMushaf.trim().length < 3) {
      setNamaMushafError('Nama mushaf minimal 3 karakter.');
      lastValidationErrorsRef.current = { namaMushaf: 'Nama mushaf minimal 3 karakter.' };
      setFieldErrors((prev) => ({ ...prev, ...lastValidationErrorsRef.current }));
      reportValidationFailure(1);
      return;
    }

    if (!penanggungJawabProduk.trim()) {
      setPenanggungJawabError('Nama penanggung jawab produk/mushaf wajib diisi.');
      lastValidationErrorsRef.current = { penanggungJawabProduk: 'Nama penanggung jawab produk/mushaf wajib diisi.' };
      setFieldErrors((prev) => ({ ...prev, ...lastValidationErrorsRef.current }));
      reportValidationFailure(1);
      return;
    }

    if (!isDirectSubmit && sizes.some((size) =>
      (String(size.ukuran ?? '').trim() || String(size.oplah ?? '').trim()) &&
      (!String(size.ukuran ?? '').trim() || !isValidOplah(size.oplah))
    )) {
      const sizeError = validateSizeRows(sizes);
      const errors = { sizes: sizeError.message };
      lastValidationErrorsRef.current = errors;
      setFieldErrors((prev) => ({ ...prev, ...errors }));
      reportValidationFailure(1);
      return;
    }

    setIsSubmitting(true);
    isSubmittingRef.current = true;
    setUploadingFiles(true);

    try {
      // 1. Upload files
      let uploadedCoverId = coverFileId;
      if (coverFile && !uploadedCoverId) {
        uploadedCoverId = await uploadSingleFile(coverFile, 'Gambar Cover / Sampul Mushaf', 'cover');
        setCoverFileId(uploadedCoverId);
      }

      let uploadedPermohonanId = suratPermohonanFileId;
      if (suratPermohonanFile && !uploadedPermohonanId) {
        uploadedPermohonanId = await uploadSingleFile(suratPermohonanFile, 'Surat Permohonan', 'suratPermohonan');
        setSuratPermohonanFileId(uploadedPermohonanId);
      }

      let uploadedContohHalamanId = contohHalamanFileId;
      if (contohHalamanFile && !uploadedContohHalamanId) {
        uploadedContohHalamanId = await uploadSingleFile(contohHalamanFile, 'Contoh Halaman Mushaf', 'contohHalaman');
        setContohHalamanFileId(uploadedContohHalamanId);
      }

      let uploadedPernyataanId = suratPernyataanFileId;
      if (suratPernyataanFile && !uploadedPernyataanId) {
        uploadedPernyataanId = await uploadSingleFile(suratPernyataanFile, 'Surat Pernyataan', 'suratPernyataan');
        setSuratPernyataanFileId(uploadedPernyataanId);
      }

      let uploadedApkId = apkFileId;
      if (apkFile && !uploadedApkId) {
        uploadedApkId = await uploadSingleFile(apkFile, 'File Aplikasi APK', 'apk');
        setApkFileId(uploadedApkId);
      }

      let uploadedBuktiTashihId = buktiTashihFileId;
      if (buktiTashihFile && !uploadedBuktiTashihId) {
        uploadedBuktiTashihId = await uploadSingleFile(buktiTashihFile, 'Bukti Tanda Tashih Asal', 'buktiTashih');
        setBuktiTashihFileId(uploadedBuktiTashihId);
      }

      let uploadedTashihInternalId = sudahTashihInternal ? buktiTashihInternalFileId : null;
      if (sudahTashihInternal && buktiTashihInternalFile && !uploadedTashihInternalId) {
        uploadedTashihInternalId = await uploadSingleFile(buktiTashihInternalFile, 'Bukti Tashih Internal', 'buktiTashihInternal');
        setBuktiTashihInternalFileId(uploadedTashihInternalId);
      }

      setUploadingFiles(false);

      let regType = 'NEW';
      let regCategory = 'NEW';
      if (kategoriPendaftaran === 'Perpanjangan Tanda Tashih') {
        regType = 'EXTENSION';
        regCategory = 'EXTENSION';
      } else if (kategoriPendaftaran === 'Mushaf Luar Negeri') {
        regType = 'FOREIGN_MANUSCRIPT';
        regCategory = 'FOREIGN_MANUSCRIPT';
      }

      const resolved = calculation;

      const mushafDetails = {
        nama_produk: namaMushaf.trim(),
        nama_mushaf: namaMushaf.trim(),
        penanggung_jawab_produk: penanggungJawabProduk.trim(),
        penanggung_jawab_wa: normalizeWhatsApp(penanggungJawabWa),
        penanggung_jawab_email: penanggungJawabEmail.trim().toLowerCase(),
        sizes: sizes.filter((s) => s.ukuran.trim() || s.oplah),
        jenis_naskah: selectedJenisNaskah,
        jenis_mushaf: jenisStandarMushaf,
        kategori_pendaftaran: kategoriPendaftaran,
        nama_percetakan: kategoriPendaftaran === 'Mushaf Luar Negeri' ? '' : namaPercetakan.trim(),
        alamat_percetakan: kategoriPendaftaran === 'Mushaf Luar Negeri' ? '' : alamatPercetakan.trim(),
        rencana_pencetakan: kategoriPendaftaran === 'Mushaf Luar Negeri' ? '' : rencanaPencetakan.trim(),
        deskripsi_mushaf: deskripsiMushaf.trim(),
        materi_tambahan: selectedMateriTambahan,
        penanggung_jawab_materi_tambahan: penanggungJawabMateri.trim(),
        apk_url: apkUrl.trim() || undefined,
        sudah_tashih_internal: sudahTashihInternal,
        bukti_tashih_internal_file_id: uploadedTashihInternalId,
        ...(kategoriPendaftaran === 'Perpanjangan Tanda Tashih'
          ? {
            nomor_pendaftaran_lama: noPendaftaranLama.trim(),
            nomor_kode_ukuran_lama: nomorKodeUkuranLama.trim(),
            surat_pernyataan_file_id: uploadedPernyataanId,
          }
          : {}),
        ...(kategoriPendaftaran === 'Mushaf Luar Negeri'
          ? {
            country_of_origin: negaraAsalMushaf,
            negara_asal_mushaf: negaraAsalMushaf,
            foreign_publisher_name: penerbitAsalMushaf.trim(),
            penerbit_asal_mushaf: penerbitAsalMushaf.trim(),
            foreign_tashih_institution: lembagaPentashihAsal.trim(),
            lembaga_pentashih_asal_mushaf: lembagaPentashihAsal.trim(),
            bukti_tashih_file_id: uploadedBuktiTashihId,
          }
          : {}),
      };

      // Kode item diambil langsung dari Data Induk aktif; tidak ada tebakan atau kode bawaan.
      const primaryItems = normalizeLegacyToItemCodes(selectedJenisNaskah, { masterItems: jenisNaskahItems });

      const validVariantsPrimary = sizes
        .filter((s) => typeof s.ukuran === 'string' && s.ukuran.trim() && isValidOplah(s.oplah))
        .map((s) => ({
          ukuran: s.ukuran.trim(),
          oplah: Number(s.oplah),
        }));

      const allManuscripts = [
        {
          seq_number: 1,
          title: namaMushaf.trim(),
          items: primaryItems,
          variants: validVariantsPrimary,
          metadata: {
            ...(penanggungJawabProduk.trim() ? { penanggung_jawab_produk: penanggungJawabProduk.trim() } : {}),
            ...(penanggungJawabEmail.trim() ? { penanggung_jawab_email: penanggungJawabEmail.trim().toLowerCase() } : {}),
            ...(jenisStandarMushaf ? { jenis_mushaf: jenisStandarMushaf } : {}),
            ...(kategoriPendaftaran !== 'Mushaf Luar Negeri' && namaPercetakan.trim() ? { nama_percetakan: namaPercetakan.trim() } : {}),
            ...(deskripsiMushaf.trim() ? { deskripsi: deskripsiMushaf.trim() } : {}),
            ...(isPerpanjangan && noPendaftaranLama.trim() ? { nomor_pendaftaran_lama: noPendaftaranLama.trim() } : {}),
          },
          sample_file_id: uploadedContohHalamanId || null,
        },
        ...additionalManuscripts.map((m, idx) => {
          const mItems = [m.itemDasar || 'JUZ30', ...(m.itemsTambahan || [])];
          const mVariants = (m.variants || [])
            .filter((v) => typeof v.ukuran === 'string' && v.ukuran.trim() && isValidOplah(v.oplah))
            .map((v) => ({
              ukuran: v.ukuran.trim(),
              oplah: Number(v.oplah),
            }));
          return {
            seq_number: idx + 2,
            title: (m.title || `Naskah ${idx + 2}`).trim(),
            items: mItems,
            variants: mVariants,
            metadata: {},
            sample_file_id: null,
          };
        }),
      ];

      const payload = {
        title: namaMushaf.trim(),
        registration_type: regType,
        registration_category: regCategory,
        service_type_id: resolved.matchedService?.id || serviceTypes[0]?.id,
        addon_ids: resolved.matchedAddons.map((a) => a.id),
        ...(isPerpanjangan && selectedPreviousRegId && selectedPreviousRegId !== 'MANUAL'
          ? { previous_registration_id: selectedPreviousRegId }
          : {}),
        statement_accepted: true,
        foreign_metadata: mushafDetails,
        mushaf_details: mushafDetails,
        manuscripts: allManuscripts,
        cover_file_id: uploadedCoverId,
        surat_permohonan_file_id: uploadedPermohonanId,
        contoh_halaman_file_id: uploadedContohHalamanId,
        surat_pernyataan_perubahan_file_id: uploadedPernyataanId,
        surat_pernyataan_file_id: uploadedPernyataanId,
        apk_file_id: uploadedApkId,
        apk_url: apkUrl.trim() || undefined,
        bukti_tashih_file_id: uploadedBuktiTashihId,
        bukti_tashih_internal_file_id: uploadedTashihInternalId,
      };

      let created = createdReceipt;
      if (created?.id) {
        const res = await registrationApi.updateDraft(created.id, payload);
        created = res.data || created;
      } else {
        const res = await registrationApi.createDraft(payload);
        created = res.data;
      }
      setCreatedReceipt(created);
      isDirtyRef.current = false;

      // Clear autosaved draft on successful submit / save
      try {
        sessionStorage.removeItem(AUTOSAVE_KEY);
      } catch { }

      if (isDirectSubmit) {
        // Nomor registrasi baru terbit saat dikirim, jadi diambil dari jawaban submit.
        const submitted = await registrationApi.submitRegistration(created.id);
        invalidateQueueCounts();
        const submittedNo = submitted?.data?.registration_no || created.registration_no;
        setSuccessMsg(`Permohonan "${namaMushaf}"${submittedNo ? ` (${submittedNo})` : ''} berhasil dikirim ke LPMQ.`);
        navigate(`/publisher/registrations/${created.id}`, { state: { showReceipt: true } });
      } else {
        setSuccessMsg(draftId
          ? 'Draf permohonan berhasil diperbarui. Nomor registrasi terbit saat permohonan dikirim.'
          : 'Draf permohonan berhasil disimpan. Nomor registrasi terbit saat permohonan dikirim.');
        setShowReceiptDialog(true);
      }
    } catch (err) {
      if (isDirectSubmit) setCurrentStep(4);
      setError(err.message || 'Gagal menyimpan permohonan naskah.');
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
      setUploadingFiles(false);
    }
  };

  if (loadingDraft) return <div role="status" className="py-16 text-center text-sm text-ink-muted">Memuat data draft permohonan…</div>;

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-28 lg:pb-12 animate-fadeIn">
      {/* Header Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 border-b border-line">
        <div>
          <Link
            to="/publisher"
            className="inline-flex items-center gap-1.5 text-xs text-ink-muted hover:text-brand-700 font-semibold mb-1 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali ke Dasbor
          </Link>
          <h1 className="text-xl sm:text-2xl font-black text-ink tracking-tight">
            Formulir Permohonan Surat Tanda Tashih
          </h1>
          <p className="text-xs text-ink-muted mt-0.5">
            Layanan Surat Tanda Tashih — Lajnah Pentashihan Mushaf Al-Qur'an (LPMQ) Kemenag RI
          </p>
        </div>

        {/* Global Action Toolbar */}
        <div className="flex items-center gap-2 self-start sm:self-auto flex-shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSubmitting || loadingMaster}
            onClick={() => executeSubmit(false)}
            icon={<Save className="w-3.5 h-3.5 text-ink-muted" />}
            className="text-xs"
          >
            Simpan Draf
          </Button>

          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={isSubmitting || loadingMaster}
            onClick={handleInitiateSubmit}
            icon={<Send className="w-3.5 h-3.5" />}
            className="text-xs font-bold"
          >
            {isSubmitting ? (uploadingFiles ? 'Mengunggah Berkas...' : 'Memproses...') : 'Kirim Permohonan'}
          </Button>
        </div>
      </div>

      {/* Autosave Draft Notification Banner */}
      {hasAutosaveDraft && (
        <div className="p-4 rounded-2xl bg-brand-50 border border-brand-200 text-ink text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-brand-700 shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-brand-900">Draf Formulir Belum Tersimpan Ditemukan: </span>
              <span className="text-ink-muted">
                Terdapat isian formulir otomatis dari sesi sebelumnya yang belum disimpan. Ingin memulihkannya?
              </span>
            </div>
          </div>
          <div className="flex items-center gap-2 self-end sm:self-auto shrink-0">
            <button
              type="button"
              onClick={handleRestoreAutosave}
              className="px-3 py-1.5 rounded-lg bg-brand-700 text-white font-bold text-xs hover:bg-brand-800 transition-colors shadow-2xs"
            >
              Pulihkan Draf
            </button>
            <button
              type="button"
              onClick={handleDiscardAutosave}
              className="px-2.5 py-1.5 rounded-lg bg-white border border-line text-ink-muted font-semibold text-xs hover:bg-canvas transition-colors"
            >
              Abaikan
            </button>
          </div>
        </div>
      )}

      {/* Stepper Navigation */}
      <RegistrationStepper
        currentStep={currentStep}
        maxVisitedStep={maxVisitedStep}
        onSelectStep={(stepId) => {
          if (stepId < currentStep) {
            setCurrentStep(stepId);
          } else {
            handleGoToNextStep(stepId);
          }
        }}
      />

      {/* Notices */}
      {successMsg && (
        <div role="status" className="p-4 rounded-xl bg-brand-50 border border-brand-100 text-brand-800 text-xs sm:text-sm flex items-start gap-3 shadow-2xs">
          <CheckCircle2 className="w-4 h-4 flex-shrink-0 mt-0.5 text-brand-700" />
          <div>
            <span className="font-bold">Berhasil: </span>
            {successMsg}
          </div>
        </div>
      )}

      {/* Form Steps Panels (Kept in DOM for testing & continuous state persistence) */}
      <div className="space-y-6">
        {/* Step 1: Informasi Data Mushaf */}
        <div className={currentStep === 1 ? 'block space-y-4' : 'hidden'}>
          <Step1MushafData
            kategoriPendaftaran={kategoriPendaftaran}
            setKategoriPendaftaran={setKategoriPendaftaran}
            namaMushaf={namaMushaf}
            setNamaMushaf={setNamaMushaf}
            jenisStandarMushaf={jenisStandarMushaf}
            setJenisStandarMushaf={setJenisStandarMushaf}
            penanggungJawabProduk={penanggungJawabProduk}
            setPenanggungJawabProduk={setPenanggungJawabProduk}
            penanggungJawabWa={penanggungJawabWa}
            setPenanggungJawabWa={setPenanggungJawabWa}
            penanggungJawabEmail={penanggungJawabEmail}
            setPenanggungJawabEmail={setPenanggungJawabEmail}
            sizes={sizes}
            handleAddSizeRow={handleAddSizeRow}
            handleRemoveSizeRow={handleRemoveSizeRow}
            handleSizeChange={handleSizeChange}
            namaPercetakan={namaPercetakan}
            setNamaPercetakan={setNamaPercetakan}
            deskripsiMushaf={deskripsiMushaf}
            setDeskripsiMushaf={setDeskripsiMushaf}
            noPendaftaranLama={noPendaftaranLama}
            setNoPendaftaranLama={setNoPendaftaranLama}
            nomorKodeUkuranLama={nomorKodeUkuranLama}
            setNomorKodeUkuranLama={setNomorKodeUkuranLama}
            selectedPreviousRegId={selectedPreviousRegId}
            setSelectedPreviousRegId={setSelectedPreviousRegId}
            previousRegistrations={previousRegistrations}
            loadingPrevious={loadingPrevRegs}
            negaraAsalMushaf={negaraAsalMushaf}
            setNegaraAsalMushaf={setNegaraAsalMushaf}
            penerbitAsalMushaf={penerbitAsalMushaf}
            setPenerbitAsalMushaf={setPenerbitAsalMushaf}
            lembagaPentashihAsal={lembagaPentashihAsal}
            setLembagaPentashihAsal={setLembagaPentashihAsal}
            fieldErrors={fieldErrors}
            clearFieldError={clearFieldError}
            additionalManuscripts={additionalManuscripts}
            handleAddAdditionalManuscript={handleAddAdditionalManuscript}
            handleRemoveAdditionalManuscript={handleRemoveAdditionalManuscript}
            handleUpdateAdditionalManuscript={handleUpdateAdditionalManuscript}
            handleAddVariantToManuscript={handleAddVariantToManuscript}
            handleRemoveVariantFromManuscript={handleRemoveVariantFromManuscript}
            handleVariantChangeInManuscript={handleVariantChangeInManuscript}
          />

          <div className="flex items-center justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => handleGoToNextStep(2)}
              icon={<ArrowRight className="w-4 h-4" />}
              className="text-xs font-bold"
            >
              Lanjut: Langkah 2 (Jenis & Materi)
            </Button>
          </div>
        </div>

        {/* Step 2: Jenis & Materi */}
        <div className={currentStep === 2 ? 'block space-y-4' : 'hidden'}>
          <Step2JenisMateri
            masterJenisItems={jenisNaskahItems}
            selectedJenisNaskah={selectedJenisNaskah}
            toggleJenisNaskah={toggleJenisNaskah}
            selectedMateriTambahan={selectedMateriTambahan}
            toggleMateriTambahan={toggleMateriTambahan}
            penanggungJawabMateri={penanggungJawabMateri}
            setPenanggungJawabMateri={setPenanggungJawabMateri}
            fieldErrors={fieldErrors}
          />

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setCurrentStep(1)}
              icon={<ArrowLeft className="w-4 h-4" />}
              className="text-xs"
            >
              Sebelumnya: Langkah 1
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => handleGoToNextStep(3)}
              icon={<ArrowRight className="w-4 h-4" />}
              className="text-xs font-bold"
            >
              Lanjut: Langkah 3 (Berkas Persyaratan)
            </Button>
          </div>
        </div>

        {/* Step 3: Berkas Persyaratan */}
        <div className={currentStep === 3 ? 'block space-y-4' : 'hidden'}>
          <Step3Berkas
            kategoriPendaftaran={kategoriPendaftaran}
            storedFiles={storedFiles}
            suratPermohonanFile={suratPermohonanFile}
            setSuratPermohonanFile={setSuratPermohonanFile}
            suratPermohonanFileId={suratPermohonanFileId}
            setSuratPermohonanFileId={setSuratPermohonanFileId}
            coverFile={coverFile}
            setCoverFile={setCoverFile}
            coverFileId={coverFileId}
            setCoverFileId={setCoverFileId}
            contohHalamanFile={contohHalamanFile}
            setContohHalamanFile={setContohHalamanFile}
            contohHalamanFileId={contohHalamanFileId}
            setContohHalamanFileId={setContohHalamanFileId}
            apkFile={apkFile}
            setApkFile={setApkFile}
            apkFileId={apkFileId}
            setApkFileId={setApkFileId}
            apkUrl={apkUrl}
            setApkUrl={setApkUrl}
            suratPernyataanFile={suratPernyataanFile}
            setSuratPernyataanFile={setSuratPernyataanFile}
            suratPernyataanFileId={suratPernyataanFileId}
            setSuratPernyataanFileId={setSuratPernyataanFileId}
            buktiTashihFile={buktiTashihFile}
            setBuktiTashihFile={setBuktiTashihFile}
            buktiTashihFileId={buktiTashihFileId}
            setBuktiTashihFileId={setBuktiTashihFileId}
            sudahTashihInternal={sudahTashihInternal}
            setSudahTashihInternal={setSudahTashihInternal}
            buktiTashihInternalFile={buktiTashihInternalFile}
            setBuktiTashihInternalFile={setBuktiTashihInternalFile}
            buktiTashihInternalFileId={buktiTashihInternalFileId}
            setBuktiTashihInternalFileId={setBuktiTashihInternalFileId}
            isDigital={isDigital}
            isAudioVisual={isAudioVisual}
            fieldErrors={fieldErrors}
            setFieldError={(fieldKey, fieldMessage) =>
              setFieldErrors((prev) => ({ ...prev, [fieldKey]: fieldMessage }))
            }
            clearFieldError={clearFieldError}
            namaMushaf={namaMushaf}
            penanggungJawabProduk={penanggungJawabProduk}
            selectedMateriTambahan={selectedMateriTambahan}
            sizes={sizes}
            namaPercetakan={namaPercetakan}
            alamatPercetakan={alamatPercetakan}
            rencanaPencetakan={rencanaPencetakan}
            currentUser={currentUser}
            selectedJenisNaskah={selectedJenisNaskah}
            jenisStandarMushaf={jenisStandarMushaf}
            noPendaftaranLama={noPendaftaranLama}
            nomorKodeUkuranLama={nomorKodeUkuranLama}
            negaraAsalMushaf={negaraAsalMushaf}
            penerbitAsalMushaf={penerbitAsalMushaf}
            lembagaPentashihAsal={lembagaPentashihAsal}
          />

          <div className="flex items-center justify-between gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => setCurrentStep(2)}
              icon={<ArrowLeft className="w-4 h-4" />}
              className="text-xs"
            >
              Sebelumnya: Langkah 2
            </Button>
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => handleGoToNextStep(4)}
              icon={<ArrowRight className="w-4 h-4" />}
              className="text-xs font-bold"
            >
              Lanjut: Langkah 4 (Tinjau & Kirim)
            </Button>
          </div>
        </div>

        {/* Step 4: Tinjau & Kirim */}
        <div className={currentStep === 4 ? 'block' : 'hidden'}>
          <Step4ReviewSubmit
            kategoriPendaftaran={kategoriPendaftaran}
            namaMushaf={namaMushaf}
            jenisStandarMushaf={jenisStandarMushaf}
            penanggungJawabProduk={penanggungJawabProduk}
            penanggungJawabWa={penanggungJawabWa}
            penanggungJawabEmail={penanggungJawabEmail}
            namaPercetakan={namaPercetakan}
            alamatPercetakan={alamatPercetakan}
            rencanaPencetakan={rencanaPencetakan}
            deskripsiMushaf={deskripsiMushaf}
            sizes={sizes}
            selectedJenisNaskah={selectedJenisNaskah}
            selectedMateriTambahan={selectedMateriTambahan}
            penanggungJawabMateri={penanggungJawabMateri}
            suratPermohonanFile={suratPermohonanFile}
            suratPermohonanFileId={suratPermohonanFileId}
            coverFile={coverFile}
            coverFileId={coverFileId}
            contohHalamanFile={contohHalamanFile}
            contohHalamanFileId={contohHalamanFileId}
            apkFile={apkFile}
            apkFileId={apkFileId}
            apkUrl={apkUrl}
            suratPernyataanFile={suratPernyataanFile}
            suratPernyataanFileId={suratPernyataanFileId}
            buktiTashihFile={buktiTashihFile}
            buktiTashihFileId={buktiTashihFileId}
            sudahTashihInternal={sudahTashihInternal}
            buktiTashihInternalFile={buktiTashihInternalFile}
            buktiTashihInternalFileId={buktiTashihInternalFileId}
            isDigital={isDigital}
            isAudioVisual={isAudioVisual}
            isPerpanjangan={isPerpanjangan}
            isLuarNegeri={isLuarNegeri}
            calculation={calculation}
            isSubmitting={isSubmitting}
            uploadingFiles={uploadingFiles}
            submitError={currentStep === 4 ? error : ''}
            onSaveDraft={() => executeSubmit(false)}
            onInitiateSubmit={handleInitiateSubmit}
            onPreviousStep={() => setCurrentStep(3)}
          />
        </div>
      </div>

      {error && currentStep !== 4 && (
        <div role="alert" className="p-4 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs sm:text-sm flex items-start gap-3 shadow-2xs">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">Terjadi Kesalahan: </span>
            {error}
          </div>
        </div>
      )}

      {/* Confirmation Modal Before Sending */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-modal-title"
          className="fixed inset-0 z-50 bg-ink/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fadeIn"
        >
          <div className="bg-white w-full max-w-lg rounded-2xl shadow-2xl border border-line overflow-hidden space-y-4 p-5 sm:p-6 animate-scaleUp">
            <div className="flex items-center gap-3 border-b border-line pb-3">
              <div className="w-10 h-10 rounded-xl bg-brand-50 border border-brand-200 text-brand-800 flex items-center justify-center shrink-0">
                <Send className="w-5 h-5 text-brand-700" />
              </div>
              <div>
                <h3 id="confirm-modal-title" className="text-base font-bold text-ink">
                  Konfirmasi Pengiriman Permohonan STT
                </h3>
                <p className="text-xs text-ink-muted">
                  Layanan Surat Tanda Tashih — LPMQ Kemenag RI
                </p>
              </div>
            </div>

            {/* Peringatan Konfirmasi */}
            <div className="p-3.5 rounded-xl bg-civic-warningSoft border border-civic-warningLine text-xs text-civic-warning font-semibold flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-civic-warning" />
              <span>
                Pastikan semua data bertanda bintang (*) telah diisi dan dipastikan benar sebelum mengirim. Data yang sudah dikirim tidak dapat diubah.
              </span>
            </div>

            {/* Ringkasan Isian */}
            <div className="bg-canvas rounded-xl border border-line p-3.5 text-xs space-y-2 text-ink">
              <div className="grid grid-cols-3 gap-1">
                <span className="text-ink-muted">Kategori:</span>
                <span className="col-span-2 font-bold text-brand-900">{kategoriPendaftaran}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-ink-muted">Nama Mushaf:</span>
                <span className="col-span-2 font-bold text-ink">{namaMushaf}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-ink-muted">Standar Mushaf:</span>
                <span className="col-span-2 font-medium">{jenisStandarMushaf}</span>
              </div>
              <div className="grid grid-cols-3 gap-1">
                <span className="text-ink-muted">Penanggung Jawab:</span>
                <span className="col-span-2 font-medium">
                  {penanggungJawabProduk} {penanggungJawabWa ? `(${penanggungJawabWa})` : ''}
                </span>
              </div>

              <div className="pt-2 border-t border-line text-xs text-ink-muted space-y-1">
                <p className="font-bold text-ink text-xs">Berkas Digital Terlampir:</p>
                {[
                  {
                    key: 'suratPermohonan',
                    label: 'Surat Permohonan',
                    value: suratPermohonanFile?.name || storedFiles.SURAT_PERMOHONAN?.file_name || (suratPermohonanFileId ? 'Berkas tersimpan' : 'File dipilih'),
                  },
                  {
                    key: 'cover',
                    label: 'Cover Mushaf',
                    value: coverFile?.name || storedFiles.COVER?.file_name || (coverFileId ? 'Berkas tersimpan' : 'File dipilih'),
                  },
                  {
                    key: 'contohHalaman',
                    label: 'Contoh Halaman (1–3)',
                    value: contohHalamanFile?.name || storedFiles.SAMPLE_PAGE_1_5?.file_name || (contohHalamanFileId ? 'Berkas tersimpan' : 'File dipilih'),
                  },
                  ...(sudahTashihInternal && (buktiTashihInternalFile || buktiTashihInternalFileId)
                    ? [{
                        key: 'buktiTashihInternal',
                        label: 'Bukti Pentashihan Internal',
                        value: buktiTashihInternalFile?.name || storedFiles.INTERNAL_TASHIH_PROOF?.file_name || 'Berkas tersimpan',
                      }]
                    : []),
                  ...(isPerpanjangan && (suratPernyataanFile || suratPernyataanFileId)
                    ? [{
                        key: 'suratPernyataan',
                        label: 'Surat Pernyataan Perubahan',
                        value: suratPernyataanFile?.name || storedFiles.SURAT_PERNYATAAN?.file_name || 'Berkas tersimpan',
                      }]
                    : []),
                  ...(isLuarNegeri && (buktiTashihFile || buktiTashihFileId)
                    ? [{
                        key: 'buktiTashih',
                        label: 'Bukti Tanda Tashih Asal',
                        value: buktiTashihFile?.name || storedFiles.FOREIGN_TASHIH_CERTIFICATE?.file_name || 'Berkas tersimpan',
                      }]
                    : []),
                  ...((isDigital || isAudioVisual) && (apkFile || apkFileId || apkUrl)
                    ? [{
                        key: 'apk',
                        label: apkFile || (!apkUrl && apkFileId) ? 'File APK' : 'Tautan naskah',
                        value: apkFile?.name || storedFiles.APK?.file_name || apkUrl || 'Berkas tersimpan',
                        breakAll: true,
                      }]
                    : []),
                ].map((attachment) => (
                  <p key={attachment.key} className="flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-brand-700 shrink-0" />
                    <span>
                      {attachment.label}:{' '}
                      <span className={`font-medium text-ink${attachment.breakAll ? ' break-all' : ''}`}>
                        {attachment.value}
                      </span>
                    </span>
                  </p>
                ))}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-line">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSubmitting}
                onClick={() => setShowConfirmModal(false)}
                className="text-xs w-full sm:w-auto font-semibold"
              >
                Periksa Kembali
              </Button>
              <Button
                type="button"
                variant="primary"
                size="sm"
                disabled={isSubmitting}
                onClick={() => executeSubmit(true)}
                icon={<Send className="w-3.5 h-3.5" />}
                className="text-xs font-bold w-full sm:w-auto"
              >
                {isSubmitting ? 'Mengirim...' : 'Ya, Kirim Permohonan'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Dialog Bukti Pendaftaran */}
      {showReceiptDialog && createdReceipt && (
        <RegistrationReceiptDialog
          key={createdReceipt.id}
          isOpen={true}
          registration={createdReceipt}
          onClose={() => {
            setShowReceiptDialog(false);
            navigate(`/publisher/registrations/${createdReceipt.id}`);
          }}
        />
      )}
    </div>
  );
};

export default NewRegistrationPage;
