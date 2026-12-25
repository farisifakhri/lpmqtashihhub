import React, { useEffect, useState } from "react";
import {
    Link,
    useParams,
    useNavigate,
    useLocation,
    useSearchParams,
} from "react-router-dom";
import {
    ArrowLeft,
    CheckCircle2,
    FileText,
    PackageCheck,
    Clock,
    Building2,
    Layers,
    FileUp,
    FileCheck,
    ClipboardCheck,
} from "lucide-react";
import { registrationApi } from "@/api/registration.api";
import { verificationApi } from "@/api/verification.api";
import { reportApi } from "@/api/report.api";
import { fileApi } from "@/api/file.api";
import { useAuth } from "@/features/auth/AuthContext";
import { Button } from "@/components/ui/Button";
import { publisherAction } from "./publisher-status";
import { invalidateQueueCounts } from "@/api/queue.api";

import { PublisherDetailHeader } from "./detail/PublisherDetailHeader";
import { PublisherStatusAlerts } from "./detail/PublisherStatusAlerts";
import { PublisherDigitalFilesTab } from "./detail/PublisherDigitalFilesTab";
import { PublisherPhysicalMasterTab } from "./detail/PublisherPhysicalMasterTab";
import { PublisherTimelineTab } from "./detail/PublisherTimelineTab";
import { PublisherOfficialDocsTab, SttIssuedBanner } from "./detail/PublisherOfficialDocsTab";
import { PublisherDetailModals } from "./detail/PublisherDetailModals";
import { VerificationSlaPanel } from "./VerificationSlaPanel";
import { PublisherVerificationResult, hasVerificationResult, tidakSesuaiCount } from "./detail/PublisherVerificationResult";
import { latestManuscriptFiles } from "@/lib/manuscript-files";

export function PublisherRegistrationDetailPage() {
    const { id } = useParams();
    const { currentUser } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const [searchParams, setSearchParams] = useSearchParams();

    // Core Data State
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [submitError, setSubmitError] = useState("");
    const [uploadError, setUploadError] = useState("");
    const [physicalFormError, setPhysicalFormError] = useState("");
    const [dispatchError, setDispatchError] = useState("");
    const [deleteDraftError, setDeleteDraftError] = useState("");
    const [cancelRegistrationError, setCancelRegistrationError] = useState("");
    const [success, setSuccess] = useState("");
    // Konfirmasi di tempat tombol: status bisa tetap REVISION_REQUIRED setelah ajukan ulang,
    // sehingga panel tidak berubah dan penerbit tidak tahu kirimannya berhasil.
    const [submitDone, setSubmitDone] = useState("");
    const [refresh, setRefresh] = useState(0);

    // Form & Action State
    const [type, setType] = useState("COVER");
    const [file, setFile] = useState(null);
    const [volumeCount, setVolumeCount] = useState(30);
    const [dispatchData, setDispatchData] = useState({
        courier: "LOKET_LPMQ",
        tracking_no: "-",
        recap_file_id: null,
    });

    // Modals & Dialogs State
    const [actionLoading, setActionLoading] = useState(false);
    const [showReceipt, setShowReceipt] = useState(false);
    const [showShippingLabel, setShowShippingLabel] = useState(false);
    const [showDeleteModal, setShowDeleteModal] = useState(false);
    const [showCancelModal, setShowCancelModal] = useState(false);
    const [cancelReason, setCancelReason] = useState("");
    const [previewFile, setPreviewFile] = useState(null);
    const [physicalReceiptUrl, setPhysicalReceiptUrl] = useState(null);

    // Tabs: disederhanakan menjadi 2 tab utama (Dokumen & Berkas, Riwayat & Lacak Proses)
    const normalizeTab = (t) => {
        if (t === "timeline") return "timeline";
        if (t === "hasil") return "hasil";
        return "dokumen"; // 'berkas', 'berkas-fisik', 'dokumen' dialihkan ke 'dokumen'
    };
    const [activeTab, setActiveTab] = useState(
        normalizeTab(searchParams.get("tab")),
    );

    // Sub-Navigation (Span Nav) untuk Dokumen & Berkas: 'all' | 'digital' | 'physical' | 'official'
    const getInitialSubSection = (t, s) => {
        if (s && ["all", "digital", "physical", "official"].includes(s))
            return s;
        if (t === "berkas-fisik") return "physical";
        if (t === "berkas") return "digital";
        return "all";
    };
    const [subSection, setSubSection] = useState(
        getInitialSubSection(searchParams.get("tab"), searchParams.get("sub")),
    );

    useEffect(() => {
        if (location.state?.showReceipt) {
            setShowReceipt(true);
        }
    }, [location.state]);

    useEffect(
        () => () => {
            if (physicalReceiptUrl) URL.revokeObjectURL(physicalReceiptUrl);
        },
        [physicalReceiptUrl],
    );

    useEffect(() => {
        let active = true;
        setLoading(true);
        setError("");
        Promise.all([
            registrationApi.getDetail(id),
            reportApi.getRegistrationTimeline(id),
        ])
            .then(([detail, timeline]) => {
                if (active) {
                    setData({
                        ...detail.data,
                        timeline: timeline.data.timeline,
                    });
                    setVolumeCount(
                        detail.data.physical_master_intake?.volume_count || 30,
                    );
                }
            })
            .catch((err) => {
                if (active)
                    setError(
                        err.message || "Detail naskah tidak dapat dimuat.",
                    );
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [id, refresh, currentUser?.id]);

    useEffect(() => {
        setData(null);
        setSuccess("");
        setFile(null);
        setType("COVER");
    }, [id, currentUser?.id]);

    useEffect(() => {
        const rawTab = searchParams.get("tab");
        const rawSub = searchParams.get("sub");
        if (rawTab) {
            const normalized = normalizeTab(rawTab);
            setActiveTab(normalized);
            if (rawTab === "berkas-fisik") setSubSection("physical");
            else if (rawTab === "berkas") setSubSection("digital");
            else if (rawSub) setSubSection(rawSub);
            if (rawTab !== normalized) {
                const nextParams = new URLSearchParams(searchParams);
                nextParams.set("tab", normalized);
                setSearchParams(nextParams, { replace: true });
            }
        } else if (rawSub) {
            setSubSection(rawSub);
        }
    }, [searchParams, setSearchParams]);

    const handleTabChange = (newTab, newSub) => {
        const normalized = normalizeTab(newTab);
        setActiveTab(normalized);
        const nextParams = new URLSearchParams(searchParams);
        nextParams.set("tab", normalized);
        if (newSub) {
            setSubSection(newSub);
            if (newSub !== "all") {
                nextParams.set("sub", newSub);
            } else {
                nextParams.delete("sub");
            }
        }
        setSearchParams(nextParams, { replace: true });
    };

    const editable =
        data && ["DRAFT", "REVISION_REQUIRED"].includes(data.status);
    const revision = data?.status === "REVISION_REQUIRED";
    // Sudah "Ajukan ulang perbaikan" dan fisik belum diterima (dihitung backend): berkas digital terkunci.
    const resubmitted = revision && Boolean(data?.revision_resubmitted);
    // Sudah disidang (ada Surat Hasil Sidang): tidak ada "Ajukan ulang", perbaikan dikirim sebagai naskah fisik.
    const tashihRevision = revision && Boolean(data?.official_documents?.some((doc) => doc.document_type === "REVISION_RETURN_LETTER"));
    const action = data && publisherAction(data);

    const revisionNote = [...(data?.timeline || [])]
        .reverse()
        .find((item) => item.to_status === "REVISION_REQUIRED")?.notes;

    const requiredFiles = ["COVER", "SAMPLE_PAGE_1_5"].every((required) =>
        data?.manuscript_files?.some((item) => item.type === required),
    );

    const run = async (operation, message, reportError = setError) => {
        if (busy) return;
        setBusy(true);
        setError("");
        setSubmitError("");
        if (reportError !== setError) reportError("");
        setSuccess("");
        try {
            await operation();
            setSuccess(message);
            setRefresh((value) => value + 1);
        } catch (err) {
            reportError(
                err.message ||
                    "Tindakan gagal. Muat ulang untuk memastikan status terbaru.",
            );
        } finally {
            setBusy(false);
        }
    };

    const upload = (event) => {
        event.preventDefault();
        if (!file || busy) return;
        if (
            !["application/pdf", "image/png", "image/jpeg"].includes(
                file.type,
            ) ||
            !file.size ||
            file.size > 10 * 1024 * 1024
        ) {
            setUploadError(
                "Pilih PDF, PNG, atau JPEG berisi data dengan ukuran maksimal 10 MB.",
            );
            return;
        }
        run(async () => {
            const uploaded = await fileApi.upload(file);
            await registrationApi.addManuscript(id, {
                type,
                file_id: uploaded.id,
            });
            setFile(null);
            const inputEl = event.target.querySelector('input[type="file"]');
            if (inputEl) inputEl.value = "";
        }, "Berkas berhasil ditambahkan sebagai versi baru.", setUploadError);
    };

    const savePhysical = (event) => {
        event.preventDefault();
        const existing = data.physical_master_intake;
        run(
            async () => {
                const res = await registrationApi.declarePhysicalMaster(id, {
                    format: "A4",
                    binding_method: "PER_JUZ",
                    volume_count: Number(volumeCount),
                    ...(existing?.sent_at ? { sent_at: existing.sent_at } : {}),
                    ...(existing?.delivery_method
                        ? { delivery_method: existing.delivery_method }
                        : {}),
                    ...(existing?.notes ? { notes: existing.notes } : {}),
                });
                // Status jilid langsung diperbarui tanpa menunggu muat ulang halaman.
                const saved = res?.data?.volume_count ? res.data : { volume_count: Number(volumeCount) };
                setData((prev) => prev && {
                    ...prev,
                    physical_master_intake: { ...(prev.physical_master_intake || {}), ...saved },
                });
            },
            "Pernyataan master fisik berhasil disimpan.",
            setPhysicalFormError,
        );
    };

    const handleDispatch = (event) => {
        event.preventDefault();
        run(
            async () => {
                // Jumlah jilid di form ikut terkirim walau penerbit belum menekan "Simpan pernyataan fisik".
                const res = await registrationApi.dispatchPhysical(id, { ...dispatchData, volume_count: Number(volumeCount) });
                // Tampilan langsung berganti ke "Pengiriman Tercatat" tanpa menunggu muat ulang detail & timeline.
                const saved = res?.data || {};
                setData((prev) => prev && {
                    ...prev,
                    physical_master_intake: {
                        status: "PENDING",
                        ...(prev.physical_master_intake || {}),
                        volume_count: Number(volumeCount),
                    },
                    physical_dispatch_status: saved.physical_dispatch_status || "DISPATCHED",
                    dispatch_courier: saved.dispatch_courier ?? dispatchData.courier,
                    dispatch_tracking_no: saved.dispatch_tracking_no ?? (dispatchData.tracking_no || null),
                    dispatch_date: saved.dispatch_date || new Date().toISOString(),
                });
            },
            "Konfirmasi pengiriman berkas fisik ke LPMQ berhasil dicatat. LPMQ akan memeriksa berkas setelah tiba.",
            setDispatchError,
        );
    };

    const handleDeleteDraft = async () => {
        setActionLoading(true);
        setDeleteDraftError("");
        try {
            await registrationApi.deleteRegistration(id);
            setShowDeleteModal(false);
            navigate("/publisher/registrations");
        } catch (err) {
            setDeleteDraftError(err.message || "Gagal menghapus draf permohonan.");
        } finally {
            setActionLoading(false);
        }
    };

    const handleCancelRegistration = async () => {
        setActionLoading(true);
        setCancelRegistrationError("");
        try {
            await registrationApi.transitionStatus(
                id,
                "CANCELLED",
                cancelReason,
            );
            setShowCancelModal(false);
            setSuccess(
                "Permohonan berhasil dibatalkan dan ditarik dari antrean.",
            );
            setRefresh((value) => value + 1);
        } catch (err) {
            setCancelRegistrationError(err.message || "Gagal membatalkan permohonan.");
        } finally {
            setActionLoading(false);
        }
    };

    const showPhysicalReceipt = async () => {
        setActionLoading(true);
        setError("");
        try {
            const blob = await verificationApi.getPhysicalReceiptPdf(id);
            setPhysicalReceiptUrl(URL.createObjectURL(blob));
        } catch (reason) {
            setError(
                reason.message || "PDF tanda terima fisik belum dapat dibuka.",
            );
        } finally {
            setActionLoading(false);
        }
    };

    return (
        <div className="max-w-6xl mx-auto space-y-6 pb-16 animate-fadeIn">
            {/* Back Link */}
            <Link
                to="/publisher/registrations"
                className="inline-flex gap-2 items-center text-xs font-semibold text-ink-muted hover:text-brand-800 transition-colors"
            >
                <ArrowLeft className="h-4 w-4" />
                Riwayat permohonan
            </Link>

            {/* Error Alert */}
            {error && (
                <div
                    role="alert"
                    className="rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger p-4 text-xs font-semibold"
                >
                    {error}
                </div>
            )}

            {!loading && !data && error && (
                <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setRefresh((value) => value + 1)}
                >
                    Muat ulang
                </Button>
            )}

            {/* Success Notification */}
            {success && (
                <div
                    role="status"
                    className="rounded-xl bg-brand-50 border border-brand-100 text-brand-800 p-4 text-xs font-semibold flex items-center gap-2"
                >
                    <CheckCircle2 className="w-4 h-4 text-brand-700 shrink-0" />
                    <span>{success}</span>
                </div>
            )}

            {loading ? (
                <div className="py-12 text-center space-y-2">
                    <div className="w-7 h-7 border-3 border-brand-700 border-t-transparent rounded-full animate-spin mx-auto" />
                    <p
                        role="status"
                        className="text-xs text-ink-muted font-medium"
                    >
                        Memuat detail naskah…
                    </p>
                </div>
            ) : (
                data && (
                    <>
                        {/* 1. Header Card & Status Progress */}
                        <PublisherDetailHeader
                            data={data}
                            busy={busy}
                            actionLoading={actionLoading}
                            setRefresh={setRefresh}
                            setShowReceipt={setShowReceipt}
                            setShowDeleteModal={(open) => {
                                setShowDeleteModal(open);
                                if (open) setDeleteDraftError("");
                            }}
                            setShowCancelModal={(open) => {
                                setShowCancelModal(open);
                                if (open) setCancelRegistrationError("");
                            }}
                            setShowShippingLabel={setShowShippingLabel}
                        />

                        {/* STT terbit: ditaruh paling atas supaya langsung terlihat penerbit */}
                        <SttIssuedBanner data={data} handleTabChange={handleTabChange} />

                        {/* 2. Hero Next Action Card & Status Banners */}
                        <PublisherStatusAlerts
                            data={data}
                            action={action}
                            editable={editable}
                            revision={revision}
                            revisionNote={revisionNote}
                            tashihRevision={tashihRevision}
                            requiredFiles={requiredFiles}
                            actionLoading={actionLoading}
                            showPhysicalReceipt={showPhysicalReceipt}
                            handleTabChange={handleTabChange}
                        />

                        {/* SLA verifikasi (terkunci saat pengesahan Kepala LPMQ) + posisi berkas sampai distributor */}
                        {/* Setelah STT terbit, SLA verifikasi tidak relevan lagi bagi penerbit. */}
                        {!data.official_documents?.some((d) => d.document_type === 'SURAT_TANDA_TASHIH' && d.status === 'ISSUED') && (
                            <VerificationSlaPanel sla={data.verification_sla} />
                        )}

                        {/* 3. Structured Tab Navigation: 2 Tab Utama */}
                        <div className="border-b border-line pt-2">
                            <nav
                                className="flex items-center gap-2 overflow-x-auto"
                                aria-label="Navigasi Permohonan"
                            >
                                <button
                                    type="button"
                                    onClick={() => handleTabChange("dokumen")}
                                    className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                        activeTab === "dokumen"
                                            ? "border-brand-800 text-brand-900 bg-brand-50/50 rounded-t-lg"
                                            : "border-transparent text-ink-muted hover:text-ink hover:border-line"
                                    }`}
                                >
                                    <FileText className="w-4 h-4" />
                                    <span>Dokumen & Berkas</span>
                                    <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-brand-100 border border-brand-200 text-brand-800">
                                        {latestManuscriptFiles(data.manuscript_files).length +
                                            (data.official_documents?.length ||
                                                0) +
                                            (data.foreign_metadata
                                                ?.surat_permohonan_file_id
                                                ? 1
                                                : 0)}
                                    </span>
                                </button>

                                {/* Permohonan dikembalikan verifikator: rincian checklist & konten mushaf */}
                                {hasVerificationResult(data) && (
                                    <button
                                        type="button"
                                        onClick={() => handleTabChange("hasil")}
                                        className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                            activeTab === "hasil"
                                                ? "border-brand-800 text-brand-900 bg-brand-50/50 rounded-t-lg"
                                                : "border-transparent text-ink-muted hover:text-ink hover:border-line"
                                        }`}
                                    >
                                        <ClipboardCheck className="w-4 h-4" />
                                        <span>Hasil Verifikasi</span>
                                        {tidakSesuaiCount(data) > 0 && (
                                            <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger">
                                                {tidakSesuaiCount(data)}
                                            </span>
                                        )}
                                    </button>
                                )}

                                <button
                                    type="button"
                                    onClick={() => handleTabChange("timeline")}
                                    className={`inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold border-b-2 transition-all cursor-pointer whitespace-nowrap ${
                                        activeTab === "timeline"
                                            ? "border-brand-800 text-brand-900 bg-brand-50/50 rounded-t-lg"
                                            : "border-transparent text-ink-muted hover:text-ink hover:border-line"
                                    }`}
                                >
                                    <Clock className="w-4 h-4" />
                                    <span>Riwayat & Lacak Proses</span>
                                    <span className="font-mono text-xs px-1.5 py-0.2 rounded-full bg-surface-subtle border border-line text-ink">
                                        {data.timeline?.length || 0}
                                    </span>
                                </button>
                            </nav>
                        </div>

                        {/* TAB 1: Dokumen & Berkas (Berkas Digital, Penyerahan Fisik, Dokumen Resmi) */}
                        <div
                            className={
                                // Tautan ?tab=hasil tanpa hasil verifikasi jatuh ke Dokumen & Berkas.
                                activeTab === "dokumen" || (activeTab === "hasil" && !hasVerificationResult(data))
                                    ? "space-y-6 animate-fadeIn"
                                    : "hidden"
                            }
                        >
                            {/* Span Nav / Sub-Navigasi Seksi Dokumen & Berkas */}
                            <div className="sticky top-0 z-20 py-2 px-3 bg-white/95 backdrop-blur-sm border-b border-line mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg shadow-2xs">
                                <div className="flex items-center gap-1.5 overflow-x-auto text-xs py-0.5">
                                    <span className="text-xs font-bold text-ink-muted mr-1 hidden sm:inline">
                                        Navigasi Cepat:
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSubSection("all");
                                            const next = new URLSearchParams(
                                                searchParams,
                                            );
                                            next.delete("sub");
                                            setSearchParams(next, {
                                                replace: true,
                                            });
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                            subSection === "all"
                                                ? "bg-brand-800 text-white shadow-2xs"
                                                : "bg-surface-subtle text-ink hover:text-brand-800 hover:bg-canvas border border-line"
                                        }`}
                                    >
                                        <Layers className="w-3.5 h-3.5" />
                                        <span>Semua Dokumen</span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSubSection("digital");
                                            const next = new URLSearchParams(
                                                searchParams,
                                            );
                                            next.set("sub", "digital");
                                            setSearchParams(next, {
                                                replace: true,
                                            });
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                            subSection === "digital"
                                                ? "bg-brand-800 text-white shadow-2xs"
                                                : "bg-surface-subtle text-ink hover:text-brand-800 hover:bg-canvas border border-line"
                                        }`}
                                    >
                                        <FileUp className="w-3.5 h-3.5" />
                                        <span>Naskah Digital</span>
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-xs font-mono ${
                                                subSection === "digital"
                                                    ? "bg-white/20 text-white"
                                                    : "bg-brand-100 text-brand-800"
                                            }`}
                                        >
                                            {latestManuscriptFiles(data.manuscript_files).length}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSubSection("physical");
                                            const next = new URLSearchParams(
                                                searchParams,
                                            );
                                            next.set("sub", "physical");
                                            setSearchParams(next, {
                                                replace: true,
                                            });
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                            subSection === "physical"
                                                ? "bg-brand-800 text-white shadow-2xs"
                                                : "bg-surface-subtle text-ink hover:text-brand-800 hover:bg-canvas border border-line"
                                        }`}
                                    >
                                        <PackageCheck className="w-3.5 h-3.5" />
                                        <span>Master Fisik & Resi</span>
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-xs font-mono ${
                                                subSection === "physical"
                                                    ? "bg-white/20 text-white"
                                                    : "bg-brand-100 text-brand-800"
                                            }`}
                                        >
                                            {data.physical_master_intake
                                                ?.status === "RECEIVED"
                                                ? "Diterima"
                                                : data.physical_dispatch_status ===
                                                    "DISPATCHED"
                                                  ? "Terkirim"
                                                  : "Fisik"}
                                        </span>
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => {
                                            setSubSection("official");
                                            const next = new URLSearchParams(
                                                searchParams,
                                            );
                                            next.set("sub", "official");
                                            setSearchParams(next, {
                                                replace: true,
                                            });
                                        }}
                                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                                            subSection === "official"
                                                ? "bg-brand-800 text-white shadow-2xs"
                                                : "bg-surface-subtle text-ink hover:text-brand-800 hover:bg-canvas border border-line"
                                        }`}
                                    >
                                        <FileCheck className="w-3.5 h-3.5" />
                                        <span>Dokumen Resmi & STT</span>
                                        <span
                                            className={`px-1.5 py-0.2 rounded-full text-xs font-mono ${
                                                subSection === "official"
                                                    ? "bg-white/20 text-white"
                                                    : "bg-brand-100 text-brand-800"
                                            }`}
                                        >
                                            {data.official_documents?.length ||
                                                0}
                                        </span>
                                    </button>
                                </div>
                                <p className="text-xs text-ink-muted hidden lg:block">
                                    Pilih tab seksi untuk fokus ke satu bagian
                                    tanpa perlu scroll berlebih.
                                </p>
                            </div>

                            {/* 2Digital */}
                            {(subSection === "all" ||
                                subSection === "digital") && (
                                <div id="section-digital-files" className="scroll-mt-20">
                                <PublisherDigitalFilesTab
                                    data={data}
                                    editable={editable}
                                    revision={revision}
                                    resubmitted={resubmitted}
                                    tashihRevision={tashihRevision}
                                    requiredFiles={requiredFiles}
                                    submitError={submitError}
                                    uploadError={uploadError}
                                    type={type}
                                    setType={setType}
                                    file={file}
                                    setFile={(selectedFile) => {
                                        setFile(selectedFile);
                                        setUploadError("");
                                    }}
                                    busy={busy}
                                    upload={upload}
                                    submitDone={submitDone}
                                    onSubmitRegistration={async () => {
                                        const message = revision
                                            ? "Perbaikan berhasil diajukan ulang."
                                            : "Permohonan berhasil dikirim.";
                                        setSubmitDone("");
                                        await run(
                                            async () => {
                                                await registrationApi.submitRegistration(id);
                                                invalidateQueueCounts();
                                                setSubmitDone(message);
                                            },
                                            message,
                                            setSubmitError,
                                        );
                                    }}
                                    setPreviewFile={setPreviewFile}
                                    handleTabChange={handleTabChange}
                                />
                                </div>
                            )}

                            {/* Penyerahan Berkas Fisik */}
                            {(subSection === "all" ||
                                subSection === "physical") && (
                                <div id="section-physical-master">
                                    <PublisherPhysicalMasterTab
                                        data={data}
                                        onOutgoingDispatchSaved={() => setRefresh((n) => n + 1)}
                                        volumeCount={volumeCount}
                                        setVolumeCount={setVolumeCount}
                                        busy={busy}
                                        savePhysical={savePhysical}
                                        physicalFormError={physicalFormError}
                                        actionLoading={actionLoading}
                                        showPhysicalReceipt={
                                            showPhysicalReceipt
                                        }
                                        dispatchData={dispatchData}
                                        setDispatchData={setDispatchData}
                                        handleDispatch={handleDispatch}
                                        dispatchError={dispatchError}
                                        setShowShippingLabel={
                                            setShowShippingLabel
                                        }
                                    />
                                </div>
                            )}

                            {/* Dokumen Resmi & Arsip */}
                            {(subSection === "all" ||
                                subSection === "official") && (
                                <div id="section-official-docs" className="scroll-mt-20">
                                <PublisherOfficialDocsTab
                                    data={data}
                                    setPreviewFile={setPreviewFile}
                                    setShowReceipt={setShowReceipt}
                                    setShowShippingLabel={setShowShippingLabel}
                                />
                                </div>
                            )}
                        </div>

                        {/* TAB: Hasil Verifikasi (hanya bila permohonan dikembalikan verifikator) */}
                        {activeTab === "hasil" && hasVerificationResult(data) && (
                            <div className="space-y-6 animate-fadeIn">
                                <PublisherVerificationResult data={data} />
                            </div>
                        )}

                        {/* TAB 2: Riwayat & Lacak Proses */}
                        <div
                            className={
                                activeTab === "timeline"
                                    ? "space-y-6 animate-fadeIn"
                                    : "hidden"
                            }
                        >
                            <PublisherTimelineTab data={data} />
                        </div>
                    </>
                )
            )}

            {/* Modals & Dialogs */}
            <PublisherDetailModals
                data={data}
                actionLoading={actionLoading}
                previewFile={previewFile}
                setPreviewFile={setPreviewFile}
                showDeleteModal={showDeleteModal}
                setShowDeleteModal={(open) => {
                    setShowDeleteModal(open);
                    if (open) setDeleteDraftError("");
                }}
                handleDeleteDraft={handleDeleteDraft}
                deleteDraftError={deleteDraftError}
                showCancelModal={showCancelModal}
                setShowCancelModal={(open) => {
                    setShowCancelModal(open);
                    if (open) setCancelRegistrationError("");
                }}
                cancelReason={cancelReason}
                setCancelReason={setCancelReason}
                handleCancelRegistration={handleCancelRegistration}
                cancelRegistrationError={cancelRegistrationError}
                physicalReceiptUrl={physicalReceiptUrl}
                setPhysicalReceiptUrl={setPhysicalReceiptUrl}
                showReceipt={showReceipt}
                setShowReceipt={setShowReceipt}
                showShippingLabel={showShippingLabel}
                setShowShippingLabel={setShowShippingLabel}
                // Server mencatat unduhan ini; salin ke layar agar tombol konfirmasi pengiriman langsung terbuka.
                onLabelDownloaded={() => setData((current) => ({
                    ...current,
                    foreign_metadata: { ...current.foreign_metadata, shipping_label_downloaded_at: new Date().toISOString() },
                }))}
                onReceiptClose={() => {
                    setShowReceipt(false);
                    if (location.state?.showReceipt) {
                        navigate(location.pathname, {
                            replace: true,
                            state: {},
                        });
                    }
                }}
            />
        </div>
    );
}

export default PublisherRegistrationDetailPage;
