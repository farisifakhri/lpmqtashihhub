import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useAuth } from '@/features/auth/AuthContext';
import { paymentApi } from '@/api/payment.api';
import { invalidateQueueCounts } from '@/api/queue.api';
import { getAuthToken } from '@/api/client';
import { StatusBadge } from '@/components/ui/StatusBadge';
import { Button } from '@/components/ui/Button';
import { formatRegistrationStatus, layananLabel } from '@/lib/glossary';
import {
  CreditCard,
  Search,
  RefreshCw,
  Clock,
  AlertCircle,
  CheckCircle2,
  AlertTriangle,
  UploadCloud,
  FileText,
  Copy,
  Check,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  ArrowRight,
  Receipt,
  Building2,
  Calendar,
  DollarSign,
  HelpCircle,
  X,
} from 'lucide-react';

const BILLING_TABS = ['ALL', 'UNPAID', 'PAID', 'VERIFIED'];

// Kanal pembayaran kode billing SIMPONI (jaringan MPN G3 Kemenkeu).
const PAYMENT_CHANNELS = [
  {
    title: 'Perbankan (Bank Persepsi)',
    intro: 'Lebih dari 80 bank yang ditunjuk pemerintah, seperti BRI, Mandiri, BNI, BTN, BCA, BSI, CIMB Niaga, dan Bank Daerah.',
    items: [
      ['Teller Bank', 'Datang ke kantor cabang terdekat dengan membawa cetakan atau nomor Kode Billing SIMPONI.'],
      ['ATM', 'Pilih menu Pembayaran/Penerimaan Negara > MPN/PNBP, lalu masukkan 15 digit Kode Billing.'],
      ['Mobile & Internet Banking', 'Pilih menu Penerimaan Negara / MPN G3 / Bayar Pajak & PNBP di aplikasi bank Anda.'],
      ['EDC', 'Tersedia di loket instansi pemerintah tertentu, memakai kartu debit/kredit berlogo GPN, Visa, atau Mastercard.'],
    ],
  },
  {
    title: 'PT Pos Indonesia (Pos Persepsi)',
    items: [
      ['Loket Kantor Pos', 'Bayar tunai atau nontunai di loket Kantor Pos seluruh Indonesia dengan menyebutkan 15 digit Kode Billing.'],
      ['Aplikasi Pospay', 'Pilih menu pembayaran penerimaan negara.'],
    ],
  },
  {
    title: 'Dompet Digital & E-Commerce (Lembaga Persepsi Lainnya)',
    items: [
      ['E-Wallet', 'DANA, OVO, GoPay, LinkAja, dan ShopeePay, melalui menu Penerimaan Negara atau Bayar Pajak/PNBP.'],
      ['Marketplace', 'Tokopedia, Bukalapak, Blibli, dan Shopee.'],
      ['Gerai Ritel', 'Indomaret dan Alfamart, dengan menunjukkan kode billing ke kasir.'],
    ],
  },
];

const PaymentMethodGuide = () => (
  <details className="rounded-xl border border-line bg-canvas px-4 py-3 text-xs text-ink">
    <summary className="cursor-pointer font-semibold text-brand-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
      Lihat cara membayar dengan Kode Billing SIMPONI
    </summary>
    <div className="mt-3 space-y-3">
      <p className="text-ink-muted">
        Kode billing SIMPONI (Sistem Informasi PNBP Online) Kementerian Keuangan dapat dibayar melalui kanal yang
        tergabung dalam jaringan MPN G3 (Modul Penerimaan Negara Generasi 3):
      </p>
      <ol className="list-decimal space-y-3 pl-5">
        {PAYMENT_CHANNELS.map(channel => (
          <li key={channel.title}>
            <p className="font-semibold">{channel.title}</p>
            {channel.intro && <p className="text-ink-muted">{channel.intro}</p>}
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {channel.items.map(([label, text]) => (
                <li key={label}><span className="font-semibold">{label}:</span> {text}</li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
      <div className="rounded-lg border border-civic-warningLine bg-civic-warningSoft p-3">
        <p className="font-semibold text-civic-warning">Perhatikan saat membayar</p>
        <ul className="mt-1 list-disc space-y-1 pl-5 text-ink">
          <li>Pastikan 15 digit Kode Billing masih berlaku. Umumnya berlaku 7 hari sejak diterbitkan, kecuali diatur khusus oleh instansi penerbit.</li>
          <li>Simpan Bukti Penerimaan Negara (BPN) atau struk yang mencantumkan NTPN (Nomor Transaksi Penerimaan Negara) sebagai bukti sah pelunasan PNBP.</li>
        </ul>
      </div>
    </div>
  </details>
);

export const PublisherBillingPage = () => {
  const { currentUser } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const preselectedRegId = searchParams.get('registration_id');
  const requestedTab = searchParams.get('tab');

  const [payments, setPayments] = useState([]);
  const [pagination, setPagination] = useState({ total: 0, page: 1, limit: 20, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [successMessage, setSuccessMessage] = useState(null);

  const [activeTab, setActiveTab] = useState(BILLING_TABS.includes(requestedTab) ? requestedTab : 'ALL');
  const [searchQuery, setSearchQuery] = useState(searchParams.get('search') || '');
  const [submittedSearch, setSubmittedSearch] = useState(searchParams.get('search') || '');

  useEffect(() => {
    const nextTab = searchParams.get('tab');
    const nextSearch = searchParams.get('search');
    if (nextTab && BILLING_TABS.includes(nextTab) && nextTab !== activeTab) {
      setActiveTab(nextTab);
      setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
    }
    if (nextSearch !== null && nextSearch !== submittedSearch) {
      setSearchQuery(nextSearch);
      setSubmittedSearch(nextSearch);
      setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
    }
  }, [searchParams]);
  const requestId = useRef(0);
  const [copiedBilling, setCopiedBilling] = useState(null);
  const [downloadingDocId, setDownloadingDocId] = useState(null);

  const handleDownloadPdf = async (docId, regNo) => {
    setDownloadingDocId(docId);
    try {
      const base = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL || "/api/v1";
      const response = await fetch(`${base}/verification-documents/${docId}/pdf`, {
        headers: { Authorization: `Bearer ${getAuthToken()}` },
      });
      if (!response.ok) {
        let msg = "Dokumen belum dapat diunduh.";
        try {
          const errData = await response.json();
          if (errData?.message) msg = errData.message;
        } catch (_) { }
        throw new Error(msg);
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Surat-Lolos-Billing-${regNo || docId}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || "Gagal mengunduh dokumen billing.");
    } finally {
      setDownloadingDocId(null);
    }
  };

  // Modal Konfirmasi Pembayaran
  const [selectedPayment, setSelectedPayment] = useState(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [ntpn, setNtpn] = useState('');
  const [receiptFile, setReceiptFile] = useState(null);
  const [receiptPreview, setReceiptPreview] = useState(null);
  const [modalError, setModalError] = useState(null);

  // Fetch payments
  const fetchPayments = async (searchOverride) => {
    const req = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const activeSearch = searchOverride !== undefined ? searchOverride : submittedSearch;
      const params = {
        page: pagination.page,
        limit: pagination.limit,
      };
      if (activeTab !== 'ALL') {
        params.status = activeTab;
      }
      if (activeSearch) {
        params.search = activeSearch;
      }

      const res = await paymentApi.listPayments(params);
      if (req !== requestId.current) return;
      if (res?.data) {
        const items = res.data.items || [];
        setPayments(items);
        if (res.data.pagination) {
          setPagination(res.data.pagination);
        }

      }
    } catch (err) {
      if (req === requestId.current) setError(err.message || 'Gagal memuat daftar tagihan pembayaran.');
    } finally {
      if (req === requestId.current) setLoading(false);
    }
  };

  useEffect(() => {
    const nextTab = BILLING_TABS.includes(requestedTab) ? requestedTab : 'ALL';
    setActiveTab((currentTab) => currentTab === nextTab ? currentTab : nextTab);
    setPagination((current) => current.page === 1 ? current : { ...current, page: 1 });
  }, [requestedTab]);

  useEffect(() => {
    fetchPayments();
    return () => { requestId.current += 1; };
  }, [activeTab, pagination.page, submittedSearch]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const nextSearch = searchQuery.trim();
    if (pagination.page === 1 && submittedSearch === nextSearch) {
      fetchPayments(nextSearch);
    } else {
      setSubmittedSearch(nextSearch);
      setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
    }
  };

  const handleCopyText = (text, key) => {
    if (!text) return;
    navigator.clipboard?.writeText(text);
    setCopiedBilling(key);
    setTimeout(() => setCopiedBilling(null), 2000);
  };

  const formatCurrency = (amount) => {
    if (amount === null || amount === undefined) return 'Rp 0';
    return new Intl.NumberFormat('id-ID', {
      style: 'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
    }).format(amount);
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

  // Helper SLA status
  const getSlaDisplay = (payment) => {
    if (!payment.expires_at) return null;
    const now = new Date();
    const expiry = new Date(payment.expires_at);
    const diffMs = expiry.getTime() - now.getTime();
    const isOverdue = diffMs <= 0;

    if (payment.status !== 'UNPAID') {
      return {
        label: `Batas SLA: ${formatDate(payment.expires_at)}`,
        isWarning: false,
        isExpired: false,
      };
    }

    if (isOverdue) {
      return {
        label: 'Kode Billing Kedaluwarsa (7 Hari)',
        isWarning: true,
        isExpired: true,
      };
    }

    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));

    if (diffDays > 0) {
      return {
        label: `Sisa ${diffDays} hari ${diffHours} jam`,
        isWarning: diffDays <= 2,
        isExpired: false,
      };
    }

    return {
      label: `Sisa ${diffHours} jam lagi`,
      isWarning: true,
      isExpired: false,
    };
  };

  const openConfirmModal = (payment) => {
    if (payment.status !== 'UNPAID') return;
    const allowedStatuses = ['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'VERIFICATION_APPROVED'];
    if (payment.registration?.status && !allowedStatuses.includes(payment.registration.status)) {
      setError(`Alur Pembayaran Belum Dibuka: Naskah ${payment.registration.registration_no || ''} saat ini berstatus "${formatRegistrationStatus(payment.registration.status)}". Formulir konfirmasi pembayaran dibuka setelah verifikasi berkas disetujui LPMQ.`);
      return;
    }
    setSelectedPayment(payment);
    setNtpn(payment.external_ref || '');
    setReceiptFile(null);
    setReceiptPreview(null);
    setModalError(null);
    setConfirmModalOpen(true);
  };

  // A dashboard link may reference a bill outside the currently loaded page.
  // Resolve it through the ownership-checked detail endpoint, not page matching.
  useEffect(() => {
    if (!preselectedRegId) return;
    let active = true;
    paymentApi.getRegistrationPayment(preselectedRegId).then(response => {
      if (!active) return;
      const payment = response.data?.id ? response.data : response.data?.payment;
      const reg = response.data?.registration;
      if (payment?.status === 'UNPAID') {
        openConfirmModal(payment);
      } else if (!payment) {
        setError(`Alur Pembayaran Belum Dibuka: Permohonan ${reg?.registration_no || 'ini'} belum mencapai tahap pembayaran PNBP (Status: ${formatRegistrationStatus(reg?.status)}). Menu pengisian pembayaran dikunci hingga surat hasil verifikasi diterbitkan.`);
      } else {
        setSuccessMessage('Bukti pembayaran naskah ini sudah dikirim atau diverifikasi. Tidak perlu mengirim ulang.');
      }
    }).catch(err => { if (active) setError(err.message || 'Tagihan naskah tidak dapat dimuat.'); });
    return () => { active = false; };
  }, [preselectedRegId]);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      setModalError('Ukuran berkas maksimal 5 MB.');
      return;
    }

    // Validate type (PDF, PNG, JPEG)
    const allowed = ['application/pdf', 'image/png', 'image/jpeg'];
    if (!allowed.includes(file.type)) {
      setModalError('Format berkas harus PDF, PNG, atau JPG.');
      return;
    }

    setModalError(null);
    setReceiptFile(file);
    if (file.type.startsWith('image/')) {
      setReceiptPreview(URL.createObjectURL(file));
    } else {
      setReceiptPreview(null);
    }
  };

  const handleConfirmSubmit = async (e) => {
    e.preventDefault();
    if (!selectedPayment) return;

    if (!ntpn.trim()) {
      setModalError('Nomor Transaksi Penerimaan Negara (NTPN) / Ref Transfer wajib diisi.');
      return;
    }

    if (!receiptFile) {
      setModalError('Berkas bukti transfer wajib diunggah.');
      return;
    }

    setActionLoading(true);
    setModalError(null);
    try {
      // 1. Upload berkas bukti ke secure storage
      const uploaded = await paymentApi.uploadReceipt(receiptFile);
      if (!uploaded?.id) {
        throw new Error('Gagal memproses unggahan bukti pembayaran.');
      }

      // 2. Konfirmasi pembayaran
      await paymentApi.confirmPayment(selectedPayment.id, {
        receipt_file_id: uploaded.id,
        external_ref: ntpn.trim(),
      });
      invalidateQueueCounts();

      setSuccessMessage('Konfirmasi pembayaran berhasil dikirimkan. Petugas LPMQ akan memverifikasi bukti Anda.');
      setConfirmModalOpen(false);
      await fetchPayments();
    } catch (err) {
      setModalError(err.message || 'Gagal mengonfirmasi pembayaran.');
    } finally {
      setActionLoading(false);
    }
  };

  // Hitung metrik
  const metrics = useMemo(() => {
    return {
      unpaidCount: payments.filter((p) => p.status === 'UNPAID').length,
      paidCount: payments.filter((p) => p.status === 'PAID').length,
      verifiedCount: payments.filter((p) => p.status === 'VERIFIED').length,
    };
  }, [payments]);

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-24 animate-fadeIn">
      {/* Top Breadcrumbs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Link to="/publisher" className="hover:text-brand-700 transition-colors">
            Portal Penerbit
          </Link>
          <span>&bull;</span>
          <span className="font-bold text-ink">Billing PNBP</span>
        </div>

        <span className="text-xs font-mono font-semibold px-2.5 py-1 bg-brand-50 text-brand-800 rounded-lg border border-brand-100">
          SLA Pembayaran: 7 Hari Kalender
        </span>
      </div>

      {/* Alert Messages */}
      {successMessage && (
        <div className="p-4 bg-brand-50 border border-brand-100 rounded-xl flex items-center justify-between text-brand-800 text-sm shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-brand-700 flex-shrink-0" />
            <span className="font-medium">{successMessage}</span>
          </div>
          <button
            onClick={() => setSuccessMessage(null)}
            className="text-xs text-brand-700 hover:underline font-bold px-2 py-1"
          >
            Tutup
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl flex items-center justify-between text-civic-danger text-sm shadow-xs animate-fadeIn">
          <div className="flex items-center gap-2.5">
            <AlertCircle className="w-5 h-5 text-civic-danger flex-shrink-0" />
            <span>{error}</span>
          </div>
          <button
            onClick={() => setError(null)}
            className="text-xs text-civic-danger hover:underline font-bold px-2 py-1"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Header Banner */}
      <div className="bg-brand-900 text-white rounded-xl border border-brand-800 shadow-2xs p-6 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <span className="text-xs font-mono uppercase tracking-widest text-civicGold-100 font-bold bg-white/10 px-2.5 py-0.5 rounded border border-white/20">
              Penerimaan Negara Bukan Pajak (PNBP)
            </span>
            <h1 className="text-xl sm:text-2xl font-black tracking-tight text-white">
              Billing & Konfirmasi Pembayaran
            </h1>
            <p className="text-xs sm:text-sm text-brand-100/90 max-w-2xl leading-relaxed">
              Kelola kode billing resmi Kementerian Agama, pantau masa berlaku tagihan 7 hari kalender, dan lakukan konfirmasi setoran NTPN secara aman.
            </p>
          </div>

          <Button
            onClick={fetchPayments}
            disabled={loading}
            variant="outline"
            className="text-xs !bg-white/10 hover:!bg-white/20 !border-white/40 hover:!border-white/60 !text-white focus:!ring-white/70 focus:!ring-offset-brand-900 shrink-0 self-start sm:self-center"
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Muat Ulang
          </Button>
        </div>

        {/* Quick Metrics Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          <div className="bg-brand-950/40 rounded-xl p-3.5 border border-brand-800 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-white/10 ring-1 ring-white/15 text-amber-300">
              <Clock className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-brand-100/80 font-medium">Menunggu Bayar</p>
              <p className="text-lg font-extrabold text-white">{metrics.unpaidCount} Tagihan</p>
            </div>
          </div>

          <div className="bg-brand-950/40 rounded-xl p-3.5 border border-brand-800 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-white/10 ring-1 ring-white/15 text-sky-300">
              <Receipt className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-brand-100/80 font-medium">Dalam Verifikasi</p>
              <p className="text-lg font-extrabold text-white">{metrics.paidCount} Tagihan</p>
            </div>
          </div>

          <div className="bg-brand-950/40 rounded-xl p-3.5 border border-brand-800 flex items-center gap-3">
            <div className="p-2.5 rounded-lg bg-white/10 ring-1 ring-white/15 text-emerald-300">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs text-brand-100/80 font-medium">Lunas & Sah</p>
              <p className="text-lg font-extrabold text-white">{metrics.verifiedCount} Tagihan</p>
            </div>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Controls */}
      <div className="bg-white rounded-2xl p-4 border border-line shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Status Tabs */}
          <div className="flex items-center gap-1.5 p-1 bg-surface-subtle/80 rounded-xl w-full sm:w-auto overflow-x-auto text-xs">
            {[
              { key: 'ALL', label: 'Semua' },
              { key: 'UNPAID', label: 'Menunggu Bayar' },
              { key: 'PAID', label: 'Dalam Verifikasi' },
              { key: 'VERIFIED', label: 'Lunas' },
            ].map((tab) => (
              <button
                key={tab.key}
                onClick={() => {
                  setActiveTab(tab.key);
                  setSearchParams((previous) => {
                    const next = new URLSearchParams(previous);
                    if (tab.key === 'ALL') next.delete('tab');
                    else next.set('tab', tab.key);
                    return next;
                  }, { replace: true });
                  setPagination((p) => ({ ...p, page: 1 }));
                }}
                className={`px-3.5 py-1.5 rounded-lg font-bold transition-all whitespace-nowrap ${activeTab === tab.key
                  ? 'bg-white text-brand-800 shadow-2xs'
                  : 'text-ink-muted hover:text-ink'
                  }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Bar */}
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 w-full sm:w-80">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  const next = e.target.value;
                  setSearchQuery(next);
                  if (!next.trim() && submittedSearch) {
                    setSubmittedSearch('');
                    setPagination((prev) => (prev.page === 1 ? prev : { ...prev, page: 1 }));
                  }
                }}
                placeholder="Cari no. billing, judul, naskah..."
                className="w-full text-xs pl-9 pr-3 py-2 rounded-xl border border-line focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700"
              />
            </div>
            <Button type="submit" variant="outline" className="text-xs py-2 px-3">
              Cari
            </Button>
          </form>
        </div>
      </div>

      {/* Daftar Tagihan */}
      {loading ? (
        <div className="py-16 text-center space-y-3">
          <div className="w-8 h-8 border-3 border-brand-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-ink-muted font-medium">Memuat data tagihan PNBP...</p>
        </div>
      ) : payments.length === 0 ? (
        <div className="bg-white rounded-2xl border border-line p-8 space-y-6 shadow-xs">
          <div className="text-center max-w-lg mx-auto space-y-2">
            <div className="w-12 h-12 rounded-full bg-brand-50 text-brand-700 mx-auto flex items-center justify-center border border-brand-100">
              <Receipt className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-ink">Tidak Ada Tagihan Ditemukan</h3>
            <p className="text-xs text-ink-muted leading-relaxed">
              {activeTab !== 'ALL'
                ? `Belum ada tagihan dengan status ${activeTab}.`
                : 'Tahapan pembayaran PNBP SIMPONI hanya dapat diakses dan diisi setelah naskah Anda dinyatakan lolos verifikasi oleh Verifikator LPMQ dan Surat Hasil Verifikasi disahkan oleh Kepala LPMQ.'}
            </p>
          </div>

          {activeTab === 'ALL' && (
            <div className="max-w-xl mx-auto rounded-xl border border-line bg-canvas p-5 space-y-4">
              <h4 className="text-xs font-bold text-ink uppercase tracking-wider">Alur Tahapan Layanan Pentashihan:</h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-3 rounded-lg bg-white border border-line space-y-1">
                  <span className="font-bold text-brand-fg block">1. Pengajuan</span>
                  <p className="text-2xs text-ink-muted">Pendaftaran naskah dan dokumen master</p>
                </div>
                <div className="p-3 rounded-lg bg-white border border-line space-y-1">
                  <span className="font-bold text-brand-fg block">2. Verifikasi</span>
                  <p className="text-2xs text-ink-muted">Pemeriksaan berkas dan sampel mushaf</p>
                </div>
                <div className="p-3 rounded-lg bg-brand-50 border border-brand-200 space-y-1 ring-1 ring-brand-300">
                  <span className="font-bold text-brand-900 block">3. Pembayaran</span>
                  <p className="text-2xs text-brand-800">Billing SIMPONI (Terkunci sampai lolos)</p>
                </div>
                <div className="p-3 rounded-lg bg-white border border-line space-y-1 opacity-70">
                  <span className="font-bold text-ink block">4. Sidang</span>
                  <p className="text-2xs text-ink-muted">Pentashihan 30 juz oleh tim pentashih</p>
                </div>
              </div>
              <div className="flex justify-center pt-2">
                <Link
                  to="/publisher/registrations"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-700 hover:bg-brand-800 text-white font-bold text-xs transition-colors"
                >
                  Lihat Status Permohonan Saya
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {payments.map((item) => {
            const reg = item.registration || {};
            const verDoc = reg.verification_documents?.[0];
            const sla = getSlaDisplay(item);
            const isUnpaid = item.status === 'UNPAID';
            const isPaid = item.status === 'PAID';
            const isVerified = item.status === 'VERIFIED';
            const isPayable = isUnpaid && (!reg.status || ['AWAITING_PAYMENT', 'PAYMENT_VERIFICATION', 'VERIFICATION_APPROVED'].includes(reg.status));

            return (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-line/90 shadow-2xs hover:shadow-xs transition-shadow p-5 space-y-4"
              >
                {/* Rejection Alert Banner */}
                {item.rejection_reason && isUnpaid && (
                  <div className="p-3.5 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl flex items-start gap-2.5 text-xs text-civic-danger animate-fadeIn">
                    <AlertTriangle className="w-4 h-4 text-civic-danger flex-shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-civic-danger">
                        Bukti Pembayaran Sebelumnya Perlu Diperbaiki:
                      </p>
                      <p className="text-civic-danger mt-0.5 leading-relaxed">{item.rejection_reason}</p>
                      <p className="text-civic-danger text-xs mt-1 italic">
                        Silakan unggah kembali bukti setoran bank yang sah dan pastikan NTPN terbaca jelas.
                      </p>
                    </div>
                  </div>
                )}

                {/* Top Details & Billing Number */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-line pb-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-canvas border border-line px-2.5 py-1 rounded-lg">
                      <span className="text-xs font-mono text-ink-muted">No. Billing:</span>
                      <span className="font-mono text-xs font-bold text-ink">
                        {item.billing_no}
                      </span>
                      <button
                        onClick={() => handleCopyText(item.billing_no, item.id)}
                        className="text-ink-muted hover:text-brand-700 transition-colors ml-1 p-0.5"
                        title="Salin Nomor Billing"
                      >
                        {copiedBilling === item.id ? (
                          <Check className="w-3.5 h-3.5 text-brand-700" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>

                    <span className="font-mono text-xs font-semibold text-brand-800 bg-brand-50 px-2.5 py-1 rounded-lg border border-brand-100">
                      {reg.registration_no || '-'}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {sla && (
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-bold px-2.5 py-1 rounded-lg border ${sla.isExpired
                          ? 'bg-civic-dangerSoft text-civic-danger border-civic-dangerLine'
                          : sla.isWarning
                            ? 'bg-civic-warningSoft text-civic-warning border-civic-warningLine'
                            : 'bg-canvas text-ink-muted border-line'
                          }`}
                      >
                        <Clock className="w-3 h-3" />
                        {sla.label}
                      </span>
                    )}

                    <StatusBadge status={item.status} />
                  </div>
                </div>

                {/* Main Info Columns */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
                  <div className="space-y-1">
                    <p className="text-ink-muted font-medium">Judul Naskah Mushaf</p>
                    <p className="font-bold text-ink text-sm">{reg.title || 'Naskah Mushaf'}</p>
                    <p className="text-ink-muted">{layananLabel(reg, 'Pentashihan Reguler')}</p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-ink-muted font-medium">Nominal Tarif PNBP</p>
                    <p className="font-black text-ink text-base text-brand-700">
                      {formatCurrency(item.amount)}
                    </p>
                    <p className="text-ink-muted">Sesuai PP Tarif Kemenag RI</p>
                  </div>

                  <div className="space-y-1">
                    <p className="text-ink-muted font-medium">Status Setoran / NTPN</p>
                    {item.external_ref ? (
                      <p className="font-mono font-bold text-ink">NTPN: {item.external_ref}</p>
                    ) : (
                      <p className="text-civic-warning font-medium italic">Belum ada konfirmasi NTPN</p>
                    )}
                    <p className="text-ink-muted">
                      Terbit: {formatDate(item.created_at)}
                    </p>
                  </div>
                </div>

                {/* Card Action Footer */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-line">
                  <div className="text-xs text-ink-muted min-w-0 leading-relaxed">
                    Metode Pembayaran:{' '}
                    <span className="font-semibold text-ink">
                      Bank Persepsi / SIMPONI Kemenkeu
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto sm:shrink-0 justify-end">
                    {verDoc && (
                      <Button
                        variant="outline"
                        onClick={() => handleDownloadPdf(verDoc.id, reg.registration_no)}
                        disabled={downloadingDocId === verDoc.id}
                        className="w-full sm:w-auto text-xs font-semibold px-3 py-2 inline-flex items-center justify-center gap-1.5 border-line text-ink hover:bg-canvas"
                        title="Unduh Dokumen Surat Lolos Verifikasi & Berkas Billing SIMPONI"
                      >
                        <FileText className="w-4 h-4 text-brand-700" />
                        {downloadingDocId === verDoc.id ? "Mengunduh..." : "Unduh Surat Lolos & Billing (PDF)"}
                      </Button>
                    )}

                    {isPayable && (
                      <Button
                        variant="primary"
                        onClick={() => openConfirmModal(item)}
                        className="w-full sm:w-auto text-xs bg-brand-700 hover:bg-brand-800 text-white font-bold px-4 py-2 inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <UploadCloud className="w-4 h-4" />
                        Konfirmasi Pembayaran
                      </Button>
                    )}

                    {isUnpaid && !isPayable && (
                      <div
                        className="inline-flex items-center gap-1.5 text-ink-muted bg-canvas border border-line px-3.5 py-1.5 rounded-xl font-medium text-xs"
                        title={`Status naskah: ${formatRegistrationStatus(reg.status)}. Formulir konfirmasi pembayaran dibuka setelah verifikasi disetujui.`}
                      >
                        <Clock className="w-3.5 h-3.5 text-ink-muted" />
                        Menunggu Pengesahan Verifikasi
                      </div>
                    )}

                    {isPaid && (
                      <div className="inline-flex items-center gap-2 text-civic-info bg-civic-infoSoft border border-civic-infoLine px-3.5 py-1.5 rounded-xl font-bold text-xs">
                        <Clock className="w-3.5 h-3.5" />
                        Bukti Terkirim (Menunggu Verifikasi Petugas)
                      </div>
                    )}

                    {isVerified && (
                      <div className="inline-flex items-center gap-1.5 text-brand-700 bg-brand-50 border border-brand-100 px-3.5 py-1.5 rounded-xl font-bold text-xs">
                        <CheckCircle2 className="w-3.5 h-3.5 text-brand-700" />
                        Lunas & Terverifikasi Sah
                      </div>
                    )}
                  </div>
                </div>
                {isUnpaid && <PaymentMethodGuide />}
              </div>
            );
          })}
          {(pagination.totalPages > 1 || pagination.total_pages > 1) && (
            <div className="flex items-center justify-between gap-3 pt-2 text-xs text-ink-muted">
              <span>
                Halaman {pagination.page} dari {pagination.totalPages || pagination.total_pages}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page <= 1 || loading}
                  onClick={() => setPagination((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
                >
                  Sebelumnya
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={pagination.page >= (pagination.totalPages || pagination.total_pages || 1) || loading}
                  onClick={() => setPagination((prev) => ({ ...prev, page: prev.page + 1 }))}
                >
                  Selanjutnya
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal Konfirmasi Pembayaran */}
      {confirmModalOpen && selectedPayment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/60 backdrop-blur-xs animate-fadeIn">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl border border-line animate-slideUp">
            <div className="flex items-center justify-between border-b border-line pb-3">
              <div className="flex items-center gap-2 text-brand-800 font-bold text-base">
                <CreditCard className="w-5 h-5 text-brand-700" />
                Konfirmasi Pembayaran PNBP
              </div>
              <button
                onClick={() => setConfirmModalOpen(false)}
                className="text-ink-muted hover:text-ink-muted p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Tagihan Summary Card */}
            <div className="p-3.5 bg-canvas border border-line rounded-xl space-y-2 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-ink-muted">Nomor Billing:</span>
                <span className="font-mono font-bold text-ink">{selectedPayment.billing_no}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-ink-muted">Naskah Mushaf:</span>
                <span className="font-bold text-ink">{selectedPayment.registration?.title || '-'}</span>
              </div>
              <div className="flex justify-between items-center pt-1 border-t border-line">
                <span className="font-bold text-ink">Total Tagihan:</span>
                <span className="font-black text-brand-700 text-sm">
                  {formatCurrency(selectedPayment.amount)}
                </span>
              </div>
            </div>

            {/* Form Input */}
            <form onSubmit={handleConfirmSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-ink mb-1">
                  Nomor Transaksi Penerimaan Negara (NTPN) / No. Resi Bank <span className="text-civic-danger">*</span>
                </label>
                <input
                  type="text"
                  value={ntpn}
                  onChange={(e) => setNtpn(e.target.value)}
                  placeholder="Contoh: 8274910284759281 atau No. Resi BSI"
                  className="w-full text-xs p-2.5 rounded-xl border border-line-strong focus:outline-none focus:ring-2 focus:ring-brand-700/20 focus:border-brand-700 font-mono"
                  required
                />
                <span className="text-xs text-ink-muted mt-1 block">
                  Nomor NTPN tercetak pada bukti setoran bank atau struk teller/ATM.
                </span>
              </div>

              <div>
                <label className="block text-xs font-bold text-ink mb-1">
                  Unggah Bukti Setor / Transfer <span className="text-civic-danger">*</span>
                </label>
                <div
                  onClick={() => document.getElementById('receipt-file-input')?.click()}
                  className="border-2 border-dashed border-line-strong hover:border-brand-700 rounded-xl p-4 text-center cursor-pointer transition-colors bg-canvas/50 group"
                >
                  <input
                    type="file"
                    id="receipt-file-input"
                    onChange={handleFileChange}
                    accept=".pdf,.png,.jpg,.jpeg"
                    className="hidden"
                  />
                  <label htmlFor="receipt-file-input" className="cursor-pointer block space-y-2" onClick={(e) => e.stopPropagation()}>
                    <UploadCloud className="w-8 h-8 text-ink-muted group-hover:text-brand-700 mx-auto transition-colors" />
                    {receiptFile ? (
                      <div className="text-xs">
                        <p className="font-bold text-brand-fg">{receiptFile.name}</p>
                        <p className="text-ink-muted text-xs">
                          {(receiptFile.size / 1024).toFixed(1)} KB &bull; Klik untuk mengganti
                        </p>
                      </div>
                    ) : (
                      <div className="text-xs">
                        <p className="font-semibold text-ink group-hover:text-brand-800 transition-colors">Pilih berkas bukti transfer</p>
                        <p className="text-ink-muted text-xs">Format PDF, PNG, atau JPG (Maks 5 MB)</p>
                      </div>
                    )}
                  </label>
                </div>
              </div>

              {receiptPreview && (
                <div className="mt-2 text-center">
                  <img
                    src={receiptPreview}
                    alt="Preview Bukti"
                    className="max-h-36 mx-auto rounded-lg border border-line object-contain shadow-2xs"
                  />
                </div>
              )}

              {modalError && (
                <div role="alert" className="p-3 bg-civic-dangerSoft border border-civic-dangerLine rounded-xl flex items-center gap-2 text-civic-danger text-xs">
                  <AlertCircle className="w-4 h-4 text-civic-danger flex-shrink-0" />
                  <span>{modalError}</span>
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-line">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setConfirmModalOpen(false)}
                  disabled={actionLoading}
                  className="text-xs"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  disabled={actionLoading}
                  className="text-xs bg-brand-700 hover:bg-brand-800 text-white font-bold px-5 py-2 inline-flex items-center gap-1.5"
                >
                  {actionLoading ? (
                    <>
                      <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      Mengirimkan...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Kirim Konfirmasi Pembayaran
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Petunjuk Pembayaran Resmi SIMPONI */}
      <div className="bg-canvas border border-line rounded-2xl p-6 space-y-4 text-xs text-ink-muted">
        <div className="flex items-center gap-2 text-ink font-bold text-sm">
          <HelpCircle className="w-4 h-4 text-brand-700" />
          Panduan Pembayaran PNBP Pentashihan Mushaf
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white p-4 rounded-xl border border-line space-y-1.5 shadow-2xs">
            <p className="font-bold text-ink">1. Salin Kode Billing</p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Gunakan Nomor Billing yang tertera di atas. Pastikan pembayaran dilakukan sebelum batas waktu SLA (7 hari kalender).
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-line space-y-1.5 shadow-2xs">
            <p className="font-bold text-ink">2. Setor ke Bank Persepsi</p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Bayar melalui Teller Bank, ATM, atau Mobile Banking mitra SIMPONI (Bank Mandiri, BRI, BNI, BSI, BCA) menggunakan menu Pembayaran Penerimaan Negara.
            </p>
          </div>

          <div className="bg-white p-4 rounded-xl border border-line space-y-1.5 shadow-2xs">
            <p className="font-bold text-ink">3. Konfirmasi di Portal</p>
            <p className="text-xs leading-relaxed text-ink-muted">
              Masukkan Nomor Transaksi Penerimaan Negara (NTPN) serta unggah foto/PDF bukti bayar agar verifikator LPMQ dapat memverifikasi pelunasan.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

export default PublisherBillingPage;
