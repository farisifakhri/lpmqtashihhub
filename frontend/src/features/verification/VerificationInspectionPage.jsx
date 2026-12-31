import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { verificationApi } from '@/api/verification.api';
import { getAuthToken } from '@/api/client';
import { fetchFile } from '@/api/fetch-file';
import { handoverApi } from '@/api/handover.api';
import { fileApi } from '@/api/file.api';
import { DocumentArchive } from '@/components/common/DocumentArchive';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { WorkflowStepper } from '@/components/common/WorkflowStepper';
import { WorkflowOwnershipBanner } from '@/components/workflow/WorkflowOwnershipBanner';
import { getWorkflowViewModel } from '@/lib/workflow-view-model';
import { InspectionChecklist } from './components/InspectionChecklist';
import { ResultLetterPanel } from './components/ResultLetterPanel';
import { InspectionReferencePanels } from './components/InspectionReferencePanels';
import { InspectionDialogs } from './components/InspectionDialogs';
import { InspectionActionPanel } from './components/InspectionActionPanel';
import { MushafContentReviewTable } from './components/MushafContentReviewTable';
import { CHECKLIST_DEFINITIONS } from './checklist-definitions';
import { InspectionDocumentStudio } from './components/InspectionDocumentStudio';
import { validateHttpsUrl } from '@/features/registrations/steps/registration-validation';
import { latestManuscriptFiles } from '@/lib/manuscript-files';
import { SlaPercentBadge } from '@/components/ui/SlaPercentBadge';
import { VerificationCalculatorTab } from './components/VerificationCalculatorTab';
import { useInspection } from './hooks/useInspection';
import { getInspectionDraft, getInspectionViewModel } from './inspection-view-model';
import { PageHeader } from '@/components/ui/PageHeader';
import { SignatoryProgress } from '@/components/common/SignatoryProgress';
import { EmailDeliveryStatus } from '@/components/common/EmailDeliveryStatus';
import { ErrorState } from '@/components/ui/ErrorState';
import { ConfirmationSummaryDialog } from '@/components/common/ConfirmationSummaryDialog';
import { showToast } from '@/components/ui/toast';
import { invalidateQueueCounts } from '@/api/queue.api';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  AlertTriangle,
  Clock,
  PackageCheck,
  Save,
  Send,
  Play,
  Info,
  Printer,
  FileText,
  ChevronDown,
  ChevronUp,
  CheckSquare,
  BookOpen,
  History,
  Calculator,
} from 'lucide-react';


// Urutan langkah meja kerja untuk tombol "Lanjutkan" (issue log #10).
// Konten mushaf berstatus Kurang/Koreksi dihitung tidak sesuai, sama seperti butir checklist Tidak Sesuai.
const CONTENT_ISSUE_STATUSES = ['KURANG', 'KOREKSI'];
const contentIssues = (review) => (Array.isArray(review?.items) ? review.items : [])
  .filter((item) => CONTENT_ISSUE_STATUSES.includes(item?.status));
const contentFindingText = (item) => {
  const label = item.status === 'KURANG' ? 'dicoret / kurang' : `dikoreksi menjadi ${item.verified_value || '-'}`;
  return `Konten mushaf ${item.category}: ${item.notes || label}`;
};

const NEXT_WORKBENCH_STEP = {
  naskah: { tab: 'checklist', label: 'Checklist' },
  checklist: { tab: 'konten', label: 'Konten Mushaf' },
  konten: { tab: 'kalkulator', label: 'Kalkulator Tarif & SLA' },
  kalkulator: { tab: 'hasil', label: 'Hasil & Draf Surat' },
};

// Kebalikan langkah di atas; 'naskah' hanya ada di tampilan mobile sehingga Checklist tidak punya langkah sebelumnya.
const PREV_WORKBENCH_STEP = {
  konten: { tab: 'checklist', label: 'Checklist' },
  kalkulator: { tab: 'konten', label: 'Konten Mushaf' },
};

export const VerificationInspectionPage = () => {
  const { id } = useParams(); // assignmentId
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const fallbackRegistrationId = searchParams.get('fallback_registration_id');
  const { currentUser } = useAuth();

  const [actionLoading, setActionLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState(null);

  // Tab state for mobile/tablet responsive layout (<1024px)
  const [activeMobileTab, setActiveMobileTab] = useState('checklist'); // 'naskah' | 'checklist' | 'konten' | 'hasil' | 'arsip'
  const [activeWorkbenchTab, setActiveWorkbenchTab] = useState('checklist'); // 'checklist' | 'konten' | 'hasil' | 'arsip'
    const [contentReview, setContentReview] = useState(null);

  // Document preview selection
  const [activeDocTab, setActiveDocTab] = useState('digital'); // 'digital' | 'receipt' | 'letter'
  const [selectedFileId, setSelectedFileId] = useState(null);

  // Official letter editor/preview toggle
  const [letterTab, setLetterTab] = useState('editor'); // 'editor' | 'preview'
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [showWorkflowGuide, setShowWorkflowGuide] = useState(false);

  // Modals state
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState('');
  const [returnModalError, setReturnModalError] = useState(null);
  const [submitConfirmOpen, setSubmitConfirmOpen] = useState(false);
  const [pemarafIds, setPemarafIds] = useState([]);
  const [submitModalError, setSubmitModalError] = useState(null);
  const [pemarafAvailable, setPemarafAvailable] = useState(null);
  const [approveConfirmOpen, setApproveConfirmOpen] = useState(false);
  const [resultDocumentNo, setResultDocumentNo] = useState('');
  const [minutesDocumentNo, setMinutesDocumentNo] = useState('');
  const [approveModalError, setApproveModalError] = useState(null);
  const [billingNoticeModalOpen, setBillingNoticeModalOpen] = useState(false);
  const [pdfPreview, setPdfPreview] = useState(null);

  useEffect(() => () => {
    if (pdfPreview?.url) URL.revokeObjectURL(pdfPreview.url);
  }, [pdfPreview]);

  // Handover to Distributor State (Langkah 7 SOP)
  const [handoverModalOpen, setHandoverModalOpen] = useState(false);
  const [handoverCondition, setHandoverCondition] = useState('BAIK');
  const [handoverVolumeCount, setHandoverVolumeCount] = useState(30);
  const [handoverNotes, setHandoverNotes] = useState('');
  const [handoverModalError, setHandoverModalError] = useState(null);

  // Form State
  const [checklist, setChecklist] = useState(
    CHECKLIST_DEFINITIONS.map((def) => ({
      code: def.code,
      result: 'SESUAI',
      notes: '',
    }))
  );
  const [decision, setDecision] = useState('PASSED');
  const [notes, setNotes] = useState('');
  const [letterText, setLetterText] = useState('');
  const [billingNo, setBillingNo] = useState('');
  const [billingFileId, setBillingFileId] = useState('');
  const [billingFileName, setBillingFileName] = useState('');
  const [billingUploading, setBillingUploading] = useState(false);
  const [validationErrors, setValidationErrors] = useState({});
  const [isDirty, setIsDirty] = useState(false);
  const [hasUnsavedFee, setHasUnsavedFee] = useState(false);

  const { detail, setDetail, loading, error, setError, fetchDetail } = useInspection(id, async (data) => {
    if (data.assignment?.id && data.assignment.id !== id) {
      navigate(`/internal/verifications/${data.assignment.id}`, { replace: true });
    }

    if (data.registration?.manuscript_files?.length > 0 && !selectedFileId) {
      const [first] = [...data.registration.manuscript_files].sort((a, b) => (b.version || 1) - (a.version || 1));
      setSelectedFileId(first.id);
    }
    if (data.registration?.physical_master_intake?.volume_count) {
      setHandoverVolumeCount(data.registration.physical_master_intake.volume_count);
    }

    const draft = getInspectionDraft(data, CHECKLIST_DEFINITIONS);
    if (draft.checklist) setChecklist(draft.checklist);
    const isLegacyRevisionDraft = draft.decision === 'REVISION_REQUIRED';
    if (draft.decision) setDecision(isLegacyRevisionDraft ? 'REJECTED' : draft.decision);
    if (draft.notes) setNotes(draft.notes);
    if (draft.letterText && !isLegacyRevisionDraft) setLetterText(draft.letterText);
    if (data.latest_result_document?.content_snapshot?.billing_no) setBillingNo(data.latest_result_document.content_snapshot.billing_no);
    setBillingFileId(data.latest_result_document?.content_snapshot?.billing_file_id || '');
    if (data.latest_result_document?.content_snapshot?.mushaf_content_review) {
      setContentReview(data.latest_result_document.content_snapshot.mushaf_content_review);
    }
    if (data.latest_result_document?.document_no) setResultDocumentNo(data.latest_result_document.document_no);
    if (data.berita_acara?.document_no) setMinutesDocumentNo(data.berita_acara.document_no);
  }, fallbackRegistrationId);
  const assignmentId = detail?.assignment?.id || id;
  useEffect(() => {
    if (!detail?.registration || new URLSearchParams(location.search).get('handover') !== '1') return;
    if (detail.registration.core_distributor_id) setHandoverModalOpen(true);
    navigate(location.pathname, { replace: true });
  }, [detail, location.pathname, location.search, navigate]);
  const workflowVm = useMemo(() => {
    return detail?.registration ? getWorkflowViewModel(detail.registration, currentUser) : null;
  }, [detail, currentUser]);

  const allFiles = useMemo(() => {
    const files = detail?.registration?.manuscript_files || [];
    // Satu tab per jenis berkas, versi terbaru saja (issue log #4: v1 dan v2 tampil bersamaan).
    const list = latestManuscriptFiles(files);
    const meta = detail?.registration?.foreign_metadata || {};
    // Nama asli kiriman penerbit; nama generik hanya bila tidak tercatat.
    const nameOf = (id, fallback) => detail?.registration?.uploaded_files?.[id]?.file_name || fallback;
    const knownFileIds = new Set(files.map((f) => f.file_id || f.id));

    if (meta.surat_permohonan_file_id && !knownFileIds.has(meta.surat_permohonan_file_id)) {
      list.unshift({
        id: meta.surat_permohonan_file_id,
        file_id: meta.surat_permohonan_file_id,
        type: 'SURAT_PERMOHONAN',
        file_name: nameOf(meta.surat_permohonan_file_id, 'Surat-Permohonan-Tashih.pdf'),
        version: 1,
      });
      knownFileIds.add(meta.surat_permohonan_file_id);
    }
    // Sampul & contoh halaman yang dikirim penerbit tetap tampil walau baris manuscript_files-nya tidak ada.
    const hasType = (...types) => list.some((f) => types.includes(f.type || f.file_type));
    if (meta.cover_file_id && !knownFileIds.has(meta.cover_file_id) && !hasType('COVER')) {
      list.push({ id: meta.cover_file_id, file_id: meta.cover_file_id, type: 'COVER', file_name: nameOf(meta.cover_file_id, 'Sampul-Cover'), version: 1 });
      knownFileIds.add(meta.cover_file_id);
    }
    if (meta.contoh_halaman_file_id && !knownFileIds.has(meta.contoh_halaman_file_id) && !hasType('SAMPLE_PAGE_1_5', 'SAMPLE_PAGE')) {
      list.push({ id: meta.contoh_halaman_file_id, file_id: meta.contoh_halaman_file_id, type: 'SAMPLE_PAGE_1_5', file_name: nameOf(meta.contoh_halaman_file_id, 'Contoh-Halaman-1-3.pdf'), version: 1 });
      knownFileIds.add(meta.contoh_halaman_file_id);
    }
    if (meta.bukti_tashih_file_id && !knownFileIds.has(meta.bukti_tashih_file_id)) {
      list.push({
        id: meta.bukti_tashih_file_id,
        file_id: meta.bukti_tashih_file_id,
        type: 'FOREIGN_TASHIH_CERTIFICATE',
        file_name: nameOf(meta.bukti_tashih_file_id, 'Bukti-Tashih-Asal.pdf'),
        version: 1,
      });
      knownFileIds.add(meta.bukti_tashih_file_id);
    }
    if (meta.surat_pernyataan_perubahan_file_id && !knownFileIds.has(meta.surat_pernyataan_perubahan_file_id)) {
      list.push({
        id: meta.surat_pernyataan_perubahan_file_id,
        file_id: meta.surat_pernyataan_perubahan_file_id,
        type: 'SURAT_PERNYATAAN',
        file_name: nameOf(meta.surat_pernyataan_perubahan_file_id, 'Surat-Pernyataan.pdf'),
        version: 1,
      });
      knownFileIds.add(meta.surat_pernyataan_perubahan_file_id);
    }
    // Tautan naskah digital/audio dari penerbit ikut menjadi tab pratinjau; selain HTTPS tidak dibuka.
    const link = (detail?.registration?.apk_url || meta.apk_url || '').trim();
    if (link && !validateHttpsUrl(link)) {
      list.push({ id: 'tautan-naskah', type: 'LINK', file_name: link, file_url: link });
    }
    return list;
  }, [detail?.registration]);

  // Sinkronisasi canonical assignment URL jika masuk menggunakan registration_id
  useEffect(() => {
    if (detail?.assignment?.id && id !== detail.assignment.id) {
      navigate(`/internal/verifications/${detail.assignment.id}`, { replace: true });
    }
  }, [detail, id, navigate]);

  // Set default letter text if blank
  useEffect(() => {
    if (!letterText && detail?.registration) {
      loadOfficialTemplate(decision);
    }
  }, [detail, decision]);

  const loadOfficialTemplate = (dec, currentChecklist = checklist, currentContent = contentReview) => {
    if (!detail?.registration) return;
    const reg = detail.registration;
    const regNo = reg.registration_no || 'NOMOR_REGISTRASI';
    const publisher = reg.publisher?.legal_name || 'PENERBIT';
    const title = reg.title || 'NASKAH MUSHAF';
    const findings = [
      ...currentChecklist
        .filter((item) => item.result === 'TIDAK_SESUAI')
        .map((item) => {
          const def = CHECKLIST_DEFINITIONS.find((d) => d.code === item.code);
          const cleanTitle = def?.title ? def.title.replace(/^\d+\.\s*/, '') : item.code;
          return cleanTitle + ': ' + (item.notes || 'tidak sesuai');
        }),
      ...contentIssues(currentContent).map(contentFindingText),
    ].map((text, index) => (index + 1) + '. ' + text).join('\n');

    if (dec === 'PASSED') {
      setLetterText(
        'Sehubungan dengan permohonan tanda tashih naskah ' + title + ' dari ' + publisher + ' dengan nomor registrasi ' + regNo + ', kami sampaikan bahwa naskah tersebut dinyatakan lolos verifikasi administrasi dan pemeriksaan awal master fisik oleh LPMQ.\n\nSelanjutnya, penerbit dimohon menyelesaikan pembayaran PNBP pelayanan Surat Tanda Tashih menggunakan kode billing yang tercantum pada surat ini. Bukti pembayaran perlu diunggah pada portal layanan untuk diperiksa satu kali oleh petugas.\n\nProses pentashihan naskah dilanjutkan setelah pembayaran PNBP diterima oleh LPMQ.'
      );
    } else {
      setLetterText(
        'Sehubungan dengan permohonan tanda tashih naskah ' + title + ' dari ' + publisher + ' dengan nomor registrasi ' + regNo + ', kami sampaikan bahwa permohonan tersebut ditolak berdasarkan hasil verifikasi awal.\n\nButir yang tidak sesuai:\n' +
        (findings || '1. Cantumkan rincian butir yang tidak sesuai berdasarkan checklist pemeriksaan.') +
        '\n\nPermohonan ini tidak dilanjutkan. Penerbit dapat mengajukan permohonan baru melalui portal layanan LPMQ.'
      );
    }
  };

  const handleStartVerification = async () => {
    setActionLoading(true);
    setError(null);
    try {
      await verificationApi.startVerification(assignmentId);
      invalidateQueueCounts();
      await fetchDetail();
      setSuccessMessage('Pemeriksaan berhasil dimulai. Lembar kerja verifikasi kini aktif.');
    } catch (err) {
      setError(err.message || 'Gagal memulai pemeriksaan.');
    } finally {
      setActionLoading(false);
    }
  };

  // Keputusan mengikuti temuan: ada butir checklist Tidak Sesuai atau konten mushaf Kurang/Koreksi -> Ditolak.
  const syncDecision = (nextChecklist, nextContent, notesChanged = false) => {
    const issues = contentIssues(nextContent);
    const hasTidakSesuai = nextChecklist.some((item) => item.result === 'TIDAK_SESUAI') || issues.length > 0;
    const targetDecision = hasTidakSesuai ? 'REJECTED' : 'PASSED';
    if (targetDecision === decision && !(hasTidakSesuai && notesChanged)) return;
    setDecision(targetDecision);
    loadOfficialTemplate(targetDecision, nextChecklist, nextContent);

    if (hasTidakSesuai && (!notes || (typeof notes === 'string' && notes.startsWith('Terdapat ketidaksesuaian')))) {
      const autoNotes = [
        ...nextChecklist
          .filter((i) => i.result === 'TIDAK_SESUAI')
          .map((i) => {
            const def = CHECKLIST_DEFINITIONS.find((d) => d.code === i.code);
            const cleanTitle = def?.title ? def.title.replace(/^\d+\.\s*/, '') : i.code;
            return cleanTitle + ': ' + (i.notes || 'Tidak sesuai');
          }),
        ...issues.map(contentFindingText),
      ].join('; ');
      if (autoNotes) {
        setNotes('Terdapat ketidaksesuaian naskah: ' + autoNotes);
      }
    } else if (!hasTidakSesuai && typeof notes === 'string' && notes.startsWith('Terdapat ketidaksesuaian')) {
      setNotes('');
    }
  };

  const handleContentReviewChange = (data) => {
    setIsDirty(true);
    setContentReview(data);
    const prevNotes = new Map(contentIssues(contentReview).map((item) => [item.id, item.notes]));
    const notesChanged = contentIssues(data).some((item) => prevNotes.has(item.id) && prevNotes.get(item.id) !== item.notes);
    syncDecision(checklist, data, notesChanged);
  };

  const handleChecklistChange = (code, field, value) => {
    setIsDirty(true);

    const nextChecklist = checklist.map((item) =>
      item.code === code ? { ...item, [field]: value } : item
    );
    setChecklist(nextChecklist);

    syncDecision(nextChecklist, contentReview, field === 'notes');

    setValidationErrors((prev) => {
      const copy = { ...prev };
      delete copy[code + '_' + field];
      if (field === 'result' && value !== 'TIDAK_SESUAI') {
        delete copy[code + '_notes'];
      }
      return copy;
    });
  };

  const validateForm = (isSubmit = false) => {
    const errors = {};

    checklist.forEach((item) => {
      if (item.result === 'TIDAK_SESUAI' && (!item.notes || !item.notes.trim())) {
        errors[`${item.code}_notes`] = 'Catatan wajib diisi untuk butir yang tidak sesuai.';
      }
      if (item.notes?.trim().length > 1000) errors[`${item.code}_notes`] = 'Catatan maksimal 1000 karakter.';
    });

    if (notes.trim().length > 2000) errors.notes = 'Catatan kesimpulan maksimal 2000 karakter.';
    if (letterText.trim().length > 10000) errors.letter_text = 'Teks draf surat maksimal 10000 karakter.';
    if (isSubmit && decision === 'PASSED' && billingNo.trim().length < 3) errors.billing_no = 'Kode billing PNBP wajib diisi sebelum surat lolos diajukan.';
    if (isSubmit && decision === 'PASSED' && hasUnsavedFee) errors.billing_no = 'Kalkulator Tarif berisi perubahan yang belum disimpan. Simpan kalkulasi dulu agar nominal billing SIMPONI sesuai.';
    if (isSubmit && decision === 'PASSED' && !billingFileId) errors.billing_file_id = 'Unggah dokumen billing PNBP dalam format PDF sebelum surat diajukan.';

    const issues = contentIssues(contentReview);
    if (issues.some((item) => !item.notes?.trim())) {
      errors.content_notes = 'Catatan wajib diisi untuk konten mushaf yang Kurang atau Koreksi.';
    }
    const hasTidakSesuai = checklist.some((i) => i.result === 'TIDAK_SESUAI') || issues.length > 0;
    if (decision === 'PASSED') {
      if (hasTidakSesuai) {
        errors.decision =
          'Keputusan Lolos Verifikasi memerlukan seluruh butir checklist dan konten mushaf Sesuai.';
      }
    } else if (decision === 'REJECTED') {
      if (!hasTidakSesuai) {
        errors.decision =
          'Keputusan penolakan memerlukan minimal 1 butir checklist atau konten mushaf yang tidak sesuai.';
      }
      if (!notes || !notes.trim()) {
        errors.notes = 'Alasan penolakan wajib diisi secara menyeluruh.';
      }
    }

    if (isSubmit) {
      if (!letterText || letterText.trim().length < 20) {
        errors.letter_text = 'Teks draf surat hasil verifikasi minimal 20 karakter.';
      }
    }

    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSaveDraft = async () => {
    if (!validateForm(false)) {
      setError('Formulir pemeriksaan belum valid. Silakan lengkapi catatan untuk butir checklist atau konten mushaf yang tidak sesuai.');
      showToast('Catatan wajib diisi untuk butir checklist atau konten mushaf yang tidak sesuai.', 'warning');
      return;
    }
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const payload = {
        checklist,
        decision,
        notes: notes.trim() || undefined,
        letter_text: letterText.trim() || undefined,
        billing_no: decision === 'PASSED' ? billingNo.trim() || undefined : undefined,
        billing_file_id: decision === 'PASSED' ? billingFileId || undefined : undefined,
        mushaf_content_review: contentReview || undefined,
      };
      await verificationApi.saveDraft(assignmentId, payload);
      setIsDirty(false);
      setSuccessMessage('Draf checklist dan surat berhasil disimpan.');
      await fetchDetail();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan draf.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleOpenSubmitConfirm = () => {
    if (!validateForm(true)) {
      if (decision === 'PASSED' && (!billingNo || billingNo.trim().length < 3 || !billingFileId)) {
        showToast('Draf Lolos Verifikasi belum dapat diajukan: Harap lengkapi Kode Billing PNBP dan Dokumen PDF Billing.', 'warning');
        setError('Draf Lolos Verifikasi belum dapat diajukan: Kode billing PNBP dan dokumen PDF billing wajib dilengkapi terlebih dahulu.');
        setBillingNoticeModalOpen(true);
        return;
      }

      setError('Formulir pemeriksaan belum lengkap. Silakan periksa kembali isian checklist dan draf surat hasil.');
      showToast('Formulir pemeriksaan belum lengkap. Silakan periksa kembali isian Anda.', 'warning');
      return;
    }
    setSubmitConfirmOpen(true);
  };

  const handleConfirmSubmitToHead = async () => {
    setActionLoading(true);
    setError(null);
    setSubmitModalError(null);
    setSuccessMessage(null);
    try {
      const payload = {
        checklist,
        decision,
        notes: notes.trim() || undefined,
        letter_text: letterText.trim(),
        billing_no: decision === 'PASSED' ? billingNo.trim() : undefined,
        billing_file_id: decision === 'PASSED' ? billingFileId || undefined : undefined,
        mushaf_content_review: contentReview || undefined,
        pemaraf_ids: pemarafAvailable && pemarafIds.length ? pemarafIds : undefined,
      };
      await verificationApi.submitDraft(assignmentId, payload);
      setPemarafIds([]);
      invalidateQueueCounts();
      setSubmitConfirmOpen(false);
      setIsDirty(false);
      setSuccessMessage(decision === 'PASSED'
        ? 'Surat hasil telah ditandatangani internal oleh Verifikator dan diajukan bersama kode billing kepada Kepala LPMQ.'
        : 'Draf surat penolakan telah ditandatangani internal oleh Verifikator dan diajukan kepada Kepala LPMQ.');
      await fetchDetail();
    } catch (err) {
      // Tampilkan di dalam dialog: error halaman tertutup dialog sehingga tombol terlihat tidak bereaksi.
      setSubmitModalError(err.message || 'Gagal mengajukan draf hasil verifikasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleConfirmApprove = async () => {
    const targetDoc = latestResultDoc || detail?.latest_result_document;
    const targetBaDoc = beritaAcaraDoc || detail?.berita_acara;
    if (!targetDoc?.id) return;

    const resNo = resultDocumentNo.trim();
    const minNo = minutesDocumentNo.trim();

    if (resNo && resNo.length > 191) {
      setApproveModalError('Nomor dokumen tidak boleh melebihi 191 karakter.');
      return;
    }
    if (minNo && minNo.length > 191) {
      setApproveModalError('Nomor dokumen tidak boleh melebihi 191 karakter.');
      return;
    }

    setActionLoading(true);
    setApproveModalError(null);
    setError(null);
    setSuccessMessage(null);
    try {
      const docNumbers = {};
      if (resNo) docNumbers[targetDoc.document_type] = resNo;
      if (targetBaDoc && minNo) docNumbers.BERITA_ACARA_VERIFIKASI = minNo;

      const approved = await verificationApi.approveDocument(targetDoc.id, {
        ...(Object.keys(docNumbers).length > 0 ? { document_numbers: docNumbers } : { auto_number: true, auto_generate: true }),
      });
      invalidateQueueCounts();
      setApproveConfirmOpen(false);
      // Seluruh Pemaraf yang ditunjuk wajib memaraf; baru setelah paraf terakhir surat diteruskan ke Kepala LPMQ.
      setSuccessMessage(isPemaraf
        ? (approved?.data?.paraf_complete
          ? 'Paraf dibubuhkan. Paraf seluruh Pemaraf lengkap; surat hasil verifikasi diteruskan ke Kepala LPMQ untuk disahkan.'
          : 'Paraf dibubuhkan. Menunggu paraf Pemaraf lainnya sebelum surat diteruskan ke Kepala LPMQ.')
        : 'Surat hasil dan Berita Acara telah disahkan. Nomor resmi dan kode billing diterbitkan otomatis pada dokumen.');
      await fetchDetail();
    } catch (err) {
      setApproveModalError(err.message || 'Gagal menyetujui surat hasil verifikasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReturnDocument = async (e) => {
    e?.preventDefault();
    if (!latestResultDoc?.id) return;
    if (returnReason.trim().length < 5 || returnReason.trim().length > 1000) {
      setReturnModalError('Alasan pengembalian draf minimal 5 karakter.');
      return;
    }
    setActionLoading(true);
    setReturnModalError(null);
    setError(null);
    setSuccessMessage(null);
    try {
      await verificationApi.returnDocument(latestResultDoc.id, { reason: returnReason.trim() });
      invalidateQueueCounts();
      setSuccessMessage('Draf surat hasil verifikasi berhasil dikembalikan ke verifikator dengan catatan perbaikan.');
      setReturnModalOpen(false);
      setReturnReason('');
      await fetchDetail();
    } catch (err) {
      setReturnModalError(err.message || 'Gagal mengembalikan draf hasil verifikasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const [signConfirmDocId, setSignConfirmDocId] = useState(null);

  const handleSignDocument = (docId) => {
    if (!docId) return;
    setSignConfirmDocId(docId);
  };

  const confirmSignDocument = async () => {
    if (!signConfirmDocId) return;
    const docId = signConfirmDocId;
    setSignConfirmDocId(null);
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await verificationApi.signDocument(docId);
      invalidateQueueCounts();
      setSuccessMessage('Persetujuan internal berhasil dicatat.');
      await fetchDetail();
    } catch (err) {
      setError(err.message || 'Gagal menandatangani dokumen.');
    } finally {
      setActionLoading(false);
    }
  };

  const getDocumentPdfUrl = async docId => {
    const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || '/api/v1';
    const response = await fetchFile(`${base}/verification-documents/${docId}/pdf`, {
      headers: { Authorization: `Bearer ${getAuthToken()}` },
    });
    if (!response.ok) {
      let msg = 'PDF dokumen belum dapat dibuka.';
      try {
        const errData = await response.json();
        if (errData?.message) msg = errData.message;
      } catch (_) {}
      throw new Error(msg);
    }
    return URL.createObjectURL(await response.blob());
  };

  const handleBillingFile = async event => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (file.type !== 'application/pdf' || file.size > 10 * 1024 * 1024 || file.size === 0) {
      setValidationErrors(previous => ({ ...previous, billing_file_id: 'Pilih PDF billing PNBP berisi data, maksimal 10 MB.' }));
      return;
    }
    setBillingUploading(true);
    setValidationErrors(previous => ({ ...previous, billing_file_id: undefined }));
    try {
      const uploaded = await fileApi.upload(file);
      setBillingFileId(uploaded.id);
      setBillingFileName(file.name);
      setIsDirty(true);
    } catch (reason) {
      setValidationErrors(previous => ({ ...previous, billing_file_id: reason.message || 'Dokumen billing belum berhasil diunggah.' }));
    } finally {
      setBillingUploading(false);
    }
  };

  const showDocumentPdf = async (docId, title) => {
    try {
      const url = await getDocumentPdfUrl(docId);
      setPdfPreview({ url, title });
    } catch (reason) { setError(reason.message); }
  };

  const handleRetryEmail = async (docId) => {
    if (!docId) return;
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await verificationApi.retryEmail(docId);
      setSuccessMessage('Email hasil verifikasi berhasil dikirim ulang kepada penerbit.');
      await fetchDetail();
    } catch (err) {
      setError(err.message || 'Gagal mengirim ulang email.');
    } finally {
      setActionLoading(false);
    }
  };

  const [sendConfirmModalOpen, setSendConfirmModalOpen] = useState(false);

  const handleSendDocument = () => {
    if (!latestResultDoc?.id) return;
    setSendConfirmModalOpen(true);
  };

  const confirmSendDocument = async () => {
    if (!latestResultDoc?.id) return;
    setSendConfirmModalOpen(false);
    setActionLoading(true);
    setError(null);
    setSuccessMessage(null);
    try {
      await verificationApi.sendDocument(latestResultDoc.id, { channel: 'IN_APP' });
      invalidateQueueCounts();
      setSuccessMessage('Surat hasil verifikasi telah berhasil dikirimkan kepada penerbit dan tagihan pembayaran PNBP aktif terbit.');
      await fetchDetail();
    } catch (err) {
      setError(err.message || 'Gagal mengirimkan surat hasil verifikasi.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCreateHandover = async (e) => {
    e?.preventDefault();
    if (!detail?.registration?.id) return;
    if (!detail.registration.core_distributor_id) {
      setHandoverModalError('Distributor tim inti belum ditetapkan. Hubungi administrator.');
      return;
    }

    setActionLoading(true);
    setHandoverModalError(null);
    try {
      const payload = {
        condition: handoverCondition.trim() || 'BAIK',
        volume_count: Number(handoverVolumeCount) || 30,
        notes: handoverNotes.trim() || undefined,
      };

      await handoverApi.createHandover(detail.registration.id, payload);
      invalidateQueueCounts();
      setSuccessMessage(
        'Master fisik mushaf berhasil diserahkan kepada Distributor. Nomor BAST telah terbit dan status naskah berpindah ke "Menunggu Distributor".'
      );
      setHandoverModalOpen(false);
      setHandoverNotes('');
      await fetchDetail();
    } catch (err) {
      setHandoverModalError(err.message || 'Gagal menyerahkan master fisik ke distributor.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleCopyReceipt = (val) => {
    if (!val) return;
    navigator.clipboard?.writeText(val);
    setCopiedReceipt(true);
    setTimeout(() => setCopiedReceipt(false), 2000);
  };

  const formatDateOnly = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    return new Date(dateString).toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto py-16 text-center space-y-3">
        <div className="w-9 h-9 border-3 border-brand-700 border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs font-semibold text-ink">Memuat berkas dan lembar kerja pemeriksaan...</p>
      </div>
    );
  }

  if (error && !detail) {
    const assignmentNotFound = error?.status === 404;
    return (
      <div className="max-w-3xl mx-auto py-12">
        <ErrorState
          title={assignmentNotFound ? 'Penugasan Tidak Lagi Tersedia' : 'Gagal Membuka Pemeriksaan'}
          message={assignmentNotFound
            ? 'Penugasan ini mungkin sudah berubah atau dicabut. Buka antrean verifikasi untuk memilih penugasan terbaru.'
            : error.message || error}
          savedStatus={assignmentNotFound ? null : undefined}
          onRetry={assignmentNotFound ? undefined : fetchDetail}
        />
        {assignmentNotFound && (
          <div className="mt-3 flex justify-end">
            <Button variant="primary" size="sm" onClick={() => navigate('/internal/verifications')}>
              Kembali ke Antrean Verifikasi
            </Button>
          </div>
        )}
      </div>
    );
  }

  const {
    assignment, registration, publisher, physicalMaster, notaDinas,
    latestResultDoc, beritaAcaraDoc, isLatestDocSigned, isBaSigned, isAllFullySigned,
    latestSignatory, canUserSignLatest, baSignatories, baMySignatory, priorBaPending, signatureChain,
    canUserSignBa, isEmailFailed, isRevoked, isAssigned, isInProgress,
    isCompletedOrSubmitted, userRoles, isHead, isVerifier, isAdmin,
    isPemaraf, canPemarafSign, alreadyParafed, parafInfo, parafSatisfied,
    isAssignedVerifier, canVerifierWork, isReadOnly, canHeadApprove, canHeadReturn, approvalReady, isSent,
    parafStatus, canVerifierSend, latestPayment, latestHandover, isPaymentVerified, canVerifierHandover,
    isWaitingDistributor, isHandoverReceived, selectedFileObj, sesuaiCount, tidakSesuaiCount,
    tidakBerlakuCount,
  } = getInspectionViewModel(detail, currentUser, selectedFileId, checklist);

  const activeFile = allFiles.find((f) => f.id === selectedFileId || f.file_id === selectedFileId) || selectedFileObj || allFiles[0];

  const getFileLabel = (f) => {
    if (!f) return 'Berkas';
    const type = f.type || f.file_type;
    if (type === 'LINK') return 'Tautan Naskah';
    if (type === 'COVER') return 'Sampul / Cover';
    if (type === 'SURAT_PERMOHONAN' || f.file_id === registration.foreign_metadata?.surat_permohonan_file_id) return 'Surat Permohonan';
    if (type === 'SAMPLE_PAGE_1_5' || type === 'SAMPLE_PAGE') return 'Sampel Hal 1-3';
    if (type === 'FOREIGN_TASHIH_CERTIFICATE') return 'Bukti Tashih';
    if (type === 'INTERNAL_TASHIH_PROOF') return 'Bukti Tashih Internal';
    if (type === 'SURAT_PERNYATAAN') return 'Surat Pernyataan';
    if (type === 'DUMMY') return 'Dumi Cetak';
    if (type === 'MASTER_COMPLETED') return 'Master Lengkap';
    return f.file_name || 'PDF Berkas';
  };

  const openWorkbenchTab = (tab, focusId) => {
    setActiveWorkbenchTab(tab);
    setActiveMobileTab(tab);
    // Tunggu tab tampil dulu sebelum menggulir/memfokus elemen di dalamnya.
    setTimeout(() => {
      const target = (focusId && document.getElementById(focusId)) || document.getElementById('inspection-workbench');
      target?.scrollIntoView?.({ behavior: 'smooth', block: focusId ? 'center' : 'start' });
      if (focusId) target?.focus?.();
    }, 50);
  };

  // Tombol banner "Lengkapi pemeriksaan" menunjuk halaman ini sendiri; arahkan ke prasyarat pengajuan
  // pertama yang belum terpenuhi (urutan sama dengan validateForm), atau buka konfirmasi bila semua lengkap.
  const goToPendingWork = () => {
    if (checklist.some((item) => item.result === 'TIDAK_SESUAI' && !item.notes?.trim())) return openWorkbenchTab('checklist');
    if (contentIssues(contentReview).some((item) => !item.notes?.trim())) return openWorkbenchTab('konten');
    if (decision === 'PASSED' && (billingNo || '').trim().length < 3) return openWorkbenchTab('hasil', 'verification-billing-no');
    if (decision === 'PASSED' && !billingFileId) return openWorkbenchTab('hasil', 'verification-billing-file');
    if ((decision === 'REJECTED' && !notes?.trim()) || (letterText || '').trim().length < 20) return openWorkbenchTab('hasil');
    return handleOpenSubmitConfirm();
  };

  const bannerDirectAction = (() => {
    if (workflowVm?.operationalState === 'READY_FOR_PHYSICAL_HANDOVER') return () => setHandoverModalOpen(true);
    if (isAssigned && isAssignedVerifier) return handleStartVerification;
    if (canVerifierWork) return goToPendingWork;
    return undefined;
  })();

  const renderNextStepButton = (from) => {
    const next = NEXT_WORKBENCH_STEP[from];
    const prev = PREV_WORKBENCH_STEP[from];
    const goTo = (tab) => {
      setActiveWorkbenchTab(tab);
      setActiveMobileTab(tab);
      document.getElementById('inspection-workbench')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    return (
      <div className="flex justify-end gap-2 pt-2">
        {prev && (
          <Button variant="outline" className="text-xs" onClick={() => goTo(prev.tab)}>
            <ArrowLeft className="w-4 h-4 mr-1.5" />
            Kembali ke {prev.label}
          </Button>
        )}
        <Button
          variant="primary"
          className="text-xs"
          onClick={() => goTo(next.tab)}
        >
          Lanjutkan ke {next.label}
          <ArrowRight className="w-4 h-4 ml-1.5" />
        </Button>
      </div>
    );
  };

  
  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-24">
      {/* Top Header & Breadcrumb */}
      <PageHeader
        title={registration.title || "Mushaf Al-Qur'an Standar Kemenag"}
        subtitle={`Nomor Registrasi: ${registration.registration_no || 'REG-PENDING'} · Pemohon: ${publisher.legal_name || '-'}`}
        breadcrumbs={[
          { label: 'Antrean Verifikasi', href: '/internal/verifications' },
          { label: 'Pemeriksaan Naskah' },
        ]}
        actions={
          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-bold text-ink bg-surface-subtle border border-line-strong px-2.5 py-1 rounded-md">
              {registration.registration_no}
            </span>
            <StatusBadge status={registration.status} />
            {isHead && (
              <span className="px-2.5 py-1 rounded-md bg-civic-warningSoft text-civic-warning border border-civic-warningLine text-xs font-bold">
                Otoritas Kepala LPMQ
              </span>
            )}
          </div>
        }
      />

      <section className="rounded-xl border border-line bg-white p-4 space-y-3 text-sm shadow-2xs" aria-label="Alur penugasan dan dokumen verifikasi">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-bold text-ink text-sm flex items-center gap-1.5 mr-1">
              <FileText className="w-4 h-4 text-brand-800" />
              Dokumen Verifikasi Resmi
            </h2>
            <div className="flex flex-wrap items-center gap-1.5">
              {[[notaDinas, 'Disposisi'], [latestResultDoc, 'Surat hasil'], [beritaAcaraDoc, 'Berita acara']].filter(([doc]) => doc?.id).map(([doc, title]) => (
                <Button key={doc.id} variant="outline" size="sm" className="text-xs" onClick={() => showDocumentPdf(doc.id, title)}>
                  <Printer className="w-3.5 h-3.5 mr-1 text-brand-700" />
                  Lihat / Cetak PDF {title}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowWorkflowGuide(!showWorkflowGuide)}
              className="text-xs font-semibold text-brand-800 hover:text-brand-900 inline-flex items-center gap-1 cursor-pointer px-2.5 py-1.5 rounded-lg border border-brand-200 bg-brand-50/50 hover:bg-brand-50 transition-colors"
            >
              {showWorkflowGuide ? (
                <>Sembunyikan Panduan SOP <ChevronUp className="w-3.5 h-3.5" /></>
              ) : (
                <>Petunjuk Alur SOP Verifikasi <ChevronDown className="w-3.5 h-3.5" /></>
              )}
            </button>
          </div>
        </div>

        <div className={showWorkflowGuide ? 'pt-3 border-t border-line space-y-3 animate-fadeIn' : 'hidden'}>
          <p className="text-xs text-ink-muted">Ikuti urutan ini dari disposisi sampai surat hasil dikirim ke penerbit:</p>
          <ol className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4 text-xs">
            {[
              ['1', 'Penerimaan & penugasan', `Master fisik ${physicalMaster.receipt_no ? `diterima (${physicalMaster.receipt_no})` : 'menunggu tanda terima'}; Disposisi ${notaDinas.document_no || 'belum terbit'}.`],
              ['2', 'Periksa PDF Disposisi', 'Cocokkan nomor, naskah, nama verifikator, dan batas tugas pada PDF.'],
              ['3', 'Periksa naskah', 'Mulai pemeriksaan, isi empat butir checklist, dan catat setiap ketidaksesuaian.'],
              ['4', 'Susun & ajukan surat', 'Pilih hasil, tinjau pratinjau surat, lalu ajukan draf untuk persetujuan Kepala LPMQ.'],
            ].map(([number, title, description]) => (
              <li key={number} className="rounded-lg border border-line bg-canvas p-3 flex gap-2.5">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-800 text-white font-bold">{number}</span>
                <div><strong className="block text-ink">{title}</strong><p className="mt-1 text-ink-muted leading-relaxed">{description}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {pdfPreview && (
        <div role="dialog" aria-modal="true" aria-label={`PDF ${pdfPreview.title}`} className="fixed inset-0 z-50 bg-ink/70 p-3 sm:p-6 flex items-center justify-center">
          <div className="w-full max-w-5xl h-[92vh] rounded-xl bg-white shadow-xl flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-3">
              <div>
                <h2 className="text-sm font-bold text-ink">PDF {pdfPreview.title}</h2>
                <p className="text-xs text-ink-muted">Gunakan ikon cetak pada toolbar PDF untuk mencetak dokumen ini.</p>
              </div>
              <div className="flex items-center gap-2">
                <a href={pdfPreview.url} download={`${pdfPreview.title.replace(/\s+/g, '-')}.pdf`} className="rounded-lg border border-line px-3 py-1.5 text-xs font-semibold text-ink hover:bg-canvas">Unduh PDF</a>
                <Button variant="outline" className="text-xs" onClick={() => setPdfPreview(null)}>Tutup</Button>
              </div>
            </div>
            <iframe title={`Penampil PDF ${pdfPreview.title}`} src={pdfPreview.url} className="flex-1 w-full border-0" />
          </div>
        </div>
      )}

      {/* Global Alerts */}
      {successMessage && (
        <div className="p-3.5 bg-brand-50 border border-brand-100 rounded-xl flex items-center justify-between text-brand-900 text-xs shadow-2xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />
            <span className="font-semibold">{successMessage}</span>
          </div>
          <button
            onClick={() => setSuccessMessage(null)}
            className="text-xs text-brand-800 hover:underline font-bold px-2 py-0.5"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Revocation Banner if REVOKED */}
      {isRevoked && (
        <div className="p-4 rounded-xl border border-civic-dangerLine bg-civic-dangerSoft text-civic-danger flex items-start gap-3 shadow-2xs">
          <AlertTriangle className="w-5 h-5 text-civic-danger shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h4 className="font-bold text-civic-danger text-sm">
              Penugasan Verifikasi Ini Telah Dicabut (REVOKED)
            </h4>
            <p className="leading-relaxed">
              Penugasan ini dicabut oleh {assignment.revoked_by?.name || 'Kepala LPMQ'} pada {assignment.revoked_at ? new Date(assignment.revoked_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}. Lembar pemeriksaan berstatus hanya-baca (read-only).
            </p>
            {assignment.revocation_reason && (
              <p className="p-2 bg-white rounded border border-civic-dangerLine font-medium">
                Alasan pencabutan: &ldquo;{assignment.revocation_reason}&rdquo;
              </p>
            )}
          </div>
        </div>
      )}

      {/* SLA & Start Banner if ASSIGNED */}
      {/* Hanya verifikator penugasan yang boleh memulai; peran lain cukup melihat berkas. */}
      {isAssigned && isAssignedVerifier && (
        <div className="p-5 rounded-xl border border-brand-800 bg-brand-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
          <div className="space-y-1">
            <h4 className="text-sm font-bold text-civicGold-100 flex items-center gap-2">
              <Info className="w-4 h-4 text-civicGold-700" />
              Pemeriksaan Belum Dimulai
            </h4>
            <p className="text-xs text-brand-100/80 max-w-xl leading-relaxed">
              Sesuai SOP, Anda harus memulai penelaahan secara resmi sebelum mengisi checklist dan menyusun draf hasil verifikasi.
            </p>
          </div>
          <Button
            variant="gold"
            onClick={handleStartVerification}
            disabled={actionLoading}
            className="text-xs px-5 py-2 font-bold inline-flex items-center gap-2 shadow-xs shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            {actionLoading ? 'Memulai...' : 'Mulai Pemeriksaan Sekarang'}
          </Button>
        </div>
      )}

      {/* Workflow Ownership Banner */}
      {workflowVm && (
        <WorkflowOwnershipBanner viewModel={workflowVm} onDirectAction={bannerDirectAction} />
      )}

      {/* Workflow Stepper */}
      <WorkflowStepper
        currentStatus={registration.status}
        assignmentStatus={assignment?.status}
      />

      {/* Return reason alert banner if returned by Kepala */}
      {assignment.status === 'IN_PROGRESS' && assignment.return_reason && (
        <div className="p-4 rounded-xl border border-civic-dangerLine bg-civic-dangerSoft/70 text-civic-danger flex items-start gap-3 shadow-2xs">
          <AlertTriangle className="w-5 h-5 text-civic-danger shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h4 className="font-bold text-civic-danger">
              Draf Dikembalikan oleh Kepala LPMQ
            </h4>
            <p className="text-civic-danger leading-relaxed">
              <strong>Catatan Perbaikan:</strong> &ldquo;{assignment.return_reason}&rdquo;
            </p>
            <p className="text-civic-danger text-xs">
              Silakan periksa kembali berkas/checklist yang perlu disesuaikan, lalu ajukan draf perbaikan.
            </p>
          </div>
        </div>
      )}

      {/* Info banner if WAITING_APPROVAL */}
      {assignment.status === 'WAITING_APPROVAL' && !canHeadApprove && (
        <div className="p-4 rounded-xl border border-civic-warningLine bg-civic-warningSoft/70 text-civic-warning flex items-start gap-3 shadow-2xs">
          <Clock className="w-5 h-5 text-civic-warning shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h4 className="font-bold text-civic-warning">
              Draf Sedang Diperiksa Kepala LPMQ
            </h4>
            <p className="text-civic-warning leading-relaxed">
              Draf hasil telaah dan Berita Acara telah diajukan. Tidak ada tindakan yang diperlukan dari Verifikator saat ini.
            </p>
          </div>
        </div>
      )}

      {/* Info banner if READY_TO_SEND */}
      {assignment.status === 'READY_TO_SEND' && (
        <div className="p-4 rounded-xl border border-brand-100 bg-brand-50 text-brand-900 flex items-start gap-3 shadow-2xs">
          <CheckCircle2 className="w-5 h-5 text-brand-700 shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <h4 className="font-bold text-brand-900">
              Dokumen Telah Lengkap Ditandatangani
            </h4>
            <p className="text-brand-800 leading-relaxed">
              Surat Pemberitahuan dan Berita Acara telah dikonfirmasi secara internal. Verifikator dapat mengirimkan surat hasil verifikasi ke penerbit.
            </p>
          </div>
        </div>
      )}

      {/* SOP Step 7: Serah Terima Master Fisik Panel */}
      {canVerifierHandover && (
        <div className="p-5 bg-brand-50 border border-brand-100 rounded-xl flex flex-col md:flex-row items-center justify-between gap-4 shadow-2xs">
          <div className="flex items-start gap-3">
            <div className="p-2.5 bg-brand-100 text-brand-900 rounded-xl shrink-0">
              <PackageCheck className="w-6 h-6" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-ink flex items-center gap-1.5">
                Langkah 7 SOP: Serah-Terima Master Fisik ke Distributor
              </h4>
              <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                {registration.status === 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED'
                  ? 'Master fisik telah diperbaiki. Periksa kembali lalu serahkan ke Distributor dengan BAST baru; pembayaran tetap sah.'
                  : 'Pembayaran PNBP telah diverifikasi sah. Serahkan master cetak fisik mushaf kepada petugas Distributor di ruang penerimaan pentashihan.'}
              </p>
            </div>
          </div>
          <Button
            variant="primary"
            onClick={() => setHandoverModalOpen(true)}
            disabled={actionLoading}
            className="w-full md:w-auto text-xs shrink-0"
          >
            <PackageCheck className="w-4 h-4 mr-1.5" />
            {registration.status === 'PHYSICAL_HANDOVER_CORRECTION_REQUIRED' ? 'Serahkan Kembali & Terbitkan BAST Baru' : 'Serahkan Master Fisik & Terbitkan BAST'}
          </Button>
        </div>
      )}

      {latestHandover && (
        <section className="rounded-xl border border-line bg-white p-5 text-xs shadow-2xs" aria-label="Status serah terima master fisik">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <h4 className="text-sm font-bold text-ink">Serah terima master fisik ke distributor</h4>
              <p className="text-ink-muted">BAST {latestHandover.receipt_no} · {latestHandover.volume_count} jilid · {latestHandover.to_user?.name || 'Distributor'}</p>
              <p className="font-semibold text-brand-800">
                {latestHandover.status === 'RECEIVED' ? 'Sudah diterima distributor' : latestHandover.status === 'RETURNED' ? 'Dikembalikan distributor untuk perbaikan' : 'Menunggu konfirmasi penerimaan distributor'}
              </p>
            </div>
            <Button variant="outline" onClick={() => handoverApi.downloadHandoverPdf(latestHandover.id, latestHandover.receipt_no).catch(err => setError(err.message))}>
              Unduh PDF BAST
            </Button>
          </div>
        </section>
      )}

      {/* Responsive View Switcher for Screen < 1024px */}
      <div className="lg:hidden flex items-center p-1 bg-surface-subtle rounded-xl border border-line text-xs font-semibold overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveMobileTab('naskah')}
          className={`flex-1 py-2 px-2.5 whitespace-nowrap rounded-lg text-center transition-all ${
            activeMobileTab === 'naskah' ? 'bg-white text-brand-900 shadow-2xs font-bold' : 'text-ink-muted'
          }`}
        >
          Naskah & Berkas
        </button>
        <button
          type="button"
          onClick={() => setActiveMobileTab('checklist')}
          className={`flex-1 py-2 px-2.5 whitespace-nowrap rounded-lg text-center transition-all ${
            activeMobileTab === 'checklist' ? 'bg-white text-brand-900 shadow-2xs font-bold' : 'text-ink-muted'
          }`}
        >
          Checklist
        </button>
        <button
          type="button"
          onClick={() => setActiveMobileTab('konten')}
          className={`flex-1 py-2 px-2.5 whitespace-nowrap rounded-lg text-center transition-all ${
            activeMobileTab === 'konten' ? 'bg-white text-brand-900 shadow-2xs font-bold' : 'text-ink-muted'
          }`}
        >
          Audit Konten
        </button>
        <button
          type="button"
          onClick={() => setActiveMobileTab('kalkulator')}
          className={`flex-1 py-2 px-2.5 whitespace-nowrap rounded-lg text-center transition-all ${
            activeMobileTab === 'kalkulator' ? 'bg-white text-brand-900 shadow-2xs font-bold' : 'text-ink-muted'
          }`}
        >
          Kalkulator SLA
        </button>
        <button
          type="button"
          onClick={() => setActiveMobileTab('hasil')}
          className={`flex-1 py-2 px-2.5 whitespace-nowrap rounded-lg text-center transition-all ${
            activeMobileTab === 'hasil' ? 'bg-white text-brand-900 shadow-2xs font-bold' : 'text-ink-muted'
          }`}
        >
          Hasil & Surat
        </button>
      </div>

      {/* Meja kerja bertumpuk: penampil naskah dan lembar pemeriksaan sama-sama lebar penuh. */}
      <div data-testid="inspection-workstation" className="block space-y-6">
      {/* ========================================================
       * STACKED WORKSTATION (OPSI B):
       * 1. Studio Berkas & Naskah Digital (Full-Width di Atas)
       * 2. Lembar Kerja Pemeriksaan & Hasil (Full-Width di Bawah)
       * ======================================================== */}

      {/* 1. STUDIO BERKAS DIGITAL (FULL WIDTH DI ATAS) */}
      <div className={`${activeMobileTab === 'naskah' ? 'block' : 'hidden lg:block'} w-full`}>
        <InspectionDocumentStudio
          allFiles={allFiles}
          activeFile={activeFile}
          selectedFileId={selectedFileId}
          setSelectedFileId={setSelectedFileId}
          getFileLabel={getFileLabel}
          registration={registration}
          publisher={publisher}
          physicalMaster={physicalMaster}
          assignment={assignment}
          formatDate={formatDate}
          handleCopyReceipt={handleCopyReceipt}
          copiedReceipt={copiedReceipt}
        />
      </div>

      {/* 2. LEMBAR KERJA PEMERIKSAAN (FULL WIDTH DI BAWAH) */}
      <div id="inspection-workbench" className={`${activeMobileTab !== 'naskah' ? 'block' : 'hidden lg:block'} w-full space-y-4 scroll-mt-6`}>
        {/* Smart PNBP & SLA Summary Strip */}
        <div className="p-3 bg-gradient-to-r from-brand-50/80 via-white to-surface-subtle rounded-2xl border border-brand-100 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
          <div className="flex items-center gap-2.5">
            <div className="p-1.5 rounded-lg bg-brand-800 text-white shadow-2xs">
              <Calculator className="w-3.5 h-3.5" />
            </div>
            <div className="text-xs">
              <span className="text-ink-muted">Estimasi PNBP: </span>
              <span data-testid="banner-estimasi-pnbp" className="font-mono font-bold text-brand-900">
                {(() => {
                  const baseFee = Number(registration?.fee_sla_snapshot?.base_fee ?? registration?.service_type?.base_fee ?? 1000000);
                  const addonsFee = Number(registration?.fee_sla_snapshot?.addons_fee ?? 0);
                  const total = Number(registration?.fee_sla_snapshot?.total_fee ?? (baseFee + addonsFee));
                  return total === 0 ? 'Rp 0' : `Rp ${total.toLocaleString('id-ID')}`;
                })()}
              </span>
              <span className="text-ink-muted mx-1.5">·</span>
              <span className="text-ink-muted">Target SLA: </span>
              <span data-testid="banner-target-sla" className="font-bold text-ink">
                {Number(
                  registration?.fee_sla_snapshot?.sla_initial_days ??
                    registration?.fee_sla_snapshot?.working_days ??
                    registration?.service_type?.duration_initial ??
                    15
                )}{' '}
                Hari Kerja
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveWorkbenchTab('kalkulator');
              setActiveMobileTab('kalkulator');
            }}
            className="text-xs font-bold text-brand-800 hover:text-brand-900 hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Simulasi Tarif & SLA</span>
            <span className="text-xs">↗</span>
          </button>
        </div>

        {/* Desktop Tab Selector Header */}
        <div className="hidden lg:flex items-center justify-between p-1 bg-surface-subtle border border-line rounded-xl text-xs font-semibold">
          <div className="flex items-center gap-1 w-full">
            <button
              type="button"
              onClick={() => setActiveWorkbenchTab('checklist')}
              className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeWorkbenchTab === 'checklist'
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink hover:bg-canvas'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5 text-brand-700" />
              <span>Checklist ({CHECKLIST_DEFINITIONS.length} Butir)</span>
              <span className="text-xs px-1.5 py-0.2 rounded-full bg-brand-50 text-brand-800 border border-brand-200">
                {sesuaiCount + tidakBerlakuCount}/{CHECKLIST_DEFINITIONS.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setActiveWorkbenchTab('konten')}
              className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeWorkbenchTab === 'konten'
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink hover:bg-canvas'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 text-brand-700" />
              <span>Konten Mushaf</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveWorkbenchTab('kalkulator')}
              className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeWorkbenchTab === 'kalkulator'
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink hover:bg-canvas'
              }`}
            >
              <Calculator className="w-3.5 h-3.5 text-brand-700" />
              <span>Kalkulator Tarif & SLA</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveWorkbenchTab('hasil')}
              className={`flex-1 py-2.5 px-3 rounded-lg flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                activeWorkbenchTab === 'hasil'
                  ? 'bg-white text-brand-900 shadow-2xs font-bold border border-line'
                  : 'text-ink-muted hover:text-ink hover:bg-canvas'
              }`}
            >
              <FileText className="w-3.5 h-3.5 text-brand-700" />
              <span>Hasil & Draf Surat</span>
              <span className={`text-xs px-1.5 py-0.2 rounded-full font-bold ${
                decision === 'PASSED'
                  ? 'bg-brand-50 text-brand-800 border border-brand-200'
                  : 'bg-civic-dangerSoft text-civic-danger border border-civic-dangerLine'
              }`}>
                {decision === 'PASSED' ? 'Lolos' : 'Ditolak'}
              </span>
            </button>
          </div>
        </div>

        {/* TAB 1: CHECKLIST */}
        <div className={`${activeMobileTab === 'checklist' ? 'block' : 'hidden'} ${activeWorkbenchTab === 'checklist' ? 'lg:block' : 'lg:hidden'} pb-28`}>
          <InspectionChecklist
            activeMobileTab="checklist"
            sesuaiCount={sesuaiCount}
            tidakSesuaiCount={tidakSesuaiCount}
            tidakBerlakuCount={tidakBerlakuCount}
            checklist={checklist}
            validationErrors={validationErrors}
            isReadOnly={isReadOnly}
            handleChecklistChange={handleChecklistChange}
            definitions={CHECKLIST_DEFINITIONS}
            className="space-y-4"
          />
          {renderNextStepButton('checklist')}
        </div>

        {/* TAB 2: AUDIT KONTEN MUSHAF */}
        <div className={`${activeMobileTab === 'konten' ? 'block' : 'hidden'} ${activeWorkbenchTab === 'konten' ? 'lg:block' : 'lg:hidden'} pb-28`}>
          <MushafContentReviewTable
            registration={registration}
            contentReview={contentReview}
            onChange={handleContentReviewChange}
            notesError={validationErrors.content_notes}
            isReadOnly={isReadOnly}
          />
          {renderNextStepButton('konten')}
        </div>

        {/* TAB 4: KALKULATOR PNBP & WAKTU LAYANAN */}
        <div className={`${activeMobileTab === 'kalkulator' ? 'block' : 'hidden'} ${activeWorkbenchTab === 'kalkulator' ? 'lg:block' : 'lg:hidden'} pb-28`}>
          <VerificationCalculatorTab
            registration={registration}
            assignmentId={assignment?.id}
            onFeeSaved={(newSnap, updatedPayment) => {
              setDetail(prev => {
                if (!prev) return prev;
                const prevReg = prev.registration || {};
                const nextPayments =
                  updatedPayment && Array.isArray(prevReg.payment_records)
                    ? prevReg.payment_records.map((p) =>
                        p.id === updatedPayment.id ? { ...p, ...updatedPayment } : p
                      )
                    : prevReg.payment_records;
                return {
                  ...prev,
                  registration: {
                    ...prevReg,
                    fee_sla_snapshot: newSnap,
                    ...(nextPayments ? { payment_records: nextPayments } : {}),
                  },
                };
              });
              invalidateQueueCounts();
            }}
            isReadOnly={isReadOnly}
            onUnsavedChange={setHasUnsavedFee}
          />
          {renderNextStepButton('kalkulator')}
        </div>

        {/* TAB 3: HASIL & DRAF SURAT */}
        <div className={`${activeMobileTab === 'hasil' ? 'block' : 'hidden'} ${activeWorkbenchTab === 'hasil' ? 'lg:block' : 'lg:hidden'} space-y-4 pb-28`}>
          {/* Multi-Signatory Progress & Email Status Banners */}
          {parafStatus && (
            <div
              role="status"
              className={`rounded-xl border p-4 text-xs space-y-1.5 ${parafStatus.complete
                ? 'border-civic-successLine bg-civic-successSoft text-civic-success'
                : 'border-civic-warningLine bg-civic-warningSoft text-civic-warning'}`}
            >
              <p className="font-bold">
                {parafStatus.complete
                  ? `Paraf Pemaraf Lengkap (${parafStatus.signers.length}/${parafStatus.required})`
                  : `Paraf Pemaraf ${parafStatus.signers.length}/${parafStatus.required}`}
              </p>
              {parafStatus.signers.length > 0 && (
                <p>Sudah memaraf: {parafStatus.signers.map(signer => signer.name || 'Pemaraf').join(', ')}</p>
              )}
              <p>
                {parafStatus.complete
                  ? (parafStatus.isPemaraf
                    ? 'Seluruh paraf sudah lengkap. Surat diteruskan ke Kepala LPMQ untuk disahkan.'
                    : 'Seluruh Pemaraf sudah memaraf. Kepala LPMQ dapat mengesahkan surat hasil.')
                  : (parafStatus.isPemaraf
                    ? (!parafStatus.assignedToMe
                      ? 'Anda tidak ditunjuk sebagai Pemaraf untuk surat ini.'
                      : parafStatus.signedByMe
                        ? 'Anda sudah membubuhkan paraf. Menunggu paraf Pemaraf lainnya.'
                        : 'Surat menunggu paraf Anda.')
                    : 'Pengesahan Kepala LPMQ tersedia setelah seluruh Pemaraf membubuhkan paraf.')}
              </p>
            </div>
          )}
          {isHead && !isPemaraf && latestResultDoc?.status === 'SUBMITTED' && !approvalReady && (
            <div role="alert" className="rounded-xl border border-civic-warningLine bg-civic-warningSoft p-4 text-xs text-civic-warning">
              Persetujuan Kepala tersedia setelah Verifikator menandatangani surat dan Berita Acara, serta kode billing PNBP pada surat lolos sudah tercatat sebagai tagihan.
            </div>
          )}
          {(['SUBMITTED', 'APPROVED', 'SIGNING', 'SIGNED'].includes(latestResultDoc?.status) || ['SUBMITTED', 'APPROVED', 'SIGNING', 'SIGNED'].includes(beritaAcaraDoc?.status)) && (
            <div className="p-4 bg-white rounded-xl border border-line shadow-2xs space-y-4">
              <SignatoryProgress signatories={signatureChain} />

              <div className="flex flex-wrap items-center gap-3">
                {canUserSignLatest && (
                  <Button
                    variant="primary"
                    onClick={() => handleSignDocument(latestResultDoc.id)}
                    disabled={actionLoading}
                    className="text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    Konfirmasi Internal Surat Pemberitahuan
                  </Button>
                )}
                {canUserSignBa && (
                  <Button
                    variant="primary"
                    onClick={() => handleSignDocument(beritaAcaraDoc.id)}
                    disabled={actionLoading}
                    className="text-xs"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 mr-1" />
                    Konfirmasi Internal Berita Acara
                  </Button>
                )}
              </div>
            </div>
          )}

          {isEmailFailed && (
            <EmailDeliveryStatus
              status="FAILED"
              recipient={publisher.email || 'penerbit@mushaf.id'}
              errorMessage={latestResultDoc?.dispatch_error || latestResultDoc?.email_delivery_error}
              onRetry={() => handleRetryEmail(latestResultDoc?.id)}
              retrying={actionLoading}
            />
          )}

          {latestResultDoc?.status === 'SENT' && (
            <div role="status" className="p-4 bg-brand-50/70 border border-brand-200 rounded-xl flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs text-brand-900 shadow-2xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-civic-success shrink-0" />
                <div>
                  <span className="font-bold">Surat Resmi & Tagihan PNBP Telah Terkirim Otomatis</span>
                  <p className="text-2xs text-ink-muted">
                    Dokumen hasil telaah resmi telah dikirim ke portal penerbit{latestResultDoc.sent_at ? ` pada ${new Date(latestResultDoc.sent_at).toLocaleString('id-ID')}` : ''}.
                  </p>
                </div>
              </div>
              {assignment?.sla_outcome && assignment.sla?.started_at && (
                <SlaPercentBadge
                  className="self-start sm:self-auto font-bold font-mono"
                  startAt={assignment.sla.started_at}
                  endAt={assignment.completed_at}
                  targetMinutes={assignment.sla.target_minutes ?? 900}
                  holidays={assignment.sla.holidays}
                  workdays={assignment.sla.workdays}
                />
              )}
            </div>
          )}

          <ResultLetterPanel
            activeMobileTab="hasil"
            decision={decision}
            setDecision={setDecision}
            loadOfficialTemplate={loadOfficialTemplate}
            setIsDirty={setIsDirty}
            isReadOnly={isReadOnly}
            validationErrors={validationErrors}
            notes={notes}
            setNotes={setNotes}
            letterTab={letterTab}
            setLetterTab={setLetterTab}
            letterText={letterText}
            setLetterText={setLetterText}
            billingNo={billingNo}
            setBillingNo={setBillingNo}
            billingFileId={billingFileId}
            billingFileName={billingFileName}
            billingUploading={billingUploading}
            handleBillingFile={handleBillingFile}
            canStartVerification={isAssigned && isAssignedVerifier}
            onStartVerification={handleStartVerification}
            startingVerification={actionLoading}
            resultDocumentId={latestResultDoc?.id}
            registration={registration}
            publisher={publisher}
            showDocumentPdf={showDocumentPdf}
            tidakSesuaiCount={tidakSesuaiCount + contentIssues(contentReview).length}
            checklist={checklist}
            className="p-5 bg-white rounded-xl border border-line shadow-2xs space-y-5"
          />
        </div>
      </div>
      </div>

      <InspectionActionPanel
        actionError={error}
        onDismissActionError={() => setError(null)}
        isInProgress={isInProgress}
        sesuaiCount={sesuaiCount}
        tidakBerlakuCount={tidakBerlakuCount}
        isDirty={isDirty}
        isHead={isHead}
        isPemaraf={isPemaraf}
        canPemarafSign={canPemarafSign}
        alreadyParafed={alreadyParafed}
        parafInfo={parafInfo}
        parafSatisfied={parafSatisfied}
        canHeadApprove={canHeadApprove}
        canHeadReturn={canHeadReturn}
        assignment={assignment}
        isSent={isSent}
        canVerifierWork={canVerifierWork}
        handleSaveDraft={handleSaveDraft}
        actionLoading={actionLoading}
        setReturnModalOpen={(open) => {
          if (open) setReturnModalError(null);
          setReturnModalOpen(open);
        }}
        handleOpenSubmitConfirm={handleOpenSubmitConfirm}
        setApproveConfirmOpen={setApproveConfirmOpen}
        canVerifierSend={canVerifierSend}
        handleSendDocument={handleSendDocument}
        isAllFullySigned={isAllFullySigned}
        submitConfirmOpen={submitConfirmOpen}
        setSubmitConfirmOpen={setSubmitConfirmOpen}
        handleConfirmSubmitToHead={handleConfirmSubmitToHead}
        pemarafIds={pemarafIds}
        submitModalError={submitModalError}
        setSubmitModalError={setSubmitModalError}
        setPemarafIds={setPemarafIds}
        pemarafAvailable={pemarafAvailable}
        setPemarafAvailable={setPemarafAvailable}
        registration={registration}
        tidakSesuaiCount={tidakSesuaiCount}
        decision={decision}
        approveConfirmOpen={approveConfirmOpen}
        handleConfirmApprove={handleConfirmApprove}
        resultDocumentNo={resultDocumentNo}
        setResultDocumentNo={setResultDocumentNo}
        minutesDocumentNo={minutesDocumentNo}
        setMinutesDocumentNo={setMinutesDocumentNo}
        latestResultDoc={latestResultDoc}
        beritaAcaraDoc={beritaAcaraDoc}
        approveModalError={approveModalError}
        setApproveModalError={setApproveModalError}
        showDocumentPdf={showDocumentPdf}
        billingNo={billingNo}
        billingFileId={billingFileId}
        totalChecklistCount={CHECKLIST_DEFINITIONS.length}
      />
      <InspectionDialogs
        returnModalOpen={returnModalOpen}
        setReturnModalOpen={setReturnModalOpen}
        returnReason={returnReason}
        setReturnReason={setReturnReason}
        returnModalError={returnModalError}
        setReturnModalError={setReturnModalError}
        handleReturnDocument={handleReturnDocument}
        actionLoading={actionLoading}
        handoverModalOpen={handoverModalOpen}
        setHandoverModalOpen={setHandoverModalOpen}
        registration={registration}
        publisher={publisher}
        handoverModalError={handoverModalError}
        handleCreateHandover={handleCreateHandover}
        handoverCondition={handoverCondition}
        setHandoverCondition={setHandoverCondition}
        handoverVolumeCount={handoverVolumeCount}
        setHandoverVolumeCount={setHandoverVolumeCount}
        handoverNotes={handoverNotes}
        setHandoverNotes={setHandoverNotes}
      />

      {/* Dialog Notifikasi Prasyarat Billing */}
      <ConfirmationSummaryDialog
        isOpen={billingNoticeModalOpen}
        onClose={() => setBillingNoticeModalOpen(false)}
        onConfirm={() => {
          setBillingNoticeModalOpen(false);
          const targetId = (!billingNo || billingNo.trim().length < 3)
            ? 'verification-billing-no'
            : 'verification-billing-file';
          const el = document.getElementById(targetId);
          if (el) {
            el.scrollIntoView?.({ behavior: 'smooth', block: 'center' });
            setTimeout(() => el.focus?.(), 300);
          }
        }}
        title="Prasyarat Billing Belum Lengkap"
        description="Sesuai SOP Pentashihan LPMQ, pengajuan draf surat dengan keputusan Lolos Verifikasi mewajibkan pencatatan kode billing PNBP SIMPONI dan unggahan dokumen billing resmi."
        confirmLabel="Lengkapi Kode Billing Sekarang"
        cancelLabel="Tutup"
        confirmVariant="primary"
        icon={<AlertTriangle className="w-6 h-6 text-civic-warning" />}
        summaryItems={[
          {
            label: 'Kode Billing PNBP (SIMPONI)',
            value: billingNo && billingNo.trim().length >= 3 ? billingNo.trim() : 'Belum diisi (Wajib)',
          },
          {
            label: 'Dokumen Lampiran Billing (PDF)',
            value: billingFileId ? (billingFileName || 'Dokumen PDF terlampir') : 'Belum diunggah (Wajib format PDF)',
          },
        ]}
        impactMessage="Setelah kode billing dan berkas PDF dilengkapi, Verifikator dapat menandatangani internal dan mengajukan draf kepada Kepala LPMQ untuk disahkan."
      />

      {/* Dialog Konfirmasi Persetujuan Internal Verifikator */}
      <ConfirmationSummaryDialog
        isOpen={Boolean(signConfirmDocId)}
        onClose={() => setSignConfirmDocId(null)}
        onConfirm={confirmSignDocument}
        loading={actionLoading}
        title="Konfirmasi Persetujuan Internal"
        description="Periksa dan pastikan seluruh hasil telaah verifikasi berkas telah memenuhi standar sebelum memberikan persetujuan internal."
        objectName={detail?.registration?.title}
        statusChange="Draf → Disetujui verifikator"
        impactMessage="Persetujuan internal ini akan mencatat tanda tangan elektronik Anda sebagai verifikator berwenang atas draf surat keputusan ini."
        confirmLabel="Ya, Setujui Dokumen"
        confirmVariant="primary"
      />

      {/* Dialog Konfirmasi Pengiriman Surat Hasil Verifikasi & Terbitkan Tagihan PNBP */}
      <ConfirmationSummaryDialog
        isOpen={sendConfirmModalOpen}
        onClose={() => setSendConfirmModalOpen(false)}
        onConfirm={confirmSendDocument}
        loading={actionLoading}
        title="Kirim Surat Hasil Verifikasi & Terbitkan Tagihan PNBP"
        description="Pastikan surat keputusan hasil verifikasi resmi dan data billing Simponi telah valid sebelum dikirimkan ke penerbit."
        objectName={detail?.registration?.title}
        nextActor={detail?.registration?.publisher?.legal_name || 'Penerbit Naskah'}
        statusChange="Siap dikirim → Menunggu pembayaran PNBP"
        impactMessage={`Akan mengirimkan surat hasil verifikasi resmi ke portal penerbit dan menerbitkan kewajiban pembayaran tagihan PNBP sebesar ${Number(detail?.registration?.fee_sla_snapshot?.total_fee ?? 0) === 0 ? 'Rp 0 (Bebas Tarif)' : `Rp ${Number(detail?.registration?.fee_sla_snapshot?.total_fee ?? 0).toLocaleString('id-ID')}`} kepada ${detail?.registration?.publisher?.legal_name || 'penerbit'}.`}
        confirmLabel="Ya, Kirim & Terbitkan Billing"
        confirmVariant="gold"
      />
    </div>
  );
};

export default VerificationInspectionPage;
