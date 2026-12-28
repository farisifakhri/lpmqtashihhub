import React, { useCallback, useEffect, useState, useContext } from "react";
import { useSearchParams } from "react-router-dom";
import {
    Building2,
    ShieldCheck,
    CheckCircle2,
    AlertTriangle,
    XCircle,
    Search,
    RefreshCw,
    FileText,
    Download,
    ExternalLink,
    AlertCircle,
    Eye,
    Calendar,
    Award,
    Clock,
    X,
    Building,
    Landmark,
    KeyRound,
    Copy,
    Check,
    Edit3,
} from "lucide-react";
import { AuthContext } from "@/features/auth/AuthContext";
import { publisherRegistrationApi } from "@/api/publisher-registration.api";
import { AccountSlaSummary } from "@/components/common/AccountSlaSummary";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { showToast } from "@/components/ui/toast";
import { PrivateFileViewer } from "@/components/common/PrivateFileViewer";
import { ConfirmationSummaryDialog } from "@/components/common/ConfirmationSummaryDialog";
import { invalidateQueueCounts } from "@/api/queue.api";
import { formatJakartaDateTime } from "@/lib/jakarta-time";

const STATUS_TABS = [
    { id: "SEMUA", label: "Semua Permohonan" },
    { id: "DIAJUKAN", label: "Menunggu Verifikasi" },
    { id: "PERLU_PERBAIKAN", label: "Perlu Perbaikan" },
    { id: "DISETUJUI", label: "Disetujui" },
    { id: "DITOLAK", label: "Ditolak" },
];

const STATUS_BADGES = {
    DIAJUKAN: {
        label: "Menunggu Verifikasi",
        badgeClass: "bg-brand-50 text-brand-800 border-brand-200",
        icon: Clock,
    },
    PERLU_PERBAIKAN: {
        label: "Perlu Perbaikan",
        badgeClass: "bg-civic-warningSoft text-civic-warning border-civic-warningLine",
        icon: AlertTriangle,
    },
    DISETUJUI: {
        label: "Disetujui",
        badgeClass: "bg-brand-50 text-brand-900 border-brand-300",
        icon: CheckCircle2,
    },
    DITOLAK: {
        label: "Ditolak",
        badgeClass: "bg-civic-dangerSoft text-civic-danger border-civic-dangerLine",
        icon: XCircle,
    },
};

const DOC_TYPE_LABELS = {
    SURAT_PENDAFTARAN: "Surat Permohonan Pendaftaran",
    AKTA_NOTARIS: "Akta Notaris & SK Kemenkumham",
    PROFIL: "Profil Instansi / Perusahaan",
    NPWP: "NPWP Badan Usaha",
    NIB: "Nomor Induk Berusaha (NIB)",
    KTP_PENANGGUNG_JAWAB: "KTP Pimpinan / Penanggung Jawab",
};

export const PublisherVerificationPage = () => {
    const authContext = useContext(AuthContext);
    const currentUser = authContext?.currentUser || null;
    const userRoles = currentUser?.roles || (currentUser?.role ? [currentUser.role] : []);
    const isSuperAdmin = !authContext || userRoles.includes("SUPERADMIN") || currentUser?.role === "SUPERADMIN";

    const [searchParams] = useSearchParams();
    const urlPubTab = searchParams.get("tab");
    const urlPubSearch = searchParams.get("search") || "";
    const [selectedStatus, setSelectedStatus] = useState(
        STATUS_TABS.some((t) => t.id === urlPubTab) ? urlPubTab : "DIAJUKAN"
    );
    const [searchTerm, setSearchTerm] = useState(urlPubSearch);
    const [activeSearch, setActiveSearch] = useState(urlPubSearch);

    useEffect(() => {
        const nextTab = searchParams.get("tab");
        const nextSearch = searchParams.get("search");
        if (nextTab && STATUS_TABS.some((t) => t.id === nextTab) && nextTab !== selectedStatus) {
            setSelectedStatus(nextTab);
            setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
        }
        if (nextSearch !== null && nextSearch !== activeSearch) {
            setSearchTerm(nextSearch);
            setActiveSearch(nextSearch);
            setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
        }
    }, [searchParams]);
    const [items, setItems] = useState([]);
    const [pagination, setPagination] = useState({
        page: 1,
        limit: 10,
        total_records: 0,
        total_pages: 1,
    });
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState("");
    const [successMessage, setSuccessMessage] = useState("");

    // Modal Detail State
    const [selectedId, setSelectedId] = useState(null);
    const [detailData, setDetailData] = useState(null);
    const [detailLoading, setDetailLoading] = useState(false);
    const [detailError, setDetailError] = useState("");

    // Preview File Modal State
    const [previewDoc, setPreviewDoc] = useState(null);

    // Decision Form State
    const [decisionType, setDecisionType] = useState("SETUJUI");
    const [decisionReason, setDecisionReason] = useState("");
    const [revisionDocumentTypes, setRevisionDocumentTypes] = useState([]);
    const [isSubmittingDecision, setIsSubmittingDecision] = useState(false);
    const [decisionError, setDecisionError] = useState("");
    const [showConfirmDialog, setShowConfirmDialog] = useState(false);

    // Token Perbaikan Output State (untuk kemudahan admin menyalin token/tautan)
    const [issuedRevisionInfo, setIssuedRevisionInfo] = useState(null);
    const [isResendingToken, setIsResendingToken] = useState(false);
    const [copiedRevisionLink, setCopiedRevisionLink] = useState(false);

    // Super Admin Edit Data State
    const [editTarget, setEditTarget] = useState(null);
    const [editForm, setEditForm] = useState({
        name: "",
        publisher_type: "PERUSAHAAN",
        address: "",
        pic_name: "",
        pic_phone: "",
        email: "",
        npwp: "",
        nib: "",
        reason: "",
    });
    const [isSavingEdit, setIsSavingEdit] = useState(false);
    const [editError, setEditError] = useState("");

    const fillEditForm = (d) => setEditForm({
        name: d.nama_penerbit || "",
        publisher_type: d.jenis_penerbit || "PERUSAHAAN",
        address: d.alamat_lengkap || "",
        pic_name: d.nama_penanggung_jawab || "",
        pic_phone: d.telepon_penanggung_jawab || "",
        email: d.email || "",
        npwp: d.npwp || "",
        nib: d.nib || "",
        reason: "",
    });

    // Item list hanya memuat ringkasan; data lengkap diambil dari detail.
    const openEditModal = async (reg) => {
        setEditTarget({ id: reg.id, name: reg.nama_penerbit, registration_code: reg.kode_pendaftaran });
        setEditError("");
        fillEditForm(reg);
        try {
            const res = await publisherRegistrationApi.getAdminDetail(reg.id);
            if (res?.data) fillEditForm(res.data);
        } catch (err) {
            setEditError(err.message || "Gagal memuat data pendaftaran.");
        }
    };

    const handleSaveEdit = async (e) => {
        e.preventDefault();
        if (!editForm.reason || editForm.reason.trim().length < 10) {
            setEditError("Alasan perbaikan data pendaftaran wajib diisi minimal 10 karakter.");
            return;
        }

        setIsSavingEdit(true);
        setEditError("");
        try {
            await publisherRegistrationApi.adminEditRegistration(editTarget.id, editForm);
            setSuccessMessage(`Data pendaftaran ${editTarget.name} berhasil diperbarui oleh Administrator.`);
            setEditTarget(null);
            loadRegistrations();
        } catch (err) {
            setEditError(err.message || "Gagal menyimpan perubahan data pendaftaran.");
        } finally {
            setIsSavingEdit(false);
        }
    };

    // Load list from backend
    const listRequestId = React.useRef(0);
    const loadRegistrations = useCallback(async () => {
        const req = ++listRequestId.current;
        setIsLoading(true);
        setError("");
        try {
            const res = await publisherRegistrationApi.listAdmin({
                status: selectedStatus,
                search: activeSearch,
                page: pagination.page,
                limit: 10,
            });
            if (req !== listRequestId.current) return;
            setItems(res.data || []);
            if (res.pagination) {
                setPagination((prev) => ({
                    ...prev,
                    page: res.pagination.page,
                    limit: res.pagination.limit,
                    total_records: res.pagination.total_records,
                    total_pages: res.pagination.total_pages,
                }));
            }
        } catch (err) {
            if (req === listRequestId.current) {
                setError(err.message || "Gagal memuat daftar pendaftaran penerbit.");
            }
        } finally {
            if (req === listRequestId.current) {
                setIsLoading(false);
            }
        }
    }, [selectedStatus, activeSearch, pagination.page]);

    useEffect(() => {
        loadRegistrations();
        return () => { listRequestId.current += 1; };
    }, [loadRegistrations]);

    // Search debounce
    useEffect(() => {
        const timer = setTimeout(() => {
            const next = searchTerm.trim();
            setActiveSearch((prev) => {
                if (prev === next) return prev;
                setPagination((p) => ({ ...p, page: 1 }));
                return next;
            });
        }, 350);
        return () => clearTimeout(timer);
    }, [searchTerm]);

    // Load detail
    const openDetailModal = async (id) => {
        setSelectedId(id);
        setDetailData(null);
        setDetailError("");
        setDecisionType("SETUJUI");
        setDecisionReason("");
        setRevisionDocumentTypes([]);
        setDecisionError("");
        setDetailLoading(true);

        try {
            const res = await publisherRegistrationApi.getAdminDetail(id);
            if (res?.success && res?.data) {
                setDetailData(res.data);
                setRevisionDocumentTypes(
                    Array.isArray(res.data.dokumen_perlu_diperbaiki)
                        ? res.data.dokumen_perlu_diperbaiki
                        : []
                );
            } else {
                throw new Error(res?.message || "Gagal memuat detail pendaftaran.");
            }
        } catch (err) {
            setDetailError(err.message || "Rincian pendaftaran tidak dapat dimuat.");
        } finally {
            setDetailLoading(false);
        }
    };

    const closeDetailModal = () => {
        setSelectedId(null);
        setDetailData(null);
        setPreviewDoc(null);
        setRevisionDocumentTypes([]);
        setDecisionError("");
    };

    // Handle submit decision
    const handleSubmitDecision = async () => {
        if (!detailData) return;

        // Validasi alasan wajib untuk PERLU_PERBAIKAN dan TOLAK
        if (decisionType !== "SETUJUI" && (!decisionReason || !decisionReason.trim())) {
            setDecisionError(
                `Alasan wajib dicantumkan jika keputusan adalah ${
                    decisionType === "PERLU_PERBAIKAN" ? "Perlu Perbaikan" : "Tolak"
                }.`
            );
            return;
        }

        setDecisionError("");
        setIsSubmittingDecision(true);

        try {
            const res = await publisherRegistrationApi.decideAdmin(detailData.id, {
                keputusan: decisionType,
                alasan: decisionReason.trim() || null,
                dokumen_perlu_diperbaiki:
                    decisionType === "PERLU_PERBAIKAN" ? revisionDocumentTypes : [],
                versi: detailData.versi,
            });
            invalidateQueueCounts();

            const decisionLabel =
                decisionType === "SETUJUI"
                    ? "disetujui"
                    : decisionType === "PERLU_PERBAIKAN"
                    ? "diminta perbaikan berkas"
                    : "ditolak";

            const emailNotice = decisionType === "PERLU_PERBAIKAN"
                ? res?.data?.email_status === "SENT"
                    ? ` Email revisi berhasil dikirim ke ${res.data.email_recipient || detailData.email}.`
                    : res?.data?.email_status === "SIMULATED"
                        ? " Email revisi masih dalam mode simulasi dan belum dikirim ke penerbit."
                        : " Putusan tersimpan, tetapi email revisi gagal dikirim. Terbitkan ulang tautan setelah memeriksa konfigurasi email."
                : "";
            setSuccessMessage(
                `Pendaftaran ${detailData.nama_penerbit} (${detailData.kode_pendaftaran}) berhasil ${decisionLabel}.${emailNotice}`
            );

            // Simpan info token perbaikan jika ada
            if (decisionType === "PERLU_PERBAIKAN" && res?.data?.revision_token) {
                setIssuedRevisionInfo({
                    token: res.data.revision_token,
                    url: res.data.revision_url,
                    publisherName: detailData.nama_penerbit,
                    code: detailData.kode_pendaftaran,
                });
            }

            closeDetailModal();
            setShowConfirmDialog(false);
            loadRegistrations();
        } catch (err) {
            const code = err.data?.code || err.code;
            if (code === "VERSION_CONFLICT" || err.status === 409) {
                setShowConfirmDialog(false);
                setDecisionError(
                    "Konflik Versi: Data pendaftaran ini telah diperbarui oleh petugas lain. Halaman akan memuat ulang data terbaru."
                );
                // Muat ulang data terbaru
                setTimeout(() => {
                    openDetailModal(detailData.id);
                    loadRegistrations();
                }, 1500);
            } else {
                setDecisionError(
                    err.message || "Gagal menyimpan keputusan pendaftaran penerbit."
                );
            }
        } finally {
            setIsSubmittingDecision(false);
        }
    };

    const decisionRequirementsMet = decisionType === "SETUJUI" || Boolean(decisionReason.trim());

    const handleCopyRevisionUrl = async (url) => {
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            setCopiedRevisionLink(true);
            setTimeout(() => setCopiedRevisionLink(false), 2500);
        } catch {
            // fallback
        }
    };

    const handleResendRevisionToken = async () => {
        if (!detailData?.id) return;
        setIsResendingToken(true);
        try {
            const res = await publisherRegistrationApi.resendRevisionToken(detailData.id);
            if (res?.success && res?.data) {
                setIssuedRevisionInfo({
                    token: res.data.revision_token,
                    url: res.data.revision_url,
                    publisherName: detailData.nama_penerbit,
                    code: detailData.kode_pendaftaran,
                });
                const emailNotice = res.data.email_status === "SENT"
                    ? ` Email revisi dikirim ke ${res.data.email_recipient || detailData.email}.`
                    : res.data.email_status === "SIMULATED"
                        ? " Email masih dalam mode simulasi dan belum dikirim ke penerbit."
                        : " Email gagal dikirim. Tautan dapat dibagikan manual setelah konfigurasi email diperiksa.";
                setSuccessMessage(`Token perbaikan baru untuk ${detailData.nama_penerbit} berhasil diterbitkan.${emailNotice}`);
                openDetailModal(detailData.id);
            }
        } catch (err) {
            showToast(err.message || "Gagal menerbitkan ulang token perbaikan.");
        } finally {
            setIsResendingToken(false);
        }
    };

    const handleDownloadDoc = async (doc) => {
        if (!detailData || !doc) return;
        try {
            await publisherRegistrationApi.downloadDocument(
                detailData.id,
                doc.id,
                doc.nama_asli || `${doc.tipe}.pdf`
            );
        } catch (err) {
            showToast(err.message || "Gagal mengunduh dokumen.");
        }
    };

    const handleDownloadCert = async () => {
        if (!detailData) return;
        try {
            await publisherRegistrationApi.downloadCertificate(
                detailData.id,
                `sertifikat-${detailData.kode_pendaftaran}.pdf`
            );
        } catch (err) {
            showToast(err.message || "Gagal mengunduh sertifikat penerbit.");
        }
    };

    return (
        <div className="space-y-6 animate-page-in">
            <PageHeader
                title="Verifikasi Pendaftaran Penerbit"
                subtitle="Pemeriksaan berkas legalitas, peninjauan potensi risiko keamanan berkas, dan pengambilan keputusan persetujuan pendaftaran akun penerbit mushaf Al-Qur'an."
                actions={(
                    <Button variant="outline" size="sm" disabled={isLoading} onClick={loadRegistrations}>
                        <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
                        Muat Ulang
                    </Button>
                )}
            />

            {/* Alert Notifikasi Sukses / Error */}
            {successMessage && (
                <div
                    role="status"
                    className="p-4 rounded-xl bg-brand-50 border border-brand-200 text-brand-900 text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 animate-fadeIn"
                >
                    <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-brand-700 flex-shrink-0" />
                        <span>{successMessage}</span>
                    </div>
                    <button
                        type="button"
                        onClick={() => setSuccessMessage("")}
                        className="text-brand-700 hover:text-brand-900 text-xs font-bold cursor-pointer"
                    >
                        Tutup
                    </button>
                </div>
            )}

            {/* Banner Khusus: Token & Tautan Perbaikan Diterbitkan */}
            {issuedRevisionInfo && (
                <div
                    role="region"
                    aria-label="Informasi Tautan Perbaikan"
                    className="p-4 sm:p-5 rounded-2xl bg-civic-warningSoft border border-civic-warningLine text-ink space-y-3 animate-fadeIn shadow-2xs"
                >
                    <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                            <div className="w-8 h-8 rounded-lg bg-surface border border-civic-warningLine flex items-center justify-center text-civic-warning shrink-0">
                                <KeyRound className="w-4 h-4" />
                            </div>
                            <div>
                                <h3 className="text-xs sm:text-sm font-bold text-ink">
                                    Tautan & Token Perbaikan Resmi Diterbitkan
                                </h3>
                                <p className="text-2xs text-ink-muted">
                                    Pemohon: <strong>{issuedRevisionInfo.publisherName}</strong> ({issuedRevisionInfo.code}) · Berlaku 14 hari
                                </p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => setIssuedRevisionInfo(null)}
                            className="p-1 rounded-lg text-ink-muted hover:text-ink transition-colors cursor-pointer"
                            aria-label="Tutup Informasi Token"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>

                    <div className="p-3 rounded-xl bg-surface border border-line space-y-2">
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2">
                            <span className="text-xs font-mono text-ink truncate select-all">
                                {issuedRevisionInfo.url}
                            </span>
                            <button
                                type="button"
                                onClick={() => handleCopyRevisionUrl(issuedRevisionInfo.url)}
                                className="px-3 py-1.5 rounded-lg text-xs font-bold text-white bg-brand-fill hover:bg-brand-fill-hover transition-colors flex items-center justify-center gap-1.5 shrink-0 cursor-pointer shadow-2xs"
                            >
                                {copiedRevisionLink ? (
                                    <>
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Tersalin!</span>
                                    </>
                                ) : (
                                    <>
                                        <Copy className="w-3.5 h-3.5" />
                                        <span>Salin Tautan</span>
                                    </>
                                )}
                            </button>
                        </div>
                        <p className="text-2xs text-ink-muted">
                            Token: <code className="font-mono text-xs text-brand-fg select-all">{issuedRevisionInfo.token}</code>
                        </p>
                    </div>
                </div>
            )}

            {error && (
                <div
                    role="alert"
                    className="p-4 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs sm:text-sm flex items-center gap-2.5 animate-fadeIn"
                >
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{error}</span>
                </div>
            )}

            {/* Filter Status Tabs & Search */}
            <div className="rounded-xl border border-line bg-surface p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    {/* Tabs Status */}
                    <div className="flex flex-wrap items-center gap-1.5 p-1 rounded-xl bg-surface-subtle border border-line/70">
                        {STATUS_TABS.map((tab) => {
                            const active = selectedStatus === tab.id;
                            return (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => {
                                        setSelectedStatus(tab.id);
                                        setPagination((p) => ({ ...p, page: 1 }));
                                    }}
                                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                                        active
                                            ? "bg-surface text-brand-800 shadow-2xs border border-line/60"
                                            : "text-ink-muted hover:text-ink"
                                    }`}
                                >
                                    {tab.label}
                                </button>
                            );
                        })}
                    </div>

                    {/* Search Input */}
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            const next = searchTerm.trim().replace(/\s+/g, " ");
                            if (pagination.page !== 1) {
                                setPagination((p) => ({ ...p, page: 1 }));
                            }
                            if (activeSearch === next && pagination.page === 1) {
                                loadRegistrations();
                            } else {
                                setActiveSearch(next);
                            }
                        }}
                        className="flex items-center gap-2 w-full sm:w-auto sm:min-w-80"
                    >
                        <div className="relative flex-1">
                            <input
                                type="text"
                                aria-label="Cari pendaftaran penerbit"
                                value={searchTerm}
                                onChange={(e) => {
                                    const next = e.target.value;
                                    setSearchTerm(next);
                                    if (!next.trim() && activeSearch) {
                                        setActiveSearch("");
                                        setPagination((p) => ({ ...p, page: 1 }));
                                    }
                                }}
                                placeholder="Cari nama PT/lembaga, PIC, kode, email, NPWP, NIB..."
                                className="w-full pl-9 pr-8 py-2 text-xs bg-canvas focus:bg-surface border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-fg transition-all text-ink placeholder:text-ink-muted"
                            />
                            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-2.5 pointer-events-none" />
                            {searchTerm && (
                                <button
                                    type="button"
                                    aria-label="Hapus pencarian pendaftaran penerbit"
                                    onClick={() => {
                                        setSearchTerm("");
                                        setActiveSearch("");
                                        setPagination((p) => ({ ...p, page: 1 }));
                                    }}
                                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink p-0.5 cursor-pointer"
                                >
                                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                            )}
                        </div>
                        <Button type="submit" variant="outline" size="sm" className="shrink-0 text-xs">
                            Cari
                        </Button>
                    </form>
                </div>

                <div className="text-2xs text-ink-muted flex items-center justify-between border-t border-line/60 pt-2.5">
                    <span>
                        Menampilkan <strong>{items.length}</strong> dari <strong>{pagination.total_records}</strong> permohonan pendaftaran.
                    </span>
                    <span>Hak verifikasi: Super Admin dan Helper Admin</span>
                </div>
            </div>

            {/* DAFTAR PENDAFTARAN PENERBIT */}
            {isLoading ? (
                <div className="p-12 text-center rounded-2xl border border-line bg-surface space-y-3">
                    <RefreshCw className="w-7 h-7 animate-spin text-brand-700 mx-auto" />
                    <p className="text-xs text-ink-muted font-medium">
                        Memuat data pendaftaran penerbit dari server...
                    </p>
                </div>
            ) : items.length === 0 ? (
                <EmptyState
                    icon={<ShieldCheck />}
                    title="Tidak ada data pendaftaran penerbit"
                    description={`Tidak ada pendaftaran yang sesuai dengan filter "${
                        STATUS_TABS.find((t) => t.id === selectedStatus)?.label
                    }"${activeSearch ? ` dan kata kunci "${activeSearch}"` : ""}.`}
                />
            ) : (
                <div className="space-y-3">
                    {items.map((reg) => {
                        const statusConfig = STATUS_BADGES[reg.status] || {
                            label: reg.status,
                            badgeClass: "bg-surface-subtle text-ink border-line",
                            icon: Clock,
                        };
                        const StatusIcon = statusConfig.icon;

                        return (
                            <article
                                key={reg.id}
                                className="rounded-xl border border-line bg-surface p-4 sm:p-5 hover:border-brand-600/30 transition-all shadow-2xs"
                            >
                                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                                    <div className="flex items-start gap-3 min-w-0">
                                        <div className="rounded-xl bg-brand-50 p-2.5 text-brand-800 border border-brand-100 shrink-0 mt-0.5">
                                            {reg.jenis_penerbit === "LEMBAGA_PEMERINTAH" ? (
                                                <Landmark className="h-5 w-5" />
                                            ) : (
                                                <Building2 className="h-5 w-5" />
                                            )}
                                        </div>

                                        <div className="min-w-0 space-y-1">
                                            <div className="flex flex-wrap items-center gap-2">
                                                <h2 className="font-bold text-ink text-sm sm:text-base leading-tight">
                                                    {reg.nama_penerbit}
                                                </h2>
                                                <span className="font-mono text-2xs font-bold px-2 py-0.5 rounded-md bg-surface-subtle border border-line text-ink-muted">
                                                    {reg.kode_pendaftaran}
                                                </span>
                                            </div>

                                            <p className="text-xs text-ink-muted">
                                                <span>{reg.jenis_penerbit}</span>
                                                {reg.email && <span> · {reg.email}</span>}
                                            </p>

                                            <div className="flex flex-wrap items-center gap-3 text-2xs text-ink-muted pt-1">
                                                <span className="flex items-center gap-1">
                                                    <Calendar className="w-3.5 h-3.5 text-brand-fg" />
                                                    Diajukan:{" "}
                                                    {reg.created_at
                                                        ? new Date(reg.created_at).toLocaleDateString("id-ID")
                                                        : "-"}
                                                </span>
                                                <span>Versi: #{reg.versi}</span>
                                                {reg.sla && (
                                                    <AccountSlaSummary sla={reg.sla} className="w-full max-w-sm" showProgress={false} />
                                                )}

                                                {/* Peringatan Keamanan: Tautan Terdeteksi */}
                                                {reg.tautan_terdeteksi && (
                                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-civic-warningSoft text-civic-warning border border-civic-warningLine font-bold text-2xs">
                                                        <AlertTriangle className="w-3 h-3" />
                                                        Ada Tautan di Dokumen
                                                    </span>
                                                )}
                                            </div>
                                        </div>
                                    </div>

                                    {/* Kolom Kanan: Status & Tombol Aksi */}
                                    <div className="flex sm:flex-col items-center sm:items-end justify-between gap-2 shrink-0">
                                        <span
                                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${statusConfig.badgeClass}`}
                                        >
                                            <StatusIcon className="w-3.5 h-3.5" />
                                            <span>{statusConfig.label}</span>
                                        </span>

                                        <div className="flex items-center gap-1.5">
                                            {isSuperAdmin && (
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={() => openEditModal(reg)}
                                                    className="cursor-pointer text-xs"
                                                >
                                                    <Edit3 className="w-3.5 h-3.5 mr-1" />
                                                    <span>Edit Data</span>
                                                </Button>
                                            )}
                                            <Button
                                                size="sm"
                                                onClick={() => openDetailModal(reg.id)}
                                                className="cursor-pointer text-xs"
                                            >
                                                <Eye className="w-3.5 h-3.5 mr-1" />
                                                <span>{reg.status === "DIAJUKAN" ? "Periksa & Putuskan" : "Lihat Detail"}</span>
                                            </Button>
                                        </div>
                                    </div>
                                </div>
                            </article>
                        );
                    })}

                    {/* Kontrol Paginasi Server */}
                    <div className="flex items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 text-xs sm:text-sm">
                        <span className="text-ink-muted">
                            Halaman <strong>{pagination.page}</strong> dari <strong>{pagination.total_pages || 1}</strong>
                        </span>
                        <div className="flex gap-2">
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={isLoading || pagination.page <= 1}
                                onClick={() =>
                                    setPagination((prev) => ({
                                        ...prev,
                                        page: Math.max(1, prev.page - 1),
                                    }))
                                }
                            >
                                Sebelumnya
                            </Button>
                            <Button
                                variant="outline"
                                size="sm"
                                disabled={isLoading || pagination.page >= pagination.total_pages}
                                onClick={() =>
                                    setPagination((prev) => ({
                                        ...prev,
                                        page: prev.page + 1,
                                    }))
                                }
                            >
                                Berikutnya
                            </Button>
                        </div>
                    </div>
                </div>
            )}

            {/* MODAL DETAIL PENDAFTARAN & PENGAMBILAN KEPUTUSAN */}
            {selectedId && (
                <div
                    data-testid="registration-detail-modal"
                    className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto animate-fadeIn"
                >
                    <div className="w-full max-w-4xl bg-surface rounded-2xl shadow-xl border border-line flex flex-col max-h-[92vh] overflow-hidden my-auto">
                        {/* Header Modal */}
                        <div className="p-4 sm:p-5 border-b border-line flex items-center justify-between bg-surface shrink-0">
                            <div>
                                <span className="text-2xs font-bold uppercase tracking-wider text-brand-fg">
                                    Verifikasi Berkas & Keputusan
                                </span>
                                <h2 className="text-lg font-bold text-ink">
                                    {detailData?.nama_penerbit || "Memuat detail..."}
                                </h2>
                            </div>
                            <button
                                type="button"
                                onClick={closeDetailModal}
                                className="p-2 rounded-xl text-ink-muted hover:text-ink hover:bg-surface-subtle transition-colors cursor-pointer"
                                aria-label="Tutup Detail"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        {/* Konten Scroll Modal */}
                        <div className="p-4 sm:p-6 overflow-y-auto space-y-6">
                            {detailLoading ? (
                                <div className="p-12 text-center space-y-3">
                                    <RefreshCw className="w-6 h-6 animate-spin text-brand-700 mx-auto" />
                                    <p className="text-xs text-ink-muted font-medium">
                                        Memuat rincian lengkap berkas pendaftaran...
                                    </p>
                                </div>
                            ) : detailError ? (
                                <div className="p-4 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs">
                                    {detailError}
                                </div>
                            ) : detailData ? (
                                <>
                                    {/* 1. INFORMASI LEGALITAS & PENGIRIMAN */}
                                    <div className="space-y-3">
                                        <p className="text-xs font-bold uppercase tracking-wider text-brand-fg">
                                            1. Data Identitas Legalitas & Alamat Pengiriman Fisik
                                        </p>

                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 rounded-xl bg-surface-subtle border border-line text-xs">
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Kode Pendaftaran
                                                </span>
                                                <span className="font-mono font-bold text-ink">
                                                    {detailData.kode_pendaftaran}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Jenis Badan Usaha
                                                </span>
                                                <span className="font-semibold text-ink">
                                                    {detailData.jenis_penerbit}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Status Permohonan
                                                </span>
                                                <span className="font-semibold text-ink">
                                                    {STATUS_BADGES[detailData.status]?.label || detailData.status}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    NPWP Badan
                                                </span>
                                                <span className="font-mono font-semibold text-ink">
                                                    {detailData.npwp || "-"}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    NIB (OSS)
                                                </span>
                                                <span className="font-mono font-semibold text-ink">
                                                    {detailData.nib || "- (Bukan Perusahaan)"}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Versi Pengajuan
                                                </span>
                                                <span className="font-semibold text-ink">
                                                    Versi #{detailData.versi}
                                                </span>
                                            </div>
                                            <div className="sm:col-span-2 lg:col-span-3">
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Alamat Lengkap Kantor (Alamat Pengiriman Naskah Fisik)
                                                </span>
                                                <span className="font-medium text-ink leading-relaxed">
                                                    {detailData.alamat_lengkap}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Penanggung Jawab (PIC)
                                                </span>
                                                <span className="font-semibold text-ink">
                                                    {detailData.nama_penanggung_jawab}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Nomor WhatsApp / HP
                                                </span>
                                                <span className="font-mono text-ink">
                                                    {detailData.telepon_penanggung_jawab}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Email Resmi
                                                </span>
                                                <span className="text-ink">
                                                    {detailData.email}
                                                </span>
                                            </div>
                                            <div>
                                                <span className="text-2xs font-bold uppercase tracking-wider text-ink-muted block">
                                                    Persetujuan Syarat & Kebijakan Privasi
                                                </span>
                                                <span className="text-ink">
                                                    {detailData.persetujuan_kebijakan
                                                        ? `Versi ${detailData.persetujuan_kebijakan.versi}, disetujui ${formatJakartaDateTime(detailData.persetujuan_kebijakan.waktu)}`
                                                        : "Tidak tercatat"}
                                                </span>
                                            </div>
                                        </div>

                                        {/* Status Token Perbaikan & Aksi Terbitkan Ulang (Jika status PERLU_PERBAIKAN) */}
                                        {detailData.status === "PERLU_PERBAIKAN" && (
                                            <div className="p-3.5 rounded-xl bg-civic-warningSoft border border-civic-warningLine flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-1.5 font-bold text-civic-warning">
                                                        <KeyRound className="w-4 h-4" />
                                                        <span>Status Token Perbaikan</span>
                                                    </div>
                                                    <p className="text-2xs text-ink-muted">
                                                        {detailData.revision_token_info ? (
                                                            <>
                                                                Status:{" "}
                                                                <strong className="text-ink">
                                                                    {detailData.revision_token_info.is_active
                                                                        ? "Aktif (Menunggu Penerbit Unggah Revisi)"
                                                                        : detailData.revision_token_info.used_at
                                                                        ? "Telah Digunakan"
                                                                        : "Kedaluwarsa"}
                                                                </strong>
                                                                {detailData.revision_token_info.expires_at && (
                                                                    <span>
                                                                        {" "}· Masa berlaku hingga:{" "}
                                                                        {new Date(detailData.revision_token_info.expires_at).toLocaleDateString("id-ID", {
                                                                            day: "numeric",
                                                                            month: "short",
                                                                            year: "numeric",
                                                                            hour: "2-digit",
                                                                            minute: "2-digit",
                                                                        })}
                                                                    </span>
                                                                )}
                                                            </>
                                                        ) : (
                                                            "Token perbaikan telah digenerate saat permohonan diminta perbaikan."
                                                        )}
                                                    </p>
                                                </div>

                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    disabled={isResendingToken}
                                                    onClick={handleResendRevisionToken}
                                                    className="cursor-pointer text-xs shrink-0"
                                                >
                                                    {isResendingToken ? (
                                                        <RefreshCw className="w-3.5 h-3.5 animate-spin mr-1.5" />
                                                    ) : (
                                                        <KeyRound className="w-3.5 h-3.5 mr-1.5 text-brand-fg" />
                                                    )}
                                                    <span>{isResendingToken ? "Menerbitkan..." : "Terbitkan Ulang Token"}</span>
                                                </Button>
                                            </div>
                                        )}
                                    </div>

                                    {/* 2. DAFTAR DOKUMEN & PENGAWASAN KEAMANAN BERKAS */}
                                    <div className="space-y-3">
                                        <div className="flex items-center justify-between">
                                            <p className="text-xs font-bold uppercase tracking-wider text-brand-fg">
                                                2. Dokumen Persyaratan & Penanda Keamanan Berkas
                                            </p>
                                            {detailData.status === "DISETUJUI" && (
                                                <Button
                                                    variant="outline"
                                                    size="sm"
                                                    onClick={handleDownloadCert}
                                                    className="cursor-pointer text-xs"
                                                >
                                                    <Award className="w-3.5 h-3.5 mr-1 text-brand-700" />
                                                    <span>Unduh Sertifikat Penerbit</span>
                                                </Button>
                                            )}
                                        </div>

                                        <div className="space-y-2.5">
                                            {detailData.dokumen?.map((doc) => {
                                                const label = DOC_TYPE_LABELS[doc.tipe] || doc.tipe;
                                                const isKtp = doc.tipe === "KTP_PENANGGUNG_JAWAB";
                                                const isPreviewActive = previewDoc?.id === doc.id;

                                                return (
                                                    <div
                                                        key={doc.id}
                                                        className="space-y-2.5"
                                                    >
                                                        <div className="p-3.5 rounded-xl border border-line bg-surface hover:bg-surface-subtle/50 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                                            <div className="space-y-1 min-w-0">
                                                                <div className="flex items-center gap-2">
                                                                    <FileText className="w-4 h-4 text-brand-800 shrink-0" />
                                                                    <span className="text-xs font-bold text-ink">
                                                                        {label}
                                                                    </span>
                                                                    {isKtp && (
                                                                        <span className="text-2xs font-semibold px-2 py-0.5 rounded bg-surface-subtle border border-line text-ink-muted">
                                                                            Audit Terpantau
                                                                        </span>
                                                                    )}
                                                                </div>
                                                                <p className="text-2xs text-ink-muted truncate">
                                                                    Nama file: {doc.nama_asli} ·{" "}
                                                                    {Math.round((doc.ukuran_bytes || 0) / 1024)} KB
                                                                </p>

                                                                {/* Indikator Peringatan Tautan Terdeteksi */}
                                                                {doc.tautan_terdeteksi && (
                                                                    <div className="p-2 rounded-lg bg-civic-warningSoft border border-civic-warningLine text-2xs text-civic-warning space-y-1">
                                                                        <div className="flex items-center gap-1.5 font-bold">
                                                                            <AlertTriangle className="w-3.5 h-3.5" />
                                                                            <span>Peringatan Keamanan: Terdeteksi Tautan URL di Dokumen</span>
                                                                        </div>
                                                                        {doc.daftar_tautan?.length > 0 && (
                                                                            <ul className="list-disc pl-4 text-ink-muted">
                                                                                {doc.daftar_tautan.map((url, idx) => (
                                                                                    <li key={idx} className="break-all font-mono text-2xs">
                                                                                        {url}
                                                                                    </li>
                                                                                ))}
                                                                            </ul>
                                                                        )}
                                                                    </div>
                                                                )}
                                                            </div>

                                                            {/* Aksi Berkas */}
                                                            <div className="flex items-center gap-2 shrink-0">
                                                                <Button
                                                                    variant="outline"
                                                                    size="sm"
                                                                    onClick={() => setPreviewDoc(doc)}
                                                                    className="text-xs cursor-pointer"
                                                                >
                                                                    <Eye className="w-3.5 h-3.5 mr-1" />
                                                                    <span>Pratinjau</span>
                                                                </Button>

                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    onClick={() => handleDownloadDoc(doc)}
                                                                    className="text-xs cursor-pointer"
                                                                    title="Unduh berkas ke komputer"
                                                                >
                                                                    <Download className="w-3.5 h-3.5 mr-1" />
                                                                    <span>Unduh</span>
                                                                </Button>
                                                            </div>
                                                        </div>

                                                        {isPreviewActive && (
                                                            <div className="space-y-2 rounded-xl border border-brand-200 bg-brand-50/30 p-3">
                                                                <div className="flex items-center justify-between">
                                                                    <span className="text-xs font-bold text-ink">
                                                                        Pratinjau Dokumen Aman: {label}
                                                                    </span>
                                                                    <button
                                                                        type="button"
                                                                        onClick={() => setPreviewDoc(null)}
                                                                        className="text-xs text-ink-muted hover:text-ink cursor-pointer"
                                                                    >
                                                                        Tutup Pratinjau
                                                                    </button>
                                                                </div>
                                                                <PrivateFileViewer
                                                                    fileId={doc.id}
                                                                    endpoint={`/admin/publisher-registrations/${encodeURIComponent(detailData.id)}/documents/${encodeURIComponent(doc.id)}`}
                                                                    fileName={doc.nama_asli}
                                                                    mimeType={doc.mime_type}
                                                                    height="420px"
                                                                />
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    {/* 3. FORM PENGAMBILAN KEPUTUSAN VERIFIKASI */}
                                    {detailData.status === "DIAJUKAN" ? (
                                    <div className="space-y-4 pt-4 border-t border-line">
                                        <p className="text-xs font-bold uppercase tracking-wider text-brand-fg">
                                            3. Keputusan Verifikasi Administrasi
                                        </p>

                                        {/* Pilihan Radio Keputusan */}
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                            <button
                                                type="button"
                                                onClick={() => setDecisionType("SETUJUI")}
                                                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                                                    decisionType === "SETUJUI"
                                                        ? "bg-brand-50 border-brand-700 ring-2 ring-brand-700/20 shadow-2xs"
                                                        : "bg-surface border-line hover:bg-surface-subtle"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 text-brand-900 font-bold text-xs">
                                                    <CheckCircle2 className="w-4 h-4 text-brand-700" />
                                                    <span>Setujui Akun</span>
                                                </div>
                                                <span className="text-2xs text-ink-muted leading-tight">
                                                    Aktifkan akun penerbit agar dapat login dan mengajukan tashih.
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setDecisionType("PERLU_PERBAIKAN")}
                                                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                                                    decisionType === "PERLU_PERBAIKAN"
                                                        ? "bg-civic-warningSoft border-civic-warning ring-2 ring-civic-warning/20 shadow-2xs"
                                                        : "bg-surface border-line hover:bg-surface-subtle"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 text-civic-warning font-bold text-xs">
                                                    <AlertTriangle className="w-4 h-4" />
                                                    <span>Perlu Perbaikan</span>
                                                </div>
                                                <span className="text-2xs text-ink-muted leading-tight">
                                                    Tandai dokumen yang perlu direvisi sebelum mengirim tautan perbaikan.
                                                </span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => setDecisionType("TOLAK")}
                                                className={`p-3.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col gap-1.5 ${
                                                    decisionType === "TOLAK"
                                                        ? "bg-civic-dangerSoft border-civic-danger ring-2 ring-civic-danger/20 shadow-2xs"
                                                        : "bg-surface border-line hover:bg-surface-subtle"
                                                }`}
                                            >
                                                <div className="flex items-center gap-2 text-civic-danger font-bold text-xs">
                                                    <XCircle className="w-4 h-4" />
                                                    <span>Tolak Pendaftaran</span>
                                                </div>
                                                <span className="text-2xs text-ink-muted leading-tight">
                                                    Tolak final dan bebaskan NPWP/NIB agar dapat mendaftar baru.
                                                </span>
                                            </button>
                                        </div>

                                        {decisionType === "PERLU_PERBAIKAN" && (
                                            <div className="space-y-3 rounded-xl border border-civic-warningLine bg-civic-warningSoft/30 p-3.5">
                                                <div>
                                                    <p className="text-xs font-bold text-ink">
                                                        Dokumen yang perlu direvisi
                                                    </p>
                                                    <p className="mt-0.5 text-2xs leading-relaxed text-ink-muted">
                                                        Tandai hanya dokumen yang harus diperbaiki. Penerbit akan diminta mengganti dokumen yang dipilih saja.
                                                    </p>
                                                </div>
                                                {detailData.dokumen?.length > 0 ? (
                                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                                        {detailData.dokumen.map((doc) => {
                                                            const label = DOC_TYPE_LABELS[doc.tipe] || doc.tipe;
                                                            const checked = revisionDocumentTypes.includes(doc.tipe);

                                                            return (
                                                                <label
                                                                    key={doc.id}
                                                                    className={`flex items-start gap-2.5 rounded-lg border p-2.5 text-xs cursor-pointer transition-colors ${
                                                                        checked
                                                                            ? "border-civic-warning bg-civic-warningSoft ring-2 ring-civic-warning/30 shadow-sm"
                                                                            : "border-line bg-surface hover:bg-surface-subtle"
                                                                    }`}
                                                                >
                                                                    <input
                                                                        type="checkbox"
                                                                        checked={checked}
                                                                        onChange={(event) => {
                                                                            setRevisionDocumentTypes((current) =>
                                                                                event.target.checked
                                                                                    ? [...new Set([...current, doc.tipe])]
                                                                                    : current.filter((type) => type !== doc.tipe)
                                                                            );
                                                                        }}
                                                                        className="mt-0.5 h-4 w-4 shrink-0 accent-civic-warning"
                                                                    />
                                                                    <span className="min-w-0">
                                                                        <span className="flex flex-wrap items-center gap-1.5 font-semibold text-ink">
                                                                            {label}
                                                                            {checked && (
                                                                                <span className="inline-flex items-center gap-0.5 rounded-full border border-civic-warningLine bg-civic-warningSoft px-1.5 py-0.5 text-2xs font-bold text-civic-warning">
                                                                                    <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                                                                                    Dipilih
                                                                                </span>
                                                                            )}
                                                                        </span>
                                                                        <span className="mt-0.5 block truncate text-2xs text-ink-muted">
                                                                            {doc.nama_asli}
                                                                        </span>
                                                                    </span>
                                                                </label>
                                                            );
                                                        })}
                                                    </div>
                                                ) : (
                                                    <p className="rounded-lg border border-line bg-surface p-2.5 text-2xs text-ink-muted">
                                                        Tidak ada berkas terunggah. Gunakan catatan keputusan untuk menjelaskan data yang perlu diperbaiki.
                                                    </p>
                                                )}
                                                <p className="text-2xs text-ink-muted">
                                                    Jika perbaikan hanya menyangkut data identitas atau kontak, biarkan semua dokumen tidak terpilih dan jelaskan pada catatan.
                                                </p>
                                            </div>
                                        )}

                                        {/* Input Alasan (Wajib jika bukan SETUJUI) */}
                                        <div>
                                            <label className="block text-xs font-semibold text-ink mb-1">
                                                Catatan / Alasan Keputusan{" "}
                                                {decisionType !== "SETUJUI" && (
                                                    <span className="text-civic-danger">* (Wajib diisi)</span>
                                                )}
                                            </label>
                                            <textarea
                                                rows={3}
                                                value={decisionReason}
                                                onChange={(e) => setDecisionReason(e.target.value)}
                                                placeholder={
                                                    decisionType === "SETUJUI"
                                                        ? "Catatan opsional untuk arsip verifikasi..."
                                                        : decisionType === "PERLU_PERBAIKAN"
                                                        ? "Sebutkan dokumen yang buram/belum lengkap dan instruksi perbaikan untuk penerbit..."
                                                        : "Sebutkan alasan penolakan secara jelas dan formal..."
                                                }
                                                className="w-full px-3.5 py-2 text-xs sm:text-sm bg-canvas focus:bg-surface border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-600/20 focus:border-brand-fg transition-all text-ink placeholder:text-ink-muted"
                                            />
                                        </div>

                                        {/* Tombol Simpan */}
                                        {decisionError && (
                                            <div role="alert" className="p-3.5 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs flex items-start gap-2">
                                                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                                                <span>{decisionError}</span>
                                            </div>
                                        )}
                                        <div className="flex items-center justify-end gap-2.5 pt-2">
                                            <Button
                                                variant="outline"
                                                size="sm"
                                                disabled={isSubmittingDecision}
                                                onClick={closeDetailModal}
                                            >
                                                Batal
                                            </Button>

                                            <Button
                                                variant={!decisionRequirementsMet
                                                    ? "outline"
                                                    : decisionType === "TOLAK"
                                                        ? "danger"
                                                        : decisionType === "PERLU_PERBAIKAN"
                                                            ? "warning"
                                                            : "primary"}
                                                size="sm"
                                                disabled={isSubmittingDecision || !decisionRequirementsMet}
                                                onClick={() => decisionRequirementsMet && setShowConfirmDialog(true)}
                                                className="cursor-pointer"
                                            >
                                                {isSubmittingDecision ? (
                                                    <span className="inline-flex items-center gap-1.5">
                                                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                                                        Memproses...
                                                    </span>
                                                ) : !decisionRequirementsMet ? (
                                                    <span>Isi alasan untuk mengaktifkan</span>
                                                ) : (
                                                    <span>
                                                        Terapkan Keputusan:{" "}
                                                        {decisionType === "SETUJUI"
                                                            ? "Setujui"
                                                            : decisionType === "PERLU_PERBAIKAN"
                                                            ? "Minta Perbaikan"
                                                            : "Tolak"}
                                                    </span>
                                                )}
                                            </Button>
                                        </div>
                                    </div>
                                    ) : (
                                        <div role="status" className="pt-4 border-t border-line space-y-3">
                                            <p className="text-xs font-bold uppercase tracking-wider text-brand-fg">3. Putusan Verifikasi Administrasi</p>
                                            <p className="p-3.5 rounded-xl bg-surface-subtle border border-line text-xs text-ink leading-relaxed">
                                                {detailData.status === "PERLU_PERBAIKAN"
                                                    ? "Menunggu penerbit mengirim perbaikan. Putusan dapat diambil kembali setelah perbaikan dikirim."
                                                    : detailData.status === "DISETUJUI"
                                                        ? "Pendaftaran ini sudah disetujui. Putusan bersifat final dan tidak dapat diubah."
                                                        : "Pendaftaran ini sudah ditolak. Putusan bersifat final dan tidak dapat diubah; penerbit dapat mengajukan pendaftaran baru."}
                                            </p>
                                            <div className="flex justify-end">
                                                <Button variant="outline" size="sm" onClick={closeDetailModal}>Tutup</Button>
                                            </div>
                                        </div>
                                    )}
                                </>
                            ) : null}
                        </div>
                    </div>
                </div>
            )}

            {/* DIALOG KONFIRMASI KEPUTUSAN */}
            <ConfirmationSummaryDialog
                isOpen={showConfirmDialog}
                onClose={() => setShowConfirmDialog(false)}
                onConfirm={handleSubmitDecision}
                loading={isSubmittingDecision}
                title={`Konfirmasi Keputusan: ${
                    decisionType === "SETUJUI"
                        ? "Persetujuan Penerbit"
                        : decisionType === "PERLU_PERBAIKAN"
                        ? "Permintaan Perbaikan Berkas"
                        : "Penolakan Pendaftaran"
                }`}
                description="Pastikan data dan dokumen telah diperiksa secara seksama sebelum mengonfirmasi putusan resmi sistem."
                objectName={`${detailData?.nama_penerbit} (${detailData?.kode_pendaftaran})`}
                statusChange={`${STATUS_BADGES[detailData?.status]?.label || detailData?.status || "-"} → ${
                    STATUS_BADGES[decisionType === "SETUJUI" ? "DISETUJUI" : decisionType === "PERLU_PERBAIKAN" ? "PERLU_PERBAIKAN" : "DITOLAK"].label
                }`}
                impactMessage={
                    decisionType === "SETUJUI"
                        ? "Akun penerbit akan segera aktif dan dapat login untuk mengajukan permohonan pentashihan mushaf."
                        : decisionType === "PERLU_PERBAIKAN"
                        ? revisionDocumentTypes.length > 0
                            ? `Email berisi alasan perbaikan dan tautan formulir sekali pakai (14 hari) akan dikirim. Penerbit hanya diminta mengganti: ${revisionDocumentTypes.map((type) => DOC_TYPE_LABELS[type] || type).join(", ")}.`
                            : "Email berisi alasan perbaikan dan tautan formulir sekali pakai (14 hari) akan dikirim. Penerbit diminta memperbaiki data sesuai catatan tanpa wajib mengganti berkas."
                        : "Permohonan akan ditolak permanen, namun identitas hukum (NPWP/NIB) akan dibebaskan sehingga penerbit dapat mendaftar baru."
                }
                confirmLabel={`Ya, ${
                    decisionType === "SETUJUI"
                        ? "Setujui Akun"
                        : decisionType === "PERLU_PERBAIKAN"
                        ? "Kirim Permintaan Perbaikan"
                        : "Tolak Pendaftaran"
                }`}
                confirmVariant={decisionType === "TOLAK" ? "danger" : "primary"}
            />

            {/* Modal Edit Data Super Admin */}
            {editTarget && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-fadeIn">
                    <div className="w-full max-w-2xl bg-surface rounded-2xl shadow-xl border border-line p-6 space-y-4 max-h-[90vh] overflow-y-auto">
                        <div className="flex items-center justify-between pb-3 border-b border-line">
                            <div>
                                <h3 className="text-base font-extrabold text-ink">
                                    Edit Data Pendaftaran Penerbit (Super Admin)
                                </h3>
                                <p className="text-xs text-ink-muted">
                                    Perubahan data permohonan <strong>{editTarget.registration_code}</strong>
                                </p>
                            </div>
                            <button
                                onClick={() => setEditTarget(null)}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-subtle"
                            >
                                <X className="w-5 h-5" />
                            </button>
                        </div>

                        <form onSubmit={handleSaveEdit} className="space-y-3.5 text-xs">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        Nama Instansi / Badan Hukum <span className="text-civic-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.name}
                                        onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        Jenis Instansi <span className="text-civic-danger">*</span>
                                    </label>
                                    <select
                                        value={editForm.publisher_type}
                                        onChange={(e) => setEditForm({ ...editForm, publisher_type: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                    >
                                        <option value="PERUSAHAAN">Perusahaan Swasta (PT/CV)</option>
                                        <option value="LEMBAGA_PEMERINTAH">Instansi Pemerintah</option>
                                        <option value="YAYASAN">Yayasan / Lembaga</option>
                                    </select>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        Nama Penanggung Jawab <span className="text-civic-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.pic_name}
                                        onChange={(e) => setEditForm({ ...editForm, pic_name: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        Telepon Penanggung Jawab <span className="text-civic-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.pic_phone}
                                        onChange={(e) => setEditForm({ ...editForm, pic_phone: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                        required
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        Email Akun <span className="text-civic-danger">*</span>
                                    </label>
                                    <input
                                        type="email"
                                        value={editForm.email}
                                        onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-ink mb-1">
                                        NPWP <span className="text-civic-danger">*</span>
                                    </label>
                                    <input
                                        type="text"
                                        value={editForm.npwp}
                                        onChange={(e) => setEditForm({ ...editForm, npwp: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                        required
                                    />
                                </div>
                                <div>
                                    <label className="block font-bold text-ink mb-1">NIB</label>
                                    <input
                                        type="text"
                                        value={editForm.nib || ""}
                                        onChange={(e) => setEditForm({ ...editForm, nib: e.target.value })}
                                        className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="block font-bold text-ink mb-1">Alamat Lengkap</label>
                                <textarea
                                    rows={2}
                                    value={editForm.address}
                                    onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
                                    className="w-full px-3 py-2 bg-canvas border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                />
                            </div>

                            <div className="p-3 rounded-xl bg-surface-subtle border border-line space-y-1.5">
                                <label className="block font-bold text-ink">
                                    Alasan Perubahan Data (Wajib Audit Trail) <span className="text-civic-danger">*</span>
                                </label>
                                <textarea
                                    rows={2}
                                    value={editForm.reason}
                                    onChange={(e) => setEditForm({ ...editForm, reason: e.target.value })}
                                    placeholder="Tuliskan alasan perbaikan data pendaftaran (minimal 10 karakter)..."
                                    className="w-full px-3 py-2 bg-surface border border-line-strong rounded-xl outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 text-ink"
                                    required
                                />
                                <p className="text-2xs text-ink-muted">
                                    Aksi perbaikan data ini akan tercatat dalam log audit resmi LPMQ beserta identitas Super Admin pelaksana.
                                </p>
                            </div>

                            {editError && (
                                <div role="alert" className="p-3.5 rounded-xl bg-civic-dangerSoft border border-civic-dangerLine text-civic-danger text-xs flex items-start gap-2">
                                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                                    <span>{editError}</span>
                                </div>
                            )}
                            <div className="flex items-center justify-end gap-2 pt-2 border-t border-line">
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setEditTarget(null)}
                                >
                                    Batal
                                </Button>
                                <Button
                                    type="submit"
                                    variant="primary"
                                    size="sm"
                                    disabled={isSavingEdit}
                                >
                                    {isSavingEdit ? "Menyimpan..." : "Simpan Perubahan Data"}
                                </Button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default PublisherVerificationPage;
